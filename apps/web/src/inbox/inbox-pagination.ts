import {
  DEFAULT_INBOX_SELECTION,
  type InboxKindFilter,
  type InboxPage,
  type InboxSelection,
  type ResolvedInboxPage,
} from './inbox-read';
import { composeInboxWork, MAX_INBOX_PRIOR_ADDRESSES } from './inbox-work';
export {
  composeInboxWork,
  deriveInboxBrowserWork,
  INBOX_BROWSER_GROWTH_SCALES,
  INBOX_CONTENT_DISCLOSURE_EVIDENCE,
  MAX_INBOX_CURSOR_LENGTH,
  MAX_INBOX_PRIOR_ADDRESSES,
  MAX_INBOX_RETAINED_CURSORS,
} from './inbox-work';

/** Local to the mounted viewer owner; cursors are native opaque values bound to one filter scope. */
export type InboxPagination = {
  selection: InboxSelection;
  kind?: InboxKindFilter;
  /** The mounted viewer episode owns all addresses in this stack. */
  episode: number;
  /** Distinguishes fresh admissions of the same opaque address inside one mounted episode. */
  readId: number;
  cursor: string | undefined;
  /** Only a walk from the latest page establishes an ordinal for an opaque cursor. */
  position: number | null;
  history: readonly InboxPageAddress[];
  /** A sparse turn shares the eight-address budget with visible predecessors. */
  skipped?: readonly (string | undefined)[];
  hold?: boolean;
  earlier: ResolvedInboxPage | null;
  current: ResolvedInboxPage | null;
  result: InboxPage | undefined;
  direction: 'next' | 'previous' | null;
};

export type InboxPageAddress = Readonly<{
  selection: InboxSelection;
  kind?: InboxKindFilter;
  cursor: string | undefined;
  episode: number;
}>;

export const emptyInboxPagination: InboxPagination = {
  selection: DEFAULT_INBOX_SELECTION,
  episode: 0,
  readId: 0,
  cursor: undefined,
  position: 1,
  history: [],
  earlier: null,
  current: null,
  result: undefined,
  direction: null,
};

export function inboxPaginationFor(
  selection: InboxSelection,
  episode = 0,
  readId = 0,
  cursor?: string,
  kind?: InboxKindFilter,
  trail?: Pick<InboxPagination, 'position' | 'history'>,
): InboxPagination {
  return {
    ...emptyInboxPagination,
    position: cursor === undefined ? 1 : (trail?.position ?? null),
    history: trail?.history.map((address) => ({ ...address, episode })) ?? [],
    selection,
    episode,
    readId,
    ...(kind !== undefined ? { kind } : {}),
    ...(cursor !== undefined ? { cursor } : {}),
  };
}

/** Native order, one row per notice id; a later duplicate replaces earlier details in that first slot. */
export function distinctInboxNotices<T extends { id: string }>(items: readonly T[]): T[] {
  const latest = new Map<string, T>();
  for (const item of items) latest.set(item.id, item);
  const order: T[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    order.push(latest.get(item.id)!);
  }
  return order;
}

/** A confirmed item action changes only that notice in the retained page window. */
export function confirmInboxNoticeSeen(state: InboxPagination, noticeId: string): InboxPagination {
  const mark = (page: ResolvedInboxPage | null) => {
    if (!page || !page.items.some((item) => item.id === noticeId && item.unread)) return page;
    return {
      ...page,
      items: page.items.map((item) => (item.id === noticeId ? { ...item, unread: false } : item)),
    };
  };
  const current = mark(state.current);
  const earlier = mark(state.earlier);
  return current === state.current && earlier === state.earlier ? state : { ...state, current, earlier };
}

export const inboxTransportFailure: InboxPage = {
  signedIn: true,
  state: 'unavailable',
  failure: { status: null },
};

function transient(result: InboxPage): boolean {
  if (!result.signedIn || result.state === 'ready' || result.state === 'closed') return false;
  const { status, retryable, code } = result.failure;
  if (code === 'platform_closed' || code === 'unauthorized' || code === 'forbidden' || code === 'not_found')
    return false;
  return retryable !== false && (status === null || status === 408 || status === 429 || status >= 500);
}

export function transientInboxPageFailure(result: InboxPage): boolean {
  return transient(result);
}

/** Consume every refreshed response, including native privacy failures, before rendering. */
export function receiveInboxPage(
  state: InboxPagination,
  data: InboxPage | undefined,
  transportFailed = false,
): InboxPagination {
  // A failed refetch can retain query data; a known native denial still takes precedence.
  const result = transportFailed && (!data || (data.signedIn && data.state === 'ready')) ? inboxTransportFailure : data;
  if (state.result === result) return state;
  if (result?.signedIn && result.state === 'ready') {
    if (result.selection !== state.selection || result.kind !== state.kind) return state;
    const items = distinctInboxNotices(result.items);
    const repeated =
      !!result.next &&
      (result.next === state.cursor ||
        state.history.some((address) => address.cursor === result.next) ||
        state.skipped?.includes(result.next));
    const current = {
      items,
      next: repeated ? null : result.next,
      viewer: result.viewer,
      selection: result.selection,
      ...(result.kind === undefined ? {} : { kind: result.kind }),
      actions: result.actions,
    };
    // Keep the query data identity so a later render of the same page is a no-op.
    const hold = !!state.hold || state.direction === 'previous' || !!state.current?.items.length;
    const advancing = !hold && !items.length && current.next && (state.skipped?.length ?? 0) < 3;
    return {
      ...state,
      hold,
      earlier: advancing && state.direction === 'next' ? state.earlier : null,
      current,
      result,
      direction: null,
    };
  }
  if (result && !transient(result))
    return { ...state, history: [], skipped: [], earlier: null, current: null, result, direction: null };
  // A failed replacement must not leave a different filter looking like the requested one.
  if (result && state.earlier && state.direction === null) return { ...state, earlier: null, result };
  return { ...state, result };
}

