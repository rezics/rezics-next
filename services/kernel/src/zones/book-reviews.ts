import type { FilterDocument } from '@rezics/filter';
import { readAccountDiscoverySummaries } from '../access/account-discovery-source.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type {
  RecentReviewCandidate,
  RecentReviewKey,
  RecentReviewSource,
  ZoneBookContentPort,
} from './book-content-port.ts';
import {
  createZoneMembership,
  zoneCursorFailure,
  zoneDigest,
  zoneUnavailable,
  type ZoneSourceDependencies,
  type ZoneWork,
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
  bounds: ZoneBookContentPort['reviewBounds'];
  work?: Pick<ZoneWork, 'allowance' | 'bounded'>;
  works: Labels;
  authors: Labels;
  limit: number;
  after: RecentReviewKey | null;
  retained?: readonly RecentReviewCandidate[];
};

const ids = (values: readonly string[]) => [...new Set(values)];

function precedes(left: RecentReviewKey, right: RecentReviewKey) {
  return (
    left.publishedAt > right.publishedAt || (left.publishedAt === right.publishedAt && left.threadId < right.threadId)
  );
}

const CANDIDATE_BYTES = 160;

async function seekReviews(
  source: RecentReviewSource,
  key: RecentReviewKey | null,
  work: BookReviewRead['work'],
  maxPageCandidates: number,
) {
  const maximum = maxPageCandidates + 1;
  if (!work) return { candidates: await source.recentCandidates(key, maximum), bound: maximum - 1 };
  const { remaining } = work.allowance();
  const statements = key ? 2 : 1;
  const size = Math.min(
    maximum,
    remaining.candidateKeys,
    remaining.nativeRows,
    Math.floor(remaining.bytes / CANDIDATE_BYTES),
  );
  // One key is lookahead. A smaller reservation must not certify exhaustion or strand the cursor.
  if (size < 2 || remaining.statements < statements) return zoneUnavailable();
  const candidates = await work.bounded(
    { statements, candidateKeys: size, nativeRows: size, bytes: size * CANDIDATE_BYTES },
    () => source.recentCandidates(key, size),
    // Dispatched native rows remain charged at the admitted bound, even on an empty tail.
    (rows) => ({ candidateKeys: rows.length, bytes: rows.length * CANDIDATE_BYTES }),
  );
  return { candidates, bound: size - 1 };
}

/** A seek limit bounds work only. Rejected candidates never occupy a display slot.
 * The private frontier is the last examined key, even if its thread later disappears. */
export async function readBookReviews(input: BookReviewRead) {
  const { source, bounds, work, works, authors, limit, after, retained = [] } = input;
  if (!Number.isInteger(limit) || limit < 1 || limit > 12) throw new RangeError('Expected one to twelve book reviews');
  if (
    retained.length > limit ||
    ids(retained.map((row) => row.threadId)).length !== retained.length ||
    retained.some(
      (row, index) => (index > 0 && !precedes(retained[index - 1]!, row)) || (after && precedes(after, row)),
    )
  )
    return zoneCursorFailure('invalid');

  // Only owner-confirmed opening keys can survive preparation. Never take presentation
  // from a previous response, even if the caller passes a structurally larger object.
  async function disclose(batch: readonly RecentReviewCandidate[]) {
    const titles = await works(ids(batch.map((row) => row.workId)));
    const admitted = batch.filter((row) => titles.has(row.workId));
    const current = admitted.length ? await source.hydrateRecent(admitted) : [];
    const names = current.length ? await authors(ids(current.map((row) => row.authorId))) : null;
    const byThread = new Map(current.map((row) => [row.threadId, row]));
    const rows = new Map<string, BookReviewRow>();
    for (const { threadId, workId, publishedAt } of admitted) {
      const review = byThread.get(threadId);
      if (!review?.excerpt || review.workId !== workId || review.publishedAt !== publishedAt) continue;
      const author = names?.get(review.authorId);
      const workTitle = titles.get(workId);
      if (author && workTitle)
        rows.set(threadId, { threadId, workId, publishedAt, workTitle, author, excerpt: review.excerpt });
    }
    return rows;
  }

  const prior = retained.map(({ threadId, workId, publishedAt }) => ({ threadId, workId, publishedAt }));
  const selected: RecentReviewCandidate[] = [];
  if (prior.length) {
    const current = await disclose(prior);
    selected.push(...prior.filter((row) => current.has(row.threadId)));
  }
  const { candidates, bound: capacity } =
    selected.length === limit
      ? { candidates: [], bound: 0 }
      : await seekReviews(source, after ?? prior.at(-1) ?? null, work, bounds.maxPageCandidates);
  const bound = Math.min(candidates.length, capacity);
  let examined = 0;
  while (examined < bound && selected.length < limit) {
    const size = Math.min(bound - examined, (limit - selected.length) * bounds.candidatesPerResult);
    const batch = candidates.slice(examined, examined + size);
    const current = await disclose(batch);
    for (const candidate of batch) {
      examined++;
      if (!current.has(candidate.threadId)) continue;
      selected.push(candidate);
      if (selected.length === limit) break;
    }
  }
  // Recheck the entire prefix together after the intervening owner reads.
  const rows = selected.length ? [...(await disclose(selected)).values()] : [];
  if (rows.length !== selected.length) return zoneUnavailable();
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
  retained?: readonly RecentReviewCandidate[];
  languages?: readonly string[];
};

/** Internal Books producer. The page owner supplies the admitted works descriptor and release gate. */
export async function readZoneBookReviews(
  dependencies: ZoneSourceDependencies & { tokens: KeyRing },
  input: ZoneBookReviewsInput,
  content: ZoneBookContentPort,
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
  const source = content.reviews(dependencies, () => anonymous);
  const options = languages ? { languages } : {};
  let titlesCurrent: () => Promise<boolean> = async () => false;
  try {
    const page = await readBookReviews({
      source,
      bounds: content.reviewBounds,
      work,
      limit,
      after,
      ...(input.retained ? { retained: input.retained } : {}),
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
    if (content.isReviewSourceError(error)) return zoneUnavailable();
    throw error;
  }
}
