import { attachedDocumentPhotoAlts } from '@rezics/document';
import { READING_PAGE_DOCUMENT_MEDIA_LIMIT } from './contract/reading-page.ts';
import { FEED_PAGE_LIMIT, type FeedPostPhoto } from './contract/feed.ts';
import type { DocumentImagePresentation, DocumentMediaPage } from './media-presentation.ts';
import type { PostEntry } from './reads.ts';

export type FeedPhotoRead = (ids: readonly string[]) => Promise<DocumentMediaPage>;
type PhotoSource =
  | Pick<
      Extract<PostEntry, { availability: 'available' }>,
      'availability' | 'threadId' | 'revisionId' | 'body' | 'mediaIds'
    >
  | { availability: 'withheld' | 'erased' };
type PhotoSelection = { threadId: string; alts: Map<string, string> };

/** Share the first read across posts. Reconstruct each gallery in document order from admitted images only. */
export async function readFeedPostPhotos(posts: Iterable<PhotoSource | null | undefined>, read: FeedPhotoRead) {
  const selected = new Map<string, PhotoSelection>();
  const rounds: string[][] = [];
  let positions = 0;
  for (const post of posts) {
    if (++positions > FEED_PAGE_LIMIT) break;
    if (
      post?.availability !== 'available' ||
      !post.mediaIds?.length ||
      post.mediaIds.length > READING_PAGE_DOCUMENT_MEDIA_LIMIT ||
      selected.has(post.revisionId)
    )
      continue;
    const alts = attachedDocumentPhotoAlts(post.body.doc, post.mediaIds, false);
    if (!alts.size) continue;
    let index = 0;
    for (const id of alts.keys()) (rounds[index++] ??= []).push(id);
    selected.set(post.revisionId, { threadId: post.threadId, alts });
  }

  const ids = [...new Set(rounds.flat())];
  const byId = new Map<string, DocumentImagePresentation | null>();
  for (let offset = 0; offset < ids.length; offset += READING_PAGE_DOCUMENT_MEDIA_LIMIT) {
    const batch = ids.slice(offset, offset + READING_PAGE_DOCUMENT_MEDIA_LIMIT);
    let page: DocumentMediaPage;
    try {
      page = await read(batch);
    } catch {
      // Optional media must not prevent the final source and disclosure read.
      continue;
    }
    for (const image of page.images) {
      if (batch.includes(image.id)) byId.set(image.id, byId.has(image.id) ? null : image);
    }
  }

  const photos = new Map<string, readonly FeedPostPhoto[]>();
  for (const [revisionId, { threadId, alts }] of selected) {
    const approved: FeedPostPhoto[] = [];
    for (const [id, alt] of alts) {
      const image = byId.get(id);
      if (image?.containerId === threadId) approved.push({ image, alt });
    }
    if (approved.length) photos.set(revisionId, approved);
  }
  return photos;
}
