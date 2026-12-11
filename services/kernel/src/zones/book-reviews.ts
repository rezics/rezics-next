import type { FilterDocument } from '@rezics/filter';
import { readAccountDiscoverySummaries } from '../access/account-discovery-source.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import {
  createReviewDiscoverySource,
  REVIEW_DISCOVERY_CANDIDATE_FACTOR,
  REVIEW_DISCOVERY_MAX_PAGE_CANDIDATES,
  ReviewDiscoverySourceError,
  type RecentReview,
  type RecentReviewKey,
  type RecentReviewSource,
} from '../content/review-discovery.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  createZoneMembership,
  zoneCursorFailure,
  zoneDigest,
  zoneUnavailable,
  type ZoneSourceDependencies,
} from './membership.ts';

export type BookReviewRow = RecentReviewKey & {
  workId: string;
  workTitle: string;
  author: string;
  excerpt: string;
};
type Labels = (ids: readonly string[]) => Promise<ReadonlyMap<string, string>>;
type BookReviewRead = {
  source: RecentReviewSource;
  works: Labels;
  authors: Labels;
  limit: number;
  after: RecentReviewKey | null;
};

const ids = (values: readonly string[]) => [...new Set(values)];

/** A seek limit bounds work only. Rejected candidates never occupy a display slot.
 * The private frontier is the last examined key, even if its thread later disappears. */
export async function readBookReviews({ source, works, authors, limit, after }: BookReviewRead) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 12) throw new RangeError('Expected one to twelve book reviews');
  const candidates = await source.recentCandidates(after, REVIEW_DISCOVERY_MAX_PAGE_CANDIDATES + 1);
  const bound = Math.min(candidates.length, REVIEW_DISCOVERY_MAX_PAGE_CANDIDATES);
  const selected: RecentReview[] = [];
  let examined = 0;
  while (examined < bound && selected.length < limit) {
    const size = Math.min(bound - examined, limit * REVIEW_DISCOVERY_CANDIDATE_FACTOR);
    const batch = candidates.slice(examined, examined + size);
    const scoped = await works(ids(batch.map((row) => row.workId)));
    const admitted = batch.filter((row) => scoped.has(row.workId));
    const hydrated = admitted.length ? await source.hydrateRecent(admitted) : [];
    const byThread = new Map(hydrated.map((row) => [row.threadId, row]));
    const labels = hydrated.length ? await authors(ids(hydrated.map((row) => row.authorId))) : null;
    for (const candidate of batch) {
      examined++;
      const row = byThread.get(candidate.threadId);
      if (!row || !labels?.get(row.authorId)) continue;
      selected.push(row);
      if (selected.length === limit) break;
    }
  }
  const rows: BookReviewRow[] = [];
  if (selected.length) {
    // No cached excerpts, bylines or source membership survive the intervening owner reads.
    const titles = await works(ids(selected.map((row) => row.workId)));
    const current = await source.hydrateRecent(selected);
    const byThread = new Map(current.map((row) => [row.threadId, row]));
    const names = await authors(ids(current.map((row) => row.authorId)));
    for (const { threadId, workId, publishedAt } of selected) {
      const row = byThread.get(threadId);
      const author = row && names.get(row.authorId);
      const workTitle = titles.get(workId);
      if (!row || !author || !workTitle) return zoneUnavailable();
      rows.push({ threadId, workId, publishedAt, author, workTitle, excerpt: row.excerpt });
    }
  }
  const last = candidates[examined - 1];
  const next = last && examined < candidates.length ? { publishedAt: last.publishedAt, threadId: last.threadId } : null;
  return { rows, next };
}

export type ZoneBookReviewsInput = Pick<
  Parameters<typeof createZoneMembership>[1],
  'actor' | 'at' | 'deadline' | 'sources' | 'work'
> & {
  filter: FilterDocument;
  limit: number;
  position?: string | null;
  languages?: readonly string[];
};

/** Internal Books producer. The page owner supplies the admitted works descriptor and release gate. */
export async function readZoneBookReviews(
  dependencies: ZoneSourceDependencies & { tokens: KeyRing },
  input: ZoneBookReviewsInput,
): Promise<{ rows: BookReviewRow[]; next: string | null }> {
  const { actor, at, deadline, sources, work, filter, limit, position, languages } = input;
  requireAccessDeadline(deadline);
  const membership = await createZoneMembership(dependencies, { actor, at, deadline, sources, work, filter });
  const binding = {
    route: 'zone.books.reviews',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: { scope: membership.basis, limit, languages: zoneDigest(languages ?? []) },
  };
  let after: RecentReviewKey | null = null;
  if (position != null) {
    const cursor = await decodeListCursor(dependencies.tokens, binding, position, dependencies.clock());
    if (!cursor.ok) return zoneCursorFailure(cursor.reason);
    const [publishedAt, threadId] = cursor.after;
    if (
      cursor.epoch !== 1 ||
      cursor.after.length !== 2 ||
      typeof publishedAt !== 'string' ||
      typeof threadId !== 'string'
    )
      return zoneCursorFailure('invalid');
    after = { publishedAt, threadId };
  }
  if (!membership.streams.length) return { rows: [], next: null };
  const anonymous = { actor: { kind: 'anonymous' as const }, deadline };
  const source = createReviewDiscoverySource(dependencies, () => anonymous);
  const options = languages ? { languages } : {};
  let titlesCurrent: () => Promise<boolean> = async () => false;
  try {
    const page = await readBookReviews({
      source: {
        recentCandidates: (key, size) =>
          work.bounded(
            { statements: key ? 2 : 1, candidateKeys: size, nativeRows: size, bytes: size * 160 },
            () => source.recentCandidates(key, size),
            (rows) => ({
              statements: key ? 2 : 1,
              candidateKeys: rows.length,
              nativeRows: rows.length,
              bytes: rows.length * 160,
            }),
          ),
        hydrateRecent: source.hydrateRecent,
      },
      limit,
      after,
      async works(keys) {
        const admitted: string[] = [];
        for (const id of keys) {
          const verdict = await membership.contains(id);
          if (verdict.value === 'not_proven') return zoneUnavailable();
          if (verdict.value) admitted.push(id);
        }
        const titles = new Map<string, string>();
        if (!admitted.length) return titles;
        const observation = await readSubjectSummaryObservation(
          { ...dependencies, actor, deadline },
          admitted,
          options,
        );
        for (const id of admitted) {
          const summary = observation.summaries.get(id);
          if (summary?.id === id && summary.types.includes('schema:Book') && summary.label?.value)
            titles.set(id, summary.label.value);
        }
        titlesCurrent = observation.current;
        return titles;
      },
      async authors(keys) {
        const summaries = await readAccountDiscoverySummaries({ ...dependencies, ...anonymous }, keys, options);
        const names = new Map<string, string>();
        for (const [id, summary] of summaries) {
          const name = summary?.displayName?.trim() || (summary?.handle ? '@' + summary.handle : null);
          if (name) names.set(id, name);
        }
        return names;
      },
    });
    // Check the last (selected works) observation after Content and Accounts have finished.
    if (page.rows.length && !(await titlesCurrent())) return zoneUnavailable();
    const next = page.next
      ? await encodeListCursor(
          dependencies.tokens,
          binding,
          { epoch: 1, after: [page.next.publishedAt, page.next.threadId] },
          dependencies.clock(),
        )
      : null;
    requireAccessDeadline(deadline);
    return { rows: page.rows, next };
  } catch (error) {
    if (error instanceof ReviewDiscoverySourceError) return zoneUnavailable();
    throw error;
  }
}
