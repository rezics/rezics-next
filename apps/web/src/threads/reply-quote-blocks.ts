import { fromPlainText, withDocumentIds, type DocumentNode } from '@rezics/document';
import { isExactRevisionCitation } from './exact-revision-href';

export type ReplyQuotation = { text: string; href: string };
export type ReplyQuoteReceiver = (quote: ReplyQuotation) => boolean;

/** Only the exact citation gets a link mark. The last paragraph owns the reply caret. */
export function replyQuoteBlocks({ text, href }: ReplyQuotation): readonly DocumentNode[] | null {
  if (typeof text !== 'string' || text.length > 1024 || !text.trim() || text.includes('\0') || !text.isWellFormed())
    return null;
  if (
    typeof window === 'undefined' ||
    typeof href !== 'string' ||
    !/^https?:\/\//.test(href) ||
    !isExactRevisionCitation(href, window.location.origin)
  )
    return null;

  return withDocumentIds({
    type: 'doc',
    content: [
      { type: 'blockquote', content: fromPlainText(text, 'blocks').doc.content! },
      { type: 'paragraph', content: [{ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }] },
      { type: 'paragraph' },
    ],
  }).content!;
}
