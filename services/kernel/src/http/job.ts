import { abortReason, overloaded } from './admission-failure.ts';
import { AdmissionRefusal, type AdmissionRefusalDetails } from './problem-error.ts';

export type JobContext = {
  deadline: number;
  signal?: AbortSignal;
  /** Last entry time across queues. A funded return keeps the original deadline. */
  admitBy?: number;
};

export type AdmissionYieldOptions<T> = { reserveReturn: true; ifUnfunded?: () => Promise<T> };
/** Temporarily releases a permit during an explicit wait, then fairly reacquires it.
 * A wait that cannot reserve a return keeps its permit and takes its supplied alternative.
 */
export type AdmissionYield = <T>(wait: () => Promise<T>, options?: AdmissionYieldOptions<T>) => Promise<T>;

export function requireLiveJob(context: JobContext): void {
  if (context.signal?.aborted) throw abortReason(context.signal);
  if (context.deadline <= Date.now()) throw overloaded();
}

export function requireEntry(context: JobContext, lane: AdmissionRefusalDetails['lane']): number {
  requireLiveJob(context);
  if (context.admitBy === undefined) return context.deadline;
  const until = Math.min(context.admitBy, context.deadline);
  if (!(until > Date.now())) throw new AdmissionRefusal({ lane, stage: 'entry', reason: 'deadline' });
  return until;
}
