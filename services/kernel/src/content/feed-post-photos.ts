import { attachedDocumentPhotoAlts } from '@rezics/document';
import { READING_PAGE_DOCUMENT_MEDIA_LIMIT } from './contract/reading-page.ts';
import type { FeedPostPhoto } from './contract/feed.ts';
import type { DocumentMediaPage } from './media-presentation.ts';
import type { PostEntry } from './reads.ts';

export type FeedPhotoRead = (ids: readonly string[]) => Promise<DocumentMediaPage>;
type PhotoSelection = { threadId: string; revisionId: string; alts: Map<string, string> };

/** Read each eligible attachment once, keeping captioned images in visible document order. */
export async function readFeedPostPhotos(posts: Iterable<PostEntry | null | undefined>, read: FeedPhotoRead) {
  const selected = new Map<string, PhotoSelection>();
  const ids = new Set<string>();
  const photos = new Map<string, readonly FeedPostPhoto[]>();
  for (const post of posts) {
    if (post?.availability !== 'available' || !post.mediaIds?.length || selected.has(post.id)) continue;
    const alts = attachedDocumentPhotoAlts(post.body.doc, post.mediaIds, false);
    if (!alts.size) continue;
    const added = [...alts.keys()].filter((id) => !ids.has(id));
    // Preserve the entire gallery or leave its text card alone when the page read is full.
    if (ids.size + added.length > READING_PAGE_DOCUMENT_MEDIA_LIMIT) continue;
    for (const id of added) ids.add(id);
    selected.set(post.id, { threadId: post.threadId, revisionId: post.revisionId, alts });
  }
  if (!ids.size) return photos;
  let page: DocumentMediaPage;
  try {
    page = await read([...ids]);
  } catch {
    // Media is optional. The content owner still performs its final source and disclosure read.
    return photos;
  }
  const byId = new Map(page.images.map((image) => [image.id, image]));
  if (byId.size !== page.images.length) return photos;
  for (const { threadId, revisionId, alts } of selected.values()) {
    const approved: FeedPostPhoto[] = [];
    for (const [id, alt] of alts) {
      const image = byId.get(id);
      if (!image || image.containerId !== threadId) break;
      approved.push({ image, alt });
    }
    if (approved.length === alts.size) photos.set(revisionId, approved);
  }
  return photos;
}
