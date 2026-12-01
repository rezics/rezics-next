import type { BookContentsAddress, BookContentsPage, BookOccurrence, BookReadResult } from './source';

export const BOOK_OUTLINE_WINDOW_SIZE = 20;

function windowStart(index: number) {
  return Math.floor(index / BOOK_OUTLINE_WINDOW_SIZE) * BOOK_OUTLINE_WINDOW_SIZE;
}

export type BookOutlineBranch = Readonly<{
  address: BookContentsAddress;
  expanded: boolean;
  rows: readonly BookOccurrence[];
  visibleStart: number;
  page: BookContentsPage | null;
  state: 'idle' | 'loading' | BookReadResult['state'];
  /** The exact failed/in-flight operands, including their original selection. */
  attempt: BookContentsAddress | null;
}>;

/** Only explicitly opened branches and rows. Bodies and inferred descendants never enter this store. */
export function createBookOutline() {
  const branches = new Map<string | null, BookOutlineBranch>();
  const views = new Map<string | null, Readonly<{ branch: BookOutlineBranch }>>();
  const positions = new Map<string | null, Map<string, number>>();
  const origins = new Map<string, BookContentsAddress>();
  const listeners = new Set<() => void>();
  let rootView: Readonly<{ root: string | null; opened: boolean }> = { root: null, opened: false };
  let snapshot = { ...rootView, version: 0 };
  const emit = () => {
    snapshot = { ...rootView, version: snapshot.version + 1 };
    for (const listener of [...listeners]) listener();
  };
  const setBranch = (parent: string | null, value: BookOutlineBranch) => {
    const wasExpanded = branches.get(parent)?.expanded ?? false;
    branches.set(parent, value);
    views.set(parent, { branch: value });
    if (parent === null || wasExpanded === value.expanded) return;
    // A direct parent also renders the toggle for this child; deeper descendants and siblings do not.
    const origin = origins.get(parent);
    if (!origin) return;
    const branch = branches.get(origin.parentOccurrenceId);
    if (branch) views.set(origin.parentOccurrenceId, { branch });
  };
  const update = (parent: string | null, value: BookOutlineBranch) => {
    setBranch(parent, value);
    emit();
  };
  const ensure = (address: BookContentsAddress): BookOutlineBranch =>
    branches.get(address.parentOccurrenceId) ?? {
      address,
      expanded: true,
      rows: [],
      visibleStart: 0,
      page: null,
      state: 'idle',
      attempt: null,
    };
  const selectRoot = (address: BookContentsAddress) => {
    const parent = address.parentOccurrenceId;
    const root = !rootView.opened || parent === null || !origins.has(parent) ? parent : rootView.root;
    if (!rootView.opened || rootView.root !== root) rootView = { root, opened: true };
  };
  const observe = (page: BookContentsPage, advance: boolean) => {
    const parent = page.address.parentOccurrenceId;
    const branch = ensure(page.address);
    const indices = positions.get(parent) ?? new Map<string, number>();
    const added: BookOccurrence[] = [];
    for (const row of page.rows) {
      if (indices.has(row.occurrenceId)) continue;
      indices.set(row.occurrenceId, branch.rows.length + added.length);
      origins.set(row.occurrenceId, page.address);
      added.push(row);
    }
    positions.set(parent, indices);
    const selectedId = page.address.selection?.occurrenceId;
    const firstInPage = page.rows.find((row) => row.occurrenceId === selectedId) ?? page.rows[0];
    const served = firstInPage && indices.get(firstInPage.occurrenceId);
    const visibleStart = advance
      ? added.length > 0 && branch.visibleStart + BOOK_OUTLINE_WINDOW_SIZE >= branch.rows.length
        ? windowStart(branch.rows.length)
        : branch.visibleStart
      : served === undefined
        ? branch.visibleStart
        : windowStart(served);
    // A sparse continuation changes the native cursor without displacing the visible rows.
    setBranch(parent, {
      ...branch,
      address: !advance && branch.page ? branch.address : page.address,
      rows: added.length ? [...branch.rows, ...added] : branch.rows,
      visibleStart,
      page: !advance && branch.page ? branch.page : page,
      state: !advance && branch.page ? branch.state : 'ready',
      attempt: !advance && branch.page ? branch.attempt : null,
    });
  };
  return {
    getSnapshot: () => snapshot,
    getRootSnapshot: () => rootView,
    branchView: (parent: string | null) => views.get(parent),
    branch: (parent: string | null) => branches.get(parent),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reveal(address: BookContentsAddress, root: boolean) {
      const branch = ensure(address);
      if (root) selectRoot(address);
      update(address.parentOccurrenceId, { ...branch, expanded: true });
    },
    collapse(parent: string | null) {
      const branch = branches.get(parent);
      if (branch) update(parent, { ...branch, expanded: false });
    },
    showWindow(parent: string | null, start: number) {
      const branch = branches.get(parent);
      if (branch?.expanded && start >= 0 && start < branch.rows.length && start !== branch.visibleStart)
        update(parent, { ...branch, visibleStart: windowStart(start) });
    },
    begin(address: BookContentsAddress, reveal?: 'branch' | 'root') {
      const branch = ensure(address);
      if (reveal === 'root') selectRoot(address);
      update(address.parentOccurrenceId, {
        ...branch,
        expanded: reveal !== undefined || branch.expanded,
        state: 'loading',
        attempt: address,
      });
    },
    accept(page: BookContentsPage) {
      observe(page, true);
      emit();
    },
    /** Admit the document page and its visible root in one outline notification. */
    show(page: BookContentsPage) {
      observe(page, false);
      selectRoot(page.address);
      // Keep the exact returned branch within its ancestors' windows when those branches are open.
      for (const id of [...page.ancestors.map((ancestor) => ancestor.occurrenceId), page.address.parentOccurrenceId]) {
        if (id === null || id === rootView.root) continue;
        const origin = origins.get(id);
        if (!origin) continue;
        const parent = origin.parentOccurrenceId;
        const branch = branches.get(parent);
        const index = positions.get(parent)?.get(id);
        if (!branch?.expanded || index === undefined) continue;
        const visibleStart = windowStart(index);
        if (visibleStart !== branch.visibleStart) setBranch(parent, { ...branch, visibleStart });
      }
      emit();
    },
    fail(address: BookContentsAddress, state: Exclude<BookReadResult['state'], 'ready'>) {
      update(address.parentOccurrenceId, { ...ensure(address), state, attempt: address });
    },
    cancel(address: BookContentsAddress) {
      const branch = branches.get(address.parentOccurrenceId);
      if (branch?.state === 'loading' && branch.attempt === address)
        update(address.parentOccurrenceId, { ...branch, state: 'idle', attempt: address });
    },
    origin(occurrenceId: string) {
      return origins.get(occurrenceId) ?? null;
    },
    retire() {
      branches.clear();
      views.clear();
      positions.clear();
      origins.clear();
      // Closed roots may still show chapter context; repaint them when their authority ends.
      rootView = { root: null, opened: false };
      emit();
    },
  };
}
export type BookOutline = ReturnType<typeof createBookOutline>;
