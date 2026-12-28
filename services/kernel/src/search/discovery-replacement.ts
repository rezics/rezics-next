import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { lockDefinitionActivation } from '../semantic/definition-activation-admission.ts';
import { type DiscoveryCandidateRegistration, readDiscoveryCandidateCoverage } from './discovery-candidate-coverage.ts';
import type { DiscoveryGeneration } from './discovery-capability.ts';
import { discoveryAlias, discoveryIndexName, discoveryPhysicalTargetMatches } from './indices.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { tryLockPublicationFence } from './publication-admission.ts';
import { tryLockDiscoveryPhysicalWriter } from './discovery-physical-admission.ts';
import {
  checkDiscoveryShardCheckpoint,
  observeDiscoveryShardCheckpoint,
  type CheckDiscoveryShardCheckpoint,
} from './discovery-shard-custody.ts';
import type { PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';

type ReplacementCopy = Pick<DiscoveryGeneration, 'prefix' | 'generation' | 'uuid' | 'incarnation'>;
type BookViewRenewal = { releaseHead: number; releaseDigest: string; bootstrap: string };
type BookViewPublicationPin = BookViewRenewal & { settledRegistration?: string; restoreReceiverReceipt?: string };
type BookViewWrite = 'waiting' | 'rank-writer-busy' | 'superseded' | 'current' | 'changed';
type BookViewPublishedProof = NonNullable<Awaited<ReturnType<typeof readDiscoveryCandidateCoverage>>>;
export type BookRankPublicationProof = Pick<
  BookViewPublishedProof,
  | 'definition'
  | 'registration'
  | 'bootstrap'
  | 'release_head'
  | 'release_digest'
  | 'receiver_receipt'
  | 'engine_checkpoint'
  | 'can_replay'
  | 'retention_current'
>;
type ReadBookRankProof = (client: PoolClient) => Promise<BookRankPublicationProof | undefined>;
export type ReserveBookRank<T> = (
  client: PoolClient,
  proof: Readonly<{
    target: ReplacementCopy;
    named: DiscoveryCandidateRegistration;
    published: BookRankPublicationProof;
  }>,
) => Promise<T | undefined>;
type BookViewRank<T> =
  | Readonly<{ prepare: () => Promise<ReserveBookRank<T> | undefined> }>
  | Readonly<{ reserve: ReserveBookRank<T>; reattest?: true; readProof?: ReadBookRankProof }>;
// Write the observed live range proof only alongside the same packed original.
const bookViewPrivacySource = `FROM (SELECT 1) input
  LEFT JOIN search.discovery_book_privacy_baseline($7,$9::uuid,$11) cut ON true
  LEFT JOIN LATERAL (
    SELECT $14::text AS lineage,$15::bytea AS ranges
    WHERE (cut.incarnation,cut.continuity)=($12::uuid,$13::bigint)
      AND $14::text IS NOT NULL AND $15::bytea IS NOT NULL
  ) live ON true`;
type ReplacementAttempt = {
  attempt: string;
  generation: number;
  index_uuid: string;
  incarnation: string;
  previous_generation: number;
  previous_uuid: string;
  previous_incarnation: string;
  release_head: number | null;
  release_digest: string | null;
  privacy_revision: string | null;
  registration: string | null;
  consumer: string | null;
  bootstrap: string | null;
  definition: string | null;
  enrollment_root: string | null;
  receiver_generation: string | null;
  receiver_receipt: string | null;
};

/** The older bounded publication owner uses the same Discovery alias lock. */
export async function lockDiscoveryReplacement(client: PoolClient, prefix: string) {
  const lock = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_xact_lock(hashtextextended($1,2)) AS locked',
    [discoveryAlias(prefix)],
  );
  if (!lock.rows[0]?.locked) throw new SearchUnavailableError('Discovery replacement owner is busy');
}

export async function readDiscoveryReplacement(client: PoolClient, prefix: string) {
  const { rows } = await client.query<ReplacementAttempt>(
    `SELECT attempt,generation::float8,index_uuid,incarnation,previous_generation::float8,previous_uuid,previous_incarnation,release_head,release_digest,privacy_revision::text,registration,consumer,bootstrap,definition,
       enrollment_root,receiver_generation::text,receiver_receipt
     FROM search.discovery_replacement WHERE prefix=$1`,
    [prefix],
  );
  return rows[0];
}

