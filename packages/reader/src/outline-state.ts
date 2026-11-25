import type { BookContentsAddress, BookContentsPage, BookOccurrence, BookReadResult } from './source';

export type BookOutlineBranch = Readonly<{
  address: BookContentsAddress;
  expanded: boolean;
  rows: readonly BookOccurrence[];
  page: BookContentsPage | null;
  state: 'idle' | 'loading' | BookReadResult['state'];
  /** The exact failed/in-flight operands, including their original selection. */
  attempt: BookContentsAddress | null;
}>;

/** Only explicitly opened branches and rows. Bodies and inferred descendants never enter this store. */
export function createBookOutline() {
  const branches = new Map<string | null, BookOutlineBranch>();
  const views = new Map<string | null, Readonly<{ branch: BookOutlineBranch }>>();
  const identities = new Map<string, Set<string>>();
  const origins = new Map<string, BookContentsAddress>();
  const listeners = new Set<() => void>();
  let rootView: Readonly<{ root: string | null; opened: boolean }> = { root: null, opened: false };
  let snapshot = { ...rootView, version: 0 };
  const key = (parent: string | null) => JSON.stringify(parent);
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
    const seen = identities.get(key(parent)) ?? new Set<string>();
    const added: BookOccurrence[] = [];
    for (const row of page.rows) {
      if (seen.has(row.occurrenceId)) continue;
      seen.add(row.occurrenceId);
      origins.set(row.occurrenceId, page.address);
      added.push(row);
    }
    identities.set(key(parent), seen);
    // Keep the first revealed order. A repeated/sparse page can advance only its native continuation.
    setBranch(parent, {
      ...branch,
      address: !advance && branch.page ? branch.address : page.address,
      rows: added.length ? [...branch.rows, ...added] : branch.rows,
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
      identities.clear();
      origins.clear();
      // Closed roots may still show chapter context; repaint them when their authority ends.
      rootView = { root: null, opened: false };
      emit();
    },
  };
}
export type BookOutline = ReturnType<typeof createBookOutline>;
