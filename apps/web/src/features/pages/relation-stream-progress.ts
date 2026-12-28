import { rememberCursor, seenCursor, type CursorHistory } from '../../search/visited-pages';

export type RelationProgress = {
  history: CursorHistory | undefined;
  stopped?: 'cycle';
};

export function relationCursor(body: Record<string, unknown>): string | undefined {
  return typeof body.next === 'string' && body.next ? body.next : undefined;
}

export function startRelationProgress(cursor: string | undefined): RelationProgress {
  return { history: cursor ? rememberCursor(undefined, cursor) : undefined };
}

export function advanceRelationProgress(progress: RelationProgress, cursor: string | undefined): RelationProgress {
  if (!cursor) return progress;
  if (seenCursor(progress.history, cursor)) return { ...progress, stopped: 'cycle' };
  return { history: rememberCursor(progress.history, cursor) };
}

/** Native refusals and authority failures must not become transport retries. */
export function relationFailureStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return;
  for (const key of ['status', 'statusCode'] as const) {
    const status = (error as Record<string, unknown>)[key];
    if (typeof status === 'number') return status;
  }
  if ('isNotFound' in error && error.isNotFound) return 404;
  // The session BFF uses this error when its current reader no longer matches.
  if ('message' in error && error.message === 'dependency_unavailable') return 503;
  return;
}
