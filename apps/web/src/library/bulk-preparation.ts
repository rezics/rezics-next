import { parseRetryAfterDeadline } from '../kernel/retry-after';

export type BulkPreparation = { retryAfterMs?: number | undefined };

/** A native preparation receipt can continue the original preview. A bare HTTP status cannot. */
export function bulkPreparation(result: {
  status: number;
  data: unknown;
  error: unknown;
  response?: Response;
}): BulkPreparation | null {
  const { data } = result;
  if (
    result.status !== 202 ||
    result.error ||
    !data ||
    typeof data !== 'object' ||
    !('preparing' in data) ||
    data.preparing !== true ||
    'operation' in data
  )
    return null;
  const now = Date.now();
  const deadline = parseRetryAfterDeadline(result.response?.headers.get('retry-after') ?? null, now);
  return deadline === undefined ? {} : { retryAfterMs: deadline - now };
}
