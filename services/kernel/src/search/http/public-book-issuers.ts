import { requireLiveJob, type Admission, type JobContext } from '../../http/admission.ts';

// The first published page is not a reusable answer. Only a real reader can
// supply the signed continuation and complete the second native disclosure.
export type BookIssue = {
  proposed(): BookReturn;
  finished(): void;
};
export type BookReturn = { resume(): () => void };
type Attempt = { wake: Set<() => void>; complete(): void };
type Lane = { attempts: Map<string, Attempt>; waiting: number; rosters: number };

export type BookHandoff = {
  key: object;
  until: number;
  reserve(): { wait: Promise<void>; wake(): void; release(): void } | undefined;
};

const maxWaitMs = 700;
const returnGapMs = 50;

export function createPublicBookIssuers() {
  const lanes = new WeakMap<Admission, Lane>();

  /** A first publication keeps the full stock enrollment window.
   * Excess First requests can wait on one exact opening without taking a PG
   * connection, a Normal permit, another principal's authority or a new deadline. */
  function enter(
    admission: Admission,
    request: string,
    job: JobContext,
  ): { wait: Promise<void> } | { issue: BookIssue } | undefined {
    requireLiveJob(job);
    const lane: Lane = lanes.get(admission) ?? { attempts: new Map(), waiting: 0, rosters: 0 };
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

    const attempt: Attempt = { wake: new Set(), complete };
    lane.attempts.set(request, attempt);
    let offered = false;
    let resumed = false;
    let gap: ReturnType<typeof setTimeout> | undefined;
    function complete() {
      if (lane.attempts.get(request) !== attempt) return;
      lane.attempts.delete(request);
      if (gap) clearTimeout(gap);
      for (const wake of attempt.wake) wake();
    }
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
  }

  // A dispatched First roster may spend its own grant waiting for an
  // existing issuer. A majority of Normal stays outside this wait even
  // across distinct predicates. Queue time counts against the same bound.
  function handoff(admission: Admission, request: string, job: JobContext): BookHandoff | undefined {
    requireLiveJob(job);
    const lane = lanes.get(admission);
    const prior = lane?.attempts.get(request);
    const waitMs = Math.min(maxWaitMs, Math.floor((job.deadline - Date.now()) / 2));
    if (!lane || !prior || waitMs <= returnGapMs) return;
    const until = performance.now() + waitMs;
    return {
      key: prior,
      until,
      reserve() {
        if (lane.attempts.get(request) !== prior || lane.rosters >= Math.floor((admission.normalConcurrency - 1) / 2))
          return;
        lane.rosters++;
        const done = Promise.withResolvers<void>();
        const wake = () => {
          if (!prior.wake.delete(wake)) return;
          clearTimeout(timer);
          done.resolve();
        };
        const timer = setTimeout(wake, Math.max(0, until - performance.now()));
        prior.wake.add(wake);
        let reserved = true;
        return {
          wait: done.promise,
          wake,
          release() {
            if (!reserved) return;
            reserved = false;
            lane.rosters--;
            wake();
          },
        };
      },
    };
  }

  return Object.assign(enter, {
    handoff,
    replacing(admission: Admission, request: string) {
      return admission.normalConcurrency >= 3 && lanes.get(admission)?.attempts.has(request) === true;
    },
    // Any actual matching promotion can end the wait, including a sibling
    // returning before the visitor who originally opened this handoff.
    published(admission: Admission, request: string) {
      lanes.get(admission)?.attempts.get(request)?.complete();
    },
  });
}
