import { pageStrip, revealSpread } from './page-position';
import { revealReadingTool } from './reader-workspace';
import { isVisibleChapterBlock } from './chapter-find-text';

function barBottom(controls: HTMLElement) {
  const panel = controls.closest<HTMLElement>('[data-slot="reading-position"]');
  return Math.max(0, panel?.getBoundingClientRect().bottom ?? 0);
}

/** Keep the selected line below its panel, even at the start of a chapter where scrolling stops. */
export function fitPassagePanel(controls: HTMLElement | null, top: number, pinned: boolean) {
  const panel = controls?.closest<HTMLElement>('[data-reader-panel]');
  if (!panel || !panel.closest('details[open]:is([data-slot="chapter-tools"], [data-slot="checkpoint-panel"])'))
    return 0;
  const view = panel.ownerDocument.defaultView!;
  // At high zoom the bar scrolls away with the line, so their distance is already fixed.
  const available = top + (pinned ? view.scrollY : 0) - panel.getBoundingClientRect().top - 16;
  panel.style.setProperty('--passage-space', Math.max(80, available) + 'px');
  const active = panel.ownerDocument.activeElement;
  if (active instanceof HTMLElement && panel.contains(active)) revealReadingTool(active);
  return pinned ? panel.getBoundingClientRect().height : 0;
}

/** A short-lived text anchor survives line wrapping. Never persist a DOM offset as a Library position. */
export function rememberChapterLine(article: HTMLElement, controls: HTMLElement) {
  const doc = article.ownerDocument;
  const view = doc.defaultView!;
  const sheet = pageStrip(article);
  if (sheet) {
    const left = sheet.scrollLeft;
    return () => {
      sheet.scrollLeft = left;
    };
  }
  const initial = view.scrollY;
  const body = article.querySelector<HTMLElement>('[data-slot="document-body"]');
  const top = barBottom(controls);
  const bounds = body?.getBoundingClientRect();
  if (initial > 0 && body && bounds && bounds.top < view.innerHeight && bounds.bottom > top) {
    const x = (bounds.left + bounds.right) / 2;
    const y = Math.max(bounds.top, top) + 16;
    const caret = doc.caretPositionFromPoint?.(x, y);
    const point = caret ? undefined : doc.caretRangeFromPoint?.(x, y);
    const node = caret?.offsetNode ?? point?.startContainer;
    const offset = caret?.offset ?? point?.startOffset ?? 0;
    if (
      node &&
      node.nodeType === node.TEXT_NODE &&
      node.parentElement &&
      isVisibleChapterBlock(body, node.parentElement)
    ) {
      const line = doc.createRange();
      line.setStart(node, Math.min(offset, Math.max(0, (node.nodeValue?.length ?? 0) - 1)));
      line.collapse(true);
      const rect = line.getBoundingClientRect();
      if (rect.height && rect.bottom > top && rect.top < view.innerHeight) {
        const gap = rect.top - top;
        return () => {
          if (
            article.contains(body) &&
            line.startContainer === node &&
            node.parentElement &&
            isVisibleChapterBlock(body, node.parentElement)
          ) {
            const current = line.getBoundingClientRect();
            if (current.height) {
              view.scrollBy({ top: current.top - barBottom(controls) - gap, behavior: 'instant' });
              return;
            }
          }
          view.scrollTo({ top: initial, behavior: 'instant' });
        };
      }
    }
  }
  // The top of a chapter, an illustration or a host without caret hit-testing has no reading line.
  return () => view.scrollTo({ top: initial, behavior: 'instant' });
}

export function revealChapterHit(block: HTMLElement, range: Range, controls: HTMLElement) {
  const view = block.ownerDocument.defaultView!;
  const rect = range.getClientRects?.()[0];
  if (!rect?.height) {
    block.scrollIntoView({ block: 'center', behavior: 'instant' });
    return;
  }
  if (revealSpread(block, rect)) return;
  const bar = controls.closest<HTMLElement>('[data-slot="reading-position"]');
  const pinned = !!bar && ['sticky', 'fixed'].includes(view.getComputedStyle(bar).position);
  const top = (pinned ? barBottom(controls) : 0) + fitPassagePanel(controls, rect.top, pinned);
  const bottom = view.innerHeight - 48;
  view.scrollBy({ top: rect.top + rect.height / 2 - (top + bottom) / 2, behavior: 'instant' });
}

export function highlightChapterHit(block: HTMLElement, ranges: Range[]) {
  const view = block.ownerDocument.defaultView!;
  const registry = view.CSS?.highlights;
  const highlight = registry && view.Highlight ? new view.Highlight() : null;
  if (highlight) {
    for (const range of ranges) highlight.add(range);
    registry.set('chapter-find', highlight);
  }
  block.setAttribute('data-chapter-find-current', highlight ? 'range' : 'block');
  return () => {
    block.removeAttribute('data-chapter-find-current');
    if (highlight && registry.get('chapter-find') === highlight) registry.delete('chapter-find');
  };
}
