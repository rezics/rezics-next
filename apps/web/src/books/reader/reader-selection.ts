import type { AgentHandoffContext, AgentHandoffProposal } from '@rezics/operations/agent-handoff';
import { locateQuotationRange, quotationSha256, selectedQuotationRange } from '../../knowledge/quotation-location';
import type { ReadingSection } from '../../knowledge/report-memo';
import { isVisibleChapterBlock } from './chapter-find-text';
import { passageBookmarkChapterOf, samePassageChapter } from './passage-bookmarks';
import type { BookChapterPage } from './source';
import { visiblePassages } from './visible-passages';

export type ReaderContext = Extract<AgentHandoffContext, { kind: 'reader' }>;
export type ReaderAnswer = Extract<AgentHandoffProposal, { kind: 'reader' }>;
export type ReaderSelection = NonNullable<ReturnType<typeof captureReaderSelection>>;

/** Freeze one visible range before the dialog takes focus. Never look up a second occurrence by text. */
export function captureReaderSelection(page: BookChapterPage, article: HTMLElement, current: () => boolean) {
  if (!current()) return;
  const chapter = passageBookmarkChapterOf(page);
  const visible = (element: HTMLElement) => isVisibleChapterBlock(article, element);
  const quote = selectedQuotationRange(article, visible);
  if (!chapter || page.language !== (chapter.bodyLanguage ?? null) || !quote) return;
  const { block, offset, text } = quote;
  const blockId = block.dataset.blockId;
  let index = 0;
  let total = 0;
  // Use the same numbering as the return from Notes. Only this number leaves the reader.
  for (const passage of visiblePassages(page.body.document.doc)) {
    total++;
    if (passage.id !== blockId) continue;
    if (index) return;
    index = total;
  }
  if (!index) return;
  const context: ReaderContext = {
    kind: 'reader',
    chapter: { ...chapter, bodyLanguage: page.language },
    position: { passage: index, offset, through: offset + text.length },
    text,
  };
  const range = () => {
    if (!current() || block.dataset.blockId !== blockId || !visible(block)) return;
    const now = passageBookmarkChapterOf(page);
    if (!now || !samePassageChapter(chapter, now) || page.language !== context.chapter.bodyLanguage) return;
    const located = locateQuotationRange(block, { offset, length: text.length }, visible, article);
    if (located?.text !== text) return;
    // Focusing the question clears the browser selection. A different selection
    // in this article, even of the same words, must retire the question.
    const active = article.ownerDocument.getSelection();
    if (active && !active.isCollapsed && (article.contains(active.anchorNode) || article.contains(active.focusNode))) {
      if (active.rangeCount !== 1) return;
      const other = active.getRangeAt(0);
      const original = located.range;
      if (
        other.startContainer !== original.startContainer ||
        other.startOffset !== original.startOffset ||
        other.endContainer !== original.endContainer ||
        other.endOffset !== original.endOffset
      )
        return;
    }
    return located.range;
  };
  if (!range()) return;
  return { context, chapter, block, index, total, range };
}

/** The citation belongs to the selected paragraph. The assistant cannot set a URL or destination. */
export async function readerLinks(
  selection: ReaderSelection,
  { citations }: ReaderAnswer,
  href: string,
  label: string,
): Promise<ReadingSection['links']> {
  const { index, total, context } = selection;
  return Promise.all(
    citations.map(async ({ offset, text }, i) => ({
      label: String(i + 1) + '. ' + label,
      href,
      position: {
        index,
        total,
        quotation: {
          offset: context.position.offset + offset,
          length: text.length,
          sha256: await quotationSha256(text),
        },
      },
    })),
  );
}

export function restoreReaderSelection(selection: ReaderSelection, button: HTMLElement | null) {
  const { block } = selection;
  const document = block.ownerDocument;
  if (document.activeElement !== document.body && document.activeElement !== block && document.activeElement !== button)
    return;
  const range = selection.range();
  if (!range) return;
  if (!block.hasAttribute('tabindex')) {
    block.tabIndex = -1;
    block.addEventListener('blur', () => block.removeAttribute('tabindex'), { once: true });
  }
  block.focus({ preventScroll: true });
  const target = document.getSelection();
  target?.removeAllRanges();
  target?.addRange(range);
}
