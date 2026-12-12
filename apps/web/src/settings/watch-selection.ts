import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { WatchController, WatchState } from './watch-controller';
import type { ManagedWatch } from './watch-native';

type Choice = {
  page: WatchState;
  selected: readonly ManagedWatch[];
  reviewing: boolean;
  current: () => boolean;
};

/** Settings retains hidden panels. Leaving Watches retires even a selection that has already started. */
export function useWatchSelection(
  controller: WatchController,
  state: WatchState,
  heading: RefObject<HTMLElement | null>,
  visible: readonly ManagedWatch[],
) {
  const router = useRouter({ warn: false });
  const [choice, setChoice] = useState<Choice | null>(null);
  const visit = useRef(0);
  useLayoutEffect(() => {
    const leave = () => {
      visit.current++;
      setChoice(null);
    };
    const stop = router?.subscribe('onBeforeNavigate', leave);
    window.addEventListener('pagehide', leave);
    window.addEventListener('popstate', leave);
    window.addEventListener('hashchange', leave);
    return () => {
      visit.current++;
      stop?.();
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('popstate', leave);
      window.removeEventListener('hashchange', leave);
    };
  }, [controller, router]);

  const active =
    choice?.page === state && choice.selected.every((row) => visible.includes(row)) ? choice : null;
  if (choice && !active) setChoice(null);
  const selected = active?.selected ?? [];
  const available = state.read === 'ready' && !state.command && controller.canRemove();
  const choose = (rows: readonly ManagedWatch[]) => {
    if (!available || state !== controller.snapshot() || !rows.every((row) => visible.includes(row))) return;
    const generation = visit.current;
    const address = window.location.href;
    const current = () =>
      generation === visit.current &&
      address === window.location.href &&
      !!heading.current?.isConnected &&
      // The confirmation dialog itself can make the background inert.
      !heading.current.closest('[data-settings-panel="watches"][hidden]');
    setChoice(rows.length && current() ? { page: state, selected: rows, reviewing: false, current } : null);
  };
  return {
    available,
    selected,
    reset() {
      visit.current++;
      setChoice(null);
    },
    toggleAll() {
      choose(selected.length === visible.length ? [] : visible);
    },
    clear() {
      choose([]);
    },
    toggle(row: ManagedWatch, checked: boolean) {
      choose(visible.filter((item) => (item === row ? checked : selected.includes(item))));
    },
    reviewing: available && active?.reviewing === true,
    review(reviewing: boolean) {
      if (active && active.current()) setChoice({ ...active, reviewing });
    },
    confirm() {
      if (!active?.reviewing || !available) return;
      setChoice(null);
      void controller.stopSelected(active.page, active.selected, active.current);
    },
  };
}
