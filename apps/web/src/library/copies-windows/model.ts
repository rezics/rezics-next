import type { SparseTurn } from '../../search/use-sparse-navigation';
import { advanceTrail, startTrail } from '../../search/visited-pages';
import type { CopiesAddress } from '../copies-query';
import type { CopiesPageData } from '../copies-read';

export type CopiesWindowMove = 'previous' | 'first' | 'more' | 'skip';

export type CopiesWindowsState = {
  base: string;
  sparse: SparseTurn;
  routeCursor: string | null;
  current: string | null | undefined;
  predecessors: (string | null)[];
  page: number | null;
  reader: string;
  viewer: number;
  pending: {
    move: CopiesWindowMove;
    target: string | null;
    fromRouteCursor: string | null;
    from: string | null;
    sourceReader: string;
    destinationReader?: string;
    focus: boolean;
  } | null;
};

function base(address: CopiesAddress) {
  return JSON.stringify([
    address.subjectId,
    address.platformId ?? null,
    address.kind,
    address.status,
    address.location ?? null,
    address.locationState ?? null,
    address.locale,
    address.issue ?? null,
  ]);
}

function blank(address: CopiesAddress, reader: string, viewer: number): CopiesWindowsState {
  return {
    base: base(address),
    sparse: {},
    routeCursor: address.cursor,
    current: undefined,
    predecessors: [],
    page: startTrail(address.cursor ?? undefined).page,
    reader,
    viewer,
    pending: null,
  };
}

function sameBlank(state: CopiesWindowsState, address: CopiesAddress, reader: string, viewer: number) {
  return (
    state.base === base(address) &&
    state.routeCursor === address.cursor &&
    state.current === undefined &&
    state.predecessors.length === 0 &&
    state.reader === reader &&
    state.viewer === viewer &&
    state.pending === null
  );
}

export function createCopiesWindows(address: CopiesAddress, reader: string, viewer: number) {
  return blank(address, reader, viewer);
}

/** Only an explicitly staged cursor transition can carry this path to another reader lifetime. */
export function reconcileCopiesWindows(
  state: CopiesWindowsState,
  address: CopiesAddress,
  reader: string,
  viewer: number,
  active: boolean,
): CopiesWindowsState {
  const nextBase = base(address);
  if (!active || state.base !== nextBase || state.viewer !== viewer) {
    return sameBlank(state, address, reader, viewer) ? state : blank(address, reader, viewer);
  }
  if (state.pending) {
    const pending = state.pending;
    if (
      address.cursor === pending.target &&
      state.routeCursor === pending.fromRouteCursor &&
      state.reader === pending.sourceReader
    ) {
      return {
        ...state,
        routeCursor: address.cursor,
        pending: { ...pending, destinationReader: reader },
      };
    }
    if (
      address.cursor === state.routeCursor &&
      reader === (pending.destinationReader ?? state.reader) &&
      (pending.destinationReader === undefined || pending.target === address.cursor)
    )
      return state;
    return sameBlank(state, address, reader, viewer) ? state : blank(address, reader, viewer);
  }
  if (address.cursor !== state.routeCursor || reader !== state.reader)
    return sameBlank(state, address, reader, viewer) ? state : blank(address, reader, viewer);
  return state;
}

export function stageCopiesWindowMove(
  state: CopiesWindowsState,
  address: CopiesAddress,
  move: CopiesWindowMove,
  target: string | null,
  focus: boolean,
): CopiesWindowsState {
  if (state.pending || state.current === undefined || state.base !== base(address) || address.issue) return state;
  if (move === 'previous' && !state.predecessors.includes(target)) return state;
  if (move === 'first' && (target !== null || state.current === null)) return state;
  if (
    (move === 'more' || move === 'skip') &&
    (typeof target !== 'string' || !target || state.predecessors.includes(target))
  )
    return state;
  if (target === address.cursor) return state;
  return {
    ...state,
    sparse: move === 'skip' ? state.sparse : {},
    pending: {
      move,
      target,
      fromRouteCursor: state.routeCursor,
      from: state.current,
      sourceReader: state.reader,
      focus,
    },
  };
}

export function admitCopiesWindowRead(
  state: CopiesWindowsState,
  address: CopiesAddress,
  reader: string,
  viewer: number,
  page: CopiesPageData,
): { state: CopiesWindowsState; focus: boolean } {
  if (state.base !== base(address) || state.routeCursor !== address.cursor) {
    return { state: blank(address, reader, viewer), focus: false };
  }
  if (page.signedIn !== true || page.inventoryState === 'forbidden' || page.inventoryState === 'unavailable') {
    return { state, focus: false };
  }

  if (page.cursorRestarted) {
    return { state: { ...blank(address, reader, viewer), current: null, page: 1 }, focus: false };
  }

  const pending = state.pending;
  if (
    pending &&
    pending.target === address.cursor &&
    pending.destinationReader === reader &&
    pending.sourceReader === state.reader &&
    pending.from === state.current
  ) {
    if (pending.move === 'skip') {
      // An empty page is not a separate stop in the numbered trail.
      return {
        state: { ...state, routeCursor: address.cursor, current: address.cursor, reader, pending: null },
        focus: pending.focus,
      };
    }
    // Retain at most eight cursor addresses plus the origin.
    const prior = state.predecessors.map((cursor) => cursor ?? undefined);
    const trail = advanceTrail(
      { page: state.page, prior },
      pending.from ?? undefined,
      pending.target ?? undefined,
      pending.move === 'more' ? 'next' : pending.move,
      prior[0] === undefined && prior.length < 9 ? 9 : 8,
    );
    const predecessors = trail.prior.map((cursor) => cursor ?? null);
    return {
      state: {
        ...state,
        routeCursor: address.cursor,
        current: address.cursor,
        predecessors,
        page: trail.page,
        reader,
        pending: null,
      },
      focus: pending.focus,
    };
  }

  if (pending && pending.destinationReader === undefined) return { state, focus: false };
  if (state.current !== undefined && state.reader === reader && !pending) return { state, focus: false };

  return {
    state: { ...blank(address, reader, viewer), current: address.cursor },
    focus: false,
  };
}