/** Keep native order and distinct notices, but let a fresh identical ID replace all cached details. */
export function readableInboxPage(state: InboxPagination): ResolvedInboxPage | null {
  return state.current ?? state.earlier;
}

/** Command and read engine work for the retained window; nested disclosure cost stays with Content. */
export function inboxPaginationWork(
  state: InboxPagination,
  input: {
    listRequests: number;
    countRequests: number;
    commandRequests?: number;
    visits: number;
    returnCursor?: string;
    unrelatedNotices?: number;
    discardedCandidates?: number;
  },
) {
  const page = readableInboxPage(state);
  return composeInboxWork({
    listRequests: input.listRequests,
    countRequests: input.countRequests,
    commandRequests: input.commandRequests ?? 0,
    hydrationRequests: 0,
    retainedRows: page?.items.length ?? 0,
    priorAddresses: state.history.length + (state.skipped?.length ?? 0),
    cursors: [
      ...state.history.map((address) => address.cursor),
      ...(state.skipped ?? []),
      state.cursor,
      input.returnCursor,
    ],
    visits: input.visits,
    unrelatedNotices: input.unrelatedNotices ?? 0,
    discardedCandidates: input.discardedCandidates ?? 0,
    returnReceipts: input.returnCursor === undefined ? 0 : 1,
  });
}

/** Confirm only notices held by the deliberate attempt; a fresh current read always wins. */
export function confirmLoadedInboxSeen(state: InboxPagination, loaded: ReadonlySet<string>): InboxPagination {
  const fresh = state.result?.signedIn && state.result.state === 'ready' ? state.current : null;
  const authoritative = new Set(fresh?.items.map((item) => item.id));
  const reconcile = (page: ResolvedInboxPage | null) => {
    if (!page || page === fresh) return page;
    return {
      ...page,
      items: page.items.map((item) =>
        item.unread && loaded.has(item.id) && !authoritative.has(item.id) ? { ...item, unread: false } : item,
      ),
    };
  };
  // Never restore rows removed by a denial or a first-page restart.
  return { ...state, earlier: reconcile(state.earlier), current: reconcile(state.current) };
}

// Replace only an empty admission. A notification return, Previous or an acknowledged
// page that just lost its last unread row must remain at its own address.
export function sparseInboxPage(state: InboxPagination): InboxPagination | undefined {
  const page = state.current;
  if (
    state.hold ||
    !state.result?.signedIn ||
    state.result.state !== 'ready' ||
    !page?.next ||
    page.items.length ||
    (state.skipped?.length ?? 0) >= 3
  )
    return;
  const skipped = [...(state.skipped ?? []), state.cursor];
  return {
    ...state,
    skipped,
    history: state.history.slice(skipped.length - MAX_INBOX_PRIOR_ADDRESSES),
    readId: state.readId + 1,
    cursor: page.next,
    earlier: state.earlier ?? page,
    current: null,
    result: undefined,
    direction: 'next',
  };
}

/** Advance only after a successful page; an empty page can still have a continuation. */
export function nextInboxPage(state: InboxPagination): InboxPagination {
  if (!state.result?.signedIn || state.result.state !== 'ready') return state;
  const page = readableInboxPage(state);
  if (!page?.next || page.next === state.cursor) return state;
  const address = Object.freeze({
    selection: state.selection,
    ...(state.kind === undefined ? {} : { kind: state.kind }),
    cursor: state.cursor,
    episode: state.episode,
  });
  const history = [...state.history, address].slice(-MAX_INBOX_PRIOR_ADDRESSES);
  return {
    ...state,
    readId: state.readId + 1,
    cursor: page.next,
    skipped: [],
    hold: false,
    position: state.position === null ? null : state.position + 1,
    history,
    earlier: page,
    current: null,
    result: undefined,
    direction: 'next',
  };
}

/** Re-admit the preceding exact address; no prior page body is retained as a replacement. */
export function previousInboxPage(state: InboxPagination, distance = 1): InboxPagination {
  if (!state.result?.signedIn || state.result.state !== 'ready' || state.history.length === 0) return state;
  if (!Number.isInteger(distance) || distance < 1) return state;
  const address = state.history[state.history.length - distance];
  const page = readableInboxPage(state);
  if (
    !address ||
    !page ||
    address.selection !== state.selection ||
    address.kind !== state.kind ||
    address.episode !== state.episode ||
    address.cursor === state.cursor
  )
    return state;
  return {
    ...state,
    readId: state.readId + 1,
    cursor: address.cursor,
    skipped: [],
    hold: true,
    position: state.position === null ? null : state.position - distance,
    history: state.history.slice(0, -distance),
    earlier: page,
    current: null,
    result: undefined,
    direction: 'previous',
  };
}

/** A continuation can be retired by a deliberate first-page refresh after success or failure. */
export function restartInboxPage(state: InboxPagination, forceRead = false): InboxPagination {
  if (!state.result?.signedIn || (state.cursor === undefined && state.history.length === 0 && !forceRead)) return state;
  return inboxPaginationFor(state.selection, state.episode, state.readId + 1, undefined, state.kind);
}

/** Changing either filter always starts without a cursor. */
export function selectInboxPage(
  state: InboxPagination,
  selection: InboxSelection,
  kind?: InboxKindFilter,
): InboxPagination {
  return state.selection === selection && state.kind === kind
    ? state
    : { ...inboxPaginationFor(selection, state.episode, state.readId + 1, undefined, kind), earlier: state.current };
}
