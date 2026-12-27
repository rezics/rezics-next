import { locateQuotationRange } from '../knowledge/quotation-location';
import type { ArchiveFocus } from './archive-occurrence';

// Worker offsets use single spaces between words. Verify the entire visible
// reading before mapping them back to an original paragraph. A different
// rendering, hidden run or cross-paragraph match keeps focus on the turn.
export function focusArchivePassage(body: HTMLElement, visible: string, passage: NonNullable<ArchiveFocus['passage']>) {
  const paragraphs = Array.from(body.querySelectorAll<HTMLElement>('p[data-block-id]'));
  const text = paragraphs
    .map((p) => p.textContent)
    .join(' ')
    .trim()
    .replace(/\s+/g, ' ');
  if (text !== visible.trim().replace(/\s+/g, ' ')) return;
  const end = passage.start + passage.length;
  let cursor = 0;
  for (const paragraph of paragraphs) {
    let offset: number | undefined;
    const words = /\S+/g;
    const value = paragraph.textContent;
    for (let word = words.exec(value); word; word = words.exec(value)) {
      const next = cursor + word[0].length;
      if (cursor <= passage.start && passage.start < next) offset = word.index + passage.start - cursor;
      if (end <= next) {
        if (offset === undefined) return;
        const length = word.index + end - cursor - offset;
        const location = locateQuotationRange(paragraph, { offset, length });
        const selection = body.ownerDocument.getSelection();
        if (!location || !selection || location.text.replace(/\s+/g, ' ') !== text.slice(passage.start, end)) return;
        selection.removeAllRanges();
        selection.addRange(location.range);
        const rect = location.range.getBoundingClientRect();
        window.scrollBy({ top: rect.top + (rect.height - window.innerHeight) / 2 });
        return;
      }
      cursor = next + 1;
    }
  }
}
