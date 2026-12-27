import type { Pool } from 'pg';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { boundedActiveRelease } from './native-bindings.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { readSubjectIndexUuid, subjectIndexName } from './indices.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { advanceWriterPublicationAdmission, lockPublicationFence } from './publication-admission.ts';
import {
  settleTypeCollectionRank,
  typeCollectionRankEffect,
  type TypeCollectionRankDocument,
  type TypeCollectionRankEffect,
} from './type-collection-rank-settlement.ts';

type Allocation = Readonly<{ physicalTarget: string; incarnation: string }>;
type Build = {
  publication_job: string;
  phase: 'backfill' | 'ready';
  after_partition: number;
  after_subject: string;
  backfill_complete: boolean;
  release_digest: string | null;
};
type SourceWriter = {
  partition_no: number;
  subject: string;
  owner_epoch: number;
  source_position: string;
};
type DirtyWriter = SourceWriter & { rank: TypeCollectionRankEffect['rank'] };

const BATCH = 128;
const TURNS = 8;
const columns = 'publication_job,phase,after_partition,after_subject,backfill_complete,release_digest';
const deadlineError = () => new SearchUnavailableError('Collection rank publication deadline');
const readOptions = { deadlineError, isUncertainSettledQueryError: () => true };
const target = (allocation: Allocation): [string, string] => [allocation.physicalTarget, allocation.incarnation];

async function readBuild(tx: CommandTransaction, allocation: Allocation, lock = false): Promise<Build | null> {
  const row = await tx.query<Build>(
    `SELECT ${columns} FROM search.type_collection_rank_build
     WHERE (partition_no,physical_target,incarnation)=(0,$1,$2)${lock ? ' FOR UPDATE' : ''}`,
    target(allocation),
  );
  return row.rows[0] ?? null;
}

async function admitBuild(pool: Pool, allocation: Allocation, deadline: number): Promise<void> {
  await runCommand(pool, { maintenance: true, partition: 0, deadline }, async (tx) => {
    // Only trusted, activated native Subject publications establish the population.
    await tx.query(lockPublicationFence, [allocation.physicalTarget]);
    const inserted = await tx.query(
      `INSERT INTO search.type_collection_rank_build
         (partition_no,physical_target,incarnation,publication_job)
       SELECT 0,$1,$2,job FROM search.generation_publication
       WHERE partition_no=0 AND physical_target=$1 AND native_incarnation=$2 AND family='subjects'
         AND phase='active' AND fence IS NULL
       ORDER BY job LIMIT 1
       ON CONFLICT (partition_no,physical_target,incarnation) DO NOTHING RETURNING physical_target`,
      target(allocation),
    );
    if (inserted.rowCount) await advanceWriterPublicationAdmission(tx, allocation.physicalTarget);
    return noEffect(undefined);
  });
}

async function readBaseline(
  pool: Pool,
  allocation: Allocation,
  build: Build,
  deadline: number,
): Promise<SourceWriter[]> {
  return withBoundedReadConnection(
    pool,
    deadline,
    async (tx) => {
      const result = await tx.query<SourceWriter>(
        `SELECT partition_no,original_id::text AS subject,owner_epoch,source_position::text
       FROM search.identity_writer
       WHERE physical_target=$1 AND incarnation=$2 AND visible_position IS NOT NULL AND source_position IS NOT NULL
         AND (partition_no,original_id)>($3::integer,$4::uuid)
       ORDER BY partition_no,original_id LIMIT ${BATCH}`,
        [...target(allocation), build.after_partition, build.after_subject],
      );
      return result.rows;
    },
    readOptions,
  );
}

