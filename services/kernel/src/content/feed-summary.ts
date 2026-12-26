import {
  documentText,
  documentTextWithoutSpoilers,
  hasDocumentContent,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import type { FeedWorkIntroduction } from './contract/feed.ts';
import type { PostEntry } from './reads.ts';
import type { AccountDiscoverySummary } from '../search/index.ts';
import type { FeedAuthor } from './feed-contract.ts';

export const FEED_EXCERPT_LIMIT = 160;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function boundedText(source: string): string | undefined {
  const text = source.replace(/\s+/gu, ' ').trim();
  let excerpt = '';
  let length = 0;
  for (const { segment } of graphemes.segment(text)) {
    const width = [...segment].length;
    if (length + width > FEED_EXCERPT_LIMIT) break;
    excerpt += segment;
    length += width;
  }
  return excerpt || undefined;
}

/** Ordinary feed text has no disclosure control. Keep marked writing and concealed image descriptions out. */
export function feedExcerpt(entry: Pick<PostEntry, 'availability' | 'body'>): string | undefined {
  if (entry.availability !== 'available' || !entry.body) return;
  return boundedText(documentTextWithoutSpoilers(entry.body));
}

/** The same spoiler-free Post text powers the collapsed state. Only a plain paragraph can be complete here. */
export function feedIntroduction(
  body: DocumentSnapshot,
  pin: { language: string; postId: string; revisionId: string },
): FeedWorkIntroduction | undefined {
  const first = body.doc.content?.[0];
  // Alt text belongs to the illustration. An image-led post opens from the work Summary.
  const source = first?.type === 'image' ? '' : documentTextWithoutSpoilers(body);
  const text = boundedText(source.trim().split('\n', 1)[0] ?? '');
  if (!text && !hasDocumentContent(body)) return;
  const complete =
    body.doc.content?.length === 1 &&
    first?.type === 'paragraph' &&
    first.content?.every((node) => node.type === 'text' && !node.marks?.length) &&
    source.trim() === text;
  if (complete && text) return { language: pin.language, text };
  return {
    language: pin.language,
    ...(text ? { text } : {}),
    revision: { postId: pin.postId, revisionId: pin.revisionId },
  };
}

/** A card's language and disclosure apply to the whole native document, even beyond the excerpt. */
export function feedPresentation(body: DocumentSnapshot) {
  const pending: DocumentNode[] = [body.doc];
  let language: string | null = null;
  let spoiler = false;
  while (pending.length) {
    const node = pending.pop()!;
    if (!language && typeof node.attrs?.lang === 'string') language = node.attrs.lang;
    if (node.attrs?.conceal === true || node.marks?.some((mark) => mark.type === 'spoiler')) spoiler = true;
    const children = node.content;
    if (children) for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]!);
  }
  return { language, spoiler };
}

/** Only the immediate parent carries an explicitly revealable excerpt alongside its disclosure flag. */
export function feedParentPresentation(body: DocumentSnapshot) {
  return { ...feedPresentation(body), excerpt: boundedText(documentText(body)) ?? null };
}

/** Account IDs and absent owner summaries never become identity labels. */
export function feedAuthor(account: AccountDiscoverySummary | null | undefined): FeedAuthor | undefined {
  if (!account) return;
  return { displayName: account.displayName, handle: account.handle, avatar: account.avatar };
}
