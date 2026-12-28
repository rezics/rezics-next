import type { Editor } from '@tiptap/core';

export const bubbleOptions = { placement: 'top' as const, offset: 8, flip: true, shift: { padding: 8 }, inline: true };
export const pressedTone = 'aria-pressed:bg-primary/10 aria-pressed:text-primary';

/** A deferred return never steals focus from a control chosen after dismissal. */
export const returnFocus =
  (editor: Editor, isCurrent: () => boolean = () => true) =>
  () => {
    if (!isCurrent() || editor.isDestroyed || !editor.isEditable) return false;
    const document = editor.view.dom.ownerDocument;
    const owner = document.activeElement;
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (
        isCurrent() &&
        !editor.isDestroyed &&
        editor.isEditable &&
        (active === owner || active === document.body || editor.view.dom.contains(active))
      )
        editor.view.focus();
    });
    return false;
  };

/** Anchor typing suggestions to the caret inside the visible space above the keyboard and dock. */
export interface MenuPlacement {
  left: number;
  top: number;
  maxHeight: number;
  maxWidth: number;
}

export function menuPlacement(
  rect: DOMRect,
  menu: HTMLElement | null,
  minimumHeight: number,
  preferredWidth = 256,
): MenuPlacement {
  const viewport = window.visualViewport;
  const viewportLeft = viewport?.offsetLeft ?? 0;
  const viewportTop = viewport?.offsetTop ?? 0;
  const viewportWidth = Math.max(0, viewport?.width ?? window.innerWidth);
  const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
  const dock = menu?.closest('.rezics-editor')?.querySelector('[data-slot="editor-touch-bar"][data-docked]');
  const bottom = dock ? Math.min(viewportBottom, dock.getBoundingClientRect().top) : viewportBottom;
  const viewportHeight = Math.max(0, bottom - viewportTop);
  const horizontalInset = Math.min(8, viewportWidth / 2);
  const verticalInset = Math.min(8, viewportHeight / 2);
  const maxWidth = Math.max(0, viewportWidth - horizontalInset * 2);
  const width = Math.min(preferredWidth, maxWidth);
  const anchor = menu && getComputedStyle(menu).direction === 'rtl' ? rect.right - width : rect.left;
  const left = Math.min(
    viewportLeft + viewportWidth - horizontalInset - width,
    Math.max(viewportLeft + horizontalInset, anchor),
  );
  const maxMenuHeight = Math.max(0, viewportHeight - verticalInset * 2);
  const measuredHeight = menu?.getBoundingClientRect().height ?? 0;
  const naturalHeight = Math.min(measuredHeight || minimumHeight, maxMenuHeight);
  const availableBelow = Math.max(0, viewportTop + viewportHeight - verticalInset - rect.bottom - 4);
  const availableAbove = Math.max(0, rect.top - 4 - (viewportTop + verticalInset));
  const threshold = Math.min(minimumHeight, naturalHeight);
  const below = availableBelow >= threshold || availableBelow >= availableAbove;
  const maxHeight = Math.min(maxMenuHeight, below ? availableBelow : availableAbove);
  const renderedHeight = Math.min(naturalHeight, maxHeight);
  const minTop = viewportTop + verticalInset;
  const maxTop = Math.max(minTop, viewportTop + viewportHeight - verticalInset - renderedHeight);
  const desiredTop = below ? rect.bottom + 4 : rect.top - renderedHeight - 4;
  const top = Math.min(maxTop, Math.max(minTop, desiredTop));
  return { left, top, maxHeight, maxWidth };
}

/** Only an unmodified choice key accepts a suggestion. Keep IME, line breaks and reverse Tab with the editor. */
export function suggestionKey(event: KeyboardEvent) {
  return (
    !event.isComposing &&
    event.keyCode !== 229 &&
    !event.shiftKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.getModifierState('AltGraph')
  );
}
