import { requireLiveJob, type Admission, type JobContext } from '../../http/admission.ts';

// The first published page is not a reusable answer. Only a real reader can
// supply the signed continuation and complete the second native disclosure.
export type BookIssue = {
  current(): boolean;
  proposed(): BookReturn;
  finished(): void;
};
export type BookReturn = { resume(): () => void };
type Nominate = (start: () => BookIssue) => boolean;
type Attempt = { wake: Map<() => void, Nominate | undefined>; complete(published?: true): void };
type Lane = { attempts: Map<string, Attempt>; waiting: number; rosters: number };

export type BookHandoff = {
  key: object;
  until: number;
  reserve(): { wait: Promise<void>; wake(): void; release(): void } | undefined;
};

const maxWaitMs = 700;
const returnGapMs = 50;

export function createPublicBookIssuers(vacant?: (admission: Admission, request: string) => boolean) {
  const lanes = new WeakMap<Admission, Lane>();

  /** A first publication keeps the full stock enrollment window.
   * Excess First requests can wait on one exact opening without taking a PG
   * connection, a Normal permit, another principal's authority or a new deadline. */
  function enter(
    admission: Admission,
    request: string,
    job: JobContext,
  ): { wait: Promise<BookIssue | undefined> } | { issue: BookIssue } | undefined {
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
      const until = performance.now() + waitMs;
      let successor: BookIssue | undefined;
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
        prior.wake.set(wake, (start) => {
          if (
            performance.now() + returnGapMs >= until ||
            job.signal?.aborted ||
            job.deadline <= Date.now() + returnGapMs
          )
            return false;
          successor = start();
          wake();
          return true;
        });
        job.signal?.addEventListener('abort', wake, { once: true });
      });
      return {
        wait: wait.then(() => {
          try {
            requireLiveJob(job);
            return successor;
          } catch (error) {
            successor?.finished();
            throw error;
          }
        }),
      };
    }
    return { issue: start(lane, admission, request) };
  }

  function start(lane: Lane, admission: Admission, request: string, prior?: Attempt): BookIssue {
    const attempt: Attempt = { wake: prior?.wake ?? new Map(), complete };
    lane.attempts.set(request, attempt);
    let offered = false;
    let resumed = false;
    let gap: ReturnType<typeof setTimeout> | undefined;
    function complete(published?: true) {
      if (lane.attempts.get(request) !== attempt) return;
      if (gap) clearTimeout(gap);
      // Give one live First the opening on an early unsealed exit. All
      // other originals keep their own charges, grants and original timers.
      if (
        !published &&
        !prior &&
        attempt.wake.size &&
        admission.normalConcurrency >= 3 &&
        vacant?.(admission, request)
      ) {
        for (const nominate of attempt.wake.values()) {
          if (nominate?.(() => start(lane, admission, request, attempt))) return;
        }
      }
      lane.attempts.delete(request);
      for (const wake of attempt.wake.keys()) wake();
    }
    return {
      current() {
        return lane.attempts.get(request) === attempt;
      },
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
        prior.wake.set(wake, undefined);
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
      lanes.get(admission)?.attempts.get(request)?.complete(true);
    },
  });
}
