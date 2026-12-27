import type { Pool, PoolClient } from 'pg';
import { currentReadSnapshot, readLifetimeOptions } from '../access/read-snapshot.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { appendSql } from '../database/pg-parameters.ts';
import { hasPretransactionReadSession, withBoundedReadConnection } from '../database/pool.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { collectionRatingSuffix } from '../rating/collection-changes.ts';
import { routeOf } from '../route/route.ts';
import barrier from './collection-barrier.sql';
import changes from './collection-changes.sql';
import { prepareDirectIdentitySubjectScope } from './identity-subject-scope.ts';

type Visit = Readonly<{ pool: Pool; deadline: number; charge(work: WorkDimensions): void }>;
type Change = Readonly<{ stamp: string; id: string }>;
type Suffix = ReturnType<typeof collectionRatingSuffix>;
type KeywordScope = ReturnType<typeof prepareDirectIdentitySubjectScope>;
/** Includes the writer-turn sequence in the common lineage proof. */
export const COLLECTION_CHANGE_SUFFIX_POINTS = 13;
type SemanticRow = {
  lineage: string | null;
  reset: boolean;
  changes: unknown;
  keyword_scope?: Parameters<KeywordScope['decode']>[0] | null;
};
export type ChangeBatch = Readonly<{
  lineage: string;
  reset: boolean;
  changes: readonly Change[];
  scores?: ReturnType<Suffix['decode']>;
  keywordBasis?: string;
}>;

function unavailable(): never {
  throw new ProblemError('index_not_ready');
}

function requireStamp(value: unknown): string {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(value) || BigInt(value) > 9223372036854775807n)
    unavailable();
  return value;
}

function requireLineage(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) unavailable();
  return value;
}

// The caller may lease one backend for a sequence of independent statements.
// Never borrow an older repeatable-read snapshot or an active command.
async function observe<T>(
  { pool, deadline, charge }: Visit,
  limit: number,
  read: (client: PoolClient) => Promise<T>,
  plan?: { sql: string; suffix: Suffix | undefined; scope: KeywordScope | undefined },
): Promise<T> {
  if (currentReadSnapshot(pool) || hasPretransactionReadSession(pool)) unavailable();
  // One direct point pays for source (4), both owners (2), group (4),
  // visible subject and membership (3), and the reverse redirect probe (1).
  const identity = plan?.scope ? 14 : 0;
  const rated = plan?.suffix;
  // System identity, topology, restore and local domain, allocator configuration
  // and issuance, or one routed loss probe and one bounded change seek.
  // All observations pin the turn sequence. Opening also pays for leader
  // election, both lane probes and rotation even on a busy attempt.
  const controls = plan ? COLLECTION_CHANGE_SUFFIX_POINTS : 16;
  charge({
    candidateKeys: 0,
    nativeRows: controls + 4 + limit + identity + (rated ? rated.rows + limit : 0),
    identityMetadataRows: identity,
    emptySeeks: (limit ? 3 : 1) + identity + (rated?.points ?? 0),
    nativePoints: controls + identity + (rated?.points ?? 0),
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(plan?.sql ?? barrier) + 512 + 80 * limit + (rated?.bytes ?? 0) + (identity ? 8192 : 0),
  });
  try {
    return await withBoundedReadConnection(
      pool,
      deadline,
      (client) => {
        if (client.getTransactionStatus() !== 'I') unavailable();
        return read(client);
      },
      readLifetimeOptions,
    );
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'index_not_ready') throw error;
    unavailable();
  }
}

export async function openCollectionBarrier(input: Visit): Promise<{ lineage: string; stamp: string | null }> {
  return observe(input, 0, async (client) => {
    const { rows } = await client.query<{ lineage: string | null; stamp: string | null }>(barrier.sql);
    const row = rows[0];
    if (rows.length !== 1 || !row || row.stamp === '0') unavailable();
    return { lineage: requireLineage(row.lineage), stamp: row.stamp === null ? null : requireStamp(row.stamp) };
  });
}

