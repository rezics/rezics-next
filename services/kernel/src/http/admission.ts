import { AdmissionRefusal, ProblemError, type AdmissionRefusalDetails } from './problem-error.ts';
import { measurePostHistoryPhase } from '../request/post-history-timing.ts';

export const ADMISSION_LIMITS = { permits: 8, reserved: 2, bearer: 4, queue: 32 } as const;
export const ADMISSION_RETURN_LIMIT = 2;
const CONTINUATION_INTERVAL = 4;

export type AdmissionLane = 'normal' | 'reserved';
export type JobContext = {
  deadline: number;
  signal?: AbortSignal;
  /** Last entry time across queues. A funded return keeps the original deadline. */
  admitBy?: number;
};

type AdmissionWork = AdmissionLane | 'bearer';

type HeldNormalJob = { context: JobContext; pending?: Promise<unknown>; member?: { group: JobContext } };
type Limits = {
  permits: number;
  reserved: number;
  bearer?: number;
  queue: number;
  normalQueue?: number;
  returning?: number;
};
type Waiter = {
  lane: AdmissionWork;
  queue: WaitQueue;
  stage: AdmissionRefusalDetails['stage'];
  context: JobContext;
  until: number;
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

type AdmissionYieldOptions<T> = { reserveReturn: true; ifUnfunded?: () => Promise<T> };
/** Temporarily releases a permit during an explicit wait, then fairly reacquires it.
 * A wait that cannot reserve a return keeps its permit and takes its supplied alternative.
 */
export type AdmissionYield = <T>(wait: () => Promise<T>, options?: AdmissionYieldOptions<T>) => Promise<T>;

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

export function requireEntry(context: JobContext, lane: AdmissionWork): number {
  requireLiveJob(context);
  if (context.admitBy === undefined) return context.deadline;
  const until = Math.min(context.admitBy, context.deadline);
  if (!(until > Date.now())) throw new AdmissionRefusal({ lane, stage: 'entry', reason: 'deadline' });
  return until;
}

export class Admission {
  private readonly limits: Limits & { bearer: number; returning: number };
  private readonly active = { normal: 0, reserved: 0, bearer: 0 };
  private readonly queues = { normal: waitQueue(), reserved: waitQueue(), bearer: waitQueue() };
  private readonly continuations = waitQueue();
  private readonly continuationLimit: number;
  private ordinaryStarts = CONTINUATION_INTERVAL - 1;
  private queued = 0;
  private normalFollowersWaiting = 0;
  private readonly normalJobs = new WeakMap<AdmissionYield, HeldNormalJob>();
  private reservedNormalReturns = 0;
  private publishing = false;
  readonly publicationReserved: boolean;

  constructor(
    limits: Limits = ADMISSION_LIMITS,
    readonly search?: Admission,
    dedicatedSearch = false,
  ) {
    this.publicationReserved = dedicatedSearch && limits.permits >= 3;
    this.limits = {
      ...limits,
      bearer: limits.bearer ?? ADMISSION_LIMITS.bearer,
      returning: limits.returning ?? ADMISSION_RETURN_LIMIT,
    };
    this.continuationLimit = Math.floor(
      Math.min(limits.queue, limits.normalQueue ?? limits.queue) / CONTINUATION_INTERVAL,
    );
  }

  get running(): Readonly<Record<AdmissionWork, number>> {
    return { ...this.active };
  }

  get waiting(): number {
    return this.queued;
  }

  get normalConcurrency(): number {
    return this.limits.permits;
  }

  /** A single producer class may reserve at most half the shared waiting room. */
  get normalWaitShare(): number {
    return Math.floor(Math.min(this.limits.queue, this.limits.normalQueue ?? this.limits.queue) / 2);
  }

  get waitingNormal(): number {
    return this.queues.normal.size + this.continuations.size + this.normalFollowersWaiting;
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
    if (this.available('normal')) return;
    if (this.normalQueueFull())
      throw new AdmissionRefusal({ lane: 'normal', stage: 'capacity_check', reason: 'lane_queue_full' });
    if (this.queueFull() && !this.queues.bearer.tail)
      throw new AdmissionRefusal({ lane: 'normal', stage: 'capacity_check', reason: 'shared_queue_full' });
  }

  private queueFull() {
    return this.queued + this.reservedNormalReturns >= this.limits.queue;
  }

  private normalQueueFull() {
    return (
      this.limits.normalQueue !== undefined &&
      this.waitingNormal + this.reservedNormalReturns >= this.limits.normalQueue
    );
  }

  /** Charge an original waiting before Normal admission. It does not request a permit. */
  reserveNormalFollower(context: JobContext): (() => void) | undefined {
    requireLiveJob(context);
    if (this.queueFull() || this.normalQueueFull()) return;
    this.normalFollowersWaiting++;
    this.queued++;
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      this.normalFollowersWaiting--;
      this.queued--;
    };
  }

  private canReserveNormalReturn() {
    if (this.reservedNormalReturns >= this.limits.returning) return false;
    const queuedNormal = this.waitingNormal;
    // Releasing this permit drains one normal waiter synchronously. Its queue
    // position can fund the return even when the queue is currently full.
    const handoff = this.queues.normal.size + this.continuations.size > 0 ? 1 : 0;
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

  /** A funded group runs one original at a time, with that original's own Access job and deadline. */
  async runNormalMember<T>(permit: AdmissionYield, context: JobContext, work: () => Promise<T>): Promise<T> {
    const held = this.normalJobs.get(permit);
    if (!held || held.member || held.pending) throw new Error('Normal group permit is unavailable');
    requireLiveJob(context);
    const group = held.context;
    held.member = { group };
    held.context = context;
    try {
      const result = await work();
      requireLiveJob(context);
      return result;
    } finally {
      const pending = this.normalJobs.get(permit)?.pending;
      if (pending) await pending.catch(() => {});
      held.context = group;
      delete held.member;
    }
  }

  /** At a caller-owned suspension point, let peers prepare serially on the same permit. */
  async pauseNormalMember<T>(permit: AdmissionYield, context: JobContext, work: () => Promise<T>): Promise<T> {
    const held = this.normalJobs.get(permit);
    if (!held?.member || held.context !== context || held.pending)
      throw new Error('Normal group member is unavailable');
    requireLiveJob(context);
    const member = held.member;
    held.context = member.group;
    delete held.member;
    try {
      return await work();
    } finally {
      held.context = context;
      held.member = member;
    }
  }

  async run<T>(
    lane: AdmissionWork,
    context: JobContext,
    job: (yieldPermit: AdmissionYield) => T | Promise<T>,
    stage: 'entry' | 'owner_readiness' | 'continuation' | 'publication' = 'entry',
  ): Promise<T> {
    let release =
      stage === 'publication'
        ? this.publication(lane, context)
        : await measurePostHistoryPhase(lane === 'reserved' ? 'reserved_admission' : 'normal_admission', () =>
            this.acquire(lane, context, stage),
          );
    let active = true;
    let finished = false;
    const held: HeldNormalJob | undefined = lane === 'normal' ? { context } : undefined;
    const yieldPermit: AdmissionYield = async <Value>(
      wait: () => Promise<Value>,
      options?: AdmissionYieldOptions<Value>,
    ) => {
      if (finished || !active) throw new Error('Admission permit is no longer active');
      if (held?.pending) throw new Error('Cannot yield during Access preparation');
      // A publication keeps its own Normal position through explicit waits.
      // No return debt or new queue charge may delay the matching continuation.
      if (stage === 'publication') {
        requireLiveJob(context);
        return (options?.ifUnfunded ?? wait)();
      }
      const reserveReturn = options?.reserveReturn === true;
      if (reserveReturn) {
        requireLiveJob(context);
        if (lane !== 'normal' || !this.canReserveNormalReturn()) return (options.ifUnfunded ?? wait)();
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
        // Exchange this position for the FIFO reacquisition in the same turn.
        if (reserveReturn) this.reservedNormalReturns--;
      }
      if (finished) {
        if (failed) throw failure;
        throw new Error('Admission job finished during its yielded wait');
      }
      if (!context.signal?.aborted) {
        try {
          const acquired = await this.acquire(lane, context, 'return');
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
      // An immediately available permit can still resume behind queued work.
      if (stage === 'entry' && context.admitBy !== undefined) requireEntry(context, lane);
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

  private async acquire(
    lane: AdmissionWork,
    context: JobContext,
    stage: AdmissionRefusalDetails['stage'],
  ): Promise<() => void> {
    const until = stage === 'entry' ? requireEntry(context, lane) : context.deadline;
    if (stage !== 'entry') requireLiveJob(context);
    const available = this.available(lane);
    if (available) {
      this.active[lane]++;
      return this.release(lane);
    }
    const continuation =
      lane === 'normal' && stage === 'continuation' && this.continuations.size < this.continuationLimit;
    const laneFull = lane === 'normal' && this.normalQueueFull();
    if (laneFull || this.queueFull()) {
      // A completed rank can trade a fresh entry's waiting position. Preserve funded returns.
      const tail = this.queues.normal.tail;
      const bearer = !laneFull && lane !== 'bearer' ? this.queues.bearer.tail : undefined;
      const displaced = bearer ?? (continuation && tail?.stage === 'entry' ? tail : undefined);
      if (!displaced)
        throw new AdmissionRefusal({ lane, stage, reason: laneFull ? 'lane_queue_full' : 'shared_queue_full' });
      this.remove(
        displaced,
        new AdmissionRefusal({ lane: displaced.lane, stage: displaced.stage, reason: 'displaced' }),
      );
    }

    return new Promise((resolve, reject) => {
      const remaining = Math.max(0, until - Date.now());
      const queue = continuation ? this.continuations : this.queues[lane];
      const waiter: Waiter = {
        lane,
        queue,
        stage,
        context,
        until,
        resolve,
        reject,
        timer: setTimeout(
          () => this.remove(waiter, new AdmissionRefusal({ lane, stage, reason: 'deadline' })),
          remaining,
        ),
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

  /** One position inside the dedicated Search listener's Normal limit.
   * Returns and ordinary continuations stay inside the ordinary allowance. */
  private publication(lane: AdmissionWork, context: JobContext) {
    requireEntry(context, lane);
    if (lane !== 'normal' || !this.publicationReserved || this.publishing) throw overloaded();
    this.publishing = true;
    this.active.normal++;
    return () => {
      this.publishing = false;
      this.active.normal--;
    };
  }

  private available(lane: AdmissionWork): boolean {
    if (lane !== 'normal') return this.active[lane] < this.limits[lane];
    return this.active.normal - Number(this.publishing) < this.limits.permits - Number(this.publicationReserved);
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
    const { queue } = waiter;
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
    const ordinary = this.queues[lane];
    while (this.available(lane)) {
      const queue =
        lane === 'normal' &&
        this.continuations.head &&
        (!ordinary.head || this.ordinaryStarts >= CONTINUATION_INTERVAL - 1)
          ? this.continuations
          : ordinary;
      const waiter = queue.head;
      if (!waiter) return;
      this.detach(waiter);
      if (waiter.context.signal?.aborted) {
        waiter.reject(abortReason(waiter.context.signal));
        continue;
      }
      if (waiter.until <= Date.now()) {
        waiter.reject(new AdmissionRefusal({ lane, stage: waiter.stage, reason: 'deadline' }));
        continue;
      }
      this.active[lane]++;
      if (lane === 'normal') {
        this.ordinaryStarts =
          queue === this.continuations ? 0 : Math.min(this.ordinaryStarts + 1, CONTINUATION_INTERVAL - 1);
      }
      waiter.resolve(this.release(lane));
    }
  }
}
