/** Center short citations but keep the first line of a tall passage below sticky reading controls. */
export function scrollToPassage(block: HTMLElement, header?: HTMLElement | null) {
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