async function baselineEffects(
  search: OpenSearch,
  allocation: Allocation,
  writers: readonly SourceWriter[],
  deadline: number,
): Promise<TypeCollectionRankEffect[] | null> {
  if (!writers.length) return [];
  type Hit = { _id: string; _index: string; _version: number; _source: TypeCollectionRankDocument };
  const response = await search.request<{ hits?: { hits?: Hit[] } }>(
    'POST',
    `/${allocation.physicalTarget}/_search`,
    {
      size: writers.length,
      version: true,
      track_total_hits: false,
      query: { ids: { values: writers.map(({ subject }) => subject) } },
      _source: ['id', 'type', 'name_sort', 'security_revision', 'public_collection_count'],
    },
    {
      timeoutMs: Math.max(1, deadline - Date.now()),
      query: {
        allow_partial_search_results: false,
        filter_path: 'error,status,timed_out,terminated_early,_shards,hits.hits',
      },
    },
  );
  assertCompleteSearch(response.body);
  const candidates = response.body.hits?.hits;
  if (response.status !== 200 || !Array.isArray(candidates) || candidates.length > writers.length)
    throw new SearchUnavailableError('Collection rank writer comparison was incomplete');
  const hits = new Map<string, Hit>();
  const expected = new Set(writers.map(({ subject }) => subject));
  for (const hit of candidates) {
    if (
      !hit ||
      hit._index !== allocation.physicalTarget ||
      !expected.has(hit._id) ||
      hits.has(hit._id) ||
      !Number.isSafeInteger(hit._version) ||
      !hit._source
    )
      throw new SearchUnavailableError('Collection rank writer comparison returned another Subject');
    hits.set(hit._id, hit);
  }
  const effects: TypeCollectionRankEffect[] = [];
  for (const writer of writers) {
    const hit = hits.get(writer.subject);
    const version = BigInt(writer.source_position);
    // A concurrent write can reach the engine before committing settlement.
    // Reopen at the same durable frontier when its exact version has settled.
    if (hit && BigInt(hit._version) !== version) return null;
    effects.push(
      typeCollectionRankEffect(
        writer.owner_epoch,
        hit
          ? { op: 'index', id: writer.subject, version, document: hit._source }
          : { op: 'delete', id: writer.subject, version },
      ),
    );
  }
  return effects;
}

async function saveBaseline(
  pool: Pool,
  allocation: Allocation,
  previous: Build,
  writers: readonly SourceWriter[],
  effects: readonly TypeCollectionRankEffect[],
  deadline: number,
): Promise<boolean> {
  const saved = await runCommand(pool, { maintenance: true, partition: 0, deadline }, async (tx) => {
    const current = await readBuild(tx, allocation, true);
    if (
      !current ||
      current.publication_job !== previous.publication_job ||
      current.backfill_complete ||
      current.after_partition !== previous.after_partition ||
      current.after_subject !== previous.after_subject
    )
      return noEffect(false);
    const last = writers.at(-1);
    await settleTypeCollectionRank(tx, allocation, effects);
    await tx.query(
      `UPDATE search.type_collection_rank_build
       SET after_partition=$3,after_subject=$4,backfill_complete=$5
       WHERE (partition_no,physical_target,incarnation)=(0,$1,$2)`,
      [
        ...target(allocation),
        last?.partition_no ?? previous.after_partition,
        last?.subject ?? previous.after_subject,
        writers.length < BATCH,
      ],
    );
    return noEffect(true);
  });
  return saved.value;
}

async function readDirty(pool: Pool, allocation: Allocation, deadline: number): Promise<DirtyWriter[]> {
  return withBoundedReadConnection(
    pool,
    deadline,
    async (tx) => {
      const result = await tx.query<DirtyWriter>(
        `WITH home AS MATERIALIZED (
         SELECT partition_no FROM search.type_collection_rank_dirty
         WHERE physical_target=$1 AND incarnation=$2 ORDER BY partition_no,subject LIMIT 1
       )
       SELECT d.partition_no,d.subject::text,d.owner_epoch,d.source_position::text,d.rank
       FROM home h JOIN search.type_collection_rank_dirty d
         ON (d.partition_no,d.physical_target,d.incarnation)=(h.partition_no,$1,$2)
       ORDER BY d.subject LIMIT ${BATCH}`,
        target(allocation),
      );
      return result.rows;
    },
    readOptions,
  );
}

