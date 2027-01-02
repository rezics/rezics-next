export type ControllerAction = 'up' | 'down' | 'left' | 'right' | 'previous' | 'next' | 'south' | 'east' | 'menu';

const controls = [
  'button',
  'input:not([type="hidden"])',
  'textarea',
  'select',
  'a[href]',
  'summary',
  '[tabindex="0"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="tab"]',
].join(',');
const layer = '[role="alertdialog"],[role="dialog"],dialog[open],[role="listbox"],[role="menu"]';

function visible(element: HTMLElement) {
  if (element.closest('[inert],[aria-hidden="true"],[hidden]')) return false;
  // Chromium can still return a layout box inside a closed disclosure.
  const closed = element.closest('details:not([open])');
  if (closed && !closed.querySelector(':scope > summary')?.contains(element)) return false;
  return (
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === 'visible' &&
    (typeof element.checkVisibility !== 'function' || element.checkVisibility())
  );
}

function available(element: HTMLElement) {
  return !element.matches(':disabled,[aria-disabled="true"]') && visible(element);
}

function stops(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(controls)).filter(available);
}

function move(element: HTMLElement | undefined) {
  if (!element) return false;
  element.focus({ preventScroll: true });
  if (document.activeElement !== element) return false;
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}

function press(element: HTMLElement, key: string) {
  const options = { bubbles: true, cancelable: true, key, code: key };
  element.dispatchEvent(new KeyboardEvent('keydown', options));
  element.dispatchEvent(new KeyboardEvent('keyup', options));
}

function adjust(element: HTMLElement, direction: number) {
  if (element instanceof HTMLSelectElement) {
    let next = element.selectedIndex + direction;
    while (element.options[next]?.disabled) next += direction;
    if (element.options[next]) {
      element.selectedIndex = next;
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }
  if (element instanceof HTMLInputElement && ['number', 'range'].includes(element.type) && !element.readOnly) {
    if (element.step === 'any') return false;
    if (direction < 0) element.stepDown();
    else element.stepUp();
    element.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  if (element.matches('[role="tab"],[role="slider"],[role="radio"],[role="combobox"]')) {
    press(element, direction === -1 ? 'ArrowLeft' : 'ArrowRight');
    return true;
  }
  return false;
}

// Use the existing controls and their disabled state. Never auto-activate the
// next available button when focus disappears during an asynchronous update.
export function navigateController(
  action: ControllerAction,
  options: { primary: 'south' | 'east'; back: () => void; menu?: () => void; regions?: string },
) {
  if (!document.hasFocus() || document.hidden) return;
  const current = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
  const top = Array.from(document.querySelectorAll<HTMLElement>(layer)).filter(visible).at(-1);
  const scope = top ?? document.body;
  const inside = scope.contains(current) && current !== document.body && available(current);
  if (action === 'menu') {
    if (!top) options.menu?.();
    return;
  }
  if ((action === 'south' || action === 'east') && action !== options.primary) {
    const disclosure = current.closest<HTMLDetailsElement>('details[open]');
    if (top) press(inside ? current : top, 'Escape');
    else if (disclosure) {
      disclosure.open = false;
      move(disclosure.querySelector('summary') ?? undefined);
    } else options.back();
    return;
  }
  if (top?.matches('[role="listbox"],[role="menu"]') && ['up', 'down'].includes(action)) {
    press(inside ? current : top, action === 'up' ? 'ArrowUp' : 'ArrowDown');
    return;
  }
  if (action === options.primary) {
    if (!inside || !current.matches(controls)) {
      move(stops(scope)[0]);
      return;
    }
    if (current.matches('[role="combobox"]')) press(current, 'ArrowDown');
    else current.click();
    return;
  }
  const direction = action === 'up' || action === 'left' || action === 'previous' ? -1 : 1;
  if (inside && (action === 'left' || action === 'right') && adjust(current, direction)) return;
  if (action === 'next' || action === 'previous') {
    if (options.regions && !top) {
      const regions = Array.from(scope.querySelectorAll<HTMLElement>(options.regions)).filter(
        (item) => stops(item).length,
      );
      const position = regions.findIndex((item) => item.contains(current));
      const next = position < 0 ? 0 : (position + direction + regions.length) % regions.length;
      if (regions[next]) move(stops(regions[next])[0]);
      return;
    }
    let panel = scope.querySelector<HTMLElement>('[data-controller-scroll]') ?? top;
    while (panel && panel !== scope && panel.scrollHeight <= panel.clientHeight) {
      panel = panel.parentElement ?? undefined;
    }
    if (panel) panel.scrollBy({ top: direction * panel.clientHeight * 0.75 });
    return;
  }
  const row = current.closest<HTMLElement>('[data-controller-row]');
  if (row && (action === 'up' || action === 'down')) {
    const sibling = direction > 0 ? row.nextElementSibling : row.previousElementSibling;
    if (sibling instanceof HTMLElement && sibling.hasAttribute('data-controller-row') && move(stops(sibling)[0]))
      return;
  }
  const items = stops(scope);
  if (inside && !current.matches(controls)) {
    const following = direction > 0 ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING;
    const adjacent = (direction > 0 ? items : items.slice().reverse()).find(
      (item) => current.compareDocumentPosition(item) & following,
    );
    if (adjacent && move(adjacent)) return;
  }
  const index = items.indexOf(current);
  for (let offset = 1; offset <= items.length; offset++) {
    const start = index >= 0 ? index : direction > 0 ? -1 : 0;
    if (move(items[(start + direction * offset + items.length) % items.length])) break;
  }
}
