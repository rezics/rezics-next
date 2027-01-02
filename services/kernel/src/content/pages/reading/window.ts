import {
  isBlogDate,
  matchesPageFilter,
  pageFilterGroups,
  type PageQueryFor,
  type PublishedSummary,
} from '@rezics/blog';
import { routeOf } from '../../../route/route.ts';
import { MAX_DOCUMENT_BYTES } from '../../document.ts';
import { invalid, invalidCursor, nextCursor, pageSize, query, readCursor, type PageRead } from '../operation.ts';
import { selection, summary, type Release } from './selection.ts';
import latestQuery from './latest.sql';
import windowQuery from './window.sql';

const candidates = 64;
type Entries = PageQueryFor<'entries'>;
type Candidate = Release & { readable: boolean; fits: boolean; search_text: string | null };

async function range(ctx: PageRead, input: Entries) {
  const seek = {
    since: '-infinity',
    before: 'infinity',
    before_start: 'infinity',
    before_id: '00000000-0000-0000-0000-000000000000',
  };
  if (input.month !== undefined) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month) || input.month.startsWith('0000')) invalid();
    const first = new Date(input.month + '-01T00:00:00Z');
    seek.since = first.toISOString();
    if (first <= ctx.now) {
      first.setUTCMonth(first.getUTCMonth() + 1);
      seek.before = first.toISOString();
    }
  }
  const key = await readCursor(ctx, input, input.op);
  if (key !== null) {
    const [time, id, start] = key.split('|');
    if (!isBlogDate(time) || !isBlogDate(start) || !id || routeOf(id) !== ctx.route) invalidCursor();
    seek.before_start = start;
    seek.before = time;
    seek.before_id = id;
  }
  return seek;
}

// Following shows one optional preview. A complete traversal uses entries and its continuation.
export async function latestBatch(pages: readonly PageRead[]): Promise<Map<string, PublishedSummary>> {
  const result = new Map<string, PublishedSummary>();
  const first = pages[0];
  if (!first) return result;
  if (pages.length > 50 || pages.some((page) => page.tx !== first.tx || page.now.getTime() !== first.now.getTime()))
    throw new RangeError('Following accepts at most fifty Pages from one read');
  const byId = new Map(pages.map((page) => [page.pageId, page]));
  const { rows } = await query<Release & { page_id: string }>(first.tx)(latestQuery, {
    routes: pages.map((page) => page.route),
    ids: pages.map((page) => page.pageId),
    at: first.now.toISOString(),
    size: candidates,
  });
  for (const row of rows) result.set(row.page_id, summary(byId.get(row.page_id)!, row));
  return result;
}

export async function entries(ctx: PageRead, input: Entries) {
  const limit = pageSize(input.limit);
  const groups = pageFilterGroups(ctx.page.classification, input);
  if (!groups) invalid();
  const phrase = input.query?.trim().toLowerCase();
  if (input.query !== undefined && !phrase) invalid();
  const { rows } = await query<Candidate>(ctx.tx)(windowQuery, {
    ...selection(ctx),
    ...(await range(ctx, input)),
    search: !!phrase,
    budget: MAX_DOCUMENT_BYTES,
    size: candidates + 1,
  });
  const items: PublishedSummary[] = [];
  let examined = 0;
  for (const row of rows) {
    if (!row.fits || examined === candidates || items.length === limit) break;
    examined++;
    if (!row.readable || (input.kind && row.kind !== input.kind)) continue;
    if (input.language && row.language.toLowerCase() !== input.language.toLowerCase()) continue;
    if (!matchesPageFilter(row.choices, groups)) continue;
    if (phrase && ![row.title, row.summary, row.search_text].some((text) => text?.toLowerCase().includes(phrase)))
      continue;
    items.push(summary(ctx, row));
  }
  if (examined === rows.length) return { items, next: null };
  // An empty page can still carry progress. Never skip the first over-budget document.
  const last = rows[examined - 1];
  if (!last) throw new Error('Published document exceeds the search window');
  const next = await nextCursor(
    ctx,
    input,
    input.op,
    [last.published_at.toISOString(), last.article_id, last.starts_at.toISOString()].join('|'),
  );
  return { items, next };
}
