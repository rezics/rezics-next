import { classifyUnavailability } from '../access/unavailable.ts';
import { AccessUnavailableError } from '../access/contract/errors.ts';
import { ProblemError } from '../http/problem-error.ts';

const softSemanticFailures = new Set([
  'semantic_not_ready',
  'dependency_unavailable',
  'partition_unavailable',
  'transaction_retry_exhausted',
  'overloaded',
]);

/** Keep the admitted Library resource when only optional catalogue context is unavailable.
 * The caller must revalidate its source after the attempt. Deadlines still end the request. */
export function optionalSemanticFailure(error: unknown): boolean {
  if (error instanceof AccessUnavailableError) return error.reason !== 'deadline';
  const reason = classifyUnavailability(error);
  if (reason !== undefined) return reason !== 'deadline';
  return error instanceof ProblemError && softSemanticFailures.has(error.code);
}
