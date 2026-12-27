import { appendSql } from '../database/pg-parameters.ts';
import type { Pool, PoolClient } from 'pg';
import { limit as pageLimit, orderBy, sql, where } from 'reylo';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { routeZeroReleasePointer } from '../semantic/definition-release-read.ts';
import { readSearchCanonicalGenerationSql } from '../semantic/search-source.ts';
import freshnessSql from './freshness.sql';
import { freshnessAt } from './freshness.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import type { SearchHit } from './query.ts';
import { compareScopeOrderedTuple, scopeOrderedNameKey, type ScopeCollectionsSortTuple } from './scope-ordered.ts';
import afterSql from './type-collection-rank-after.sql';
import cutSql from './type-collection-rank-cut.sql';
import firstSql from './type-collection-rank-first.sql';
import bookPreview from './type-book-preview.sql';

export type TypeCollectionRankCut = Readonly<{
  physicalTarget: string;
  incarnation: string;
  types: readonly Readonly<{ type: string; revision: string }>[];
}>;

type BookPreviewTuple = [slot: number, subject: string];

export type TypeCollectionRankContinuation = Readonly<{
  cut: TypeCollectionRankCut;
  /** Last raw tuple consumed by the caller, excluding unused lookahead. */
  after: ScopeCollectionsSortTuple | BookPreviewTuple;
}>;

export async function isTypeCollectionRankCurrent(
  pool: Pool,
  cut: TypeCollectionRankCut,
  deadline: number,
): Promise<boolean> {
  return withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
    const rows = await cutSql.run(client, {
      target: cut.physicalTarget,
      incarnation: cut.incarnation,
      types: cut.types.map(({ type }) => type),
    });
    return (
      rows.length === cut.types.length &&
      rows.every((row, index) => {
        const expected = cut.types[index]!;
        return row.ready && row.subject_type === expected.type && row.revision === expected.revision;
      })
    );
  });
}

type RankedHit = Omit<SearchHit, 'sort'> & { sort: [number, string | null, string] };
type PreviewHit = Omit<SearchHit, 'sort'> & { sort: BookPreviewTuple };
type RankPage<Hit extends SearchHit> =
  | { state: 'changed' | 'unavailable' }
  | { state: 'ready'; cut: TypeCollectionRankCut; hits: Hit[]; exhausted: boolean; examined: number };

type RankRequest = {
  physicalTarget: string;
  incarnation: string;
  types: readonly string[];
  limit: number;
  deadline: number;
  continuation?: TypeCollectionRankContinuation;
};

function storedIdentifier(value: string, maxBytes: number): boolean {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxBytes &&
    !value.includes('\0') &&
    value.isWellFormed() &&
    Buffer.byteLength(value) <= maxBytes
  );
}

type RankKey = Awaited<ReturnType<typeof firstSql.run>>[number];

function rankedHit(physicalTarget: string, row: RankKey): RankedHit {
  const route = routeOf(row.id);
  const name = row.name_key[0] === 122 ? null : Buffer.from(row.name_key).toString('utf8', 1);
  if (route === null || !scopeOrderedNameKey(name).equals(row.name_key))
    throw new Error('Invalid published type Collection rank key');
  return {
    id: row.id,
    partition: partitionOf(route),
    index: physicalTarget,
    securityRevision: Number(row.security_revision),
    sort: [Math.abs(row.count_key), name, row.id],
    matched: [],
  };
}

/** Only an exhausted first window can witness a whole type. The caller retains this
 * snapshot for the matching Subject anchors and independent identity mappings. */
