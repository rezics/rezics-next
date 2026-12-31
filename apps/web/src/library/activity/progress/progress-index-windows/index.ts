import { advanceTrail, type PageMove, type PageTrail } from '../../../../search/visited-pages';
import { progressAddressIssue, type ProgressIndexAddress } from '../progress-address';

export const PROGRESS_INDEX_WINDOW_PREDECESSORS = 8;
export const progressIndexWindowQueryKey = (visit: string) => ['library', 'progress', 'index-windows', visit] as const;

export type ProgressIndexCoordinate = string | null;
export type ProgressIndexWindowCoordinates = {
  predecessors: ProgressIndexCoordinate[];
  current: ProgressIndexCoordinate;
  /** Only needed once the cursorless start has fallen out of the bounded history. */
  page?: number;
};
export type ProgressIndexWindowTarget = {
  id: string;
  kind: PageMove;
  from: ProgressIndexCoordinate;
  to: ProgressIndexCoordinate;
  sourceLocation: string | undefined;
  sourceRead: string;
  keyboard: boolean;
};
export type ProgressIndexWindowState = ProgressIndexWindowCoordinates & {
  identity: string;
  staged?: ProgressIndexWindowTarget | undefined;
  lastMovement?: string | undefined;
};
export type ProgressIndexWindowRouteState = {
  visit: string;
  move: string;
  from: ProgressIndexCoordinate;
  to: ProgressIndexCoordinate;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function isProgressIndexCoordinate(value: unknown): value is ProgressIndexCoordinate {
  return value === null || (typeof value === 'string' && !progressAddressIssue({ cursor: value }));
}

export function progressIndexWindowCoordinates(value: unknown): ProgressIndexWindowCoordinates | undefined {
  const raw = record(value);
  if (!raw || !Array.isArray(raw.predecessors) || raw.predecessors.length > PROGRESS_INDEX_WINDOW_PREDECESSORS) return;
  const predecessors = [...raw.predecessors];
  if (!predecessors.every(isProgressIndexCoordinate) || !isProgressIndexCoordinate(raw.current)) return;
  if (new Set([...predecessors, raw.current]).size !== predecessors.length + 1) return;
  if ((raw.current === null && predecessors.length) || predecessors.indexOf(null) > 0) return;
  if (raw.page === undefined) return { predecessors, current: raw.current };
  if (
    raw.current === null ||
    predecessors[0] === null ||
    typeof raw.page !== 'number' ||
    !Number.isSafeInteger(raw.page) ||
    raw.page <= predecessors.length + 1 ||
    raw.page >= Number.MAX_SAFE_INTEGER
  )
    return;
  return { predecessors, current: raw.current, page: raw.page };
}

export function progressIndexTrail({ current, predecessors, page }: ProgressIndexWindowCoordinates): PageTrail {
  return {
    page: current === null ? 1 : predecessors[0] === null ? predecessors.length + 1 : (page ?? null),
    prior: predecessors.map((cursor) => cursor ?? undefined),
  };
}

export function progressIndexWindowRouteState(value: unknown): ProgressIndexWindowRouteState | undefined {
  const raw = record(record(value)?.progressIndexWindow);
  if (
    !raw ||
    typeof raw.visit !== 'string' ||
    !uuid.test(raw.visit) ||
    typeof raw.move !== 'string' ||
    !uuid.test(raw.move) ||
    !isProgressIndexCoordinate(raw.from) ||
    !isProgressIndexCoordinate(raw.to)
  )
    return;
  return { visit: raw.visit, move: raw.move, from: raw.from, to: raw.to };
}

export function progressIndexWindowSnapshot(
  state: ProgressIndexWindowState | undefined,
): ProgressIndexWindowCoordinates | undefined {
  if (!state || state.staged) return;
  return {
    predecessors: state.predecessors.slice(-PROGRESS_INDEX_WINDOW_PREDECESSORS),
    current: state.current,
    ...(state.page === undefined ? {} : { page: state.page }),
  };
}

export function startProgressIndexWindows(
  identity: string,
  current: ProgressIndexCoordinate,
): ProgressIndexWindowState {
  return { identity, predecessors: [], current };
}

export function stageProgressIndexWindow(
  state: ProgressIndexWindowState,
  target: ProgressIndexWindowTarget,
): ProgressIndexWindowState {
  return { ...state, staged: target };
}

function withLastMovement(
  next: Omit<ProgressIndexWindowState, 'staged' | 'lastMovement'>,
  target: ProgressIndexWindowTarget | undefined,
): ProgressIndexWindowState {
  return target?.keyboard ? { ...next, lastMovement: target.id } : next;
}

/** Admit only the staged address after the exact current native page succeeded. */
export function admitProgressIndexWindow(
  state: ProgressIndexWindowState,
  input: {
    identity: string;
    move?: string;
    requested: ProgressIndexCoordinate;
    admitted: ProgressIndexCoordinate;
    restarted?: boolean | undefined;
    eligible: boolean;
  },
): ProgressIndexWindowState {
  if (!input.eligible || state.identity !== input.identity) return state;
  const target = state.staged;
  if (input.restarted) {
    if (state.current === null && state.predecessors.length === 0 && !target) return state;
    if (target && (input.move !== target.id || input.requested !== target.to)) return state;
    return withLastMovement({ identity: input.identity, predecessors: [], current: null }, target);
  }
  if (target) {
    if (input.move !== target.id || state.current !== target.from || input.requested !== target.to) return state;
    if (input.requested !== input.admitted) return state;
    if ((target.kind === 'first') !== (target.to === null)) return state;
    if (target.kind === 'previous' && !state.predecessors.includes(target.to)) return state;
    if (target.kind === 'next' && (target.to === state.current || state.predecessors.includes(target.to))) return state;
    const trail = advanceTrail(
      progressIndexTrail(state),
      state.current ?? undefined,
      input.admitted ?? undefined,
      target.kind,
      PROGRESS_INDEX_WINDOW_PREDECESSORS,
    );
    return withLastMovement(
      {
        identity: input.identity,
        predecessors: trail.prior.map((cursor) => cursor ?? null),
        current: input.admitted,
        ...(trail.page !== null && trail.page > trail.prior.length + 1 ? { page: trail.page } : {}),
      },
      target,
    );
  }
  return state;
}

export function progressIndexWindowAddress(address: ProgressIndexAddress) {
  return JSON.stringify([
    address.subjectId ?? '',
    address.state ?? null,
    address.mode ?? null,
    address.profileId ?? null,
  ]);
}
