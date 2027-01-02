import { problemCode } from '../kernel/problem-code';

/** Other failures share the same statuses. In particular a media refusal cannot renew a page. */
export function expiredKnowledgePosition(
  status: number,
  problem: unknown,
  cursor: string | null | undefined,
): status is 400 | 409 {
  return (
    (status === 409 && problemCode(problem) === 'stale_cursor') ||
    (status === 400 && cursor != null && problemCode(problem) === 'invalid_cursor')
  );
}
