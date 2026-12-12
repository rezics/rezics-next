import { SESSION_HEADER } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { acceptLanguage, configuredKernelOrigin, kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { matchesExpectedReader, prepareExpectedReader } from '../../session/expected-reader';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../../session/request';
import { checkpointBody } from './checkpoint-api';
import { nativeBookSelection } from './languages';
import { createHostedCatalogueApi, hostedId } from './native-api';
import { bookPublicationFromNative, bookSelectionFromNative } from './native-mapper';
import { sameSelection } from './source';
import {
  passageBookmarkChapter,
  passageBookmarkName,
  passageBookmarkPosition,
  passageBookmarkList,
  readEditionPassageBookmarks,
  type PassageBookmarkAddress,
  type PassageBookmarkChapter,
} from './passage-bookmarks';

const resource = '/v1/libraryPassageBookmarks';
const context = { viewer: hostedId, locale: v.picklist(locales), chapter: passageBookmarkChapter };
const readInput = v.strictObject(context);
const resolveInput = v.strictObject({ ...context, id: hostedId });
const command = v.variant('kind', [
  v.strictObject({ kind: v.literal('save'), name: passageBookmarkName, position: passageBookmarkPosition }),
  v.strictObject({ kind: v.literal('remove'), id: hostedId }),
]);
const writeInput = v.strictObject({ ...context, command, key: v.pipe(v.string(), v.uuid()) });
const acknowledgement = v.strictObject({ state: v.picklist(['ready', 'limit']) });

export type PassageBookmarkCommand = v.InferOutput<typeof command>;
type Context = v.InferOutput<typeof readInput>;
type Observation = { state: 'ready'; csrfToken: string } & ReturnType<typeof passageBookmarkList>;
type Resolution = { state: 'ready'; address: PassageBookmarkAddress } | { state: 'unavailable' | 'withheld' };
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

async function editionBookmarks(
  origin: string,
  chapter: PassageBookmarkChapter,
  options: ReturnType<typeof kernelFetch>,
  kernelSession?: string | null,
) {
  const { catalogueId, publicationRevisionId } = chapter;
  const url = new URL(resource, origin);
  url.search = new URLSearchParams({ catalogueId, publicationRevisionId }).toString();
  const response = await fetch(url, {
    ...options,
    headers: { ...options.headers, ...(kernelSession ? { [SESSION_HEADER]: kernelSession } : {}) },
  });
  if (response.status !== 200) return null;
  return readEditionPassageBookmarks(await response.json(), chapter);
}

/** Content receives only the frozen chapter selection. Names and block positions stay private to Library. */
async function readableChapter(
  chapter: PassageBookmarkChapter,
  locale: Context['locale'],
  options: ReturnType<typeof kernelFetch>,
) {
  const { authorization } = options.headers;
  const api = createHostedCatalogueApi(kernelClient(locale, authorization), authorization, options.signal);
  const { catalogueId, publicationRevisionId, occurrenceId, bodyLanguage } = chapter;
  const selection = {
    occurrenceId,
    body: checkpointBody(chapter),
    ...(bodyLanguage === undefined ? {} : { bodyLanguage }),
  };
  const result = await api.metadata(catalogueId, occurrenceId, {
    kind: 'publication',
    revisionId: publicationRevisionId,
    ...nativeBookSelection(selection),
  });
  if (result.state !== 'ready') return false;
  const publication = bookPublicationFromNative(result.value);
  return (
    publication?.id === catalogueId &&
    publication.releaseRevisionId === publicationRevisionId &&
    sameSelection(selection, bookSelectionFromNative(result.value.occurrence, catalogueId))
  );
}

function currentReader(request: Request, input: Context, csrfToken: string, authorization: string) {
  return (
    !request.signal.aborted &&
    matchesExpectedReader(request, { expectedReader: input.viewer, expectedCredential: csrfToken }) &&
    viewerCredential(request) === authorization
  );
}

async function list(
  request: Request,
  origin: string,
  input: Context,
  options: ReturnType<typeof kernelFetch>,
  csrfToken: string,
  kernelSession?: string | null,
): Promise<PassageBookmarkRead> {
  const bookmarks = await editionBookmarks(origin, input.chapter, options, kernelSession);
  if (!bookmarks) return { state: 'unavailable' };
  const { rows, elsewhere } = passageBookmarkList(bookmarks, input.chapter);
  // The browser supplies the active chapter. Check it once before returning any of its positions.
  const disclose = !rows.length || (await readableChapter(input.chapter, input.locale, options));
  if (!currentReader(request, input, csrfToken, options.headers.authorization)) return { state: 'unavailable' };
  // A withdrawn chapter hides its positions but the owner can still remove each named bookmark.
  if (!disclose)
    return { state: 'ready', rows: [], elsewhere: bookmarks.map(({ id, name }) => ({ id, name })), csrfToken };
  return { state: 'ready', rows, elsewhere, csrfToken };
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
      return await list(request, origin, data, kernelFetch(authorization, data.locale, request.signal), csrfToken);
    } catch {
      return { state: 'unavailable' };
    }
  });

export const resolveAccountPassageBookmark = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(resolveInput, input))
  .handler(async ({ data }): Promise<Resolution> => {
    const request = privateRequest();
    const csrfToken = request.headers.get('X-CSRF-Token');
    if (!csrfToken) return { state: 'unavailable' };
    try {
      const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
        expectedReader: data.viewer,
        expectedCredential: csrfToken,
      });
      const origin = configuredKernelOrigin();
      if (!authorization || !origin) return { state: 'unavailable' };
      const options = kernelFetch(authorization, data.locale, request.signal);
      const bookmarks = await editionBookmarks(origin, data.chapter, options);
      const selected = bookmarks?.find(({ id }) => id === data.id);
      if (!selected || !currentReader(request, data, csrfToken, authorization)) return { state: 'unavailable' };
      const readable = await readableChapter(selected.address, data.locale, options);
      if (!currentReader(request, data, csrfToken, authorization)) return { state: 'unavailable' };
      return readable ? { state: 'ready', address: selected.address } : { state: 'withheld' };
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
      const observation = await list(request, origin, data, options, csrfToken, response.headers.get(SESSION_HEADER));
      return observation.state === 'ready' ? { state: result.output.state, observation } : { state: 'uncertain' };
    } catch {
      return { state: 'uncertain' };
    }
  });
