export const quotationLengthLimit = 240;
const matchLimit = 8;
const hidden = '[hidden], [inert], [aria-hidden="true"], .document-spoiler, button, [data-slot="document-footnotes"]';

export type QuotationSelector = { offset: number; length: number; sha256: string };

export async function quotationSha256(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export type QuotationLocation = { blockId: string; offset: number };
export type QuotationMatch = QuotationLocation & { before: string; after: string };
export type QuotationMatches = { state: 'matches'; matches: QuotationMatch[] } | { state: 'too-many' };

/** Text quote coordinates are local to an admitted, rendered paragraph. */
type TextVisibility = (element: HTMLElement) => boolean;

// Opening a review dialog makes the rest of the app inert. Keep checking the original
// article and all its descendants while that dialog owns focus.
function concealed(element: HTMLElement, article?: HTMLElement) {
  const ancestor = element.closest(hidden);
  return !!ancestor && (!article || article.contains(ancestor));
}

function paragraphText(paragraph: HTMLElement, isVisible?: TextVisibility, article?: HTMLElement) {
  const document = paragraph.ownerDocument;
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  const runs: { node: Text; offset: number }[] = [];
  let text = '';
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (
      !parent ||
      concealed(parent, article) ||
      isVisible?.(parent) === false ||
      !parent.getClientRects().length ||
      document.defaultView?.getComputedStyle(parent).visibility !== 'visible'
    ) {
      // An excluded run is a boundary. Matches cannot join text on either side of it.
      text += '\0'.repeat(node.length);
      continue;
    }
    runs.push({ node, offset: text.length });
    text += node.data;
  }
  return { text, runs };
}

function isReadingParagraph(element: HTMLElement, article?: HTMLElement) {
  return element.tagName === 'P' && !concealed(element, article) && element.getClientRects().length > 0;
}

// A compound block retains its authored ID. Each rendered part starts at a
// stable offset within that exact body, independent of intervening controls.
const paragraphSelector = 'p[data-block-id], p[data-quotation-start]';
function partStart(paragraph: HTMLElement) {
  return Number(paragraph.dataset.quotationStart ?? 0);
}

export function findQuotationMatches(
  article: HTMLElement,
  exact: string,
  isVisible?: TextVisibility,
): QuotationMatches {
  const matches: QuotationMatch[] = [];
  if (!exact || exact.length > quotationLengthLimit || exact.includes('\0')) return { state: 'matches', matches };
  for (const paragraph of article.querySelectorAll<HTMLElement>(paragraphSelector)) {
    const block = paragraph.closest<HTMLElement>('[data-block-id]');
    const blockId = block?.dataset.blockId;
    if (!blockId || !article.contains(block) || !isReadingParagraph(paragraph) || isVisible?.(paragraph) === false)
      continue;
    const start = partStart(paragraph);
    if (!Number.isSafeInteger(start) || start < 0) continue;
    const { text } = paragraphText(paragraph, isVisible);
    for (let offset = text.indexOf(exact); offset >= 0; offset = text.indexOf(exact, offset + 1)) {
      if (matches.length === matchLimit) return { state: 'too-many' };
      const end = offset + exact.length;
      matches.push({
        blockId,
        offset: start + offset,
        before:
          text
            .slice(Math.max(0, offset - 48), offset)
            .split('\0')
            .at(-1) ?? '',
        after: text.slice(end, end + 48).split('\0')[0] ?? '',
      });
    }
  }
  return { state: 'matches', matches };
}

/** Resolve only the saved offset. A moved, concealed or missing quote is unavailable. */
export function locateQuotationRange(
  block: HTMLElement,
  { offset, length }: Pick<QuotationSelector, 'offset' | 'length'>,
  isVisible?: TextVisibility,
  article?: HTMLElement,
): { range: Range; text: string } | null {
  if (!Number.isSafeInteger(offset) || offset < 0) return null;
  if (!Number.isSafeInteger(length) || length < 1 || length > quotationLengthLimit) return null;
  let paragraph = block;
  if (block.tagName !== 'P') {
    const part = [...block.querySelectorAll<HTMLElement>('p[data-quotation-start]')].findLast(
      (row) => row.closest('[data-block-id]') === block && partStart(row) <= offset,
    );
    if (!part) return null;
    paragraph = part;
    offset -= partStart(part);
  }
  if (!isReadingParagraph(paragraph, article) || isVisible?.(paragraph) === false) return null;
  const { text, runs } = paragraphText(paragraph, isVisible, article);
  const end = offset + length;
  const retained = text.slice(offset, end);
  if (retained.length !== length || retained.includes('\0')) return null;
  const startRun = runs.find((run) => run.offset <= offset && offset < run.offset + run.node.length);
  const endRun = runs.find((run) => run.offset < end && end <= run.offset + run.node.length);
  if (!startRun || !endRun) return null;
  const range = paragraph.ownerDocument.createRange();
  range.setStart(startRun.node, offset - startRun.offset);
  range.setEnd(endRun.node, end - endRun.offset);
  return { range, text: retained };
}

/** Selection is confined to one visible paragraph. Concealed runs remain hard boundaries. */
export function selectedQuotationRange(article: HTMLElement, isVisible?: TextVisibility) {
  const selection = article.ownerDocument.getSelection();
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const paragraph = range.startContainer.parentElement?.closest<HTMLElement>(paragraphSelector);
  const block = paragraph?.closest<HTMLElement>('[data-block-id]');
  if (
    !paragraph ||
    !block ||
    !article.contains(block) ||
    !paragraph.contains(range.endContainer) ||
    !isReadingParagraph(paragraph) ||
    !range.getClientRects().length
  )
    return null;
  const { text, runs } = paragraphText(paragraph, isVisible);
  const from = runs.find(({ node }) => node === range.startContainer);
  const to = runs.find(({ node }) => node === range.endContainer);
  if (!from || !to) return null;
  const start = from.offset + range.startOffset;
  const end = to.offset + range.endOffset;
  if (end <= start || end - start > quotationLengthLimit) return null;
  const quote = text.slice(start, end);
  if (quote.includes('\0') || !quote.trim() || !quote.isWellFormed()) return null;
  return { block, offset: partStart(paragraph) + start, text: quote };
}

export function selectedQuotation(article: HTMLElement, isVisible?: TextVisibility): string | null {
  return selectedQuotationRange(article, isVisible)?.text ?? null;
}
