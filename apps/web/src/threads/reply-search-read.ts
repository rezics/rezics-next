import { isPlatformClosedError } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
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
import {
  normalizeReplyText,
  projectReplySearch,
  validReplyCursor,
  type ReplySearchResult,
} from './reply-search-projection';

export type { ReplySearchResult } from './reply-search-projection';

type Input = { threadId: string; viewerId: string | null; locale: string; query: string; cursor?: string };
const id = v.custom<string>(isPublicationScopeId);
const search = v.strictObject({
  threadId: id,
  viewerId: v.nullable(id),
  locale: v.picklist(locales),
  query: v.pipe(
    v.string(),
    v.maxLength(256),
    v.check((text) => text.isWellFormed()),
    v.transform((text) => normalizeReplyText(text).toLowerCase()),
    v.minLength(1),
    v.maxLength(256),
    v.check((text) => !/\p{Cc}/u.test(text)),
  ),
  cursor: v.optional(v.custom<string>(validReplyCursor)),
});

/** One explicit search step. Neither the query nor a reading-page payload enters a URL or a shared cache. */
export const searchThreadReplies = createServerFn({ method: 'POST' })
  .validator((input: Input) => {
    const parsed = v.safeParse(search, input);
    return parsed.success ? parsed.output : null;
  })
  .handler(async ({ data }): Promise<ReplySearchResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (
      !data ||
      (requestLocale(request) ?? 'en') !== data.locale ||
      request.headers.has('authorization') ||
      carriesSession(request) !== (data.viewerId !== null)
    )
      return { state: 'denied' };
    try {
      return await readWithin<ReplySearchResult>(
        async (signal) => {
          if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'denied' };
          const authorization = viewerCredential(request);
          if (
            (sessionSubject(request) ?? null) !== data.viewerId ||
            (data.viewerId === null ? authorization !== null : !authorization)
          )
            return { state: 'denied' };
          signal.throwIfAborted();
          const client = kernelClient(data.locale, authorization ?? undefined);
          const result = await client.threads({ id: data.threadId })['reading-page'].get({
            ...(data.cursor ? { query: { cursor: data.cursor } } : {}),
            fetch: { cache: 'no-store', redirect: 'manual', signal },
          });
          signal.throwIfAborted();
          if ([401, 403, 404].includes(result.status)) return { state: 'denied' };
          if (data.cursor && result.status === 400 && problemCode(result.error) === 'invalid_cursor')
            return { state: 'expired' };
          if (result.status !== 200 || result.error || !result.response || !result.data)
            return { state: 'unavailable' };
          return projectReplySearch(result.data, data);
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
  });
