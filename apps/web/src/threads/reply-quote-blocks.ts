import { m } from '../paraglide/messages.js';
import { isPublicationScopeId } from './publication-scope';
import { isDocumentBlockId } from './block-address';
import { boardFragment, type BoardCitation } from './subject-boards/board-source';
import { boardInput } from './subject-boards/editor-input';
import { reuseBoard } from './subject-boards/model';
import { isSubjectBoard, type SubjectBoard, fromPlainText, withDocumentIds, type DocumentNode } from '@rezics/document';
import { isExactRevisionCitation } from './exact-revision-href';

export type ReplyQuotation = { text: string; href: string };
export type ReplyInsertion = ReplyQuotation | ({ href: string; board: SubjectBoard } & BoardCitation);
export type ReplyQuoteReceiver = (quote: ReplyInsertion) => boolean;

/** Only the exact citation gets a link mark. The last paragraph owns the reply caret. */
export function replyQuoteBlocks(quote: ReplyInsertion): readonly DocumentNode[] | null {
  const { href } = quote;
  let block: DocumentNode;
  if ('board' in quote) {
    if (!isSubjectBoard(quote.board) || !isDocumentBlockId(quote.occurrenceId) || !isPublicationScopeId(quote.threadId))
      return null;
    const payload = reuseBoard(quote.board, false);
    const { definition, version, fallback } = boardInput(payload);
    block = { type: 'extensionBlock', attrs: { definition, version, payload, fallback } };
  } else {
    const { text } = quote;
    if (typeof text !== 'string' || text.length > 1024 || !text.trim() || text.includes('\0') || !text.isWellFormed())
      return null;
    block = { type: 'blockquote', content: fromPlainText(text, 'blocks').doc.content! };
  }
  if (
    typeof window === 'undefined' ||
    typeof href !== 'string' ||
    !/^https?:\/\//.test(href) ||
    ('board' in quote && href.includes('#')) ||
    !isExactRevisionCitation(href, window.location.origin)
  )
    return null;

  const address = 'board' in quote ? href + boardFragment(quote) : href;
  const label = 'board' in quote ? m.board_rerank_source() : href;
  return withDocumentIds({
    type: 'doc',
    content: [
      block,
      {
        type: 'paragraph',
        content: [{ type: 'text', text: label, marks: [{ type: 'link', attrs: { href: address } }] }],
      },
      { type: 'paragraph' },
    ],
  }).content!;
}
