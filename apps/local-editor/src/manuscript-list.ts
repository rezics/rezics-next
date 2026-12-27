import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';

export function useManuscriptList({
  active,
  total,
  pageSize,
  results,
  choose,
  onEnter,
  onClose,
}: {
  active: number;
  total: number;
  pageSize: number;
  results: readonly unknown[];
  choose: (position: number) => void;
  onEnter: () => void;
  onClose?: () => void;
}) {
  const pendingFocus = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const item = list.current?.querySelector('button[tabindex="0"]');
    if (!(item instanceof HTMLButtonElement)) return;
    if (pendingFocus.current) item.focus({ preventScroll: true });
    pendingFocus.current = false;
    item.scrollIntoView({ block: 'nearest' });
  }, [active, results]);

  function move(next: number) {
    if (!total) return;
    const position = Math.max(0, Math.min(next, total - 1));
    if (position === active) list.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
    else {
      pendingFocus.current = true;
      choose(position);
    }
  }

  function navigate(event: KeyboardEvent) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || !event.currentTarget.contains(event.target as Node))
      return;
    if (event.key === 'Escape' && onClose) {
      event.preventDefault();
      onClose();
      return;
    }
    if (!total) return;
    if (event.target === search.current) {
      if (event.key === 'Enter') onEnter();
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') move(active);
      else return;
    } else if (list.current?.contains(event.target as Node)) {
      if (event.key === 'ArrowDown') move(active + 1);
      else if (event.key === 'ArrowUp') move(active - 1);
      else if (event.key === 'Home') move(0);
      else if (event.key === 'End') move(total - 1);
      else if (event.key === 'PageDown') move(active + pageSize);
      else if (event.key === 'PageUp') move(active - pageSize);
      else return;
    } else return;
    event.preventDefault();
  }

  return { search, list, move, navigate };
}
