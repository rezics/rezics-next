import { requireLiveJob, type Admission, type JobContext } from '../../http/admission.ts';

// The first published page is not a reusable answer. Only a real reader can
// supply the signed continuation and complete the second native disclosure.
export type BookIssue = {
  proposed(): BookReturn;
  finished(): void;
};
export type BookReturn = { resume(): () => void };
type Attempt = { wake: Set<() => void> };
type Lane = { attempts: Map<string, Attempt>; waiting: number };

const maxWaitMs = 700;
const returnGapMs = 50;

export function createPublicBookIssuers() {
  const lanes = new WeakMap<Admission, Lane>();

  /** The existing stock group gets its full enrollment window first.
   * Excess First requests can wait on one exact opening without taking a PG
   * connection, a Normal permit, another principal's authority or a new deadline. */
  return function enter(
    admission: Admission,
    request: string,
    job: JobContext,
  ): { wait: Promise<void> } | { issue: BookIssue } | undefined {
    requireLiveJob(job);
    const lane: Lane = lanes.get(admission) ?? { attempts: new Map(), waiting: 0 };
    lanes.set(admission, lane);
    const prior = lane.attempts.get(request);
    if (prior) {
      const waitMs = Math.min(maxWaitMs, Math.floor((job.deadline - Date.now()) / 2));
      if (waitMs <= returnGapMs || lane.waiting >= admission.normalWaitShare) return;
      const release = admission.reserveNormalFollower(job);
      if (!release) return;
      lane.waiting++;
      const wait = new Promise<void>((resolve) => {
        const wake = () => {
          if (!prior.wake.delete(wake)) return;
          clearTimeout(timer);
          job.signal?.removeEventListener('abort', wake);
          release();
          lane.waiting--;
          resolve();
        };
        const timer = setTimeout(wake, waitMs);
        prior.wake.add(wake);
        job.signal?.addEventListener('abort', wake, { once: true });
      });
      return { wait: wait.then(() => requireLiveJob(job)) };
    }

    const attempt: Attempt = { wake: new Set() };
    lane.attempts.set(request, attempt);
    let offered = false;
    let resumed = false;
    let gap: ReturnType<typeof setTimeout> | undefined;
    const complete = () => {
      if (lane.attempts.get(request) !== attempt) return;
      lane.attempts.delete(request);
      if (gap) clearTimeout(gap);
      for (const wake of attempt.wake) wake();
    };
    return {
      issue: {
        proposed() {
          offered = true;
          return {
            resume() {
              resumed = true;
              if (gap) clearTimeout(gap);
              return complete;
            },
          };
        },
        finished() {
          if (resumed) return;
          if (!offered || !attempt.wake.size) complete();
          else gap = setTimeout(complete, returnGapMs);
        },
      },
    };
  };
}
