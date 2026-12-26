import type { DocumentImagePresentation } from './document-media';

/** The current document defines order and alt text, the native media reader supplies allowed bytes. */
export function projectPostPhotos<Image extends DocumentImagePresentation>(
  threadId: string,
  mediaIds: readonly unknown[],
  document: ReadonlyMap<string, string>,
  images: readonly Image[],
) {
  const attached = new Set(mediaIds);
  const allowed = new Map<string, Image>();
  const ambiguous = new Set<string>();
  for (const image of images) {
    if (allowed.has(image.id) || image.containerId !== threadId) ambiguous.add(image.id);
    if (attached.has(image.id)) allowed.set(image.id, image);
  }
  return Array.from(document).flatMap(([id, alt]) => {
    const image = allowed.get(id);
    return image && !ambiguous.has(id) ? [{ image, alt }] : [];
  });
}
