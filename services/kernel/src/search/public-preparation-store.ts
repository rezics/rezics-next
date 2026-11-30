import { pitSharingWindowMs } from './physical-pit.ts';
import { readMixedEnrollment } from '../semantic/public-filter-mixed-enrollment.ts';
import type { CustodyUse } from './public-filter-custody-contract.ts';
import type { Pool, PoolClient } from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import {
  discardConnection,
  withBoundedCommandConnection,
  withBoundedReadConnection,
  withConnection,
} from '../database/pool.ts';
import { withBoundedReadLifetime } from '../database/bounded-read-lifetime.ts';
import { deadlineFor } from '../request/deadline.ts';
import { DBOS_SCHEMA, enqueueWorkIntent, WORK_APPLICATION, type WorkClient } from '../work/client.ts';
import { TERMINAL_WORKFLOW_STATUSES } from '../work/contract/index.ts';
import { SearchUnavailableError } from './opensearch.ts';
import { decode, encode, publicFilterDigest, tree } from './public-filter-codec.ts';
import type { PublicFilterQueriedObservation, PublicFilterConsumerJob, PublicFilterConsumerContext, PublicCloseSubmit } from './public-filter-consumer-contract.ts';

export const PUBLIC_PREPARATION_WORKFLOW = 'search.publicPreparation';
type Retry = { retry?: { reason: string; delayMs: number } };
export type PopulationFrontier = Retry & {
  kind: 'population';
  key: string;
  generation: number;
  uuid: string;
  meaning: string;
  publication: string | null;
  partition: number;
  epoch: number | null;
  through: string | null;
  after: { route: number; id: string } | null;
  phase: 'scan' | 'replay' | 'native' | 'activate';
  pending: { keys: string[]; after: { route: number; id: string } | null; complete: boolean; position: string } | null;
};
export type PreparationLocator =
  | PopulationFrontier
  | (Retry & { kind: 'repair'; key: string; job: PublicFilterConsumerJob });

type CloseLocator = { kind: 'close'; key: string; observation: string; heldPhysical?: string };
export type PreparationRecord = {
  id: string;
  revision: string;
  locator: PreparationLocator;
  expires_at: string;
};

export const PUBLIC_PREPARATION_BUDGET_MS = 30_000;
const lifetimeOptions = {
  deadlineError: () => new SearchUnavailableError('Public preparation database deadline expired'),
  isUncertainSettledQueryError: () => true,
};

// ':' cannot occur in a configured Search prefix. Released scanners and workflow
// handlers both scope claims to that configured prefix.
const closePrefix = (prefix: string) => `close:${prefix}`;

type CloseSettlement = Readonly<{
  pool: Pool;
  locator: CloseLocator;
  apply(client: PoolClient): Promise<void>;
  committed(): void;
}>;
const activeCloses = new WeakMap<PublicFilterConsumerContext, CloseSettlement>();

/** Only the live holder of this exact close job revision can join its final native transaction. */
export function publicCloseSettlement(
  pool: Pool,
  context: PublicFilterConsumerContext,
  queried: PublicFilterQueriedObservation,
) {
  const close = activeCloses.get(context);
  if (
    close?.pool !== pool ||
    close.locator.observation !== queried.snapshot.observation ||
    close.locator.key !== createHash('sha256').update(encode(queried)).digest('hex')
  )
    return;
  return close;
}

function publicCloseLease(
  pool: Pool,
  prefix: string,
  id: string,
  revision: string,
  deadline: number,
  locator: CloseLocator,
) {
  const apply = async (client: PoolClient) => {
    await client.query(
      `WITH completed AS (
         DELETE FROM search.public_preparation WHERE partition_no=0 AND prefix=$1 AND id=$2 AND revision=$3
         RETURNING locator ->> 'heldPhysical' AS physical
       ) DELETE FROM search.public_filter_pit_hold h USING completed c WHERE h.physical=c.physical`,
      [closePrefix(prefix), id, revision],
    );
  };
  return {
    deadline,
    async complete(close?: (context: PublicFilterConsumerContext) => Promise<void>, closeDeadline = deadline) {
      if (close) {
        const context = Object.freeze({ deadline: Math.min(deadline, closeDeadline) });
        let committed = false;
        activeCloses.set(context, {
          pool,
          locator,
          apply,
          committed() {
            committed = true;
          },
        });
        try {
          await close(context);
          if (committed) return;
        } finally {
          activeCloses.delete(context);
        }
      }
      await withBoundedReadConnection(pool, deadline, apply, lifetimeOptions);
    },
  };
}