export function requireDiscoveryReplacement(
  attempt: ReplacementAttempt,
  target: ReplacementCopy,
  previous: ReplacementCopy | undefined,
) {
  if (
    !previous ||
    attempt.generation !== target.generation ||
    attempt.index_uuid !== target.uuid ||
    attempt.incarnation !== target.incarnation ||
    attempt.previous_generation !== previous.generation ||
    attempt.previous_uuid !== previous.uuid ||
    attempt.previous_incarnation !== previous.incarnation
  )
    throw new SearchUnavailableError('Discovery replacement copy changed under its retained attempt');
}

export async function requireUnclaimedDiscoveryPublication(client: PoolClient, prefix: string) {
  // The alternate native publication route may already have issued its own alias operation.
  if (
    (
      await client.query(
        `SELECT 1 FROM search.generation_publication
         WHERE partition_no=0 AND family='discovery' AND prefix=$1 AND phase='intent' LIMIT 1`,
        [prefix],
      )
    ).rowCount
  )
    throw new SearchUnavailableError('Discovery alias is held by a native publication');
}

async function lockDiscoveryPrivacySnapshot(client: PoolClient) {
  const { rows } = await client.query<{ locked: boolean }>(
    "SELECT pg_try_advisory_xact_lock(hashtextextended('search.discovery-privacy:0',0)) AS locked",
  );
  return rows[0]?.locked === true;
}

async function lockDiscoveryReceiverSnapshot(client: PoolClient, registration: string) {
  const { rows } = await client.query<{ locked: boolean }>(
    "SELECT pg_try_advisory_xact_lock(hashtextextended('search.discovery-receiver:'||$1,0)) AS locked",
    [registration],
  );
  return rows[0]?.locked === true;
}

async function lockDiscoveryPlacementSnapshot(
  client: PoolClient,
  target: ReplacementCopy,
  registration: DiscoveryCandidateRegistration,
) {
  const physicalTarget = discoveryIndexName(target.prefix, target.generation);
  const copy = await client.query<{ locked: boolean }>(tryLockPublicationFence, [physicalTarget]);
  if (!copy.rows[0]?.locked) return false;
  // Placement already updates the Core singleton. Source and physical target custody
  // use their own rows. Skip contention because these owners may still need Privacy or receiver admission.
  const { rows } = await client.query(
    `SELECT 1 FROM core.partition_coverage topology
     JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,$1::uuid)
     JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
     JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,$2,$3)
     WHERE topology.singleton FOR SHARE OF topology,d,s,t SKIP LOCKED`,
    [registration.definition, physicalTarget, target.uuid],
  );
  return rows.length === 1;
}

async function lockCurrentDiscoveryPhysicalWriter(
  client: PoolClient,
  target: ReplacementCopy,
  phase: 'before-alias' | 'settle',
) {
  const index = discoveryIndexName(target.prefix, target.generation);
  if (phase === 'settle') {
    const copy = await client.query<{ locked: boolean }>(tryLockPublicationFence, [index]);
    if (!copy.rows[0]?.locked) return false;
  }
  if (!(await tryLockDiscoveryPhysicalWriter(client, index))) return false;
  const { rows } = await client.query<{ pending: boolean }>(
    'SELECT search.discovery_replacement_physical_pending($1,$2,$3) AS pending',
    [target.prefix, target.generation, index],
  );
  return rows[0]?.pending === false;
}

const discoveryPrivacyRevision = '(SELECT coalesce(sum(revision),0)::text FROM search.discovery_privacy_revision)';

