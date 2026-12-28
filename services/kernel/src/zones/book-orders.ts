import type { BookFeedRead } from '@rezics/composition';
import { parseFilter, type FilterDocument } from '@rezics/filter';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { listHostedChapterReleases, readHostedBookSerialStarts } from '../content/index.ts';
import { HOSTED_PAGE_LIMIT } from '../content/contract/hosted-chapters-limits.ts';
import { withQueryAccounting } from '../database/pool.ts';
import { taggedDataBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import { BOOK_ORDER_CAPACITY, readBookOrder, readBookOrderRatings, type BookOrderSource } from '../search/index.ts';
import { zeroScopeWork } from '../search/contract/index.ts';
import { searchOperationProblem } from '../search/http/operation-problems.ts';
import { resolveBookPublicationScheme, type BookPublicationScheme } from '../semantic/book-lifecycle.ts';
import { readBookLifecycle, readFirstBookListing } from '../semantic/book-lifecycle-reader.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  createZoneMembership,
  zoneDigest,
  zoneUnavailable,
  type ZoneMembership,
  type ZoneSourceDependencies,
  type ZoneWork,
} from './membership.ts';
import type { ZonePagePosition } from './page-work.ts';
import { advanceZoneUnion, initialUnionPosition, revalidateZoneUnion } from './union.ts';

type Dependencies = ZoneSourceDependencies & {
  tokens: KeyRing;
  bookPublicationScheme?: BookPublicationScheme;
};
type Input = Pick<Parameters<typeof createZoneMembership>[1], 'actor' | 'at' | 'deadline' | 'sources' | 'work'> & {
  descriptor: BookFeedRead;
  filter: FilterDocument;
  position: ZonePagePosition;
};

// Content resolves the canonical stream and withholds ambiguous or undisclosed publications.
const canonicalStreams = (ids: readonly string[]) => ids.map((workId) => ({ workId, editionId: null, language: null }));

function bookFilter(filter: FilterDocument): boolean {
  if ('and' in filter) return filter.and.some(bookFilter);
  return 'type' in filter && filter.type.in.length === 1 && filter.type.in[0] === 'schema:Book';
}

/** Account the actual owner calls, including alias pages and hidden targets, on the shared preparation ledger. */
async function ownerRead<T>(work: ZoneWork, keys: number, read: () => Promise<T>): Promise<T> {
  const reservationId = work.initial.reservationId;
  work.take({ reservationId, used: { ...zeroScopeWork(), candidateKeys: keys } });
  return withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      async query(sql, operands, dispatch) {
        if (/^\s*ROLLBACK\b/i.test(sql)) return dispatch();
        requireAccessDeadline(work.deadline);
        work.take({
          reservationId,
          used: {
            ...zeroScopeWork(),
            statements: 1,
            nativePoints: 1,
            bytes: Buffer.byteLength(sql) + taggedDataBytes(operands, 'value'),
          },
        });
        const result = await dispatch();
        for (const reply of Array.isArray(result) ? result : [result]) {
          if (reply && typeof reply === 'object' && 'rows' in reply && Array.isArray(reply.rows)) {
            work.take({
              reservationId,
              used: {
                ...zeroScopeWork(),
                nativeRows: reply.rows.length,
                bytes: taggedDataBytes(reply.rows, 'value'),
              },
            });
          }
        }
        return result;
      },
    },
    read,
  );
}

/** Keep only native union locators across 202s. No date, score, prior or verdict is retained. */
export async function prepareZoneBookPopulation(
  membership: ZoneMembership,
  position: ZonePagePosition,
  key: string,
  limit: number,
  capacity: number,
  remaining: () => number,
) {
  const saved = position.reads[key];
  const before = saved?.basis === membership.basis ? saved : initialUnionPosition(membership.basis);
  if (before.exhausted) return before;
  const step = await advanceZoneUnion(
    membership,
    { ...before, rows: [] },
    Math.min(limit, capacity + 1 - before.rows.length),
    remaining,
  );
  const next = { ...step.position, rows: [...before.rows, ...step.position.rows] };
  if (next.rows.length > capacity) throw new ProblemError('unsupported_query');
  if (!step.advanced) return zoneUnavailable();
  position.reads[key] = next;
  return next.exhausted ? next : null;
}