// The two bounded suffixes share the placement check and one fresh snapshot.
// Attach the Semantic aggregate exactly once. Preserve Rating's native column
// positions and order its text stamps numerically, including a null sentinel.
function ratedStatement(catalogue: string, suffix: Suffix, values: unknown[]) {
  const scores = appendSql(values, suffix.sql.trim().replace(/;$/, ''), suffix.values);
  return `WITH scores AS MATERIALIZED (${scores})
    SELECT CASE WHEN row_number() OVER (ORDER BY scores.stamp::bigint) = 1
           THEN (SELECT row_to_json(s)::text FROM (${catalogue}) s)
           END AS catalogue, scores.*
    FROM scores ORDER BY scores.stamp::bigint`;
}

/** Includes the caller's sentinel. Text uses public statement names and therefore needs statements too. */
export async function readCollectionChanges(
  input: Visit & {
    after: string;
    limit: number;
    statements: boolean;
    rating?: 'global' | { realm: string };
    keyword?: string;
  },
): Promise<ChangeBatch> {
  const { after, limit, statements, rating, keyword } = input;
  if (!Number.isInteger(limit) || limit < 1 || limit > 101 || typeof statements !== 'boolean') unavailable();
  if (keyword !== undefined && (!statements || routeOf(keyword) === null)) unavailable();
  const since = requireStamp(after);
  const values = nativeQueryValues(changes, { since, max_keys: limit, include_statements: statements });
  let catalogue = changes.sql.trim().replace(/;$/, '');
  const scope = keyword === undefined ? undefined : prepareDirectIdentitySubjectScope(keyword);
  if (scope) {
    // The redirect writer stamps its origin. Every incoming chain has a last
    // edge to this target, possibly on another home or since superseded.
    const target = appendSql(values, '$1::uuid', [keyword]);
    const point = appendSql(values, scope.text, scope.values);
    catalogue = `SELECT c.*, CASE WHEN NOT EXISTS (SELECT 1 FROM semantic.redirect WHERE target=${target})
      THEN (SELECT row_to_json(p) FROM (${point}) p) END AS keyword_scope FROM (${catalogue}) c`;
  }
  const suffix = rating === undefined ? undefined : collectionRatingSuffix({ after, limit, rating });
  const sql = suffix ? ratedStatement(catalogue, suffix, values) : catalogue;
  return observe(
    input,
    limit,
    async (client) => {
      let rows: SemanticRow[];
      let scores: ChangeBatch['scores'];
      if (suffix) {
        const packet = await client.query<(string | null)[]>({
          text: sql,
          values,
          rowMode: 'array',
          types: { getTypeParser: () => (value: string) => value },
        });
        const body = packet.rows[0]?.[0];
        if (!body || packet.rows.length > limit || packet.rows.some((row, i) => i > 0 && row[0] !== null))
          unavailable();
        rows = [JSON.parse(body)];
        scores = suffix.decode(packet.rows.map((row) => row.slice(1)));
      } else {
        rows = (await client.query<SemanticRow>(sql, values)).rows;
      }
      const row = rows[0];
      if (
        rows.length !== 1 ||
        !row ||
        typeof row.reset !== 'boolean' ||
        !Array.isArray(row.changes) ||
        row.changes.length > limit
      )
        unavailable();
      const lineage = requireLineage(row.lineage);
      const entries: Change[] = [];
      let previous = BigInt(since);
      for (const entry of row.changes) {
        if (!Array.isArray(entry) || entry.length !== 3) unavailable();
        const [value, route, id] = entry;
        const stamp = requireStamp(value);
        if (BigInt(stamp) <= previous || !Number.isInteger(route) || typeof id !== 'string' || routeOf(id) !== route)
          unavailable();
        previous = BigInt(stamp);
        entries.push({ stamp, id });
      }
      const direct = scope && row.keyword_scope && scope.decode(row.keyword_scope);
      const singleton = direct && direct.state === 'ready' && direct.terminal === keyword && direct.count === 1;
      return {
        lineage,
        reset: row.reset,
        changes: entries,
        ...(scores && { scores }),
        ...(singleton && { keywordBasis: direct.basis }),
      };
    },
    { sql, suffix, scope },
  );
}
