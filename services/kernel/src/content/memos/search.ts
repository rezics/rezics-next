import type { AccessClient } from '../../request/access.ts';
import { pg } from '../../database/pg-fragment.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { KnowledgeInvalidInputError, type KnowledgePageInput } from '../knowledge-model.ts';
import {
  foldMemoText,
  memoInstant,
  MEMO_QUERY_LENGTH,
  MEMO_SEARCH_WINDOW,
  MEMO_TEXT_BYTES,
  MEMO_TAG_PAGE,
  memoTagKey,
} from './organization.ts';
import type { MemoSummaryRow } from './store.ts';
import tagPage from './tag-page.sql';
import dayCounts from './day-counts.sql';
import searchPage from './search-page.sql';

export type MemoSearch = KnowledgePageInput & {
  topic?: { memoId: string; versionId: string; slot: number; proof: string };
  reference?: { sourceMemoId: string; targetMemoId: string };
  relations?: { memoId: string; direction: 'outgoing' | 'incoming' };
  tagLookup?: { prefix: string; after?: string };
  dayBounds?: string[];
  q?: string;
  tag?: string;
  tasks?: 'open' | 'done' | 'any';
  pinned?: boolean;
  from?: string;
  until?: string;
  order?: 'newest' | 'oldest';
};

export async function findMemoTags(client: AccessClient, route: number, owner: string, input: MemoSearch) {
  const lookup = input.tagLookup;
  if (!lookup || Object.keys(input).length !== 1) throw new KnowledgeInvalidInputError();
  const prefix = lookup.prefix === '' ? '' : memoTagKey(lookup.prefix);
  const after = lookup.after === undefined ? undefined : memoTagKey(lookup.after);
  if (after && !after.startsWith(prefix)) throw new KnowledgeInvalidInputError();
  // Under C collation U+0001 is the smallest non-NUL suffix. Even extensions of the last key still qualify.
  const params = nativeQueryValues(tagPage, {
    route,
    owner,
    prefix,
    start_key: after ? after + '\u0001' : prefix,
    size: MEMO_TAG_PAGE + 1,
  });
  const { rows } = await client.query<{ label: string }>(tagPage.sql, params);
  return { labels: rows.slice(0, MEMO_TAG_PAGE).map(({ label }) => label), more: rows.length > MEMO_TAG_PAGE };
}

export async function countMemoDays(client: AccessClient, route: number, owner: string, input: MemoSearch) {
  const bounds = input.dayBounds;
  if (!Array.isArray(bounds) || bounds.length < 2 || bounds.length > 32 || Object.keys(input).length !== 1)
    throw new KnowledgeInvalidInputError();
  // Local days may change length or repeat across a date line shift.
  const hour = 3_600_000;
  const times = bounds.map((value) => Date.parse(memoInstant(value)));
  for (let i = 1; i < times.length; i++) {
    const duration = times[i]! - times[i - 1]!;
    if (duration <= 0 || duration > 48 * hour || times[i]! - times[0]! > 32 * 24 * hour)
      throw new KnowledgeInvalidInputError();
  }
  const params = nativeQueryValues(dayCounts, { route, owner, starts: bounds.slice(0, -1), ends: bounds.slice(1) });
  const { rows } = await client.query<{ total: number }>(dayCounts.sql, params);
  if (rows.length !== bounds.length - 1) throw new Error('Incomplete memo day counts');
  return rows.map(({ total }) => total);
}

export function memoFilters(input: MemoSearch) {
  const tasks = input.tasks ?? null;
  if (tasks !== null && tasks !== 'open' && tasks !== 'done' && tasks !== 'any') throw new KnowledgeInvalidInputError();
  const from = input.from === undefined ? null : memoInstant(input.from);
  const until = input.until === undefined ? null : memoInstant(input.until);
  if (from && until && from >= until) throw new KnowledgeInvalidInputError();
  const term = input.q === undefined ? null : foldMemoText(input.q);
  if (
    input.q !== undefined &&
    (!term || /[\p{Cc}\p{Cs}]/u.test(term) || Array.from(input.q).length > MEMO_QUERY_LENGTH)
  )
    throw new KnowledgeInvalidInputError();
  return {
    from,
    until,
    order: input.order ?? 'newest',
    pinned: input.pinned ?? null,
    term,
    tasks,
    tag: input.tag === undefined ? null : memoTagKey(input.tag),
  };
}