async function drainDirty(
  pool: Pool,
  allocation: Allocation,
  rows: readonly DirtyWriter[],
  deadline: number,
): Promise<void> {
  const home = rows[0]!.partition_no;
  await runCommand(pool, { maintenance: true, partition: 0, deadline }, async (tx) => {
    const build = await readBuild(tx, allocation, true);
    if (!build) throw new SearchUnavailableError('Collection rank allocation changed before settlement');
    await settleTypeCollectionRank(
      tx,
      allocation,
      rows.map((row) => ({
        subject: row.subject,
        ownerEpoch: row.owner_epoch,
        sourcePosition: BigInt(row.source_position),
        rank: row.rank,
      })),
    );
    return noEffect(undefined);
  });
  await runCommand(pool, { maintenance: true, partition: home, deadline }, async (tx) => {
    // A producer can replace the processed version before this acknowledgement.
    await tx.query(
      `DELETE FROM search.type_collection_rank_dirty d
       USING jsonb_to_recordset($4::jsonb) AS r(subject uuid,owner_epoch integer,source_position bigint)
       WHERE (d.partition_no,d.physical_target,d.incarnation,d.subject) = ($1,$2,$3,r.subject)
         AND (d.owner_epoch,d.source_position)=(r.owner_epoch,r.source_position)`,
      [
        home,
        ...target(allocation),
        JSON.stringify(
          rows.map(({ subject, owner_epoch, source_position }) => ({ subject, owner_epoch, source_position })),
        ),
      ],
    );
    return noEffect(undefined);
  });
}

/** The erasure owner calls this after adopting its writer fence for these exact keys. */
export async function settleTypeCollectionRankErasure(
  pool: Pool,
  allocation: Allocation,
  subjects: readonly string[],
  deadline: number,
): Promise<boolean> {
  if (!subjects.length) return true;
  if (subjects.length > BATCH) throw new RangeError('Collection rank erasure exceeds its key bound');
  const homes = subjects.map((subject) => {
    const route = routeOf(subject);
    if (route === null) throw new TypeError('Invalid Collection rank erasure Subject');
    return partitionOf(route);
  });
  const dirty = await withBoundedReadConnection(
    pool,
    deadline,
    async (tx) => {
      if (!(await readBuild(tx, allocation))) return null;
      const result = await tx.query<DirtyWriter>(
        `SELECT d.partition_no,d.subject::text,d.owner_epoch,d.source_position::text,d.rank
       FROM unnest($3::integer[],$4::uuid[]) AS k(home,subject)
       JOIN search.type_collection_rank_dirty d
         ON (d.partition_no,d.physical_target,d.incarnation,d.subject)=(k.home,$1,$2,k.subject)
       ORDER BY d.partition_no,d.subject`,
        [...target(allocation), homes, subjects],
      );
      return result.rows;
    },
    readOptions,
  );
  if (dirty === null) return true;
  if (dirty.length) {
    // Each durable source acknowledgement has its own native home.
    const batch = dirty.filter((row) => row.partition_no === dirty[0]!.partition_no);
    await drainDirty(pool, allocation, batch, deadline);
    return false;
  }
  return withBoundedReadConnection(
    pool,
    deadline,
    async (tx) => {
      const unsettled = await tx.query(
        `SELECT 1
       FROM unnest($3::integer[],$4::uuid[]) AS k(home,subject)
       LEFT JOIN search.identity_writer w
         ON (w.partition_no,w.physical_target,w.original_id,w.incarnation)=(k.home,$1,k.subject,$2)
       LEFT JOIN search.type_collection_rank_settlement r
         ON (r.partition_no,r.physical_target,r.incarnation,r.subject)=(0,$1,$2,k.subject)
       WHERE w.writer_token IS NOT NULL OR w.source_position IS NULL OR r.source_position IS NULL
         OR (w.owner_epoch,w.source_position)<>(r.owner_epoch,r.source_position)
       LIMIT 1`,
        [...target(allocation), homes, subjects],
      );
      return !unsettled.rowCount;
    },
    readOptions,
  );
}