/** Report whether the Book pointer was written or confirmed under the live copy fences. */
export async function publishDiscoveryBookView(
  client: PoolClient,
  target: ReplacementCopy,
  named: DiscoveryCandidateRegistration,
  openCheckpoint: (target: ReplacementCopy, captureRank: boolean) => Promise<CheckDiscoveryShardCheckpoint>,
  pin?: BookViewPublicationPin,
  confirmRank?: ReserveBookRank<void>,
  rankOnly = false,
  readRankProof?: ReadBookRankProof,
): Promise<BookViewWrite> {
  const obsolete = pin?.settledRegistration === undefined ? 'waiting' : 'superseded';
  await lockDiscoveryReplacement(client, target.prefix);
  const {
    rows: [previous],
  } = await client.query<{
    generation: number;
    index_uuid: string;
    incarnation: string;
    release_head: number;
    release_digest: string;
    registration: string;
    definition: string;
    bootstrap: string;
    receiver_receipt: string;
    original: boolean;
    privacy_head_lineage: string | null;
    privacy_head_ranges: Buffer | null;
  }>(
    `SELECT b.generation::float8,b.index_uuid,b.incarnation::text,b.release_head,b.release_digest,
       b.registration,b.definition::text,b.bootstrap::text,b.receiver_receipt,b.privacy_head_lineage,b.privacy_head_ranges,
       EXISTS (SELECT FROM search.public_filter_coverage_home h
         JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(h.partition_no,h.acknowledged_observation)
         WHERE (h.partition_no,h.registration,h.source_home)=(0,b.registration,0)
           AND h.baseline_bootstrap=b.bootstrap AND h.acknowledged_baseline=b.bootstrap
           AND o.state='open' AND o.registration=b.registration) AS original
       FROM search.discovery_book_view b WHERE b.prefix=$1`,
    [target.prefix],
  );
  // Restore can lose publisher custody after re-reading its pin. Recheck
  // under the alias lock before observing or repairing any physical copy.
  if (pin?.restoreReceiverReceipt !== undefined && previous?.receiver_receipt !== pin.restoreReceiverReceipt)
    return 'superseded';
  if (!target.uuid || (previous && previous.generation > target.generation)) return obsolete;
  if (
    previous?.generation === target.generation &&
    (previous.index_uuid !== target.uuid || previous.incarnation !== target.incarnation)
  )
    return obsolete;
  const eligible = await client.query<{ state: string }>(
    `SELECT g.state FROM search.discovery_generation g
     WHERE (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=(0,$1,$2,$3,$4::uuid)
       AND (g.state IN ('ready','active') OR (g.state='retiring' AND
         search.discovery_book_view_bound(g.prefix,g.generation,g.index_uuid,g.incarnation))) FOR SHARE`,
    [target.prefix, target.generation, target.uuid, target.incarnation],
  );
  if (eligible.rowCount !== 1) return 'waiting';
  const {
    rows: [release],
  } = await client.query<{ head: number; digest: string }>(
    'SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1',
  );
  if (!release || (previous && previous.release_head > release.head)) return 'waiting';
  const selected = previous?.generation === target.generation && previous.release_head === release.head;
  const original = selected && previous.definition === named.definition && previous.original;
  if (rankOnly && (!original || previous.registration !== named.registration)) return 'waiting';
  if (pin && release.head !== pin.releaseHead) return 'waiting';
  if (pin && release.digest !== pin.releaseDigest) return obsolete;
  if (pin?.settledRegistration !== undefined) {
    if (pin.settledRegistration !== named.registration) return 'superseded';
    // The ordinary publisher owns replacement of an unavailable same-release original.
    // A settlement may only renew it, preserving withdrawals while its proof is missing.
    if (selected && !original) return previous.original ? 'superseded' : 'waiting';
  }
  // An open original can outlive the active copy's last verified engine checkpoint.
  // Maintenance may renew or repair that exact bootstrap without a settlement delivery.
  const refresh = original && !pin && !rankOnly;
  if (refresh && eligible.rows[0]?.state !== 'active') return 'current';
  const expected = refresh ? { releaseDigest: release.digest, bootstrap: previous.bootstrap } : pin;
  const renewal = pin?.settledRegistration !== undefined && !selected ? undefined : expected;
  if (renewal) {
    if (
      !previous ||
      !original ||
      previous.release_digest !== renewal.releaseDigest ||
      previous.registration !== named.registration ||
      previous.bootstrap !== renewal.bootstrap
    )
      return obsolete;
  }

  const index = discoveryIndexName(target.prefix, target.generation);
  if (!(await tryLockDiscoveryPhysicalWriter(client, index))) return rankOnly ? 'rank-writer-busy' : 'waiting';
  // A changed receipt wakes rank after commit. Quiet maintenance needs no rank capture.
  const check = await openCheckpoint(target, !refresh);
  await lockDefinitionActivation(client, 'read');
  if (
    !(await lockDiscoveryPrivacySnapshot(client)) ||
    !(await lockDiscoveryReceiverSnapshot(client, named.registration)) ||
    !(await lockDiscoveryPlacementSnapshot(client, target, named))
  )
    return 'waiting';
  const finish = async (result: 'changed' | 'current', proof: BookRankPublicationProof) => {
    await confirmRank?.(client, { target, named, published: proof });
    return result;
  };
  const rankMatches = (proof: BookRankPublicationProof) =>
    previous?.release_digest === proof.release_digest &&
    previous.registration === proof.registration &&
    previous.definition === proof.definition &&
    previous.bootstrap === proof.bootstrap &&
    previous.receiver_receipt === proof.receiver_receipt;
  if (rankOnly && readRankProof) {
    const retained = await readRankProof(client);
    if (retained && rankMatches(retained) && check(retained, named)) return finish('current', retained);
  }

  const proof = await readDiscoveryCandidateCoverage(client, target, named, 'publish-book-view');
  if (proof && expected && proof.bootstrap !== expected.bootstrap) return renewal ? 'waiting' : obsolete;
  if (!proof || proof.release_head !== release.head || proof.release_digest !== release.digest || !check(proof, named))
    return 'waiting';
  // The supplemental rank turn cannot replace or renew the ordinary pointer.
  if (rankOnly) return rankMatches(proof) ? finish('current', proof) : 'waiting';
  const privacy = [
    proof.privacy_baseline_clock ?? null,
    proof.privacy_baseline_continuity ?? null,
    proof.privacy_head_lineage ?? null,
    proof.privacy_head_ranges ?? null,
  ];
  if (renewal) {
    if (
      previous?.receiver_receipt === proof.receiver_receipt &&
      (previous.privacy_head_lineage ?? null) === privacy[2] &&
      isDeepStrictEqual(previous.privacy_head_ranges ?? null, privacy[3])
    )
      return refresh ? 'current' : finish('current', proof);
    const renewed = await client.query(
      `UPDATE search.discovery_book_view v SET receiver_receipt=$10,
         withdrawal_generation=CASE WHEN v.receiver_receipt=$10 THEN v.withdrawal_generation END,
         settled_withdrawal=CASE WHEN v.receiver_receipt=$10 THEN v.settled_withdrawal END,
         (privacy_baseline_root,privacy_baseline_clock,privacy_baseline_continuity,privacy_baseline_epochs,
          privacy_baseline_positions,privacy_head_lineage,privacy_head_ranges)=
         (cut.root,cut.incarnation,cut.continuity,cut.epochs,cut.positions,live.lineage,live.ranges)
       ${bookViewPrivacySource}
       WHERE (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation,v.release_head,v.release_digest,
         v.registration,v.definition,v.bootstrap)=(0,$1,$2,$3,$4::uuid,$5,$6,$7,$8::uuid,$9::uuid)`,
      [
        target.prefix,
        target.generation,
        target.uuid,
        target.incarnation,
        release.head,
        release.digest,
        named.registration,
        named.definition,
        renewal.bootstrap,
        proof.receiver_receipt,
        proof.enrollment_root,
        ...privacy,
      ],
    );
    return renewed.rowCount === 1 ? finish('changed', proof) : 'waiting';
  }
  // The previous copy can receive updates during the candidate check.
  if (
    previous &&
    previous.generation !== target.generation &&
    !(await tryLockDiscoveryPhysicalWriter(client, discoveryIndexName(target.prefix, previous.generation)))
  )
    return 'waiting';
  const stored = await client.query(
    `INSERT INTO search.discovery_book_view
       (prefix,generation,index_uuid,incarnation,release_head,release_digest,registration,definition,bootstrap,receiver_receipt,
        privacy_baseline_root,privacy_baseline_clock,privacy_baseline_continuity,privacy_baseline_epochs,
        privacy_baseline_positions,privacy_head_lineage,privacy_head_ranges)
     SELECT $1,$2,$3,$4::uuid,$5,$6,$7,$8::uuid,$9::uuid,$10,cut.root,cut.incarnation,cut.continuity,cut.epochs,cut.positions,
       live.lineage,live.ranges
     ${bookViewPrivacySource}
     ON CONFLICT (prefix) DO UPDATE SET
       (generation,index_uuid,incarnation,release_head,release_digest,registration,definition,bootstrap,receiver_receipt,
        privacy_baseline_root,privacy_baseline_clock,privacy_baseline_continuity,privacy_baseline_epochs,privacy_baseline_positions,
        privacy_head_lineage,privacy_head_ranges)=
       (EXCLUDED.generation,EXCLUDED.index_uuid,EXCLUDED.incarnation,EXCLUDED.release_head,EXCLUDED.release_digest,
        EXCLUDED.registration,EXCLUDED.definition,EXCLUDED.bootstrap,EXCLUDED.receiver_receipt,EXCLUDED.privacy_baseline_root,
        EXCLUDED.privacy_baseline_clock,EXCLUDED.privacy_baseline_continuity,EXCLUDED.privacy_baseline_epochs,
        EXCLUDED.privacy_baseline_positions,EXCLUDED.privacy_head_lineage,EXCLUDED.privacy_head_ranges),
       withdrawal_generation=NULL,settled_withdrawal=NULL
     WHERE search.discovery_book_view.generation <= EXCLUDED.generation
       AND search.discovery_book_view.release_head <= EXCLUDED.release_head`,
    [
      target.prefix,
      target.generation,
      target.uuid,
      target.incarnation,
      proof.release_head,
      proof.release_digest,
      proof.registration,
      proof.definition,
      proof.bootstrap,
      proof.receiver_receipt,
      proof.enrollment_root,
      ...privacy,
    ],
  );
  return stored.rowCount === 1 ? finish('changed', proof) : 'waiting';
}