/** The serving factory holds the first lease. Its death leaves a due preparation revision. */
export async function retainPublicClose(
  pool: Pool,
  prefix: string,
  queried: PublicFilterQueriedObservation,
  deadline: number,
  release?: CustodyUse,
  poolExhaustedReader = false,
  submit?: PublicCloseSubmit,
) {
  const { observation } = queried.snapshot;
  if (release && release.observation !== observation)
    throw new TypeError('Close reference belongs to another observation');
  const encoded = encode(queried);
  const locator: CloseLocator = { kind: 'close', observation, key: createHash('sha256').update(encoded).digest('hex') };
  const id = randomUUID();
  const now = Date.now();
  const lease = now + PUBLIC_PREPARATION_BUDGET_MS;
  const retainReader = poolExhaustedReader && queried.snapshot.kind === 'pit';
  const statement = `WITH fenced AS (
       UPDATE search.public_filter_observation SET state=CASE WHEN state='closed' THEN 'closed' ELSE 'closing' END
       WHERE (partition_no,observation,queried)=($6,$7,$8) RETURNING partition_no,observation,registration,state
     ), released AS (
       DELETE FROM search.public_filter_reference f USING fenced
       WHERE (f.partition_no,f.observation,f.token)=(fenced.partition_no,fenced.observation,$9::uuid)
     ), candidate AS MATERIALIZED (
       SELECT r.physical_target,p.physical,least(ph.expires_at,$11::bigint) AS until
       FROM fenced f JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(f.partition_no,f.registration)
       JOIN search.public_filter_pit p ON (p.partition_no,p.observation,p.id)=(f.partition_no,f.observation,$13)
         AND p.locator=$14
       JOIN search.public_filter_physical_pit ph ON ph.id=p.physical
       WHERE $10::boolean AND f.state='closing' AND r.state='active' AND p.state='owned' AND NOT ph.closing
         AND ph.expires_at>$12::bigint
         AND NOT EXISTS (SELECT FROM search.public_filter_pit_hold h WHERE h.physical_target=r.physical_target)
       FOR KEY SHARE OF ph SKIP LOCKED
     ), held AS (
       INSERT INTO search.public_filter_pit_hold(physical_target,physical)
       SELECT physical_target,physical FROM candidate ON CONFLICT DO NOTHING RETURNING physical_target,physical
     ), delay AS MATERIALIZED (
       SELECT c.until,h.physical FROM candidate c JOIN held h USING(physical_target,physical)
     ), scheduled AS (
       INSERT INTO search.public_preparation AS stored
       (partition_no,prefix,id,kind,locator,due_at,lease_until,expires_at)
     SELECT 0,$1,$2,'close',$3::jsonb || CASE WHEN d.physical IS NULL THEN '{}'::jsonb
         ELSE jsonb_build_object('heldPhysical',d.physical) END,
         coalesce(d.until,$4),coalesce(d.until,$4),$5 FROM fenced LEFT JOIN delay d ON true
     ON CONFLICT (partition_no,prefix,kind,(locator ->> 'key'))
       DO UPDATE SET locator=stored.locator || EXCLUDED.locator
     RETURNING id
     ) SELECT id,EXISTS (SELECT FROM held) AS deferred FROM scheduled`;
  const values = [
    closePrefix(prefix),
    id,
    JSON.stringify(locator),
    lease,
    Number.MAX_SAFE_INTEGER,
    Number(observation.split(':', 1)[0]),
    observation,
    encoded,
    release?.token ?? null,
    retainReader,
    now + Math.min(PUBLIC_PREPARATION_BUDGET_MS, pitSharingWindowMs),
    now,
    queried.snapshot.kind === 'pit' ? publicFilterDigest(queried.snapshot.pit) : null,
    queried.snapshot.kind === 'pit' ? queried.snapshot.pit : null,
  ];
  const result = submit
    ? await submit(statement, values)
    : await withBoundedReadConnection(
        pool,
        deadline,
        (client) => client.query<{ id: string; deferred: boolean }>(statement, values),
        lifetimeOptions,
      );
  if (!result.rowCount) return { status: 'changed' } as const;
  if (result.rows[0]!.id !== id || result.rows[0]!.deferred) return { status: 'retained' } as const;
  return { status: 'claimed' as const, ...publicCloseLease(pool, prefix, id, '1', lease, locator) };
}

