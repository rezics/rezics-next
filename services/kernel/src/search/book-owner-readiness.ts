import type { AdmissionYield, JobContext } from '../http/request.ts';
import { ADMISSION_LIMITS } from '../http/admission.ts';
import { ProblemError } from '../http/problem-error.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import type { DiscoveryMetadataKind } from './discovery-api.ts';

export type BookOwnerAdmission = Readonly<{
  job: JobContext;
  wait: AdmissionYield;
  admit: AdmissionYield;
  hasQueuedNativeWork?: () => boolean;
}>;

function expired(job: JobContext): unknown {
  if (job.signal?.aborted) return job.signal.reason ?? new DOMException('The operation was aborted', 'AbortError');
  if (Date.now() >= job.deadline) return new ProblemError('deadline_exceeded');
}

function waitForObservation<T>(answer: Promise<T>, job: JobContext): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  let abort: () => void;
  return new Promise<T>((resolve, reject) => {
    const timeout = () => {
      const failure = expired(job);
      if (failure === undefined) timer = setTimeout(timeout, Math.max(1, Math.ceil(job.deadline - Date.now())));
      else reject(failure);
    };
    abort = () => reject(expired(job));
    timer = setTimeout(timeout, Math.max(1, Math.ceil(job.deadline - Date.now())));
    job.signal?.addEventListener('abort', abort, { once: true });
    answer.then(
      (value) => {
        const failure = expired(job);
        if (failure === undefined) resolve(value);
        else reject(failure);
      },
      (error) => reject(expired(job) ?? error),
    );
    if (expired(job) !== undefined) abort();
  }).finally(() => {
    clearTimeout(timer);
    job.signal?.removeEventListener('abort', abort);
  });
}

/** Group only waiters present before a fresh owner read. An idle request reads immediately. */
export function createBookOwnerReadiness<T>(read: (kinds: readonly DiscoveryMetadataKind[]) => Promise<T>) {
  type Member = { admission: BookOwnerAdmission; answer: PromiseWithResolvers<T>; finished: boolean };
  type Turn = { queued: Set<Member>; done: PromiseWithResolvers<void> };
  const turns = new Map<string, Turn>();
  let waiting = 0;
  const readOwners = (kinds: readonly DiscoveryMetadataKind[], { deadline }: JobContext) =>
    withRequestDeadline(deadline, () => read(kinds));

  async function advance(scope: string, kinds: readonly DiscoveryMetadataKind[], turn: Turn) {
    while (turn.queued.size) {
      const members = [...turn.queued].sort((a, b) => b.admission.job.deadline - a.admission.job.deadline);
      turn.queued.clear();
      for (const leader of members) {
        if (leader.finished || expired(leader.admission.job) !== undefined) continue;
        let started = false;
        try {
          const value = await leader.admission.admit(async () => {
            started = true;
            return readOwners(kinds, leader.admission.job);
          });
          for (const member of members) member.answer.resolve(value);
          break;
        } catch (error) {
          if (!started) {
            // A caller that lost admission cannot decide readiness for its peers.
            leader.answer.reject(error);
            continue;
          }
          for (const member of members) member.answer.reject(error);
          break;
        }
      }
    }
    turns.delete(scope);
    turn.done.resolve();
  }

  function observe(scope: string, kinds: readonly DiscoveryMetadataKind[], admission: BookOwnerAdmission): Promise<T> {
    const turn = turns.get(scope);
    if (!turn) {
      const current: Turn = { queued: new Set(), done: Promise.withResolvers<void>() };
      turns.set(scope, current);
      const result = readOwners(kinds, admission.job);
      const settle = () => advance(scope, kinds, current);
      void result.then(settle, settle);
      return result;
    }
    if (waiting >= ADMISSION_LIMITS.queue) return readOwners(kinds, admission.job);
    const member: Member = { admission, answer: Promise.withResolvers<T>(), finished: false };
    waiting++;
    turn.queued.add(member);
    return admission
      .wait(() => waitForObservation(member.answer.promise, admission.job))
      .finally(() => {
        member.finished = true;
        turn.queued.delete(member);
        waiting--;
      });
  }

  return {
    observe,
    async drain() {
      await Promise.all([...turns.values()].map((turn) => turn.done.promise));
    },
  };
}
