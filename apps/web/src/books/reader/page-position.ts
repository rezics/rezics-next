/** Coordinates are relative to a spread, independent of the direction of its inline axis. */
export function pageStrip(element: Element) {
  return element.closest<HTMLElement>('[data-slot="chapter-sheet"][data-paged="true"]');
}

export function pageGeometry(sheet: HTMLElement) {
  const style = getComputedStyle(sheet);
  const sign = style.direction === 'rtl' ? -1 : 1;
  const gap = parseFloat(style.columnGap) || 0;
  // clientWidth rounds to whole pixels. Even a small rounding error accumulates over a long chapter.
  const width = Math.max(1, sheet.getBoundingClientRect().width + gap);
  const offset = sheet.scrollLeft * sign;
  // A final empty column lets an odd last page align to the start of a two-page spread.
  const padding = style.columnCount === '2' ? width / 2 : 0;
  const count = Math.max(1, Math.ceil((sheet.scrollWidth - padding - 1 + gap) / width));
  const index = Math.max(0, Math.min(count - 1, Math.round(offset / width)));
  return { sign, width, count, index, offset };
}

export function showSpread(sheet: HTMLElement, number: number, animate = false) {
  const { count, width, sign, index } = pageGeometry(sheet);
  const next = Math.max(0, Math.min(number, count - 1));
  sheet.scrollLeft = sign * next * width;
  if (animate && index !== next && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    sheet.animate?.(
      [
        { transform: 'translateX(' + (next > index ? sign : -sign) * 20 + 'px)', opacity: 0.78 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 150, easing: 'ease-out' },
    );
  }
}

export function revealSpread(element: Element, rect?: DOMRect) {
  const sheet = pageStrip(element);
  if (!sheet) return false;
  const { sign, width, offset } = pageGeometry(sheet);
  const area = sheet.getBoundingClientRect();
  const point = rect ?? element.getClientRects()[0] ?? element.getBoundingClientRect();
  const distance = sign === 1 ? point.left - area.left : area.right - point.right;
  showSpread(sheet, Math.floor((offset + distance + 1) / width));
  return true;
}

export type ReadingLine = { range: Range; top: number };

/** Keep a character on the first visible column, even if one paragraph covers several screens. */
export function readingLine(sheet: HTMLElement): ReadingLine | undefined {
  const bounds = sheet.getBoundingClientRect();
  const doc = sheet.ownerDocument;
  const paged = sheet.dataset.paged === 'true';
  const style = getComputedStyle(sheet);
  const double = paged && style.columnCount === '2';
  const x = bounds.left + bounds.width * (double ? (style.direction === 'rtl' ? 0.75 : 0.25) : 0.5);
  const base = Math.max(0, bounds.top);
  const y = base + Math.min(94, (Math.min(innerHeight, bounds.bottom) - base) * 0.2);
  const caret = doc.caretPositionFromPoint?.(x, y);
  const hit = caret ? undefined : doc.caretRangeFromPoint?.(x, y);
  const node = caret?.offsetNode ?? hit?.startContainer;
  if (node?.nodeType === Node.TEXT_NODE && sheet.contains(node)) {
    const range = doc.createRange();
    const start = Math.min(caret?.offset ?? hit?.startOffset ?? 0, Math.max(0, (node.textContent?.length ?? 0) - 1));
    range.setStart(node, start);
    range.collapse(true);
    const rect = range.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight) return { range, top: rect.top };
  }
  // The settings panel or a wide illustration can cover the caret hit. Inspect visible fragments only.
  for (const element of sheet.querySelectorAll<HTMLElement>('h1,[data-block-id]')) {
    const rect = Array.from(element.getClientRects()).find(
      (r) => r.bottom > y && r.top < innerHeight && r.right > bounds.left && r.left < bounds.right,
    );
    if (!rect) continue;
    const range = doc.createRange();
    range.selectNodeContents(element);
    const first = range.getClientRects()[0];
    if (first?.height && first.right > bounds.left && first.left < bounds.right) return { range, top: first.top };
  }
}

export function restoreLine(sheet: HTMLElement, line: ReadingLine) {
  if (!sheet.contains(line.range.startContainer)) return;
  const rect = line.range.getClientRects()[0] ?? line.range.getBoundingClientRect();
  if (rect.height <= 0) return;
  if (revealSpread(sheet, rect)) return;
  window.scrollBy({ top: rect.top - Math.min(line.top, window.innerHeight * 0.6), behavior: 'instant' });
}
