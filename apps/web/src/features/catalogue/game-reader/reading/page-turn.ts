import { resolvedCursorPages } from '../../../../search/read-sparse-windows';
import { useSparseNavigation } from '../../../../search/use-sparse-navigation';
import { cursorPageNavigation, type CursorPage } from '../../../../search/visited-pages';

/** The same page number and heading focus survive an admitted empty window. */
export function usePageTurn(
  history: CursorPage[],
  next: string | null | undefined,
  empty: boolean,
  turn: (pages: CursorPage[]) => void,
  replace: (pages: CursorPage[]) => void,
) {
  const navigation = cursorPageNavigation(history, next, turn);
  const { pending, cycle } = useSparseNavigation({
    cursor: navigation.current ?? null,
    next: empty ? navigation.offered : null,
    prior: navigation.trail.prior,
    replace: (cursor) => replace(resolvedCursorPages(history, cursor)),
  });
  return { pending, navigation: cycle ? { ...navigation, offered: null } : navigation };
}
