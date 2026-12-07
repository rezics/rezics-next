import { ProblemError } from './problem.ts';
import { measurePostHistoryPhase } from '../request/post-history-timing.ts';

export const ADMISSION_LIMITS = { permits: 8, reserved: 2, bearer: 4, queue: 32 } as const;
const MAX_RESERVED_NORMAL_RETURNS = 2;

export type AdmissionLane = 'normal' | 'reserved';
const normalQueues = ['normal', 'subject-search', 'subject-create'] as const;
type NormalQueue = (typeof normalQueues)[number];
export type RequestAdmissionGroup = Exclude<NormalQueue, 'normal'>;
export type JobContext = { deadline: number; signal?: AbortSignal; admissionGroup?: RequestAdmissionGroup };
type AdmissionWork = AdmissionLane | 'bearer';
type Queue = NormalQueue | Exclude<AdmissionWork, 'normal'>;

type HeldNormalJob = { context: JobContext; pending?: Promise<unknown> };
type Limits = { permits: number; reserved: number; bearer?: number; queue: number; normalQueue?: number };
type Waiter = {
  queue: Queue;
  context: JobContext;
  protectedReturn: boolean;
  resolve: (release: () => void) => void;
  reject: (reason: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
  abort?: () => void;
  previous: Waiter | undefined;
  next: Waiter | undefined;
};
type WaitQueue = { head: Waiter | undefined; tail: Waiter | undefined; size: number };

function waitQueue(): WaitQueue {
  return { head: undefined, tail: undefined, size: 0 };
}

type AdmissionYieldOptions = { reserveReturn: true };
/** Temporarily releases a permit during an explicit wait, then fairly reacquires it.
 * With a reserved return, keep the live permit if the existing queue has no return position.
 */
export type AdmissionYield = <T>(wait: () => Promise<T>, options?: AdmissionYieldOptions) => Promise<T>;

function overloaded(): ProblemError {
  return new ProblemError('overloaded', { headers: { 'retry-after': '1' } });
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('The operation was aborted', 'AbortError');
}

export function requireLiveJob(context: JobContext): void {
  if (context.signal?.aborted) throw abortReason(context.signal);
  if (context.deadline <= Date.now()) throw overloaded();
}

export class Admission {
  private readonly limits: Limits & { bearer: number };
  private readonly active = { normal: 0, reserved: 0, bearer: 0 };
  private readonly queues: Record<Queue, WaitQueue> = {
    normal: waitQueue(),
    'subject-search': waitQueue(),
    'subject-create': waitQueue(),
    reserved: waitQueue(),
    bearer: waitQueue(),
  };
  private nextNormalQueue = 0;
  private queued = 0;
  private readonly normalJobs = new WeakMap<AdmissionYield, HeldNormalJob>();
  private reservedNormalReturns = 0;

  constructor(limits: Limits = ADMISSION_LIMITS) {
    this.limits = { ...limits, bearer: limits.bearer ?? ADMISSION_LIMITS.bearer };
  }

  get running(): Readonly<Record<AdmissionWork, number>> {
    return { ...this.active };
  }

  get waiting(): number {
    return this.queued;
  }

  /** Untouched credentials need no account checkout when their next native stage cannot even queue. */
  async verify<T>(context: JobContext, requiresNormal: boolean, verify: () => Promise<T>): Promise<T> {
    if (!requiresNormal) return this.run('bearer', context, verify);
    this.requireNormalCapacity(context);
    return this.run('bearer', context, () => {
      // The normal lane can fill while this credential is waiting for a verifier.
      this.requireNormalCapacity(context);
      return verify();
    });
  }

  private requireNormalCapacity(context: JobContext): void {
    requireLiveJob(context);
    if (!this.available('normal') && this.waitingAdmission(context.admissionGroup ?? 'normal') === false)
      throw overloaded();
  }

  private queueFull() {
    return this.queued + this.reservedNormalReturns >= this.limits.queue;
  }

  private normalWaiting() {
    return this.queues.normal.size + this.queues['subject-search'].size + this.queues['subject-create'].size;
  }

  /** An arriving class can claim a slot from a longer normal queue. Running work and funded returns keep custody. */
  private waitingAdmission(queue: Queue): Waiter | true | false {
    const full = this.queueFull();
    const normal = queue !== 'reserved' && queue !== 'bearer';
    const normalFull =
      normal &&
      this.limits.normalQueue !== undefined &&
      this.normalWaiting() + this.reservedNormalReturns >= this.limits.normalQueue;
    if (!full && !normalFull) return true;
    if (queue === 'bearer') return false;
    if (!normalFull && this.queues.bearer.tail) return this.queues.bearer.tail;
    if (!normal) return false;
    let largest = this.queues[queue].size + 1;
    let displaced: Waiter | undefined;
    for (const other of normalQueues) {
      const waiting = this.queues[other];
      if (waiting.size <= largest) continue;
      let tail = waiting.tail;
      while (tail?.protectedReturn) tail = tail.previous;
      if (tail) {
        largest = waiting.size;
        displaced = tail;
      }
    }
    return displaced ?? false;
  }

  private canReserveNormalReturn() {
    if (this.reservedNormalReturns >= MAX_RESERVED_NORMAL_RETURNS) return false;
    const queuedNormal = this.normalWaiting();
    // Releasing this permit drains one normal waiter synchronously. Its queue
    // position can fund the return even when the queue is currently full.
    const handoff = queuedNormal > 0 ? 1 : 0;
    return (
      this.queued + this.reservedNormalReturns - handoff < this.limits.queue &&
      (this.limits.normalQueue === undefined ||
        queuedNormal + this.reservedNormalReturns - handoff < this.limits.normalQueue)
    );
  }

  /** A sequential Access preparation may use the enclosing native job's live permit. */
  async prepare<T>(context: JobContext, job: () => Promise<T>, permit?: AdmissionYield): Promise<T> {
    const held = permit && this.normalJobs.get(permit);
    if (!held || held.context !== context || held.pending) return this.run('normal', context, job);
    requireLiveJob(context);
    const pending = Promise.resolve().then(job);
    held.pending = pending;
    try {
      return await pending;
    } finally {
      delete held.pending;
    }
  }

  async run<T>(
    lane: AdmissionWork,
    context: JobContext,
    job: (yieldPermit: AdmissionYield) => T | Promise<T>,
  ): Promise<T> {
    let release = await measurePostHistoryPhase(lane === 'reserved' ? 'reserved_admission' : 'normal_admission', () =>
      this.acquire(lane, context),
    );
    let active = true;
    let finished = false;
    const held: HeldNormalJob | undefined = lane === 'normal' ? { context } : undefined;
    const yieldPermit: AdmissionYield = async <Value>(wait: () => Promise<Value>, options?: AdmissionYieldOptions) => {
      if (finished || !active) throw new Error('Admission permit is no longer active');
      if (held?.pending) throw new Error('Cannot yield during Access preparation');
      const reserveReturn = options?.reserveReturn === true;
      if (reserveReturn) {
        requireLiveJob(context);
        if (lane !== 'normal' || !this.canReserveNormalReturn()) return wait();
        this.reservedNormalReturns++;
      }
      active = false;
      this.normalJobs.delete(yieldPermit);
      release();
      let result: Value | undefined;
      let failure: unknown;
      let failed = false;
      try {
        result = await wait();
      } catch (error) {
        failure = error;
        failed = true;
      } finally {
        // Exchange this position for the class's FIFO reacquisition in the same turn.
        if (reserveReturn) this.reservedNormalReturns--;
      }
      if (finished) {
        if (failed) throw failure;
        throw new Error('Admission job finished during its yielded wait');
      }
      if (!context.signal?.aborted) {
        try {
          const acquired = await this.acquire(lane, context, reserveReturn);
          if (finished) {
            acquired();
            throw new Error('Admission job finished before permit reacquisition');
          }
          release = acquired;
          active = true;
          if (held) this.normalJobs.set(yieldPermit, held);
        } catch (error) {
          // A native outcome cannot resume fallback work after failed reentry.
          if (reserveReturn || !failed) {
            failure = error;
            failed = true;
          }
        }
      } else if (reserveReturn || !failed) {
        failure = abortReason(context.signal);
        failed = true;
      }
      if (failed) throw failure;
      return result as Value;
    };
    if (held) this.normalJobs.set(yieldPermit, held);
    try {
      return await job(yieldPermit);
    } finally {
      finished = true;
      this.normalJobs.delete(yieldPermit);
      if (held?.pending) await held.pending.catch(() => {});
      if (active) {
        active = false;
        release();
      }
    }
  }

  private async acquire(lane: AdmissionWork, context: JobContext, protectedReturn = false): Promise<() => void> {
    requireLiveJob(context);
    const available = this.available(lane);
    if (available) {
      this.active[lane]++;
      return this.release(lane);
    }
    const name = lane === 'normal' ? (context.admissionGroup ?? lane) : lane;
    const admission = this.waitingAdmission(name);
    if (admission === false) throw overloaded();
    if (admission !== true) this.remove(admission, overloaded());

    return new Promise((resolve, reject) => {
      const remaining = Math.max(0, context.deadline - Date.now());
      const queue = this.queues[name];
      const waiter: Waiter = {
        queue: name,
        context,
        protectedReturn,
        resolve,
        reject,
        timer: setTimeout(() => this.remove(waiter, overloaded()), remaining),
        previous: queue.tail,
        next: undefined,
      };
      if (context.signal) {
        waiter.abort = () => this.remove(waiter, abortReason(context.signal!));
        context.signal.addEventListener('abort', waiter.abort, { once: true });
      }
      if (queue.tail) queue.tail.next = waiter;
      else queue.head = waiter;
      queue.tail = waiter;
      queue.size++;
      this.queued++;
    });
  }

  private available(lane: AdmissionWork): boolean {
    return this.active[lane] < this.limits[lane === 'normal' ? 'permits' : lane];
  }

  private release(lane: AdmissionWork): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active[lane]--;
      this.drain(lane);
    };
  }

  private clear(waiter: Waiter): void {
    clearTimeout(waiter.timer);
    if (waiter.abort && waiter.context.signal) waiter.context.signal.removeEventListener('abort', waiter.abort);
  }

  private detach(waiter: Waiter): boolean {
    const queue = this.queues[waiter.queue];
    const { previous, next } = waiter;
    if (!previous && queue.head !== waiter) return false;
    if (previous) previous.next = next;
    else queue.head = next;
    if (next) next.previous = previous;
    else queue.tail = previous;
    waiter.previous = undefined;
    waiter.next = undefined;
    queue.size--;
    this.queued--;
    this.clear(waiter);
    return true;
  }

  private remove(waiter: Waiter, reason: unknown): void {
    if (this.detach(waiter)) waiter.reject(reason);
  }

  private drain(lane: AdmissionWork): void {
    while (this.available(lane)) {
      const waiter = lane === 'normal' ? this.nextNormalWaiter() : this.queues[lane].head;
      if (!waiter) break;
      this.detach(waiter);
      if (waiter.context.signal?.aborted) {
        waiter.reject(abortReason(waiter.context.signal));
        continue;
      }
      if (waiter.context.deadline <= Date.now()) {
        waiter.reject(overloaded());
        continue;
      }
      this.active[lane]++;
      waiter.resolve(this.release(lane));
    }
  }

  private nextNormalWaiter(): Waiter | undefined {
    for (let offset = 0; offset < normalQueues.length; offset++) {
      const index = (this.nextNormalQueue + offset) % normalQueues.length;
      const waiter = this.queues[normalQueues[index]!].head;
      if (waiter) {
        this.nextNormalQueue = (index + 1) % normalQueues.length;
        return waiter;
      }
    }
  }
}
