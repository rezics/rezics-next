import { notFound } from '@tanstack/react-router';
import { isPlatformClosedProblem, PlatformClosedError } from '../session/reading-policy';

type LibraryResult<T> = { data?: T | null; error?: unknown; status?: number };

export class StaleCursorError extends Error {
  constructor() {
    super('stale_cursor');
    this.name = 'StaleCursorError';
  }
}

/** An ordinary denied read, distinct from a platform-closed gate and transport failures. */
export class LibraryReadForbiddenError extends Error {
  constructor() {
    super('Kernel library read failed');
    this.name = 'LibraryReadForbiddenError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function statusOf(result: LibraryResult<unknown>): number | undefined {
  if (typeof result.status === 'number') return result.status;
  if (isRecord(result.error) && typeof result.error.status === 'number') return result.error.status;
  return undefined;
}

function bodyOf(error: unknown): unknown {
  if (!isRecord(error)) return undefined;
  return isRecord(error.value) ? error.value : error;
}

/** Maps a library read: hidden and missing are not found, a reordered cursor is stale, and a closed gate stays closed. */
export function readLibraryResult<T>(result: LibraryResult<T>): T {
  const status = statusOf(result);
  const body = bodyOf(result.error);
  if (isPlatformClosedProblem(status, body)) throw new PlatformClosedError(status ?? 403, body);
  if (status === 404) throw notFound();
  if (status === 409 && isRecord(body) && body.code === 'stale_cursor') throw new StaleCursorError();
  if (status === 403) throw new LibraryReadForbiddenError();
  if (result.error || status === undefined || status >= 400 || result.data == null) {
    throw new Error('Kernel library read failed');
  }
  return result.data;
}