/** Only a close-aware discovery turn can recover this lease. No shared workflow is enqueued. */
export async function claimDuePublicClose(pool: Pool, prefix: string, deadline: number) {
  const result = await withBoundedReadConnection(
    pool,
    deadline,
    (client) =>
      client.query<{ id: string; revision: string; locator: CloseLocator }>(
        `UPDATE search.public_preparation SET revision=revision+1, lease_until=$3, due_at=$3
       WHERE partition_no=0 AND id=(
         SELECT id FROM search.public_preparation
         WHERE partition_no=0 AND prefix=$1 AND kind='close' AND due_at<=$2 AND lease_until<=$2
         ORDER BY due_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
       ) RETURNING id,revision::text,locator`,
        [closePrefix(prefix), Date.now(), deadline],
      ),
    lifetimeOptions,
  );
  const row = result.rows[0];
  return row && { locator: row.locator, ...publicCloseLease(pool, prefix, row.id, row.revision, deadline, row.locator) };
}

export async function readPublicClose(pool: Pool, locator: CloseLocator, deadline: number) {
  const { observation } = locator;
  const result = await withBoundedReadConnection(
    pool,
    deadline,
    (client) =>
      client.query<{ queried: string }>(
        `SELECT queried FROM search.public_filter_observation WHERE (partition_no,observation)=($1,$2)`,
        [Number(observation.split(':', 1)[0]), observation],
      ),
    lifetimeOptions,
  );
  // Native erasure removes the observation only after draining its references and physical copies.
  // A renewed PIT belongs to the successor tuple. The old native close cannot claim it.
  const encoded = result.rows[0]?.queried;
  return encoded && createHash('sha256').update(encoded).digest('hex') === locator.key
    ? decode<PublicFilterQueriedObservation>(encoded)
    : null;
}

/** An unopened or expired repair may fund its equivalent native donor. Retiring the original requires a
 * certified, current alternate root. Writer receipts and the original immutable observations stay with their owners.
 */
