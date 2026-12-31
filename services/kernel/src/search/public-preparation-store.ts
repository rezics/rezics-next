import type { Pool, PoolClient } from 'pg';
import type { AssetFacetProperty } from './asset-facet.ts';
import reserveAssetValues from './public-preparation-asset-facet.sql';
import { bookFacetOperand, bookFacetProperty, type BookFacetProperty } from './facet-discovery-native.ts';
import type { StockBookRankExpiry } from './stock-book-rank-window.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { createHash, randomUUID } from 'node:crypto';
import { withBoundedReadConnection } from '../database/pool.ts';
import { deadlineFor } from '../request/deadline.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { jsonObjectParameter } from '../database/json.ts';
import reserveFacet from './public-preparation-facet.sql';
import retainedRepair from './public-preparation-retained.sql';
import retain from './public-preparation-retain.sql';
import due from './public-preparation-due.sql';
import claim from './public-preparation-claim.sql';
import advance from './public-preparation-advance.sql';
import complete from './public-preparation-complete.sql';
import { SearchUnavailableError } from './opensearch.ts';
import { decode, encode, tree } from './public-filter-codec.ts';
import type {
  BookViewSettlement,
  PublicCanonicalCaptureInput,
  PublicFilterQueriedObservation,
  PublicFilterConsumerJob,
} from './public-filter-consumer-contract.ts';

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
  | (Retry & {
      kind: 'repair';
      key: string;
      job: PublicFilterConsumerJob;
      /** Same native job after enrollment. No page, predicate or disclosure authority is stored. */
      bookFacet?: BookFacetProperty;
      assetFacet?: AssetFacetProperty;
      bookView?: { target: DiscoveryTarget; settlement?: BookViewSettlement; retryUntil: number };
    });

export type BookRankWindowExpiry = Readonly<{
  registration: string;
  incarnation: string;
  build: string;
  generation: string;
  expiresAt: number;
}>;
type CloseLocator = {
  kind: 'close';
  key: string;
  observation: string;
  book?: true;
  bookWindow?: BookRankWindowExpiry;
  stockWindow?: StockBookRankExpiry;
};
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

// ':' cannot occur in a configured Search prefix. Close recovery and public
// preparation must never claim one another's work.
const closePrefix = (prefix: string) => `close:${prefix}`;
const repairKey = (job: PublicFilterConsumerJob) => JSON.stringify([job.consumer.physicalTarget, job.job]);

/** Schedule only the existing bootstrap under the reader's deadline.
 * The due sweep owns delivery. This hint cannot issue or renew a grant.
 */
export async function retainAssetFacetValues(
  pool: Pool,
  prefix: string,
  job: PublicFilterConsumerJob,
  assetFacet: AssetFacetProperty,
  queried: PublicFilterQueriedObservation,
  deadline: number,
) {
  const { snapshot } = queried;
  if (snapshot.kind !== 'prepared') return;
  const locator: PreparationLocator = { kind: 'repair', key: repairKey(job), job, assetFacet };
  await withBoundedReadConnection(
    pool,
    deadline,
    (client) =>
      reserveAssetValues.run(client, {
        prefix,
        id: randomUUID(),
        locator: jsonObjectParameter(locator),
        now_ms: String(Date.now()),
        observation: snapshot.observation,
        queried: encode(queried),
        bootstrap: snapshot.build,
        generation: snapshot.generation.toString(),
        consumer: encode(job.consumer),
      }),
    lifetimeOptions,
  );
}

/** Retain the exact bootstrap before the caller can lose its first enrollment reply.
 * The normal producer wakes it immediately. A lost response leaves a due revision for the sweeper. */
export async function retainFacetRepair(
  client: PoolClient,
  prefix: string,
  registration: string,
  bootstrap: string,
  consumer: PublicFilterConsumerJob['consumer'],
  work: string,
) {
  const job = { consumer, job: `0:bootstrap:${encodeURIComponent(bootstrap)}` };
  const locator: PreparationLocator = { kind: 'repair', key: repairKey(job), job };
  const now = Date.now();
  const result = await client.query(
    reserveFacet.sql,
    nativeQueryValues(reserveFacet, {
      registration,
      bootstrap,
      consumer: encode(consumer),
      work,
      target: consumer.physicalTarget,
      incarnation: consumer.incarnation,
      prefix,
      id: randomUUID(),
      locator: jsonObjectParameter(locator),
      due_at: String(now),
      expires_at: String(now + 24 * 60 * 60 * 1000),
    }),
  );
  return result.rowCount === 1;
}

