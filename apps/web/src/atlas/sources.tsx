import { createServerFn } from '@tanstack/react-start';
import { isAtlasSource, type AtlasSource } from '@rezics/document/atlas';
import { mapBlocks, type AtlasDrawing, type AtlasPost } from './source-model';
import { useAtlasRemote, type AtlasResponse, type AtlasReaderIdentity } from './api';
export { parseAtlasPost } from './address';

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
export function useAtlasSource(source: AtlasSource | null) {
  return useAtlasRemote<AtlasDrawing, AtlasSource>(source, fetchSource);
}
export function useAtlasPost(post: AtlasPost | null) {
  return useAtlasRemote<{ maps: AtlasDrawing[] }, AtlasPost>(post, fetchPost);
}