export async function resolveMixedRepairWork(
  pool: Pool,
  job: PublicFilterConsumerJob,
  deadline: number,
): Promise<'original' | 'retired' | PublicFilterConsumerJob> {
  const match = /^0:bootstrap:0%3A([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(job.job);
  if (!match || !job.consumer.readDefinition) return 'original';
  const id = match[1]!;
  const bootstrap = '0:' + id;
  const result = await withBoundedCommandConnection(
    pool,
    deadline,
    (client) =>
      client.query(
        `WITH cut AS MATERIALIZED (
       SELECT b.*,r.id AS registration,r.consumer_work,r.consumer_bootstrap FROM semantic.public_filter_bootstrap b
       JOIN search.public_filter_registration r ON (r.partition_no,r.physical_target)=(0,$3) AND r.state='active'
         AND md5(r.consumer)=md5($4) AND r.consumer=$4
       JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(0,$3) AND t.incarnation=$5
       WHERE (b.partition_no,b.bootstrap)=(0,$1::uuid) AND b.read_definition=$2::uuid AND b.snapshot_kind='pit'
         AND b.consumer=$9 AND b.coverage_publication IS NULL AND b.publication_job IS NULL
         AND b.publication_observation IS NULL AND b.publication_execution IS NULL
         AND b.state IN ('capturing','adopted','aborted')
     ), eligible AS MATERIALIZED (
       SELECT b.* FROM cut b
       CROSS JOIN LATERAL (SELECT CASE WHEN b.state='capturing' AND b.consumer_work LIKE '["object",%'
         THEN semantic.public_filter_native_json(b.consumer_work::jsonb) END AS work) w
       WHERE (b.state='capturing' AND b.queried IS NULL AND b.consumer_bootstrap=$6
         AND w.work->'adopted'='false'::jsonb AND w.work#>>'{bootstrap,id}'=$6 AND w.work#>>'{registration,id}'=b.registration
         AND w.work->'queried'='null'::jsonb AND w.work->'materializing'='null'::jsonb
         AND NOT EXISTS (SELECT FROM search.public_filter_pit_claim p WHERE (p.partition_no,p.bootstrap)=(0,b.bootstrap))
         AND NOT EXISTS (SELECT FROM search.public_filter_observation o WHERE (o.partition_no,o.registration)=(0,b.registration)
           AND o.state='open' AND md5(o.covered)=md5($8) AND o.covered=$8))
         OR (b.state='adopted' AND EXISTS (SELECT FROM search.public_filter_observation o
           WHERE (o.partition_no,o.observation)=(0,b.queried) AND o.registration=b.registration
             AND o.consumer_bootstrap=$6 AND o.expires_at<=$7 AND NOT EXISTS (
               SELECT FROM search.public_filter_reference f WHERE (f.partition_no,f.observation)=(0,b.queried) AND f.expires_at>$7)))
     ), covered AS MATERIALIZED (
       SELECT b.* FROM eligible b CROSS JOIN LATERAL semantic.public_filter_mixed_coverage($3,$5,b.read_definition,NULL,$4) p
       WHERE p.bootstrap<>b.bootstrap AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(p.registration,p.bootstrap,NULL,1))
         AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending k WHERE k.live AND k.input_key=ANY(p.coverage_keys))
         AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_head h WHERE h.population_fenced)
     ), disposable AS MATERIALIZED (
       SELECT b.bootstrap,r.id FROM covered b JOIN search.public_filter_registration r
         ON (r.partition_no,r.id)=(0,b.registration) AND r.consumer_work=b.consumer_work AND r.consumer_bootstrap=$6
       WHERE b.state='capturing' AND r.state='active'
       FOR UPDATE OF r
     ), closed AS (
       UPDATE semantic.public_filter_bootstrap b SET state='aborted',request_key='covered-mixed-enrollment:'||b.bootstrap::text
       FROM disposable d WHERE (b.partition_no,b.bootstrap)=(0,d.bootstrap) AND b.state='capturing'
         AND b.queried IS NULL AND b.coverage_publication IS NULL AND b.publication_job IS NULL RETURNING d.id
     ), released AS (
       UPDATE search.public_filter_registration r SET consumer_work=NULL,consumer_bootstrap=NULL FROM closed
       WHERE (r.partition_no,r.id)=(0,closed.id) AND r.consumer_bootstrap=$6 RETURNING r.id
     )
     SELECT true AS retired FROM released UNION ALL SELECT true FROM covered WHERE state='adopted'
     UNION ALL SELECT true FROM cut WHERE state='aborted' AND queried IS NULL AND consumer_bootstrap IS DISTINCT FROM $6
       AND request_key='covered-mixed-enrollment:'||bootstrap::text
     UNION ALL SELECT false FROM eligible WHERE NOT EXISTS (SELECT FROM covered)`,
        [
          id,
          job.consumer.readDefinition,
          job.consumer.physicalTarget,
          encode(job.consumer),
          job.consumer.incarnation,
          bootstrap,
          Date.now(),
          encode({ observation: bootstrap }),
          JSON.stringify(tree(job.consumer, 'value')),
        ],
      ),
    lifetimeOptions,
  );
  const row = result.rows[0];
  if (!row) return 'original';
  if (row.retired) return 'retired';
  // Resolve the donor after the first statement so its retained work is read from a current snapshot.
  const elected = await withBoundedReadConnection(
    pool,
    deadline,
    (client) =>
      client.query<{ bootstrap: string; consumer: string }>(readMixedEnrollment, [
        job.consumer.readDefinition,
        encode(job.consumer),
        job.consumer.physicalTarget,
        job.consumer.incarnation,
      ]),
    lifetimeOptions,
  );
  const donor = elected.rows[0];
  if (!donor || donor.bootstrap === id) return 'original';
  return {
    consumer: decode<PublicFilterConsumerJob['consumer']>(donor.consumer),
    job: '0:bootstrap:' + encodeURIComponent('0:' + donor.bootstrap),
  };
}

/** Resolve the original expired observation. An empty result retires only its operational retry. */
export async function readExpiredServingRepair(pool: Pool, job: PublicFilterConsumerJob, deadline: number) {
  const match = /^(0|[1-9][0-9]{0,3}):(bootstrap:)?(.+)$/.exec(job.job);
  if (!match) return;
  const bootstrap = match[2] ? decodeURIComponent(match[3]!) : undefined;
  if (match[1] === '0' && bootstrap && /^0:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(bootstrap)) {
    const retired = await withBoundedReadConnection(
      pool,
      deadline,
      (client) =>
        client.query(
          `SELECT FROM semantic.public_filter_bootstrap b
       WHERE (b.partition_no,b.bootstrap)=(0,$1) AND semantic.public_filter_native_json(b.consumer::jsonb)=$2::jsonb
         AND b.snapshot_kind='prepared'
         AND b.state='aborted' AND b.queried IS NULL AND b.publication_job IS NULL
         AND b.publication_observation IS NULL AND b.publication_execution IS NULL
         AND NOT EXISTS (SELECT FROM search.public_filter_registration r
           WHERE r.partition_no=b.partition_no AND r.consumer_bootstrap=$3)
         AND (b.coverage_publication IS NULL OR (
           -- A child can borrow a published coverage cut, abort before opening an observation,
           -- and retain that parent pointer. Only the child's delivery is exhausted.
           EXISTS (SELECT FROM search.generation_publication parent
             WHERE (parent.partition_no,parent.job)=(b.partition_no,b.coverage_publication)
               AND parent.physical_target=$4 AND parent.native_incarnation=$5 AND parent.phase='active'
               AND parent.bootstrap IS NOT NULL AND parent.bootstrap<>$3)
           AND NOT EXISTS (SELECT FROM search.generation_publication own
             WHERE (own.partition_no,own.bootstrap)=(b.partition_no,$3))
           AND NOT EXISTS (SELECT FROM search.public_filter_observation o
             WHERE (o.partition_no,o.consumer_bootstrap)=(b.partition_no,$3))))`,
          [bootstrap.slice(2), job.consumer, bootstrap, job.consumer.physicalTarget, job.consumer.incarnation],
        ),
      lifetimeOptions,
    );
    if (retired.rowCount === 1) return [];
  }
  const row = (
    await withBoundedReadConnection(
      pool,
      deadline,
      (client) =>
        client.query<{
          queried: string;
          consumer_work: string;
          bootstrap: string;
          covered: string;
          kind: 'prepared' | 'pit';
          registration: string;
          observation: string;
        }>(
          `SELECT o.queried,o.consumer_work,o.consumer_bootstrap AS bootstrap,o.covered,b.snapshot_kind AS kind,
              o.registration,o.observation FROM search.public_filter_observation o
     JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.queried)=(o.partition_no,o.observation)
       AND b.bootstrap=split_part(o.consumer_bootstrap,':',2)::uuid
     WHERE o.partition_no=$1 AND o.${bootstrap === undefined ? 'observation' : 'consumer_bootstrap'}=$2
       AND o.expires_at<=$3 AND o.consumer_work IS NOT NULL
       AND b.publication_job IS NULL AND b.coverage_publication IS NULL
       AND b.state IN ('adopted','aborting','aborted')
       AND ((b.snapshot_kind='prepared' AND o.prepared_build=o.consumer_bootstrap AND EXISTS (
         SELECT FROM search.public_filter_prepared p WHERE (p.partition_no,p.registration,p.build,p.generation)=
           (o.partition_no,o.registration,o.prepared_build,o.prepared_generation) AND p.population_job IS NULL))
         OR (b.snapshot_kind='pit' AND o.state='closed' AND o.prepared_build IS NULL
           AND semantic.public_filter_native_json(b.consumer::jsonb)=$4::jsonb
           AND EXISTS (SELECT FROM search.public_filter_registration r
             WHERE (r.partition_no,r.id,r.consumer)=(o.partition_no,o.registration,$5)
               AND r.consumer_bootstrap IS DISTINCT FROM o.consumer_bootstrap)
           AND NOT EXISTS (SELECT FROM search.public_filter_pit_claim claim
             WHERE (claim.partition_no,claim.bootstrap)=(b.partition_no,b.bootstrap))
           AND NOT EXISTS (SELECT FROM search.public_filter_reference f
             WHERE (f.partition_no,f.observation)=(o.partition_no,o.observation))
           AND NOT EXISTS (SELECT FROM search.public_filter_pit c
             WHERE (c.partition_no,c.observation)=(o.partition_no,o.observation) AND c.state='owned')
           AND NOT EXISTS (SELECT FROM search.generation_publication j
             WHERE (j.partition_no,j.physical_target)=(o.partition_no,$6)
               AND (j.bootstrap=o.consumer_bootstrap OR j.observation=o.observation))))`,
          [
            Number(match[1]),
            bootstrap ?? job.job,
            Date.now(),
            job.consumer,
            encode(job.consumer),
            job.consumer.physicalTarget,
          ],
        ),
      lifetimeOptions,
    )
  ).rows[0];
  if (!row) return;
  const queried = decode<PublicFilterQueriedObservation>(row.queried);
  const work = decode<{
    registration: { id: string };
    bootstrap: { id: string };
    adopted: boolean;
    queried: PublicFilterQueriedObservation;
    materializing: PublicFilterQueriedObservation | null;
    dispatch?: unknown;
    repair?: unknown;
    repairPage?: unknown;
    records?: unknown[];
  }>(row.consumer_work);
  if (
    !work.adopted ||
    work.bootstrap.id !== row.bootstrap ||
    encode(queried) !== encode(work.queried) ||
    encode(queried.consumer) !== encode(job.consumer)
  )
    return;
  // A closed PIT cannot be reacquired. Its source, baseline and execution remain with their owners.
  if (row.kind === 'pit') {
    if (
      queried.snapshot.kind === 'pit' &&
      queried.snapshot.observation === row.observation &&
      row.covered === encode({ observation: row.bootstrap }) &&
      work.registration.id === row.registration &&
      work.materializing === null &&
      work.dispatch == null &&
      work.repair == null &&
      work.repairPage == null &&
      !work.records?.length
    )
      return [];
    return;
  }
  if (queried.snapshot.kind !== 'prepared' || queried.snapshot.build !== row.bootstrap) return;
  const input = work.materializing;
  if (input && (input.snapshot.kind !== 'pit' || encode(input.consumer) !== encode(job.consumer))) return;
  return input ? [input, queried] : [queried];
}

/** One scalar operational frontier. It never stores public rows, permissions, cuts or coverage. */
export function createPublicPreparationStore(pool: Pool, work: WorkClient, prefix: string) {
  // The sweep position is a scheduling hint. The native lease, revision and workflow remain authoritative.
  let sweep: Readonly<{ through: number; due: string; id: string }> | undefined;
  const schedule = (locator: PreparationLocator) =>
    locator.kind === 'repair' && locator.job.consumer.physicalTarget.startsWith(`${prefix}discovery-g`)
      ? 'discovery'
      : locator.kind;
  const intent = (id: string, revision: string, kind: ReturnType<typeof schedule>, notBefore = 0) => ({
    queue: 'workflows' as const,
    workflowName: PUBLIC_PREPARATION_WORKFLOW,
    // A queued maintenance delivery from an older worker retains its DBOS identity.
    // Both deliveries must still claim the same revision before they can run.
    workflowId: `${PUBLIC_PREPARATION_WORKFLOW}:${id}:${revision}:${kind}`,
    input: { accounts: [], id, prefix, revision, notBefore },
  });
  async function transaction<T>(deadline: number, run: (client: PoolClient) => Promise<T>) {
    let closed = true;
    return withBoundedReadLifetime(
      (bounded) =>
        withConnection(pool, async (raw) => {
          try {
            return await bounded(raw);
          } finally {
            // The callback can outlive its deadline while enqueueing an intent. An
            // unfinished write transaction must never return to the reusable pool.
            if (!closed) discardConnection(raw, new Error('Public preparation transaction did not finish'));
          }
        }),
      discardConnection,
      deadline,
      async (client) => {
        closed = false;
        await client.query('BEGIN');
        try {
          const value = await run(client);
          await client.query('COMMIT');
          closed = true;
          return value;
        } catch (error) {
          try {
            await client.query('ROLLBACK');
            closed = true;
          } catch {
            // Keep the original failure; checkout cleanup retires the client.
          }
          throw error;
        }
      },
      lifetimeOptions,
    );
  }
  return {
    async retain(
      locator: PreparationLocator,
      expiresAt: number,
      deadline = deadlineFor(PUBLIC_PREPARATION_BUDGET_MS),
    ): Promise<string> {
      const kind = schedule(locator);
      // Consumer JSON key order changes on a database round trip. The native
      // bootstrap or observation locator is stable across the read and worker.
      if (locator.kind === 'repair' && kind === 'discovery')
        locator = { ...locator, key: JSON.stringify([locator.job.consumer.physicalTarget, locator.job.job]) };
      if (locator.kind === 'repair') {
        // Repeated pending pages can observe the same committed delivery. The write path owns
        // new, delayed, claimed and recovering revisions, including any missing SDK input.
        const delivery = intent('%s', '%s', kind);
        const retained = await withBoundedReadConnection(
          pool,
          deadline,
          (client) =>
            client.query<{ id: string }>(
              `SELECT p.id FROM search.public_preparation p
               JOIN ${DBOS_SCHEMA}.workflow_status w ON w.workflow_uuid=format($5,p.id,p.revision)
               JOIN ${DBOS_SCHEMA}.workflow_input i USING(workflow_uuid)
               WHERE (p.partition_no,p.prefix,p.kind,p.locator->>'key')=(0,$1,'repair',$2)
                 AND (p.locator - 'retry')=$3::jsonb AND p.lease_until=0 AND p.due_at<=$4 AND p.expires_at>$4
                 AND w.name=$6 AND w.application_name=$7 AND w.queue_name=$8 AND w.status IN ('ENQUEUED','PENDING')
                 AND i.inputs::jsonb #>> '{json,0,id}'=p.id::text
                 AND i.inputs::jsonb #>> '{json,0,prefix}'=p.prefix
                 AND i.inputs::jsonb #>> '{json,0,revision}'=p.revision::text`,
              [
                prefix,
                locator.key,
                JSON.stringify(locator),
                Date.now(),
                delivery.workflowId,
                delivery.workflowName,
                WORK_APPLICATION,
                delivery.queue,
              ],
            ),
          lifetimeOptions,
        );
        if (retained.rows[0]) return retained.rows[0].id;
      }
      return transaction(deadline, async (client) => {
        const result = await client.query<{ id: string; revision: string; lease_until: string }>(
          `
          INSERT INTO search.public_preparation AS stored
            (partition_no, prefix, id, kind, locator, due_at, expires_at)
          VALUES (0, $1, $2, $3, $4, $5, $6)
          ON CONFLICT (partition_no, prefix, kind, (locator ->> 'key')) DO UPDATE
            SET locator = CASE
                  WHEN stored.kind = 'population'
                    AND EXCLUDED.kind = 'population'
                    AND stored.locator ->> 'publication' IS NULL
                    AND (stored.locator ->> 'meaning') IS DISTINCT FROM (EXCLUDED.locator ->> 'meaning')
                  THEN EXCLUDED.locator
                  ELSE stored.locator
                END,
                revision = stored.revision + CASE
                  WHEN stored.kind = 'population'
                    AND EXCLUDED.kind = 'population'
                    AND stored.locator ->> 'publication' IS NULL
                    AND (stored.locator ->> 'meaning') IS DISTINCT FROM (EXCLUDED.locator ->> 'meaning')
                  THEN 1 ELSE 0
                END,
                lease_until = CASE
                  WHEN stored.kind = 'population'
                    AND EXCLUDED.kind = 'population'
                    AND stored.locator ->> 'publication' IS NULL
                    AND (stored.locator ->> 'meaning') IS DISTINCT FROM (EXCLUDED.locator ->> 'meaning')
                  THEN 0
                  ELSE stored.lease_until
                END,
                due_at = CASE
                  WHEN stored.kind = 'population'
                    AND EXCLUDED.kind = 'population'
                    AND stored.locator ->> 'publication' IS NULL
                    AND (stored.locator ->> 'meaning') IS DISTINCT FROM (EXCLUDED.locator ->> 'meaning')
                  THEN EXCLUDED.due_at
                  ELSE LEAST(stored.due_at, EXCLUDED.due_at)
                END
          RETURNING id, revision::text, lease_until::text`,
          [prefix, randomUUID(), locator.kind, JSON.stringify(locator), Date.now(), expiresAt],
        );
        const row = result.rows[0]!;
        // Claim already advanced the revision. Enqueuing that revision while a
        // delivery holds the lease creates a stale workflow when the holder saves.
        if (row.lease_until === '0') await enqueueWorkIntent(work, client, intent(row.id, row.revision, kind));
        return row.id;
      });
    },
    async claim(id: string, revision: string, deadline: number): Promise<PreparationRecord | null> {
      const result = await withBoundedReadConnection(
        pool,
        deadline,
        (client) =>
          client.query<PreparationRecord>(
            `
        UPDATE search.public_preparation SET lease_until = $5, revision = revision + 1
        WHERE partition_no = 0 AND prefix = $1 AND id = $2 AND revision = $3
          AND lease_until <= $4 AND due_at <= $4
        RETURNING id, revision::text, locator, expires_at::text`,
            [prefix, id, revision, Date.now(), deadline],
          ),
        lifetimeOptions,
      );
      return result.rows[0] ?? null;
    },
    async advance(
      record: PreparationRecord,
      locator: PreparationLocator | null,
      delayMs = 0,
      deadline = deadlineFor(PUBLIC_PREPARATION_BUDGET_MS),
      readySuccessor = false,
    ): Promise<string | null> {
      return transaction(deadline, async (client) => {
        if (locator === null) {
          await client.query(
            `DELETE FROM search.public_preparation WHERE partition_no = 0 AND prefix = $1 AND id = $2 AND revision = $3`,
            [prefix, record.id, record.revision],
          );
          return null;
        }
        const result = await client.query<{ revision: string }>(
          `
          UPDATE search.public_preparation SET locator = $4, revision = revision + 1, lease_until = 0, due_at = $5
          WHERE partition_no = 0 AND prefix = $1 AND id = $2 AND revision = $3
          RETURNING revision::text`,
          [prefix, record.id, record.revision, JSON.stringify(locator), Date.now() + delayMs],
        );
        const next = result.rows[0];
        if (next && (!readySuccessor || delayMs !== 0))
          await enqueueWorkIntent(
            work,
            client,
            intent(record.id, next.revision, schedule(locator), delayMs > 0 ? Date.now() + delayMs : 0),
          );
        // If the caller or a competing delivery cannot claim this ready
        // successor, due() can still discover the committed revision.
        return next?.revision ?? null;
      });
    },
    async due(deadline = deadlineFor(PUBLIC_PREPARATION_BUDGET_MS)): Promise<void> {
      const previous = sweep;
      const now = Date.now();
      const through = previous?.through ?? now;
      const next = await transaction(deadline, async (client) => {
        const rows = await client.query<{
          id: string;
          due: string;
          revision: string;
          kind: ReturnType<typeof schedule>;
        }>(
          `WITH candidates AS MATERIALIZED (
             SELECT partition_no,id,due_at,revision,lease_until,CASE WHEN kind='repair' AND
               starts_with(locator #>> '{job,consumer,physicalTarget}', $1 || 'discovery-g')
               THEN 'discovery' ELSE kind END AS kind
             FROM search.public_preparation
             WHERE partition_no=0 AND prefix=$1 AND due_at<=$2 AND lease_until<=$3
               ${previous ? 'AND (due_at,id)>($4::bigint,$5::uuid)' : ''}
             ORDER BY due_at,id LIMIT 16 FOR UPDATE SKIP LOCKED
           ), expired AS (
             UPDATE search.public_preparation p SET revision=p.revision+1,lease_until=0
             FROM candidates c WHERE (p.partition_no,p.id)=(c.partition_no,c.id) AND c.lease_until>0
             RETURNING p.id,p.revision
           ) SELECT c.id,c.due_at::text AS due,COALESCE(e.revision,c.revision)::text AS revision,c.kind
             FROM candidates c LEFT JOIN expired e USING(id) ORDER BY c.due_at,c.id`,
          previous ? [prefix, through, now, previous.due, previous.id] : [prefix, through, now],
        );
        if (!rows.rows.length) return;
        const deliveries = rows.rows.map((row) => ({ row, delivery: intent(row.id, row.revision, row.kind) }));
        const existing = await client.query<{ workflow_uuid: string; terminal: boolean; superseded: boolean }>(
          `WITH latest AS (
             (SELECT version_name,version_timestamp FROM ${DBOS_SCHEMA}.application_versions
              WHERE application_name=$3 ORDER BY application_name,version_timestamp DESC LIMIT 1)
             UNION ALL
             (SELECT version_name,version_timestamp FROM ${DBOS_SCHEMA}.application_versions
              WHERE application_name IS NULL ORDER BY application_name,version_timestamp DESC LIMIT 1)
             ORDER BY version_timestamp DESC LIMIT 1
           )
           SELECT workflow_uuid, status = ANY($4::text[]) AS terminal,
             status IN ('PENDING','ENQUEUED')
               AND EXISTS (SELECT 1 FROM latest WHERE latest.version_name <> application_version) AS superseded
           FROM ${DBOS_SCHEMA}.workflow_status
           WHERE workflow_uuid = ANY($1::text[]) AND name = $2 AND application_name = $3
           ORDER BY workflow_uuid FOR SHARE`,
          [
            deliveries.map(({ delivery }) => delivery.workflowId),
            PUBLIC_PREPARATION_WORKFLOW,
            WORK_APPLICATION,
            TERMINAL_WORKFLOW_STATUSES,
          ],
        );
        const workflowById = new Map(existing.rows.map((workflow) => [workflow.workflow_uuid, workflow]));
        for (const { row, delivery } of deliveries) {
          const workflow = workflowById.get(delivery.workflowId);
          if (!workflow) {
            await enqueueWorkIntent(work, client, delivery);
          } else if (workflow.terminal || (workflow.superseded && Number(row.due) <= now - PUBLIC_PREPARATION_BUDGET_MS)) {
            // A stopped predecessor can retain a PENDING delivery without a native lease.
            // A late original can no longer claim once this replacement revision commits.
            const next = await client.query<{ revision: string }>(
              `UPDATE search.public_preparation SET revision = revision + 1
               WHERE partition_no = 0 AND prefix = $1 AND id = $2 AND revision = $3
               RETURNING revision::text`,
              [prefix, row.id, row.revision],
            );
            await enqueueWorkIntent(work, client, intent(row.id, next.rows[0]!.revision, row.kind));
          }
        }
        // A fixed due time keeps new arrivals from extending the sweep indefinitely.
        // Commit the sealed page before advancing; another discoverer can safely replay it.
        const tail = rows.rows.at(-1)!;
        return rows.rows.length === 16 ? { through, due: tail.due, id: tail.id } : undefined;
      });
      if (sweep === previous) sweep = next;
    },
  };
}
