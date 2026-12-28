import { createServerFn } from '@tanstack/react-start';
import { createContext, useContext } from 'react';
import { isAtlasSource, type AtlasSheet, type AtlasSource, type AtlasEvent } from '@rezics/document/atlas';
import { getLocale } from '../paraglide/runtime.js';
import { browserPublicOrigin } from '../shell/origin';
import { mapBlocks, sourcePath, type AtlasDrawing, type AtlasPost } from './source-model';
import type { AtlasReaderIdentity } from './session-snapshot';
import { useAtlasRemote, type AtlasResponse } from './api';

export function sourceHref(drawing: AtlasDrawing, path: readonly AtlasSheet[], marker?: string, event?: AtlasEvent) {
  return new URL(sourcePath(drawing, path, marker, getLocale(), event), browserPublicOrigin()).href;
}

type Selection = { post: AtlasPost; occurrenceId?: string };
const load = createServerFn({ method: 'GET', strict: false })
  .validator((input: AtlasReaderIdentity & Selection) => {
    if (!input?.post || !isAtlasSource({ ...input.post, occurrenceId: input.occurrenceId ?? 'picker' }))
      throw new Error('Invalid Atlas source');
    return input;
  })
  .handler(async ({ data }): Promise<AtlasResponse> => {
    const { atlasClient } = await import('./session.server');
    const access = await atlasClient(data);
    if (!access) return { status: 401, data: null };
    const { client, authorization, signal } = access;
    const { postId, revisionId } = data.post;
    const response = await client
      .posts({ id: postId })
      .revisions({ revisionId })
      .get({ fetch: { signal, cache: 'no-store' } });
    if (response.error || !response.data) return { status: response.status, data: null };
    const post = response.data.post;
    if (post.availability !== 'available' || post.id !== postId || post.revisionId !== revisionId)
      return { status: 404, data: null };
    const blocks = mapBlocks(post.body.doc, { postId, revisionId }, data.occurrenceId);
    if (data.occurrenceId && blocks.length !== 1) return { status: 404, data: null };
    const { revisionDocumentImage, revisionDocumentImageIds } = await import('../threads/exact-revision-media');
    const { loadDocumentMedia } = await import('../threads/document-media');
    const declared = revisionDocumentImageIds([post]);
    const uploads = new Set(blocks.map(({ map }) => map.upload));
    const ids = declared.filter((id) => uploads.has(id));
    const media = await loadDocumentMedia(client, ids, authorization, signal);
    const maps = blocks.map(({ source, map }) => ({
      source,
      map,
      image: map.upload ? revisionDocumentImage(media, post, map.upload) : null,
    }));
    return { status: 200, data: data.occurrenceId ? maps[0] : { maps } };
  });
function fetchSource({ postId, revisionId, occurrenceId }: AtlasSource, who: AtlasReaderIdentity, signal: AbortSignal) {
  return load({ data: { ...who, post: { postId, revisionId }, occurrenceId }, signal });
}
function fetchPost({ postId, revisionId }: AtlasPost, who: AtlasReaderIdentity, signal: AbortSignal) {
  return load({ data: { ...who, post: { postId, revisionId } }, signal });
}
// A mounted preview can supply an already prepared set of drawings. Never fill holes in a preview
// with live reads, and require every part of the occurrence identity before showing a drawing.
const Prepared = createContext<readonly AtlasDrawing[] | null>(null);
export const AtlasSourcePreview = Prepared.Provider;
export function useAtlasSource(source: AtlasSource | null) {
  const prepared = useContext(Prepared);
  const remote = useAtlasRemote<AtlasDrawing, AtlasSource>(prepared ? null : source, fetchSource);
  if (prepared === null || !source) return remote;
  const drawing = prepared.find(
    ({ source: item }) =>
      item.postId === source.postId &&
      item.revisionId === source.revisionId &&
      item.occurrenceId === source.occurrenceId,
  );
  return {
    status: drawing ? ('ready' as const) : ('unavailable' as const),
    data: drawing ?? null,
    retry: remote.retry,
  };
}
export function useAtlasPost(post: AtlasPost | null) {
  const prepared = useContext(Prepared);
  const remote = useAtlasRemote<{ maps: AtlasDrawing[] }, AtlasPost>(prepared ? null : post, fetchPost);
  if (!prepared || !post) return remote;
  const maps = prepared.filter(({ source }) => source.postId === post.postId && source.revisionId === post.revisionId);
  return {
    status: maps.length ? ('ready' as const) : ('unavailable' as const),
    data: maps.length ? { maps } : null,
    retry: remote.retry,
  };
}
