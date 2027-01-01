import {
  advanceTrail,
  rememberCursor,
  seenCursor,
  startTrail,
  type CursorHistory,
  type PageTrail,
} from '../../search/visited-pages';

/** Matches the native ratings population request cursor bound. */
export const NATIVE_POPULATION_CURSOR_MAX_LENGTH = 4096;

export type PopulationPageRequest = { cursor: string | undefined; revision: number };
export type PopulationProgress = {
  request: PopulationPageRequest;
  accepted?: PopulationPageRequest | undefined;
  /** The effective address may follow undisclosed windows within the requested group. */
  position?: string | undefined;
  successfulReads: number;
  cursors?: CursorHistory | undefined;
  trail: PageTrail;
  unusableContinuation: boolean;
  stopped?: 'cycle' | undefined;
};

export function startPopulationProgress(revision = 0, accepted?: PopulationPageRequest): PopulationProgress {
  return {
    request: { cursor: undefined, revision },
    accepted,
    successfulReads: 0,
    trail: startTrail(undefined),
    unusableContinuation: false,
  };
}

export function populationRequestKey(request: PopulationPageRequest): string {
  return JSON.stringify([request.revision, request.cursor]);
}

export type PopulationPosition = { cursor: string | null; history: CursorHistory | undefined };

/** Moving back discards the forward branch. Revalidating or retrying continues from the exact position. */
export function populationHistory(progress: PopulationProgress, request: PopulationPageRequest) {
  const index = request.cursor === undefined ? -1 : progress.trail.prior.lastIndexOf(request.cursor);
  return index < 0
    ? progress.cursors
    : progress.trail.prior
        .slice(0, index)
        .reduce<CursorHistory | undefined>(
          (history, cursor) => (cursor === undefined ? history : rememberCursor(history, cursor)),
          undefined,
        );
}

/** Keep identities of issued pages, never rows or an unbounded query history. */
export function acceptPopulationPage(
  progress: PopulationProgress,
  request: PopulationPageRequest,
  next: string | null,
  position?: PopulationPosition,
): PopulationProgress {
  if (progress.stopped) return progress;
  const active = request.revision === progress.request.revision;
  // A retained page may be revalidated, but a page from an old traversal cannot advance this one.
  if (!active && (request.revision !== progress.accepted?.revision || progress.successfulReads === 0)) return progress;
  const cursor = position?.cursor ?? request.cursor;
  const successfulReads = progress.successfulReads + 1;
  const moving = active && request.revision !== progress.accepted?.revision;
  const earlier = moving && request.cursor !== undefined && progress.trail.prior.includes(request.cursor);
  const trail = !moving
    ? progress.trail
    : request.cursor === undefined
      ? startTrail(undefined)
      : advanceTrail(progress.trail, progress.position, request.cursor, earlier ? 'previous' : 'next');
  let cursors = position?.history ?? populationHistory(progress, request);
  if (cursor !== undefined && !seenCursor(cursors, cursor)) cursors = rememberCursor(cursors, cursor);
  const stopped = next !== null && seenCursor(cursors, next) ? 'cycle' : undefined;
  return {
    ...progress,
    accepted: active ? request : progress.accepted,
    position: active ? cursor : progress.position,
    successfulReads,
    trail,
    cursors,
    unusableContinuation: next !== null && next.length > NATIVE_POPULATION_CURSOR_MAX_LENGTH,
    stopped,
  };
}

export function previousPopulationPage(progress: PopulationProgress, cursor: string | undefined): PopulationProgress {
  if (
    cursor === undefined ||
    !progress.trail.prior.includes(cursor) ||
    progress.stopped ||
    progress.unusableContinuation ||
    progress.request.revision !== progress.accepted?.revision
  )
    return progress;
  return { ...progress, request: { cursor, revision: progress.request.revision + 1 } };
}

export function nextPopulationPage(progress: PopulationProgress, next: string | null): PopulationProgress {
  if (next !== null && next.length > NATIVE_POPULATION_CURSOR_MAX_LENGTH)
    return { ...progress, unusableContinuation: true };
  if (
    progress.stopped ||
    progress.unusableContinuation ||
    next === null ||
    progress.request.revision !== progress.accepted?.revision ||
    seenCursor(progress.cursors, next)
  )
    return progress;
  return { ...progress, request: { cursor: next, revision: progress.request.revision + 1 } };
}

export function restartPopulationProgress(progress: PopulationProgress): PopulationProgress {
  return {
    ...startPopulationProgress(progress.request.revision + 1, progress.accepted),
    trail: progress.trail,
    position: progress.position,
    unusableContinuation: progress.unusableContinuation,
  };
}
