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

/** Keep identities of issued pages, never rows or an unbounded query history. */
export function acceptPopulationPage(
  progress: PopulationProgress,
  request: PopulationPageRequest,
  next: string | null,
): PopulationProgress {
  if (progress.stopped) return progress;
  const active = request.revision === progress.request.revision;
  // A retained page may be revalidated, but a page from an old traversal cannot advance this one.
  if (!active && (request.revision !== progress.accepted?.revision || progress.successfulReads === 0)) return progress;
  const successfulReads = progress.successfulReads + 1;
  const moving = active && request.revision !== progress.accepted?.revision;
  const earlier = moving && request.cursor !== undefined && progress.trail.prior.includes(request.cursor);
  const trail = !moving
    ? progress.trail
    : request.cursor === undefined
      ? startTrail(undefined)
      : advanceTrail(progress.trail, progress.accepted?.cursor, request.cursor, earlier ? 'previous' : 'next');
  // A previous page can legitimately offer the branch we just left. Check cycles on its retained path.
  let cursors = earlier
    ? trail.prior.reduce<CursorHistory | undefined>(
        (history, cursor) => (cursor === undefined ? history : rememberCursor(history, cursor)),
        undefined,
      )
    : progress.cursors;
  if (request.cursor !== undefined && !seenCursor(cursors, request.cursor))
    cursors = rememberCursor(cursors, request.cursor);
  const stopped = next !== null && seenCursor(cursors, next) ? 'cycle' : undefined;
  return {
    ...progress,
    accepted: active ? request : progress.accepted,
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
    unusableContinuation: progress.unusableContinuation,
  };
}
