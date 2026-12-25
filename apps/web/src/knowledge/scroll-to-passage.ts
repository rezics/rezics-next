/** Center short citations but keep the first line of a tall passage below sticky reading controls. */
function scrollToPassage(block: HTMLElement, header?: HTMLElement | null) {
  const viewport = block.ownerDocument.defaultView;
  if (!viewport || !block.scrollIntoView) return;
  const shell = block.ownerDocument.querySelector('[data-shell-header]');
  const top = (shell?.getBoundingClientRect().height ?? 0) + (header?.getBoundingClientRect().height ?? 0) + 16;
  if (block.getBoundingClientRect().height + top * 2 <= viewport.innerHeight) {
    block.scrollIntoView({ block: 'center' });
    return;
  }
  const margin = block.style.scrollMarginTop;
  block.style.scrollMarginTop = top + 'px';
  block.scrollIntoView({ block: 'start' });
  block.style.scrollMarginTop = margin;
}

/** Resolve only an exact address in this reading, never a nested source or concealed passage. */
export function focusPassage(region: HTMLElement, id: string, header?: HTMLElement | null) {
  const block = region.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`);
  if (
    !block ||
    region.contains(block.closest('[data-reference-inspection]')) ||
    block.closest('[hidden], [inert], [aria-hidden="true"], .document-spoiler') ||
    !block.getClientRects().length ||
    region.ownerDocument.defaultView?.getComputedStyle(block).visibility !== 'visible'
  ) return false;
  if (!block.hasAttribute('tabindex')) {
    block.tabIndex = -1;
    block.addEventListener('blur', () => block.removeAttribute('tabindex'), { once: true });
  }
  scrollToPassage(block, header);
  block.focus({ preventScroll: true });
  return region.ownerDocument.activeElement === block;
}
