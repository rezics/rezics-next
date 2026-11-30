import { parseRetryAfterDeadline } from '../../kernel/retry-after';

/** Admit native Retry-After text. A minimum delay, never a schedule. */
export function admitMemberRetryAfter(headers: unknown, now = Date.now()): string | undefined {
  if (headers === undefined || headers === null) return;
  try {
    const hint = new Headers(headers as HeadersInit).get('retry-after');
    if (hint === null) return;
    return parseRetryAfterDeadline(hint, now) === undefined ? undefined : hint;
  } catch {
    return;
  }
}

/** Capture one absolute deadline from admitted native Retry-After. Re-reads do not recapture. */
export function memberRetryAt(retryAfter: string | undefined, now = Date.now()): number | undefined {
  return parseRetryAfterDeadline(retryAfter ?? null, now);
}

/** Native Members retry is withheld until the captured deadline. */
export function admitMemberRetry(retryAt: number | undefined, now = Date.now()): boolean {
  return retryAt === undefined || retryAt <= now;
}