/** Keep checkpoint repair and rank reservations private until publication commits. */
export function publishBookViewAtCheckpoint<Rank = never>(
  pool: Pool,
  search: OpenSearch,
  target: ReplacementCopy,
  named: DiscoveryCandidateRegistration,
  deadline: number,
  pin?: BookViewPublicationPin,
  rankRequest?: BookViewRank<Rank>,
) {
  return withBoundedCommandConnection(
    pool,
    deadline,
    async (client) => {
      await client.query('BEGIN');
      try {
        const direct = rankRequest && 'reserve' in rankRequest ? rankRequest : undefined;
        const prepareRank = rankRequest && 'prepare' in rankRequest ? rankRequest.prepare : undefined;
        let reserveRank = direct?.reserve;
        let repair: PublicFilterConsumerJob | undefined;
        let rank: Rank | undefined;
        const result = await publishDiscoveryBookView(
          client,
          target,
          named,
          async (copy, captureRank) => {
            // Bound planning of the ordered coverage joins before taking the publication admission lock.
            await client.query('SET LOCAL join_collapse_limit = 1; SET LOCAL from_collapse_limit = 1');
            const targetMatches = await discoveryPhysicalTargetMatches(search, copy);
            // Capture can overlap the checkpoint read without holding up ordinary publication.
            if (targetMatches && captureRank && prepareRank)
              void Promise.resolve()
                .then(prepareRank)
                .then(
                  (ready) => {
                    reserveRank = ready;
                  },
                  () => {},
                );
            const observed = targetMatches ? await observeDiscoveryShardCheckpoint(search, copy) : undefined;
            return (proof, registered) => {
              const checked = checkDiscoveryShardCheckpoint(copy, proof, registered, observed);
              repair = checked.repair;
              return checked.current;
            };
          },
          pin,
          rankRequest &&
            (async (tx, proof) => {
              const ready = reserveRank;
              if (!ready) return;
              await tx.query('SAVEPOINT book_rank_reservation');
              try {
                rank = await ready(tx, proof);
              } catch (error) {
                if (!(error instanceof SearchUnavailableError)) throw error;
                await tx.query('ROLLBACK TO SAVEPOINT book_rank_reservation');
              }
              await tx.query('RELEASE SAVEPOINT book_rank_reservation');
            }),
          direct?.reattest,
          direct?.readProof,
        );
        const committed = await client.query('COMMIT');
        if (committed.command !== 'COMMIT')
          throw new SearchUnavailableError('Discovery Book view publication did not commit');
        return {
          published: result === 'changed' || result === 'current',
          changed: result === 'changed',
          superseded: result === 'superseded',
          rankWriterBusy: result === 'rank-writer-busy',
          repair,
          rank,
        };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    },
    { deadlineError: () => new ProblemError('deadline_exceeded') },
  );
}

/** Reattest the same Book pointer for rank issuance without changing ordinary publication. */
export function reservePublishedBookRankAtCheckpoint<Rank>(
  pool: Pool,
  search: OpenSearch,
  target: ReplacementCopy,
  named: DiscoveryCandidateRegistration,
  deadline: number,
  reserve: ReserveBookRank<Rank>,
  readRankProof?: ReadBookRankProof,
) {
  return publishBookViewAtCheckpoint(pool, search, target, named, deadline, undefined, {
    reserve,
    reattest: true,
    ...(readRankProof && { readProof: readRankProof }),
  });
}

/** The caller owns the alias transaction lock. Read and retain Source evidence in this exact reservation. */
export async function reserveDiscoveryReplacement(
  client: PoolClient,
  target: ReplacementCopy,
  previous: ReplacementCopy,
  previousAliasMatches: boolean,
  registration: DiscoveryCandidateRegistration | undefined,
) {
  const retained = await readDiscoveryReplacement(client, target.prefix);
  if (retained) {
    requireDiscoveryReplacement(retained, target, previous);
    if (!(await currentDiscoveryReplacementCoverage(client, target, retained, registration, 'settle')))
      return { pending: true } as const;
    return { pending: false, token: retained.attempt, hasCoverage: retained.release_head !== null } as const;
  }
  await requireUnclaimedDiscoveryPublication(client, target.prefix);
  if (!previousAliasMatches || !target.uuid || !previous.uuid || target.generation <= previous.generation) return;
  const pair = await client.query(
    `SELECT generation FROM search.discovery_generation
     WHERE partition_no=0 AND prefix=$1 AND (
       (generation,index_uuid,incarnation,state)=($2,$3,$4::uuid,'ready') OR
       (generation,index_uuid,incarnation,state)=($5,$6,$7::uuid,'active')
     ) ORDER BY generation FOR UPDATE`,
    [
      target.prefix,
      target.generation,
      target.uuid,
      target.incarnation,
      previous.generation,
      previous.uuid,
      previous.incarnation,
    ],
  );
  if (pair.rowCount !== 2) throw new SearchUnavailableError('Discovery replacement pair changed');
  if (registration) {
    await lockDefinitionActivation(client, 'read');
    if (
      !(await lockDiscoveryPrivacySnapshot(client)) ||
      !(await lockDiscoveryReceiverSnapshot(client, registration.registration))
    )
      return { pending: true } as const;
  }
  const placementLocked = registration && (await lockDiscoveryPlacementSnapshot(client, target, registration));
  if (!(await lockCurrentDiscoveryPhysicalWriter(client, target, 'settle'))) return { pending: true } as const;
  const proof = registration ? await readDiscoveryCandidateCoverage(client, target, registration) : undefined;
  if (proof && !placementLocked) return { pending: true } as const;
  const inserted = await client.query<{ attempt: string }>(
    `INSERT INTO search.discovery_replacement
       (prefix,generation,index_uuid,incarnation,previous_generation,previous_uuid,previous_incarnation,
        registration,consumer,bootstrap,definition,release_digest,release_head,enrollment_root,receiver_generation,privacy_revision,receiver_receipt)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
       CASE WHEN $8::text IS NOT NULL THEN (${discoveryPrivacyRevision})::numeric END,$16) RETURNING attempt`,
    [
      target.prefix,
      target.generation,
      target.uuid,
      target.incarnation,
      previous.generation,
      previous.uuid,
      previous.incarnation,
      proof?.registration ?? null,
      proof ? registration?.consumer : null,
      proof?.bootstrap ?? null,
      proof?.definition ?? null,
      proof?.release_digest ?? null,
      proof?.release_head ?? null,
      proof?.enrollment_root ?? null,
      proof?.receiver_generation ?? null,
      proof?.receiver_receipt ?? null,
    ],
  );
  return { pending: false, token: inserted.rows[0]!.attempt, hasCoverage: proof !== undefined } as const;
}

/** Keep both physical copies reserved while a fresh Home cut replaces stale owner evidence. */
export async function currentDiscoveryReplacementCoverage(
  client: PoolClient,
  target: ReplacementCopy,
  attempt: ReplacementAttempt,
  registration: DiscoveryCandidateRegistration | undefined,
  phase: 'before-alias' | 'settle',
  checkShardCheckpoint?: CheckDiscoveryShardCheckpoint,
) {
  if (attempt.release_head === null) return lockCurrentDiscoveryPhysicalWriter(client, target, phase);
  await lockDefinitionActivation(client, 'read');
  // Hold Privacy only around the durable write. Privacy reduction can commit during alias transport.
  if (phase === 'settle' && !(await lockDiscoveryPrivacySnapshot(client))) return false;
  const { rows } = await client.query<{ head: number; digest: string; privacy_revision: string }>(
    `SELECT head,digest,${discoveryPrivacyRevision} AS privacy_revision
     FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1`,
  );
  const current = rows[0];
  if (!current) return false;
  // The exact named receiver can advance or retire even when Terms and Privacy did not change.
  const retained =
    attempt.registration && attempt.consumer && attempt.definition
      ? { registration: attempt.registration, consumer: attempt.consumer, definition: attempt.definition }
      : undefined;
  const named = phase === 'settle' ? (registration ?? retained) : retained;
  if (!named) return false;
  if (
    phase === 'settle' &&
    (!(await lockDiscoveryReceiverSnapshot(client, named.registration)) ||
      !(await lockDiscoveryPlacementSnapshot(client, target, named)))
  )
    return false;
  if (!(await lockCurrentDiscoveryPhysicalWriter(client, target, phase))) return false;
  const proof = await readDiscoveryCandidateCoverage(client, target, named);
  if (!proof || proof.release_head !== current.head || proof.release_digest !== current.digest) return false;
  if (checkShardCheckpoint && !checkShardCheckpoint(proof, named)) return false;
  if (
    current.head === attempt.release_head &&
    current.digest === attempt.release_digest &&
    current.privacy_revision === attempt.privacy_revision &&
    proof.registration === attempt.registration &&
    named.consumer === attempt.consumer &&
    proof.bootstrap === attempt.bootstrap &&
    proof.definition === attempt.definition &&
    proof.enrollment_root === attempt.enrollment_root &&
    proof.receiver_generation === attempt.receiver_generation &&
    proof.receiver_receipt === attempt.receiver_receipt
  )
    return true;
  if (phase === 'before-alias') return false;
  const renewed = await client.query(
    `UPDATE search.discovery_replacement
     SET (registration,consumer,bootstrap,definition,release_digest,release_head,enrollment_root,receiver_generation,privacy_revision,receiver_receipt)=
         ($3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     WHERE prefix=$1 AND attempt=$2`,
    [
      target.prefix,
      attempt.attempt,
      proof.registration,
      named.consumer,
      proof.bootstrap,
      proof.definition,
      proof.release_digest,
      proof.release_head,
      proof.enrollment_root,
      proof.receiver_generation,
      current.privacy_revision,
      proof.receiver_receipt,
    ],
  );
  return renewed.rowCount === 1;
}

export async function completeDiscoveryReplacement(client: PoolClient, prefix: string, attempt: string) {
  const deleted = await client.query('DELETE FROM search.discovery_replacement WHERE prefix=$1 AND attempt=$2', [
    prefix,
    attempt,
  ]);
  if (deleted.rowCount !== 1) throw new SearchUnavailableError('Discovery replacement ownership changed');
}
