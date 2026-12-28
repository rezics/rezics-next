import { notFound } from '@tanstack/react-router';
import { isPlatformClosedProblem, PlatformClosedError } from '../kernel/platform-closed';

export type Result<T> = { data?: T | null; error?: unknown; status?: number };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function statusOf(result: Result<unknown>): number | undefined {
  if (typeof result.status === 'number') return result.status;
  return isRecord(result.error) && typeof result.error.status === 'number' ? result.error.status : undefined;
}

/** Maps a community read: missing, unreadable and malformed are all not found; a closed gate stays closed. */
export function readCommunity<T>(result: Result<T>): T {
  const status = statusOf(result);
  const body = isRecord(result.error) ? (isRecord(result.error.value) ? result.error.value : result.error) : undefined;
  if (isPlatformClosedProblem(status, body)) throw new PlatformClosedError(status ?? 403, body);
  if (status === 400 || status === 404) throw notFound();
  if (result.error || status === undefined || status >= 400 || result.data == null)
    throw new Error('Kernel community read failed');
  return result.data;
}
