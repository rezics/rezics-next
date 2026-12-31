import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../../session/request';
import { readChapterChanges, reviewFailure, type ReviewResult } from './chapter-change-read';
import { readHostedCheckpoint } from './checkpoint-api';
import { quotationSelector } from './device-passage-bookmarks';
import { createHostedCatalogueApi, hostedId } from './native-api';
import { hostedBookViewerSchema } from './native-read';
import {
  checkpointPassageChapter,
  passageBookmarkChapter,
  passageBookmarkPosition,
  samePassageChapter,
} from './passage-bookmarks';
import { editionBookmarks, passageAccess } from './passage-resolution';

const boundary = v.variant('kind', [
  v.strictObject({
    kind: v.literal('checkpoint'),
    subjectId: hostedId,
    revision: v.pipe(v.string(), v.regex(/^[1-9][0-9]{0,18}$/)),
  }),
  v.strictObject({
    kind: v.literal('bookmark'),
    id: hostedId,
    expectedBlockId: passageBookmarkPosition.entries.blockId,
  }),
  v.strictObject({
    kind: v.literal('selection'),
    blockId: passageBookmarkPosition.entries.blockId,
    quotation: quotationSelector,
  }),
]);
const input = v.strictObject({
  chapter: passageBookmarkChapter,
  boundary,
  expected: v.strictObject({ release: hostedId, structure: hostedId }),
  index: v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(2097152)),
  viewer: hostedBookViewerSchema,
  locale: v.picklist(locales),
});
export type ChangeBoundary = v.InferOutput<typeof boundary>;

// A private place is read from Library, never accepted as an arbitrary browser-supplied reading limit.
async function readBoundary(
  { chapter, boundary, locale }: v.InferOutput<typeof input>,
  authorization: string | null | undefined,
  signal: AbortSignal,
) {
  if (boundary.kind === 'selection') return { state: 'ready', anchor: boundary.blockId } as const;
  if (!authorization) return reviewFailure('withheld');
  const access = passageAccess(authorization, locale, signal);
  if (boundary.kind === 'bookmark') {
    const result = await editionBookmarks(chapter, access);
    if (result.state !== 'ready') return reviewFailure(result.state);
    const row = result.rows.find(({ id }) => id === boundary.id);
    if (
      !row ||
      row.address.documentPosition.blockId !== boundary.expectedBlockId ||
      !samePassageChapter(row.address, chapter)
    )
      return reviewFailure('changed');
    return { state: 'ready', anchor: row.address.documentPosition.blockId } as const;
  }
  const result = await readHostedCheckpoint(access.client, authorization, boundary.subjectId, signal);
  if (result.state !== 'ready') return reviewFailure(result.state);
  const saved = result.value;
  if (saved.state !== 'saved' || saved.revision !== boundary.revision) return reviewFailure('changed');
  const resolved = checkpointPassageChapter(saved);
  if (!resolved) return reviewFailure('withheld');
  if (!samePassageChapter(resolved, chapter)) return reviewFailure('changed');
  return { state: 'ready', anchor: saved.address.documentPosition?.blockId } as const;
}

/** Only the two bounded excerpts can leave this Web request. No account positions or selectors go to Content. */
export const reviewChapterChange = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<ReviewResult> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    const withheld = reviewFailure('withheld');
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return withheld;
      const authorization = viewerCredential(request);
      const subject = sessionSubject(request);
      const credential = requestCsrfToken(request);
      if (carriesSession(request) && !authorization) return withheld;
      if (
        data.viewer.kind === 'session'
          ? !authorization || subject !== data.viewer.subject
          : authorization || subject !== undefined
      )
        return withheld;
      if (data.boundary.kind !== 'selection' && !credential) return withheld;
      if (!hasKernelOrigin()) return reviewFailure('unavailable');
      const active = () =>
        !request.signal.aborted &&
        viewerCredential(request) === authorization &&
        sessionSubject(request) === subject &&
        requestCsrfToken(request) === credential;
      const origin = await readBoundary(data, authorization, request.signal);
      if (!active()) return withheld;
      if (origin.state !== 'ready') return origin;
      const api = createHostedCatalogueApi(
        kernelClient(data.locale, authorization ?? undefined),
        authorization,
        request.signal,
      );
      const result = await readChapterChanges(
        api,
        data.chapter,
        data.expected,
        data.index,
        origin.anchor,
        data.boundary.kind === 'selection' ? data.boundary.quotation : undefined,
      );
      if (!active()) return withheld;
      if (result.state === 'ready' && data.boundary.kind !== 'selection') {
        const check = await readBoundary(data, authorization, request.signal);
        if (!active()) return withheld;
        if (check.state !== 'ready') return check;
        if (check.anchor !== origin.anchor) return reviewFailure('changed');
      }
      return result;
    } catch (error) {
      return isPlatformClosedError(error) ? withheld : reviewFailure('unavailable');
    }
  });
