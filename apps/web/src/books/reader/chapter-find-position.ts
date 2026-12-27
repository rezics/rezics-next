import { isVisibleChapterBlock } from './chapter-find-text';

function barBottom(controls: HTMLElement) {
  const panel = controls.closest<HTMLElement>('[data-slot="reading-position"]');
  return Math.max(0, panel?.getBoundingClientRect().bottom ?? 0);
}

/** A short-lived text anchor survives line wrapping. Never persist a DOM offset as a Library position. */
export function rememberChapterLine(article: HTMLElement, controls: HTMLElement) {
  const doc = article.ownerDocument;
  const view = doc.defaultView!;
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
  const bar = controls.closest<HTMLElement>('[data-slot="reading-position"]');
  const top = bar && view.getComputedStyle(bar).position === 'sticky' ? barBottom(controls) : 0;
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