/** Enroll the exact private raw window on the same client that adopted it. */
export async function retainBookRankWindowExpiry(
  client: Pick<PoolClient, 'query'>,
  prefix: string,
  queried: PublicFilterQueriedObservation,
  registration: string,
  expiresAt: number,
): Promise<boolean> {
  const { snapshot, consumer } = queried;
  if (
    snapshot.kind !== 'prepared' ||
    snapshot.observation !== `0:${snapshot.build}` ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(snapshot.build) ||
    !/^[0-9a-f]{64}$/.test(registration) ||
    !consumer.physicalTarget.startsWith(prefix) ||
    !/^discovery-g[1-9][0-9]*$/.test(consumer.physicalTarget.slice(prefix.length)) ||
    !Number.isSafeInteger(expiresAt)
  )
    return false;
  const encoded = encode(queried);
  const { observation, build, generation } = snapshot;
  const locator: CloseLocator = {
    kind: 'close',
    key: createHash('sha256').update(encoded).digest('hex'),
    observation,
    bookWindow: {
      registration,
      incarnation: consumer.incarnation,
      build,
      generation: generation.toString(),
      expiresAt,
    },
  };
  const result = await client.query(
    `INSERT INTO search.public_preparation AS stored
       (partition_no,prefix,id,kind,locator,due_at,expires_at)
     SELECT 0,$1,$2,'close',$3,o.expires_at,$4 FROM search.public_filter_observation o
     JOIN search.public_filter_prepared p ON (p.partition_no,p.registration,p.build,p.generation)=
       (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
     JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
     JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
     WHERE (o.partition_no,o.observation,o.queried,o.registration,o.expires_at)=(0,$5,$6,$7,$8)
       AND (p.build,p.generation,r.physical_target,t.incarnation)=($9,$10,$11,$12)
       AND o.state='open' AND o.consumer_bootstrap IS NULL
       AND o.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)
       AND p.state='active' AND p.segment_state='complete' AND p.raw_exhausted AND p.population_job IS NULL
     ON CONFLICT (partition_no,prefix,kind,(locator ->> 'key')) DO UPDATE SET id=stored.id
       WHERE stored.locator=EXCLUDED.locator
     RETURNING id`,
    [
      closePrefix(prefix),
      randomUUID(),
      JSON.stringify(locator),
      Number.MAX_SAFE_INTEGER,
      observation,
      encoded,
      registration,
      expiresAt,
      build,
      generation.toString(),
      consumer.physicalTarget,
      consumer.incarnation,
    ],
  );
  return result.rowCount === 1;
}

function publicCloseLease(pool: Pool, prefix: string, id: string, revision: string, deadline: number) {
  return {
    deadline,
    async deferUntil(due: number) {
      await withBoundedReadConnection(
        pool,
        deadline,
        (client) =>
          client.query(
            `UPDATE search.public_preparation SET due_at=$4,lease_until=0
           WHERE partition_no=0 AND prefix=$1 AND id=$2 AND revision=$3`,
            [closePrefix(prefix), id, revision, due],
          ),
        lifetimeOptions,
      );
    },
    async complete() {
      await withBoundedReadConnection(
        pool,
        deadline,
        (client) =>
          client.query(
            `DELETE FROM search.public_preparation WHERE partition_no=0 AND prefix=$1 AND id=$2 AND revision=$3`,
            [closePrefix(prefix), id, revision],
          ),
        lifetimeOptions,
      );
    },
  };
}