export async function readZoneBookOrder(deps: Dependencies, input: Input) {
  const { work, descriptor, actor, at, deadline, sources, position } = input;
  const { order, limit } = descriptor;
  const filter = parseFilter(input.filter);
  if (!bookFilter(filter) || !Number.isInteger(limit) || limit < 1 || limit > 12 || order === 'recentReviews')
    throw new ProblemError('unsupported_query');
  const chapters = order === 'updated' || order === 'latestChapters';
  const scheme = deps.bookPublicationScheme ?? resolveBookPublicationScheme(process.env);
  if (order !== 'new' && !chapters && !scheme) return zoneUnavailable();
  const key = 'bookFeed:' + zoneDigest([descriptor, filter]);
  const traversal = order === 'topRatedCompleted' ? 'name' : 'id';
  const open = () => {
    work.select(key, traversal, limit);
    return createZoneMembership(deps, {
      actor,
      at,
      deadline,
      sources,
      work,
      filter,
      order: traversal,
      pageSize: 2 * limit + 1,
    });
  };
  const native = { ...deps, deadline };
  const facts: BookOrderSource = {
    listing: (id) => readFirstBookListing(native, id),
    lifecycle: (id) => (scheme ? readBookLifecycle(native, id, scheme) : zoneUnavailable()),
    ratings: (ids) => readBookOrderRatings(deps.pool, ids, deadline),
    starts: (ids) => readHostedBookSerialStarts(deps, canonicalStreams(ids), { actor, deadline }),
    async releases(ids, order, cursor) {
      const works = canonicalStreams(ids);
      work.take({
        reservationId: work.initial.reservationId,
        used: { ...zeroScopeWork(), candidateKeys: HOSTED_PAGE_LIMIT },
      });
      const source = zoneDigest([sources, descriptor, filter]);
      const { value } = await listHostedChapterReleases(
        deps,
        { source, works, order, limit: HOSTED_PAGE_LIMIT, ...(cursor ? { cursor } : {}) },
        { actor, deadline },
      );
      return value;
    },
  };
  try {
    const membership = await open();
    const population = await prepareZoneBookPopulation(
      membership,
      position,
      key,
      limit,
      chapters || order === 'newSerials' ? HOSTED_PAGE_LIMIT : BOOK_ORDER_CAPACITY,
      () => work.allowance().remaining.candidateKeys,
    );
    if (!population) return { status: 202 as const };
    const candidates = population.rows.map(({ id, key }) => {
      if (traversal === 'id') return { id };
      if (key.length !== 2 || key[1] !== id) return zoneUnavailable();
      return { id, name: key[0] };
    });
    // Source reads are structural preparation shared with every other Zone read.
    const observe = <T>(read: () => Promise<T>) => {
      work.select(key + ':facts', 'id', limit);
      return ownerRead(work, candidates.length, read);
    };
    const ranked = await observe(() =>
      readBookOrder(
        { order, release: sources.releaseDigest, limit, candidates, exhausted: population.exhausted },
        facts,
      ),
    );
    // New Serials uses the canonical Work stream. A date alone cannot supply its reader destination.
    if (
      order === 'newSerials' &&
      ranked.entries.some((entry) => !('startChapter' in entry) || entry.startChapter?.editionId !== null)
    )
      return zoneUnavailable();
    return {
      status: 200 as const,
      entries: ranked.entries,
      async revalidate() {
        try {
          if (!(await revalidateZoneUnion(await open(), structuredClone(population))))
            throw new ProblemError('search_restart_required');
          await observe(ranked.revalidate);
        } catch (error) {
          throw searchOperationProblem(error);
        }
      },
    };
  } catch (error) {
    throw searchOperationProblem(error);
  }
}
