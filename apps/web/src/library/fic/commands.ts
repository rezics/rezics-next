import {
  FIC_PAGE_LIMIT,
  isFicDraft,
  isFicItem,
  isFicPage,
  type FicDraft,
  type FicItem,
  type FicPage,
} from '@rezics/operations/fic';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { routedId } from '../../accounts/identity-lookup';
import { boundViewer } from '../../accounts/profile-editor/request';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { requestCsrfToken } from '../../session/request';
import { kernelHeaders } from '../collections/collection-records';
import type { FicFailure, FicReceipt } from './shelf';

type Result<T> = { ok: true; value: T } | { ok: false; code: FicFailure };
const id = v.custom<string>(routedId);
const draft = v.custom<FicDraft>(isFicDraft);
const revision = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2147483647));
const key = v.pipe(v.string(), v.uuid());
const change = v.variant('kind', [
  v.strictObject({ kind: v.literal('create'), draft, key }),
  v.strictObject({ kind: v.literal('update'), id, revision, draft, key }),
  v.strictObject({ kind: v.literal('remove'), id, revision, key }),
]);
const selection = v.strictObject({
  limit: v.exactOptional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(FIC_PAGE_LIMIT))),
  cursor: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
  postId: v.exactOptional(id),
});

async function session(viewer: string) {
  setResponseHeader('Cache-Control', 'private, no-store');
  const request = getRequest();
  const credential = await boundViewer(request, env as Partial<SessionEnv>, viewer);
  const csrf = requestCsrfToken(request);
  if (!credential || !csrf || csrf !== request.headers.get('x-csrf-token')) return;
  return {
    client: kernelClient(undefined, credential),
    credential,
    fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' } as const,
  };
}

function refusal(status: number, writing = false): Result<never> {
  const code =
    status === 401 || status === 403
      ? 'blocked'
      : status === 404 || status === 409 || status === 410
        ? 'changed'
        : status === 400 || status === 422
          ? 'invalid'
          : writing
            ? 'unknown'
            : 'unavailable';
  return { ok: false, code };
}

// Private queries use POST all the way to the BFF. No browser URL, router cache or persisted query entry.
export const ficList = createServerFn({ method: 'POST', strict: false })
  .validator((raw: unknown) => v.parse(v.strictObject({ viewer: id, selection }), raw))
  .handler(async ({ data }): Promise<Result<FicPage>> => {
    const reader = await session(data.viewer);
    if (!reader) return refusal(403);
    const result = await reader.client.libraryFic.get({ query: data.selection, fetch: reader.fetch });
    if (result.status !== 200 || result.error || !isFicPage(result.data)) return refusal(result.status);
    const postId = data.selection.postId;
    if (postId && result.data.items.some((item) => !item.postIds?.includes(postId))) return refusal(502);
    return { ok: true, value: result.data };
  });

export const ficGet = createServerFn({ method: 'POST', strict: false })
  .validator((raw: unknown) => v.parse(v.strictObject({ viewer: id, id }), raw))
  .handler(async ({ data }): Promise<Result<FicItem>> => {
    const reader = await session(data.viewer);
    if (!reader) return refusal(403);
    const result = await reader.client.libraryFic({ id: data.id }).get({ fetch: reader.fetch });
    const item = result.data?.item;
    if (result.status !== 200 || result.error || !isFicItem(item) || item.id !== data.id) return refusal(result.status);
    return { ok: true, value: item };
  });

export const ficCommit = createServerFn({ method: 'POST', strict: false })
  .validator((raw: unknown) => v.parse(v.strictObject({ viewer: id, edit: change }), raw))
  .handler(async ({ data }): Promise<Result<FicReceipt>> => {
    const reader = await session(data.viewer);
    if (!reader) return refusal(403);
    const { edit } = data;
    const options = { headers: kernelHeaders(reader.credential, edit.key), fetch: reader.fetch };
    if (edit.kind === 'remove') {
      const result = await reader.client
        .libraryFic({ id: edit.id })
        .delete(undefined, { ...options, query: { revision: edit.revision } });
      if (result.status !== 204 || result.error) return refusal(result.status, true);
      return { ok: true, value: { id: edit.id, revision: edit.revision } };
    }
    const result =
      edit.kind === 'create'
        ? await reader.client.libraryFic.post(edit.draft, options)
        : await reader.client.libraryFic({ id: edit.id }).put({ ...edit.draft, revision: edit.revision }, options);
    const receipt = result.data;
    if (
      result.error ||
      !receipt ||
      !routedId(receipt.id) ||
      (edit.kind === 'create'
        ? result.status !== 201 || receipt.revision !== 1
        : result.status !== 200 || receipt.id !== edit.id || receipt.revision !== edit.revision + 1)
    )
      return refusal(result.status, true);
    return { ok: true, value: { id: receipt.id, revision: receipt.revision } };
  });
