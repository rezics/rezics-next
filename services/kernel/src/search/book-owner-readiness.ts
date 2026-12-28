import type { AdmissionYield, JobContext } from '../http/job.ts';
import { ADMISSION_LIMITS } from '../http/admission-limits.ts';
import { ProblemError } from '../http/problem-error.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import type { DiscoveryMetadataKind } from './discovery-api.ts';

export type BookOwnerAdmission = Readonly<{
  job: JobContext;
  wait: AdmissionYield;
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
  type Value = { kind: 'value'; value: T };
  type Handoff = Value | { kind: 'read' };
  type Completion = Value | { kind: 'failed'; error: unknown } | { kind: 'skipped' };
  type Member = {
    job: JobContext;
    handoff: PromiseWithResolvers<Handoff>;
    completion: PromiseWithResolvers<Completion>;
    finished: boolean;
  };
  type Turn = { queued: Set<Member>; done: PromiseWithResolvers<void> };
  const turns = new Map<string, Turn>();
  let waiting = 0;
  const readOwners = (kinds: readonly DiscoveryMetadataKind[], { deadline }: JobContext) =>
    withRequestDeadline(deadline, () => read(kinds));

  async function advance(scope: string, turn: Turn) {
    while (turn.queued.size) {
      const members = [...turn.queued].sort((a, b) => b.job.deadline - a.job.deadline);
      turn.queued.clear();
      for (const leader of members) {
        if (leader.finished || expired(leader.job) !== undefined) continue;
        // The leader runs the new observation on its own funded return. It
        // never queues another permit while the other members await the read.
        leader.handoff.resolve({ kind: 'read' });
        const outcome = await leader.completion.promise;
        if (outcome.kind === 'skipped') continue;
        for (const member of members) {
          if (outcome.kind === 'value') member.handoff.resolve(outcome);
          else member.handoff.reject(outcome.error);
        }
        break;
      }
    }
    turns.delete(scope);
    turn.done.resolve();
  }

  async function observe(scope: string, kinds: readonly DiscoveryMetadataKind[], admission: BookOwnerAdmission) {
    const { job } = admission;
    // Read current owner state under the permit in hand when other native work
    // is queued. That request already waited once to get here.
    if (admission.hasQueuedNativeWork?.() || waiting >= ADMISSION_LIMITS.queue) return readOwners(kinds, job);
    const turn = turns.get(scope);
    if (!turn) {
      const current: Turn = { queued: new Set(), done: Promise.withResolvers<void>() };
      turns.set(scope, current);
      const result = readOwners(kinds, job);
      const settle = () => advance(scope, current);
      void result.then(settle, settle);
      return result;
    }

    let member: Member | undefined;
    try {
      const handoff = await admission.wait<Handoff>(
        () => {
          member = {
            job,
            handoff: Promise.withResolvers<Handoff>(),
            completion: Promise.withResolvers<Completion>(),
            finished: false,
          };
          waiting++;
          turn.queued.add(member);
          return waitForObservation(member.handoff.promise, job);
        },
        {
          reserveReturn: true,
          ifUnfunded: async () => ({ kind: 'value', value: await readOwners(kinds, job) }),
        },
      );
      if (handoff.kind === 'value') return handoff.value;
      const failure = expired(job);
      if (failure !== undefined) throw failure;
      let value: T;
      try {
        value = await readOwners(kinds, job);
      } catch (error) {
        member!.completion.resolve({ kind: 'failed', error });
        throw error;
      }
      member!.completion.resolve({ kind: 'value', value });
      const afterRead = expired(job);
      if (afterRead !== undefined) throw afterRead;
      return value;
    } finally {
      if (member) {
        member.finished = true;
        member.completion.resolve({ kind: 'skipped' });
        turn.queued.delete(member);
        waiting--;
      }
    }
  }

  return {
    observe,
    async drain() {
      await Promise.all([...turns.values()].map((turn) => turn.done.promise));
    },
  };
}
