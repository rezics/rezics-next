import type { Pool } from 'pg';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { SearchHit } from './query.ts';
import {
  compareScopeOrderedTuple,
  scopeOrderedNameKey,
  type ScopeNameSortTuple,
  type ScopeCollectionsSortTuple,
} from './scope-ordered.ts';
import afterSql from './type-collection-rank-after.sql';
import firstNameSql from './type-name-rank-first.sql';
import afterNameSql from './type-name-rank-after.sql';
import cutSql from './type-collection-rank-cut.sql';
import firstSql from './type-collection-rank-first.sql';

export type TypeCollectionRankCut = Readonly<{
  physicalTarget: string;
  incarnation: string;
  types: readonly Readonly<{ type: string; revision: string }>[];
}>;

export type TypeCollectionRankContinuation = Readonly<{
  cut: TypeCollectionRankCut;
  /** Last raw tuple consumed by the caller, excluding unused lookahead. */
  after: ScopeCollectionsSortTuple | ScopeNameSortTuple;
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

type RankedHit = Omit<SearchHit, 'sort'> & { sort: [number, string | null, string] | [string | null, string] };
type RankPage =
  | { state: 'changed' | 'unavailable' }
  | { state: 'ready'; cut: TypeCollectionRankCut; hits: RankedHit[]; exhausted: boolean; examined: number };

type RankRequest = {
  physicalTarget: string;
  incarnation: string;
  types: readonly string[];
  limit: number;
  deadline: number;
  order?: 'name' | 'collections';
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

/** Read the published candidate order. Current disclosure and release checks belong to serving. */
export async function readTypeCollectionRank(pool: Pool, request: RankRequest): Promise<RankPage> {
  const { physicalTarget, incarnation, limit, continuation, order = 'collections' } = request;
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
  const after = continuation?.after;
  if (after && (after.length !== (order === 'name' ? 2 : 3) || routeOf(after.at(-1) as string) === null))
    throw new RangeError('Invalid type rank frontier');
  if (after?.length === 3 && (!Number.isSafeInteger(after[0]) || after[0] < 0 || after[0] > 2147483647))
    throw new RangeError('Invalid Collection count');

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

    const hits: RankedHit[] = [];
    for (const type of types) {
      const params = { target: physicalTarget, incarnation, type, size: limit + 1 };
      const rows: readonly { id: string; name_key: Uint8Array; security_revision: string; count_key?: number }[] =
        order === 'name'
          ? after?.length === 2
            ? await afterNameSql.run(client, { ...params, name_key: scopeOrderedNameKey(after[0]), subject: after[1] })
            : await firstNameSql.run(client, params)
          : after?.length === 3
            ? await afterSql.run(client, {
                ...params,
                count_key: -after[0],
                name_key: scopeOrderedNameKey(after[1]),
                subject: after[2],
              })
            : await firstSql.run(client, params);
      for (const row of rows) {
        const route = routeOf(row.id);
        const name = row.name_key[0] === 122 ? null : Buffer.from(row.name_key).toString('utf8', 1);
        if (route === null || !scopeOrderedNameKey(name).equals(row.name_key))
          throw new Error('Invalid published type Collection rank key');
        hits.push({
          id: row.id,
          partition: partitionOf(route),
          index: physicalTarget,
          securityRevision: Number(row.security_revision),
          sort: row.count_key === undefined ? [name, row.id] : [Math.abs(row.count_key), name, row.id],
          matched: [],
        });
      }
    }
    // One native type per Subject. Both streams use the same exclusive raw frontier.
    if (types.length > 1) hits.sort((a, b) => compareScopeOrderedTuple(order, a.sort, b.sort));
    return { state: 'ready', cut, hits: hits.slice(0, limit), exhausted: hits.length <= limit, examined: hits.length };
  });
}