export async function readSingleTypePublication(
  client: PoolClient,
  target: string,
  incarnation: string,
  consumer: string,
  type: string,
  limit: number,
) {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !storedIdentifier(type, 512) ||
    !storedIdentifier(target, 255) ||
    !storedIdentifier(incarnation, 128)
  )
    throw new RangeError('Invalid type publication window');
  const values: unknown[] = [];
  const cut = cutSql['~standard'].query;
  const first = firstSql['~standard'].query;
  const publication = appendSql(values, cut.text, cut.encode({ target, incarnation, types: [type] }));
  const members = appendSql(values, first.text, first.encode({ target, incarnation, type, size: limit + 1 }));
  const current = freshnessSql['~standard'].query;
  const freshness = appendSql(values, current.text, current.encode({ consumer }));
  const allocation = appendSql(values, '(0,$1::text,$2::text)', [target, incarnation]);
  const statement = (sql: string) => sql.trimEnd().replace(/;$/, '');
  const { rows } = await client.query<
    {
      ready: boolean;
      job: string | null;
      revision: string;
      digest: string;
      head: number;
      last_value: string;
      is_called: boolean;
      now: Date;
      behind: number;
      oldest: Date | null;
      home: number | null;
      epoch: number | null;
      position: string | null;
    } & (RankKey | { id: null })
  >({
    name: 'search_single_type_publication_v1',
    text: `WITH publication AS MATERIALIZED (${statement(publication)}),
      members AS MATERIALIZED (
        SELECT k.* FROM (${statement(members)}) k WHERE EXISTS (SELECT FROM publication WHERE ready)
      )
      SELECT p.ready,p.revision,j.job,a.digest,a.head,g.last_value,g.is_called,f.now,f.behind,f.oldest,m.*,
        h.partition_no AS home,h.epoch,h.position::text AS position
      FROM publication p CROSS JOIN (${statement(routeZeroReleasePointer())}) a
      CROSS JOIN (${readSearchCanonicalGenerationSql}) g
      CROSS JOIN (${statement(freshness)}) f
      LEFT JOIN search.type_collection_rank_build b
        ON (b.partition_no,b.physical_target,b.incarnation)=${allocation}
        AND b.phase='ready' AND b.release_digest=a.digest
      LEFT JOIN search.generation_publication j
        ON (j.partition_no,j.job)=(b.partition_no,b.publication_job)
        AND j.family='subjects' AND j.phase='active' AND j.fence IS NULL
        AND (j.physical_target,j.native_incarnation)=(b.physical_target,b.incarnation)
      LEFT JOIN members m ON p.ready
      LEFT JOIN LATERAL (
        SELECT partition_no,epoch,position FROM core.partition
        WHERE partition_no=((get_byte(uuid_send(m.id::uuid),10)*256+get_byte(uuid_send(m.id::uuid),11)) >> 4)
          AND write_state='active' AND moved_to IS NULL LIMIT 1
      ) h ON true`,
    values,
  });
  const header = rows[0];
  if (!header?.ready) return;
  if (rows.length > limit) return { exhausted: false as const, examined: rows.length };
  const freshnessCut = freshnessAt(header.now, header.behind, header.oldest);
  if (
    !header.job ||
    !/^[0-9]+$/.test(header.last_value) ||
    (freshnessCut.behind > 0 && Date.now() - freshnessCut.asOf.getTime() > 300_000)
  )
    throw new SearchOperationError('index_not_ready');
  const positions = new Map<number, { epoch: number; position: bigint }>();
  const hits: RankedHit[] = [];
  for (const row of rows) {
    if (row.id === null) continue;
    const hit = rankedHit(target, row);
    if (row.home !== hit.partition || row.epoch === null || row.position === null)
      throw new SearchOperationError('semantic_not_ready');
    positions.set(hit.partition, { epoch: row.epoch, position: BigInt(row.position) });
    hits.push(hit);
  }
  return {
    hits,
    positions,
    exhausted: true as const,
    examined: hits.length,
    cut: {
      target,
      incarnation,
      type,
      job: header.job,
      revision: header.revision,
      release: header.digest,
      head: header.head,
      generation: header.last_value + ':' + Number(header.is_called),
    },
  };
}

/** Both orders use the same published membership. Only serving can authorize a candidate. */
async function readPublishedTypes<Hit extends SearchHit>(
  pool: Pool,
  request: RankRequest,
  read: (client: PoolClient, types: string[]) => Promise<Hit[]>,
): Promise<RankPage<Hit>> {
  const { physicalTarget, incarnation, limit, continuation } = request;
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    request.types.length < 1 ||
    request.types.length > 2 ||
    !storedIdentifier(physicalTarget, 255) ||
    !storedIdentifier(incarnation, 128) ||
    request.types.some((type) => !storedIdentifier(type, 512)) ||
    new Set(request.types).size !== request.types.length
  )
    throw new RangeError('Invalid type Collection rank window');
  const types = [...request.types].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  const expected = continuation?.cut;
  if (
    expected &&
    (expected.physicalTarget !== physicalTarget ||
      expected.incarnation !== incarnation ||
      expected.types.length !== types.length ||
      expected.types.some((item, index) => item.type !== types[index]))
  )
    return { state: 'changed' };
  return withBoundedReadOnlyTransaction(pool, request.deadline, async (client) => {
    const publications = await cutSql.run(client, { target: physicalTarget, incarnation, types });
    if (
      publications.length !== types.length ||
      publications.some((publication, index) => !publication.ready || publication.subject_type !== types[index])
    )
      return { state: expected ? 'changed' : 'unavailable' };
    const cut = {
      physicalTarget,
      incarnation,
      types: publications.map(({ subject_type, revision }) => ({ type: subject_type, revision })),
    };
    if (expected && expected.types.some(({ revision }, index) => revision !== cut.types[index]!.revision))
      return { state: 'changed' };

    const hits = await read(client, types);
    return { state: 'ready', cut, hits: hits.slice(0, limit), exhausted: hits.length <= limit, examined: hits.length };
  });
}