type Filters = ReturnType<typeof memoFilters>;
type Window = { route: number; before_at: string; before_id: string; size: number };
type Candidate = { memo_id: string; time_key: string; bytes: number };

/** Seek one population in priority order: tag, checklist, pin, all. Intersect the rest on bounded heads.
 * The range and direction must be inside the candidate limit for both forward and reverse index scans. */
function candidates(owner: string, filters: Filters, page: Window, budget: number) {
  const ascending = filters.order === 'oldest';
  const direction = ascending ? pg`ASC` : pg`DESC`;
  const comparison = ascending ? pg`>` : pg`<`;
  const tagged = filters.tag !== null;
  const source = tagged ? pg`content.knowledge_memo_tag` : pg`content.knowledge_memo`;
  const activeHead = pg`s.deleted_at IS NULL AND s.purge_started_at IS NULL`;
  let active = activeHead;
  if (tagged) active = pg`s.tag_key=${filters.tag}::text`;
  else if (filters.tasks !== null) {
    active = pg`${activeHead} AND s.task_total > 0`;
    if (filters.tasks !== 'any')
      active = pg`${active} AND (CASE WHEN s.task_open > 0 THEN 'open' ELSE 'done' END)=${filters.tasks}::text`;
  } else if (filters.pinned !== null) active = pg`${activeHead} AND s.pinned=${filters.pinned}::boolean`;

  const route = pg`${page.route}::integer`;
  const account = pg`${owner}::uuid`;
  // octet_length on a toasted value reads its size without fetching the text.
  const bytes =
    filters.term === null
      ? pg`0`
      : pg`COALESCE((
    SELECT octet_length(m.folded_text)
    FROM content.knowledge_memo m
    WHERE m.route=${route} AND m.owner_account_id=${account} AND m.memo_id=c.memo_id
      AND m.deleted_at IS NULL AND m.purge_started_at IS NULL
  ),0)`;
  return pg`
    WITH candidates AS MATERIALIZED (
      SELECT s.memo_id,s.captured_at FROM ${source} s
      WHERE s.route=${route} AND s.owner_account_id=${account} AND ${active}
        AND s.captured_at >= ${filters.from ?? '-infinity'}::timestamptz
        AND s.captured_at < ${filters.until ?? 'infinity'}::timestamptz
        AND (s.captured_at,s.memo_id) ${comparison} (${page.before_at}::timestamptz,${page.before_id}::uuid)
      ORDER BY s.captured_at ${direction},s.memo_id ${direction} LIMIT ${budget + 1}::integer
    )
    SELECT c.memo_id, ${bytes} AS bytes,
           to_char(c.captured_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time_key
    FROM candidates c ORDER BY c.captured_at ${direction},c.memo_id ${direction}`.compile();
}

export async function searchMemoWindow(
  client: AccessClient,
  owner: string,
  filters: Filters,
  page: Window,
  subject: string | null,
) {
  const populations = [filters.tag, filters.tasks, filters.pinned].filter((value) => value !== null);
  const budget =
    subject !== null || filters.term !== null || populations.length > 1 ? MEMO_SEARCH_WINDOW : page.size - 1;
  const query = candidates(owner, filters, page, budget);
  const keys = (await client.query<Candidate>(query.text, query.values)).rows;
  const ids: string[] = [];
  let bytes = 0;
  for (const key of keys) {
    if (ids.length === budget || bytes + key.bytes > MEMO_TEXT_BYTES) break;
    ids.push(key.memo_id);
    bytes += key.bytes;
  }
  if (!ids.length && keys.length) throw new Error('Memo projection exceeds the search window');
  const rows = ids.length
    ? (
        await client.query<MemoSummaryRow & { ordinal: number }>(
          searchPage.sql,
          nativeQueryValues(searchPage, {
            route: page.route,
            owner,
            ids,
            subject,
            pin: filters.pinned,
            tasks: filters.tasks,
            term: filters.term,
            size: page.size,
          }),
        )
      ).rows
    : [];
  // Leave the first unreturned match for the next call. A sparse page can consume its whole range.
  const limit = page.size - 1;
  const examined = rows.length > limit ? rows[limit]!.ordinal - 1 : ids.length;
  const last = examined < keys.length ? keys[examined - 1] : undefined;
  return { rows: rows.slice(0, limit), examined, last };
}
