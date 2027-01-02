import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { matchesExpectedReader, prepareExpectedReader } from '../../session/expected-reader';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../../session/request';
import { hostedId } from './native-api';
import {
  passageAccess,
  editionBookmarks,
  readableChapter,
  resolvePassage,
  type PassageAccess,
} from './passage-resolution';
import {
  passageBookmarkChapter,
  passageBookmarkName,
  passageBookmarkPosition,
  passageBookmarkList,
  type PassageBookmarkAddress,
} from './passage-bookmarks';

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

function currentReader(request: Request, input: Pick<Context, 'viewer'>, csrfToken: string, authorization: string) {
  return (
    !request.signal.aborted &&
    matchesExpectedReader(request, { expectedReader: input.viewer, expectedCredential: csrfToken }) &&
    viewerCredential(request) === authorization
  );
}

async function list(
  request: Request,
  input: Context,
  access: PassageAccess,
  csrfToken: string,
): Promise<PassageBookmarkRead> {
  const bookmarks = await editionBookmarks(input.chapter, access);
  if (bookmarks.state !== 'ready') return { state: 'unavailable' };
  const { rows, elsewhere } = passageBookmarkList(bookmarks.rows, input.chapter);
  // The browser supplies the active chapter. Check it once before returning any of its positions.
  const disclose = !rows.length || (await readableChapter(input.chapter, access)).state === 'ready';
  if (!currentReader(request, input, csrfToken, access.authorization)) return { state: 'unavailable' };
  // A withdrawn chapter hides its positions but the owner can still remove each named bookmark.
  if (!disclose)
    return { state: 'ready', rows: [], elsewhere: bookmarks.rows.map(({ id, name }) => ({ id, name })), csrfToken };
  return { state: 'ready', rows, elsewhere, csrfToken };
}

export const readAccountPassageBookmarks = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(readInput, input))
  .handler(async ({ data }): Promise<PassageBookmarkRead> => {
    const request = privateRequest();
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'unavailable' };
      const authorization = viewerCredential(request);
      const csrfToken = requestCsrfToken(request);
      if (!hasKernelOrigin() || !authorization || !csrfToken || sessionSubject(request) !== data.viewer)
        return { state: 'unavailable' };
      return await list(request, data, passageAccess(authorization, data.locale, request.signal), csrfToken);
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
      if (!authorization || !hasKernelOrigin()) return { state: 'unavailable' };
      const access = passageAccess(authorization, data.locale, request.signal);
      const result = await resolvePassage(data.chapter, data.id, access, () =>
        currentReader(request, data, csrfToken, authorization),
      );
      if (result.state === 'ready') return { state: 'ready', address: result.address };
      return { state: result.state === 'withheld' ? 'withheld' : 'unavailable' };
    } catch {
      return { state: 'unavailable' };
    }
  });

const removal = v.strictObject({
  viewer: hostedId,
  locale: v.picklist(locales),
  key: v.pipe(v.string(), v.uuid()),
  target: v.strictObject({ catalogueId: hostedId, publicationRevisionId: hostedId, id: hostedId }),
});

function removeBookmark(access: PassageAccess, target: v.InferOutput<typeof removal>['target'], key: string) {
  return access.client.libraryPassageBookmarks.$remove.post(target, {
    headers: { 'idempotency-key': JSON.stringify(key) },
    fetch: access.fetch,
  });
}

/** The directory knows only the private name and ID. Even a fully withdrawn publication can be cleared. */
export const removeDirectoryBookmark = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(removal, input))
  .handler(async ({ data }): Promise<'removed' | 'rejected' | 'uncertain'> => {
    const request = privateRequest();
    const csrfToken = request.headers.get('X-CSRF-Token');
    if (!csrfToken) return 'rejected';
    try {
      const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
        expectedReader: data.viewer,
        expectedCredential: csrfToken,
      });
      if (!authorization) return 'rejected';
      if (!hasKernelOrigin()) return 'uncertain';
      const access = passageAccess(authorization, data.locale, request.signal);
      const response = await removeBookmark(access, data.target, data.key);
      if (!currentReader(request, data, csrfToken, authorization)) return 'rejected';
      if ([400, 401, 403, 404, 410, 422].includes(response.status)) return 'rejected';
      if (
        response.status !== 200 ||
        response.error ||
        !v.is(acknowledgement, response.data) ||
        response.data.state !== 'ready'
      )
        return 'uncertain';
      const bookmarks = await editionBookmarks(data.target, access);
      if (!currentReader(request, data, csrfToken, authorization) || bookmarks.state === 'denied') return 'rejected';
      return bookmarks.state === 'ready' && !bookmarks.rows.some(({ id }) => id === data.target.id)
        ? 'removed'
        : 'uncertain';
    } catch {
      return 'uncertain';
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
      if (!hasKernelOrigin()) return { state: 'uncertain' };
      const { chapter, command, key } = data;
      const access = passageAccess(authorization, data.locale, request.signal);
      const resource = access.client.libraryPassageBookmarks;
      const options = { headers: { 'idempotency-key': JSON.stringify(key) }, fetch: access.fetch };
      const response =
        command.kind === 'save'
          ? await resource.post(
              { name: command.name, address: { ...chapter, documentPosition: command.position } },
              options,
            )
          : await removeBookmark(
              access,
              {
                catalogueId: chapter.catalogueId,
                publicationRevisionId: chapter.publicationRevisionId,
                id: command.id,
              },
              key,
            );
      if ([400, 401, 403, 404, 410, 422].includes(response.status)) return { state: 'rejected' };
      if (response.status !== 200 || response.error) return { state: 'uncertain' };
      const result = v.safeParse(acknowledgement, response.data);
      if (!result.success || (command.kind === 'remove' && result.output.state !== 'ready'))
        return { state: 'uncertain' };
      const observation = await list(request, data, access, csrfToken);
      return observation.state === 'ready' ? { state: result.output.state, observation } : { state: 'uncertain' };
    } catch {
      return { state: 'uncertain' };
    }
  });