export async function readTypeCollectionRank(pool: Pool, request: RankRequest): Promise<RankPage<RankedHit>> {
  const { physicalTarget, incarnation, limit, continuation } = request;
  const after = continuation?.after;
  if (
    after &&
    (after.length !== 3 ||
      !Number.isSafeInteger(after[0]) ||
      after[0] < 0 ||
      after[0] > 2147483647 ||
      routeOf(after[2]) === null)
  )
    throw new RangeError('Invalid type Collection rank frontier');
  const nameKey = after && scopeOrderedNameKey(after[1]);
  return readPublishedTypes(pool, request, async (client, types) => {
    const hits: RankedHit[] = [];
    for (const type of types) {
      const params = { target: physicalTarget, incarnation, type, size: limit + 1 };
      const rows =
        after && nameKey
          ? await afterSql.run(client, { ...params, count_key: -after[0], name_key: nameKey, subject: after[2] })
          : await firstSql.run(client, params);
      for (const row of rows) hits.push(rankedHit(physicalTarget, row));
    }
    // One native type per Subject. Both streams use the same exclusive raw frontier.
    if (types.length > 1) hits.sort((a, b) => compareScopeOrderedTuple('collections', a.sort, b.sort));
    return hits;
  });
}

/** Visit [start, end) then [beginning, start) exactly once. A continuation's
 * last slot determines which part of the shared index still has work. */
export async function readBookPreview(pool: Pool, request: RankRequest, day: number): Promise<RankPage<PreviewHit>> {
  if (
    request.types.length !== 1 ||
    request.types[0] !== 'schema:Book' ||
    request.limit > 20 ||
    !Number.isInteger(day) ||
    day < 0 ||
    day > 100_000_000
  )
    throw new RangeError('Invalid Book preview');
  const after = request.continuation?.after;
  if (
    after &&
    (after.length !== 2 ||
      !Number.isInteger(after[0]) ||
      after[0] < -2147483648 ||
      after[0] > 2147483647 ||
      routeOf(after[1]) === null)
  )
    throw new RangeError('Invalid Book preview frontier');

  // Spread adjacent UTC days across the signed 32-bit slot space.
  const start = Math.imul(day, 0x9e3779b1);
  const size = request.limit + 1;
  return readPublishedTypes(pool, request, async (client) => {
    const hits: PreviewHit[] = [];
    const { physicalTarget: target, incarnation } = request;
    const order = orderBy`${bookPreview.$slot}, ${bookPreview.$subject}`;
    const seek = async (wrapped: boolean, position?: BookPreviewTuple) => {
      const range = wrapped
        ? sql`${bookPreview.$slot} < ${start}::integer`
        : sql`${bookPreview.$slot} >= ${start}::integer`;
      const predicate = position
        ? where`${range} AND (${bookPreview.$slot}, ${bookPreview.$subject}) > (${position[0]}::integer, ${position[1]}::uuid)`
        : where`${range}`;
      const query = bookPreview.extend(predicate, order, pageLimit(size - hits.length));
      const rows = await query.run(client, { target, incarnation });
      for (const { subject: id, slot, security_revision } of rows) {
        const route = routeOf(id);
        if (route === null || slot === null || !Number.isInteger(slot))
          throw new Error('Invalid published Book preview key');
        hits.push({
          id,
          partition: partitionOf(route),
          index: target,
          securityRevision: Number(security_revision),
          sort: [slot, id],
          matched: [],
        });
      }
    };
    if (after && after[0] < start) await seek(true, after);
    else {
      await seek(false, after);
      if (hits.length < size) await seek(true);
    }
    return hits;
  });
}
