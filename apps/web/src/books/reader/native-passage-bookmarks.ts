import { SESSION_HEADER } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { acceptLanguage, configuredKernelOrigin } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { prepareExpectedReader } from '../../session/expected-reader';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../../session/request';
import { hostedId } from './native-api';
import {
  passageBookmarkChapter,
  passageBookmarkName,
  passageBookmarkPosition,
  readChapterPassageBookmarks,
  type PassageBookmark,
} from './passage-bookmarks';

// Library's installed bookmark routes are ahead of the generated client.
const resource = '/v1/libraryPassageBookmarks';
const context = { viewer: hostedId, locale: v.picklist(locales), chapter: passageBookmarkChapter };
const readInput = v.strictObject(context);
const command = v.variant('kind', [
  v.strictObject({ kind: v.literal('save'), name: passageBookmarkName, position: passageBookmarkPosition }),
  v.strictObject({ kind: v.literal('remove'), id: hostedId }),
]);
const writeInput = v.strictObject({ ...context, command, key: v.pipe(v.string(), v.uuid()) });
const acknowledgement = v.strictObject({ state: v.picklist(['ready', 'limit']) });

export type PassageBookmarkCommand = v.InferOutput<typeof command>;
type Context = v.InferOutput<typeof readInput>;
type Observation = { state: 'ready'; rows: PassageBookmark[]; csrfToken: string };
export type PassageBookmarkRead = Observation | { state: 'unavailable' };
type Write = { state: 'ready' | 'limit'; observation: Observation } | { state: 'rejected' | 'uncertain' };

function privateRequest() {
  const request = getRequest();
  setResponseHeader('cache-control', 'private, no-store');
  recordPageReadCacheControl(request, 'private, no-store');
  return request;
}

function kernelFetch(authorization: string, locale: Context['locale'], signal: AbortSignal) {
  return {
    headers: { authorization, 'accept-language': acceptLanguage(locale) },
    cache: 'no-store',
    redirect: 'manual',
    signal,
  } as const;
}

async function list(
  origin: string,
  input: Context,
  options: ReturnType<typeof kernelFetch>,
  csrfToken: string,
  kernelSession?: string | null,
): Promise<PassageBookmarkRead> {
  const { catalogueId, publicationRevisionId } = input.chapter;
  const url = new URL(resource, origin);
  url.search = new URLSearchParams({ catalogueId, publicationRevisionId }).toString();
  const response = await fetch(url, {
    ...options,
    headers: { ...options.headers, ...(kernelSession ? { [SESSION_HEADER]: kernelSession } : {}) },
  });
  if (response.status !== 200) return { state: 'unavailable' };
  const rows = readChapterPassageBookmarks(await response.json(), input.chapter);
  return rows === null ? { state: 'unavailable' } : { state: 'ready', rows, csrfToken };
}

export const readAccountPassageBookmarks = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(readInput, input))
  .handler(async ({ data }): Promise<PassageBookmarkRead> => {
    const request = privateRequest();
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'unavailable' };
      const origin = configuredKernelOrigin();
      const authorization = viewerCredential(request);
      const csrfToken = requestCsrfToken(request);
      if (!origin || !authorization || !csrfToken || sessionSubject(request) !== data.viewer)
        return { state: 'unavailable' };
      return await list(origin, data, kernelFetch(authorization, data.locale, request.signal), csrfToken);
    } catch {
      return { state: 'unavailable' };
    }
  });

export const writeAccountPassageBookmark = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(writeInput, input))
  .handler(async ({ data }): Promise<Write> => {
    const request = privateRequest();
    const csrfToken = request.headers.get('X-CSRF-Token');
    if (!csrfToken) return { state: 'rejected' };
    try {
      const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
        expectedReader: data.viewer,
        expectedCredential: csrfToken,
      });
      if (!authorization) return { state: 'rejected' };
      const origin = configuredKernelOrigin();
      if (!origin) return { state: 'uncertain' };
      const { chapter, command, key } = data;
      const path = command.kind === 'save' ? resource : `${resource}:remove`;
      const payload =
        command.kind === 'save'
          ? { name: command.name, address: { ...chapter, documentPosition: command.position } }
          : { catalogueId: chapter.catalogueId, publicationRevisionId: chapter.publicationRevisionId, id: command.id };
      const options = kernelFetch(authorization, data.locale, request.signal);
      const response = await fetch(new URL(path, origin), {
        ...options,
        method: 'POST',
        headers: { ...options.headers, 'content-type': 'application/json', 'idempotency-key': JSON.stringify(key) },
        body: JSON.stringify(payload),
      });
      if ([400, 401, 403, 404, 410, 422].includes(response.status)) return { state: 'rejected' };
      if (response.status !== 200) return { state: 'uncertain' };
      const result = v.safeParse(acknowledgement, await response.json());
      if (!result.success || (command.kind === 'remove' && result.output.state !== 'ready'))
        return { state: 'uncertain' };
      const observation = await list(origin, data, options, csrfToken, response.headers.get(SESSION_HEADER));
      return observation.state === 'ready' ? { state: result.output.state, observation } : { state: 'uncertain' };
    } catch {
      return { state: 'uncertain' };
    }
  });
