import { isPlatformClosedError, type KernelClient, type SelectionSearchPage } from '@rezics/client';
import { normalizeReplyText } from '@rezics/document';
import { createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient, requestLocale } from '../kernel/client';
import { problemCode } from '../kernel/problem-code';
import { readWithin } from '../kernel/read-deadline';
import { MediaProblem } from '../media/kernel';
import { locales } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { carriesSession } from '../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { isPublicationScopeId } from './publication-scope';

const id = v.custom<string>(isPublicationScopeId);
const cursor = v.pipe(v.string(), v.maxLength(4864), v.regex(/^[A-Za-z0-9_-]+$/u));
export const selectionSearchInput = {
  viewerId: v.nullable(id),
  locale: v.picklist(locales),
  phrase: v.pipe(
    v.string(),
    v.maxLength(256),
    v.check((text) => text.isWellFormed() && !/\p{Cc}/u.test(text)),
    v.check((text) => {
      const normalized = normalizeReplyText(text).toLowerCase();
      return !!normalized && normalized.length <= 256;
    }),
  ),
  cursor: v.exactOptional(cursor),
  includeOpenings: v.boolean(),
};
const title = v.pipe(v.string(), v.maxLength(1024));
const match = {
  threadId: id,
  excerpt: v.pipe(v.string(), v.minLength(1), v.maxLength(640)),
};
const hit = v.variant('kind', [
  v.strictObject({ ...match, kind: v.literal('title'), title: v.pipe(title, v.minLength(1)) }),
  v.strictObject({
    ...match,
    kind: v.picklist(['opening', 'reply']),
    title: v.nullable(title),
    postId: id,
    revisionId: id,
  }),
]);
const resultPage = v.strictObject({
  coverage: v.picklist(['current', 'incomplete']),
  nextCursor: v.nullable(cursor),
  matches: v.pipe(v.array(hit), v.maxLength(12)),
});

function validMatches(matches: v.InferOutput<typeof hit>[], includeOpenings: boolean) {
  const openings = new Set<string>();
  const posts = new Set<string>();
  for (const item of matches) {
    if (item.kind !== 'reply') {
      if (!includeOpenings || openings.has(item.threadId)) return false;
      openings.add(item.threadId);
    }
    if (item.kind !== 'title') {
      if (posts.has(item.postId)) return false;
      posts.add(item.postId);
    }
  }
  return true;
}

type Input = {
  viewerId: string | null;
  locale: string;
  phrase: string;
  cursor?: string;
  includeOpenings: boolean;
};
export type SelectionSearchResult =
  | { state: 'ready'; page: SelectionSearchPage }
  | { state: 'denied' | 'unavailable' | 'expired' };
export type SelectionSearchReader = (request: {
  data: Input;
  signal: AbortSignal;
  headers?: Record<string, string>;
}) => Promise<SelectionSearchResult>;

type Read = (
  client: KernelClient,
  fetch: { cache: 'no-store'; redirect: 'manual'; signal: AbortSignal },
) => Promise<{ status: number; data: unknown; error: unknown }>;

/** A POST for one reader and one window. Never retry a lost personal credential as a guest. */
export const readSelectionSearch = createServerOnlyFn(
  async (data: Input, read: Read): Promise<SelectionSearchResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (
      (requestLocale(request) ?? 'en') !== data.locale ||
      request.headers.has('authorization') ||
      carriesSession(request) !== (data.viewerId !== null)
    )
      return { state: 'denied' };
    try {
      return await readWithin<SelectionSearchResult>(
        async (signal) => {
          if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'denied' };
          const authorization = viewerCredential(request);
          if (
            (sessionSubject(request) ?? null) !== data.viewerId ||
            (data.viewerId === null ? authorization !== null : !authorization)
          )
            return { state: 'denied' };
          signal.throwIfAborted();
          const result = await read(kernelClient(data.locale, authorization ?? undefined), {
            signal,
            cache: 'no-store',
            redirect: 'manual',
          });
          signal.throwIfAborted();
          if ([401, 403, 404].includes(result.status)) return { state: 'denied' };
          if (data.cursor && result.status === 400 && problemCode(result.error) === 'invalid_cursor')
            return { state: 'expired' };
          if (result.status !== 200 || result.error || !v.is(resultPage, result.data)) return { state: 'unavailable' };
          const page = result.data;
          if (page.nextCursor === data.cursor || !validMatches(page.matches, data.includeOpenings))
            return { state: 'unavailable' };
          return { state: 'ready', page };
        },
        request.signal,
        10_000,
      );
    } catch (error) {
      if (
        isPlatformClosedError(error) ||
        (error instanceof MediaProblem && [401, 403, 404].includes(error.problem.status))
      )
        return { state: 'denied' };
      return { state: 'unavailable' };
    }
  },
);
