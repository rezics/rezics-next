import { loadDocumentMedia } from './document-media';

export { revisionDocumentImage, revisionDocumentImageIds } from './revision-images';

/** Keep the original result in a concrete Map supported by the server-function serializer. */
export async function loadRevisionDocumentMedia(...args: Parameters<typeof loadDocumentMedia>) {
  const media = await loadDocumentMedia(...args);
  return media.kind === 'ready' ? { ...media, images: new Map(media.images) } : media;
}
export type RevisionDocumentMedia = Awaited<ReturnType<typeof loadRevisionDocumentMedia>>;
