import { parseRetryAfterDeadline } from '@rezics/client/problem';

export { parseRetryAfterDeadline };

/** Keep bounded display values separate from the server's full retry deadline. */
export function retryAfterSeconds(value: string | null, limit: number, now = Date.now()): number | undefined {
  const at = parseRetryAfterDeadline(value, now);
  return at === undefined ? undefined : Math.min(limit, Math.ceil((at - now) / 1000));
}