/** The serving factory holds the first lease. Its death leaves a due preparation revision. */
export async function retainPublicClose(
  pool: Pool,
  prefix: string,
  queried: PublicFilterQueriedObservation,
  deadline: number,
  fencedBookClient?: Pick<PoolClient, 'query'>,
) {
  const { observation } = queried.snapshot;
  if (
    fencedBookClient &&
    (queried.snapshot.kind !== 'pit' ||
      !/^0:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(observation) ||
      !queried.consumer.physicalTarget.startsWith(prefix) ||
      !/^discovery-g[1-9][0-9]*$/.test(queried.consumer.physicalTarget.slice(prefix.length)))
  )
    return { status: 'changed' } as const;
  const encoded = encode(queried);
  const locator: CloseLocator = {
    kind: 'close',
    observation,
    key: createHash('sha256').update(encoded).digest('hex'),
    ...(fencedBookClient && { book: true as const }),
  };
  const id = randomUUID();
  const lease = Math.max(fencedBookClient ? deadline : 0, Date.now() + PUBLIC_PREPARATION_BUDGET_MS);
  const retain = (client: Pick<PoolClient, 'query'>) =>
    client.query<{ id: string }>(
      `INSERT INTO search.public_preparation AS stored
       (partition_no,prefix,id,kind,locator,due_at,lease_until,expires_at)
     SELECT 0,$1,$2,'close',$3,$4,$4,$5 FROM search.public_filter_observation o
     WHERE (o.partition_no,o.observation,o.queried)=($6,$7,$8)${
       fencedBookClient
         ? ` AND o.state='closing' AND o.consumer_bootstrap=o.observation AND o.consumer_work IS NOT NULL
       AND EXISTS (
         SELECT FROM semantic.public_filter_bootstrap b JOIN core.partition p USING(partition_no)
         WHERE (b.partition_no,b.bootstrap)=(o.partition_no,substring($7::text from 3)::uuid)
           AND b.queried=o.observation AND b.consumer=$9 AND b.read_definition::text=$10
           AND b.owner_epoch=p.epoch AND p.write_state='active' AND p.moved_to IS NULL
           AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL AND b.publication_job IS NULL
           AND b.state='adopted' AND NOT EXISTS (
             SELECT FROM search.public_filter_pit_claim c WHERE (c.partition_no,c.bootstrap)=(b.partition_no,b.bootstrap))
       )`
         : ''
     }
     ON CONFLICT (partition_no,prefix,kind,(locator ->> 'key')) DO UPDATE SET id=stored.id
       WHERE stored.locator=EXCLUDED.locator
     RETURNING id`,
      [
        closePrefix(prefix),
        id,
        JSON.stringify(locator),
        lease,
        Number.MAX_SAFE_INTEGER,
        Number(observation.split(':', 1)[0]),
        observation,
        encoded,
        ...(fencedBookClient ? [JSON.stringify(tree(queried.consumer, 'value')), queried.consumer.readDefinition] : []),
      ],
    );
  const result = fencedBookClient
    ? await retain(fencedBookClient)
    : await withBoundedReadConnection(pool, deadline, retain, lifetimeOptions);
  if (!result.rowCount) return { status: 'changed' } as const;
  if (result.rows[0]!.id !== id) return { status: 'retained' } as const;
  return { status: 'claimed' as const, ...publicCloseLease(pool, prefix, id, '1', lease) };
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
  return row && { locator: row.locator, ...publicCloseLease(pool, prefix, row.id, row.revision, deadline) };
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

/** Retire only the empty header of the due, independently owned Book window. */
export async function retireScrubbedBookRankWindow(
  pool: Pool,
  locator: BookRankWindowExpiry,
  deadline: number,
): Promise<boolean> {
  const result = await withBoundedReadConnection(
    pool,
    deadline,
    (client) =>
      client.query<{ retired: boolean }>(
        `WITH removed AS (
           DELETE FROM search.public_filter_prepared p
           WHERE (p.partition_no,p.registration,p.build,p.generation)=(0,$1,$2,$3)
             AND p.state='erasing' AND p.segment_state='erasing' AND p.rows=$4
             AND p.population_job IS NULL AND p.raw_count=0 AND p.output_count=0
             AND NOT p.raw_exhausted AND p.source_cursor IS NULL
             AND NOT EXISTS (SELECT FROM search.public_filter_observation o
               WHERE (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)=
                 (p.partition_no,p.registration,p.build,p.generation))
             AND NOT EXISTS (SELECT FROM search.public_filter_preparation_segment s
               WHERE (s.partition_no,s.registration,s.build,s.generation)=
                 (p.partition_no,p.registration,p.build,p.generation))
           RETURNING 1
         ) SELECT EXISTS(SELECT FROM removed) OR NOT EXISTS(
           SELECT FROM search.public_filter_prepared WHERE (partition_no,registration,build,generation)=(0,$1,$2,$3)
         ) AS retired`,
        [locator.registration, locator.build, locator.generation, encode([])],
      ),
    lifetimeOptions,
  );
  return result.rows[0]?.retired === true;
}

/** Resolve exact expiry or confirmed closure. An empty set retires only the wake-up. */
export async function readExpiredPreparedRepair(
  pool: Pool,
  job: PublicFilterConsumerJob,
  deadline: number,
  valueFacet?: BookFacetProperty | AssetFacetProperty,
) {
  const match = /^(0|[1-9][0-9]{0,3}):(bootstrap:)?(.+)$/.exec(job.job);
  if (!match) return;
  const bootstrap = match[2] ? decodeURIComponent(match[3]!) : undefined;
  const subjectBootstrap =
    match[1] === '0' && !!bootstrap && /^0:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(bootstrap);
  if (subjectBootstrap) {
    const retired = await withBoundedReadConnection(
      pool,
      deadline,
      (client) =>
        client.query(
          `SELECT FROM semantic.public_filter_bootstrap b
       WHERE (b.partition_no,b.bootstrap)=(0,$1) AND semantic.public_filter_native_json(b.consumer::jsonb)=$2::jsonb
         AND b.snapshot_kind='prepared'
         AND b.state='aborted' AND b.queried IS NULL AND b.publication_job IS NULL AND b.coverage_publication IS NULL
         AND b.publication_observation IS NULL AND b.publication_execution IS NULL
         AND NOT EXISTS (SELECT FROM search.public_filter_registration r
           WHERE r.partition_no=b.partition_no AND r.consumer_bootstrap=$3)`,
          [bootstrap.slice(2), job.consumer, bootstrap],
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
          before_expiry: boolean;
          observation: string;
          registration: string;
          generation: string;
          closed_capture: string | null;
        }>(
          `SELECT o.queried,o.consumer_work,o.consumer_bootstrap AS bootstrap,o.expires_at>$3 AS before_expiry,
       o.observation,o.registration,o.prepared_generation::text AS generation,
       CASE WHEN o.expires_at>$3 THEN (
         SELECT d.capture FROM semantic.public_filter_read_definition d
         WHERE (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
           AND d.read_definition::text=($5::jsonb->>'readDefinition') AND d.release_digest=($5::jsonb->>'meaningDigest')
       ) END AS closed_capture
     FROM search.public_filter_observation o
     JOIN search.public_filter_prepared p ON (p.partition_no,p.registration,p.build,p.generation)=
       (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
     JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.queried)=(o.partition_no,o.observation)
       AND b.bootstrap=split_part(o.consumer_bootstrap,':',2)::uuid
     WHERE o.partition_no=$1 AND o.${bootstrap === undefined ? 'observation' : 'consumer_bootstrap'}=$2
       AND (o.expires_at<=$3 OR ($4::boolean AND o.state='closed' AND p.segment_state='facet'
         AND b.state IN ('aborting','aborted') AND semantic.public_filter_native_json(b.consumer::jsonb)=$5::jsonb))
       AND o.prepared_build=o.consumer_bootstrap AND o.consumer_work IS NOT NULL
       AND p.population_job IS NULL AND b.publication_job IS NULL AND b.coverage_publication IS NULL
       AND b.snapshot_kind='prepared' AND b.state IN ('adopted','aborting','aborted')`,
          [Number(match[1]), bootstrap ?? job.job, Date.now(), subjectBootstrap, job.consumer],
        ),
      lifetimeOptions,
    )
  ).rows[0];
  if (!row) return;
  const queried = decode<PublicFilterQueriedObservation>(row.queried);
  const work = decode<{
    registration: { id: string; partition: number };
    bootstrap: { id: string; consumer: PublicFilterConsumerJob['consumer']; snapshot: string };
    adopted: boolean;
    facetPopulation?: string;
    queried: PublicFilterQueriedObservation;
    materializing: PublicFilterQueriedObservation | null;
  }>(row.consumer_work);
  if (
    queried.snapshot.kind !== 'prepared' ||
    queried.snapshot.build !== row.bootstrap ||
    !work.adopted ||
    work.bootstrap.id !== row.bootstrap ||
    encode(queried) !== encode(work.queried) ||
    encode(queried.consumer) !== encode(job.consumer)
  )
    return;
  const input = work.materializing;
  // A pending reader can requeue the original after its value job finished.
  // Recover the operand from the closed observation even without a stage marker.
  if (row.before_expiry) {
    if (
      input !== null ||
      !row.closed_capture ||
      work.registration?.partition !== 0 ||
      work.registration.id !== row.registration ||
      row.observation !== queried.snapshot.observation ||
      typeof queried.snapshot.generation !== 'bigint' ||
      row.generation !== queried.snapshot.generation.toString() ||
      work.bootstrap.snapshot !== 'prepared' ||
      encode(work.bootstrap.consumer) !== encode(job.consumer)
    )
      return;
    const capture = decode<PublicCanonicalCaptureInput>(row.closed_capture);
    if (
      valueFacet &&
      !bookFacetProperty(valueFacet) &&
      valueFacet === work.facetPopulation &&
      'facetPopulation' in capture &&
      capture.facetPopulation === valueFacet
    )
      return [];
    const property = bookFacetOperand(capture);
    if (property && property === work.facetPopulation && (valueFacet === undefined || valueFacet === property))
      return [];
    return;
  }
  if (input && (input.snapshot.kind !== 'pit' || encode(input.consumer) !== encode(job.consumer))) return;
  return input ? [input, queried] : [queried];
}

// Hosts can retain an admitted repair without exposing store operations or claiming readiness.
export function retainPublicFilterRepair(
  pool: Pool,
  prefix: string,
  job: PublicFilterConsumerJob,
  deadline?: number,
): Promise<void> {
  return createPublicPreparationStore(pool, prefix).retainRepair(job, deadline);
}

/** One scalar operational frontier. It never stores public rows, permissions, cuts or coverage. */
export function createPublicPreparationStore(pool: Pool, prefix: string) {
  const bounded = <T>(deadline: number, run: (client: PoolClient) => Promise<T>) =>
    withBoundedReadConnection(pool, deadline, run, lifetimeOptions);
  const store = {
    async retainRepair(job: PublicFilterConsumerJob, deadline?: number): Promise<void> {
      await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 24 * 60 * 60 * 1000, deadline);
    },
    async retain(
      locator: PreparationLocator,
      expiresAt: number,
      deadline = deadlineFor(PUBLIC_PREPARATION_BUDGET_MS),
    ): Promise<string> {
      // Consumer JSON key order changes on a database round trip. The native
      // bootstrap or observation locator is stable across the read and worker.
      if (
        locator.kind === 'repair' &&
        (locator.job.consumer.physicalTarget.startsWith(`${prefix}discovery-g`) ||
          (locator.job.consumer.physicalTarget.startsWith(`${prefix}subjects-g`) &&
            locator.job.job.startsWith('0:bootstrap:')))
      )
        locator = { ...locator, key: repairKey(locator.job) };
      return bounded(deadline, async (client) => {
        const input = { prefix, locator: jsonObjectParameter(locator), now: BigInt(Date.now()) };
        if (locator.kind === 'repair') {
          const retained = await retainedRepair.run(client, { ...input, key: locator.key });
          if (retained) return retained.id;
        }
        const result = await retain.run(client, {
          ...input,
          id: randomUUID(),
          kind: locator.kind,
          expires_at: BigInt(expiresAt),
        });
        if (!result) throw new Error('Search preparation was not retained');
        return result.id;
      });
    },
    /** Native admission and lease replacement are a single indexed claim. */
    async claimDue(deadline: number): Promise<PreparationRecord | null> {
      return bounded(deadline, async (client) => {
        const result = await client.query<PreparationRecord>(
          due.sql,
          nativeQueryValues(due, {
            prefix,
            now: BigInt(Date.now()),
            lease: BigInt(deadline),
          }),
        );
        return result.rows[0] ?? null;
      });
    },
    async claim(id: string, revision: string, deadline: number): Promise<PreparationRecord | null> {
      return bounded(deadline, async (client) => {
        const result = await client.query<PreparationRecord>(
          claim.sql,
          nativeQueryValues(claim, {
            prefix,
            id,
            revision: BigInt(revision),
            now: BigInt(Date.now()),
            lease: BigInt(deadline),
          }),
        );
        return result.rows[0] ?? null;
      });
    },
    async advance(
      record: PreparationRecord,
      locator: PreparationLocator | null,
      delayMs = 0,
      deadline = deadlineFor(PUBLIC_PREPARATION_BUDGET_MS),
    ): Promise<string | null> {
      return bounded(deadline, async (client) => {
        const owner = { prefix, id: record.id, revision: BigInt(record.revision) };
        if (locator === null) {
          await complete.run(client, owner);
          return null;
        }
        const next = await advance.run(client, {
          ...owner,
          locator: jsonObjectParameter(locator),
          due_at: BigInt(Date.now() + delayMs),
        });
        return next?.revision ?? null;
      });
    },
  };
  return store;
}
