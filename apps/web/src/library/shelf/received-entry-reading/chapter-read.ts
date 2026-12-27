import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { contentMediaFailure } from '../../../media/content-failure';
import { locales } from '../../../paraglide/runtime.js';
import type { SessionEnv } from '../../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../../session/request';
import {
  hostedCheckpointCursorSchema as cursor,
  hostedCheckpointViewerSchema as id,
  hostedLatestChapterSchema,
  hostedCheckpointHref,
  type HostedCheckpointHref,
} from '../../continue/hosted-checkpoint-source';
import { chapterInstant, type entryChapterTime } from './chapter-time';

const input = v.strictObject({
  viewer: id,
  locale: v.picklist(locales),
  subjectId: id,
  cursor: v.exactOptional(cursor),
});
const publication = v.strictObject({
  catalogueId: id,
  revisionId: id,
  kind: v.literal('publication'),
  sourceRevisionId: v.nullable(id),
  threadId: v.nullable(id),
  title: v.exactOptional(v.pipe(v.string(), v.maxLength(512))),
  latestChapter: v.exactOptional(hostedLatestChapterSchema),
});
const page = v.strictObject({
  subjectId: id,
  items: v.pipe(v.array(publication), v.maxLength(2)),
  nextCursor: v.nullable(cursor),
});

type Chapter = {
  catalogueId: string;
  publication: string;
  title: string;
  language: string | null;
  releasedAt: string;
  href: string;
};
export type ChapterPage =
  | { state: 'loaded'; items: Chapter[]; nextCursor: string | null }
  | { state: 'unavailable' | 'denied' | 'stale' };

export function chaptersSinceEntry(
  page: Extract<ChapterPage, { state: 'loaded' }>,
  created: NonNullable<ReturnType<typeof entryChapterTime>>,
) {
  return { ...page, items: page.items.filter((item) => item.releasedAt > created.through) };
}

export function disclosedChapters(
  value: unknown,
  request: v.InferOutput<typeof input>,
  href: HostedCheckpointHref,
): ChapterPage {
  const parsed = v.safeParse(page, value);
  if (!parsed.success || parsed.output.subjectId !== request.subjectId) return { state: 'unavailable' };
  const { items, nextCursor } = parsed.output;
  if (nextCursor === request.cursor) return { state: 'stale' };
  if (new Set(items.map((item) => item.catalogueId)).size !== items.length) return { state: 'unavailable' };
  const now = chapterInstant(new Date().toISOString())!;
  const chapters: Chapter[] = [];
  for (const { catalogueId, revisionId, sourceRevisionId, title: publication, latestChapter } of items) {
    if (!sourceRevisionId || !latestChapter) continue;
    const { title, occurrenceId, language, body } = latestChapter;
    const releasedAt = chapterInstant(latestChapter.releasedAt);
    if (!title.trim() || !releasedAt || releasedAt > now) continue;
    if ('documentId' in body && body.documentId === catalogueId) return { state: 'unavailable' };
    chapters.push({
      catalogueId,
      publication: publication?.trim() ?? '',
      title,
      language,
      releasedAt,
      href: hostedCheckpointHref(
        {
          subjectId: request.subjectId,
          catalogueId,
          publicationRevisionId: revisionId,
          occurrenceId,
          ...(language === null ? {} : { bodyLanguage: language }),
          ...('documentId' in body ? { targetDocumentId: body.documentId } : { targetPostId: body.postId }),
          targetRevisionId: body.revisionId,
          targetSha256: body.sha256,
        },
        request.locale,
        href,
      ),
    });
  }
  return { state: 'loaded', items: chapters, nextCursor };
}

/** The private entry and its creation time stay on the shelf. Fetch just one disclosed page per action. */
export const readEntryChapters = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<ChapterPage> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>, { refresh: false })) return { state: 'denied' };
    } catch (error) {
      if (contentMediaFailure(error)?.status === 403) return { state: 'denied' };
      return { state: 'unavailable' };
    }
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.viewer) return { state: 'denied' };
    const { hasKernelOrigin, kernelClient } = await import('../../../kernel/client');
    if (!hasKernelOrigin()) return { state: 'unavailable' };
    const client = kernelClient(data.locale, authorization);
    const result = await client.subjects({ id: data.subjectId }).hostedCatalogues.get({
      query: {
        limit: '2',
        includeTitle: '1',
        includeLatestChapter: '1',
        ...(data.cursor ? { cursor: data.cursor } : {}),
      },
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal },
    });
    if ([401, 403, 404].includes(result.status)) return { state: 'denied' };
    if (data.cursor && [400, 409, 410, 412].includes(result.status)) return { state: 'stale' };
    if (result.status !== 200 || result.error) return { state: 'unavailable' };
    const { hostedBookHref } = await import('../../../books/reader/route');
    return disclosedChapters(result.data, data, hostedBookHref);
  });
