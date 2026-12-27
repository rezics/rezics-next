import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';

function unavailable(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

type Change = Readonly<{ stamp: string; id: string }>;
type Batch = Readonly<{ reset: boolean; changes: readonly Change[] }>;
const width = 100;
export const COLLECTION_CHANGE_LOOKAHEAD = width + 1;

export function changeStamp(value: unknown): bigint {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value)) unavailable();
  const n = BigInt(value);
  if (n > 9_223_372_036_854_775_807n) unavailable();
  return n;
}

function checked(batch: Batch, after: bigint) {
  if (batch.reset) throw new ProblemError('search_restart_required');
  if (batch.reset !== false || !Array.isArray(batch.changes) || batch.changes.length > COLLECTION_CHANGE_LOOKAHEAD)
    unavailable();
  let prior = after;
  return batch.changes.map((row: Change) => {
    const n = changeStamp(row.stamp);
    if (n <= prior || routeOf(row.id) === null) unavailable();
    prior = n;
    return { n, id: row.id };
  });
}

/**
 * Both streams use a single stamp sequence. If either overflows, only a verified
 * prefix of their merge can be saved. A later overwrite may move a key beyond
 * the opening barrier, so inspect it too but never advance past the barrier.
 */
export function collectionChangePrefix(
  semantic: Batch,
  scores: Batch | undefined,
  after: bigint,
  barrier: bigint,
  foreign: boolean | { keyword: string },
) {
  const rows = checked(semantic, after);
  if (foreign && (foreign === true ? rows.length : rows.some((row) => row.id === foreign.keyword)))
    throw new ProblemError('search_restart_required');
  if (scores) rows.push(...checked(scores, after));
  rows.sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
  if (rows.some((row, i) => i > 0 && rows[i - 1]!.n === row.n)) unavailable();
  const prefix = rows.slice(0, width);
  const ids = [...new Set(prefix.map((row) => row.id))];
  if (rows.length <= width) return { ids, through: null };
  const last = prefix.at(-1)!.n;
  return { ids, through: last < barrier ? last : barrier };
}
