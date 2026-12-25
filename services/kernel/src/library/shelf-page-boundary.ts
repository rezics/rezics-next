import { and, pg } from '../database/pg-fragment.ts';
import { ProblemError } from '../http/problem-error.ts';
import { isLegacyEntryState, type ShelfQuery } from './contract/index.ts';
import type { ShelfReadDependencies, ShelfSeek } from './shelf-contract.ts';
import { ShelfReadUnavailableError } from './shelf-reader-unavailable.ts';

// One covered index probe from the nearer edge. Only its last key leaves PostgreSQL.
const probeLimit = 4096;

function shelfPageBoundary(query: ShelfQuery, count: number, page: number) {
  const pages = Math.ceil(count / query.limit);
  const through = count <= 2 * probeLimit ? pages : Math.floor(probeLimit / query.limit) + 1;
  const before = (page - 1) * query.limit;
  // The predecessor is at rank "before" from the head, count - before + 1 from the tail.
  const reverse = count - before + 1 < before;
  return { pages, through, before, reverse, steps: reverse ? count - before + 1 : before };
}

/** Use only inside the admitted owner RR snapshot, with resolved type and current counters. */
export async function locateShelfPage(
  client: Parameters<ShelfReadDependencies['summaryReader']['summary']>[0],
  summaryReader: ShelfReadDependencies['summaryReader'],
  route: number,
  accountId: string,
  query: ShelfQuery,
  page: number,
) {
  const column =
    query.orderBy === 'lastActivity'
      ? pg`activity_at`
      : query.orderBy === 'createdAt'
        ? pg`created_at`
        : query.orderBy === 'finishedAt'
          ? pg`finished_at`
          : null;
  if (
    !column ||
    query.cursor !== undefined ||
    (query.state !== null && !isLegacyEntryState(query.state)) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 2_147_483_647
  )
    throw new ProblemError('invalid_argument');
  const { tabs } = await summaryReader.summary(client, route, accountId, query.typeId);
  const count = tabs[query.state ?? 'all'].shown;
  const { pages, through, before, reverse, steps } = shelfPageBoundary(query, count, page);
  const navigation = { page, pages, through };
  const expected = Math.max(0, Math.min(query.limit, count - before));
  if (page === 1 || page > through) return { navigation, expected, after: null };
  if (steps < 1 || steps > probeLimit) throw new ProblemError('invalid_argument');
  const asc = (query.direction === 'asc') !== reverse;
  const order =
    query.orderBy === 'finishedAt'
      ? asc
        ? pg`ASC NULLS FIRST, subject_id DESC`
        : pg`DESC NULLS LAST, subject_id ASC`
      : asc
        ? pg`ASC, subject_id DESC`
        : pg`DESC, subject_id ASC`;
  const conditions = [pg`route=${route}::integer`, pg`account_id=${accountId}::uuid`];
  if (query.typeId !== null) conditions.push(pg`type_id=${query.typeId}::uuid`);
  if (query.state !== null) conditions.push(pg`state=${query.state}::text`);
  // Project text only after selecting the key, preserving the index order and timestamp precision.
  const statement =
    pg`SELECT subject_id AS "subjectId", COALESCE(to_char(date_key AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), '') AS key
    FROM (SELECT subject_id, ${column} AS date_key FROM library.entry
      WHERE ${and(conditions)}
      ORDER BY ${column} ${order} LIMIT 1 OFFSET ${steps - 1}::integer) boundary`.compile();
  const { rows } = await client.query<ShelfSeek>(statement.text, statement.values);
  if (!rows[0]) throw new (ShelfReadUnavailableError())('missing tracked shelf boundary');
  return { navigation, expected, after: rows[0] };
}
