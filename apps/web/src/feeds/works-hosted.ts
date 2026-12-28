import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { bodySearch, hostedBookHref, hostedBookVisitSchema } from '../books/reader/address';
import { hostedBodySchema, hostedId } from '../books/reader/native-api';
import { StaleCursorError } from '../library/read-result';
import type { Locale } from '../paraglide/runtime.js';
import { readAuthorReleases } from '../syndication/author-releases.server';
import type { FeedEntry } from './model';

const chapter = v.strictObject({
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  releasedAt: v.pipe(v.string(), v.isoTimestamp()),
  occurrenceId: hostedId,
  language: v.nullable(v.string()),
  body: hostedBodySchema,
});

/** Keep the occurrence's first release time while opening its current exact revision. */
export async function chapterUpdates(
  client: KernelClient,
  book: { id: string; title: string },
  locale: string,
  signal: AbortSignal,
  cursor?: string,
) {
  const { id } = book;
  const query = { limit: '2', includeTitle: '1', includeLatestChapter: '1', ...(cursor ? { cursor } : {}) } as const;
  const result = await client.subjects({ id }).hostedCatalogues.get({
    query,
    fetch: { cache: 'no-store', credentials: 'omit', redirect: 'manual', signal },
  });
  if (cursor && [400, 401, 403, 404, 410, 412].includes(result.status)) throw new StaleCursorError();
  if (result.status === 403 || result.status === 404) return { entries: [], next: null };
  if (result.status !== 200 || !result.data || result.data.subjectId !== id || result.data.items.length > 2)
    throw new Error('Book updates unavailable');
  const { items, nextCursor } = result.data;
  if (nextCursor !== null && (!nextCursor || nextCursor.length > 4096)) throw new Error('Invalid catalogue cursor');
  if (cursor && nextCursor === cursor) throw new StaleCursorError();
  const entries = items.flatMap((item): FeedEntry[] => {
    if (item.kind !== 'publication' || !item.sourceRevisionId || !item.latestChapter) return [];
    const { body, title, releasedAt, occurrenceId, language } = v.parse(chapter, item.latestChapter);
    if (!title.trim() || !(Date.parse(releasedAt) <= Date.now())) return [];
    const visit = v.parse(hostedBookVisitSchema, {
      catalogueId: item.catalogueId,
      locale,
      search: {
        view: 'chapter',
        subject: id,
        release: item.revisionId,
        occurrence: occurrenceId,
        ...bodySearch(body),
        ...(language === null ? {} : { bodyLanguage: language }),
      },
    });
    return [
      {
        id: `chapter:${visit.catalogueId}:${occurrenceId}`,
        event: 'updates',
        title,
        chapter: { language, publication: item.title?.trim() ?? '', book: book.title },
        href: hostedBookHref(visit.catalogueId, visit.locale, visit.search),
        at: releasedAt,
      },
    ];
  });
  return { entries, next: nextCursor };
}

export async function authorPublications(
  client: KernelClient,
  accountId: string,
  locale: string,
  signal: AbortSignal,
): Promise<FeedEntry[]> {
  const publications = await readAuthorReleases(client, accountId, signal, 2);
  return (publications ?? []).flatMap(({ catalogueId, revisionId, title, updated }): FeedEntry[] =>
    Date.parse(updated) <= Date.now()
      ? [
          {
            id: `hosted:${revisionId}`,
            event: 'releases',
            title,
            href: hostedBookHref(catalogueId, locale as Locale, { release: revisionId, view: 'contents' }),
            at: updated,
          },
        ]
      : [],
  );
}