async function publish(pool: Pool, allocation: Allocation, previous: Build, deadline: number): Promise<void> {
  const meaning = await boundedActiveRelease(pool, deadline, deadlineError);
  if (!meaning || previous.release_digest === meaning.digest) return;
  const types = Object.keys(meaning.release.types);
  if (types.length > 2048) throw new SearchUnavailableError('Collection rank definition exceeds its type bound');
  await runCommand(pool, { maintenance: true, partition: 0, deadline }, async (tx) => {
    const build = await readBuild(tx, allocation, true);
    if (!build || !build.backfill_complete || build.publication_job !== previous.publication_job)
      return noEffect(undefined);
    if (build.release_digest === meaning.digest) return noEffect(undefined);
    const closed = await tx.query(
      `SELECT 1 FROM search.generation_publication p
       WHERE p.partition_no=0 AND p.job=$3 AND p.physical_target=$1 AND p.native_incarnation=$2
         AND p.phase='active' AND p.fence IS NULL AND NOT EXISTS (
           SELECT 1 FROM search.type_collection_rank_dirty d WHERE d.physical_target=$1 AND d.incarnation=$2
         )`,
      [...target(allocation), build.publication_job],
    );
    if (!closed.rowCount) return noEffect(undefined);
    await tx.query(
      `INSERT INTO search.type_collection_rank_publication AS p
         (partition_no,physical_target,incarnation,subject_type,ready)
       SELECT 0,$1,$2,kind,true FROM unnest($3::text[]) AS types(kind)
       ON CONFLICT (partition_no,physical_target,incarnation,subject_type)
         DO UPDATE SET revision=DEFAULT,ready=true WHERE NOT p.ready`,
      [...target(allocation), types],
    );
    await tx.query(
      `UPDATE search.type_collection_rank_build SET phase='ready',release_digest=$3
       WHERE (partition_no,physical_target,incarnation)=(0,$1,$2)`,
      [...target(allocation), meaning.digest],
    );
    return noEffect(undefined);
  });
}

/** Advance only one allocated, formerly published physical Subject generation per bounded turn. */
export async function advanceTypeCollectionRank(input: {
  pool: Pool;
  search: OpenSearch;
  prefix: string;
  generation: number;
  deadline: number;
}): Promise<void> {
  const { pool, search, prefix, generation, deadline } = input;
  const physicalTarget = subjectIndexName(prefix, generation);
  const incarnation = await readSubjectIndexUuid(search, prefix, generation);
  const allocation = { physicalTarget, incarnation };
  for (let turn = 0; turn < TURNS && Date.now() < deadline; turn++) {
    const build = await withBoundedReadConnection(pool, deadline, (tx) => readBuild(tx, allocation), readOptions);
    if (!build) {
      await admitBuild(pool, allocation, deadline);
      return;
    }
    const dirty = await readDirty(pool, allocation, deadline);
    if (dirty.length) await drainDirty(pool, allocation, dirty, deadline);
    if (build.backfill_complete) {
      if (dirty.length) continue;
      await publish(pool, allocation, build, deadline);
      return;
    }
    const writerPage = await readBaseline(pool, allocation, build, deadline);
    const effects = await baselineEffects(search, allocation, writerPage, deadline);
    if (effects === null) return;
    if ((await readSubjectIndexUuid(search, prefix, generation)) !== incarnation) return;
    if (!(await saveBaseline(pool, allocation, build, writerPage, effects, deadline))) return;
  }
}
