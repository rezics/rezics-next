import { channel } from 'node:diagnostics_channel';
import { requireLiveJob, type Admission, type AdmissionYield, type JobContext } from '../../http/admission.ts';
import { AdmissionRefusal } from '../../http/problem-error.ts';

type Waiter = {
  home: number | undefined;
  passed: number;
  ready(skipped: number, nearHead: boolean): boolean;
  fail(reason: unknown): void;
};
type Execute<T> = (permit: AdmissionYield, conflict: () => void) => Promise<T>;
const quiet = () => {};

const placements = channel('rezics.http.subject.placement');
const advice = new WeakMap<Admission, Int32Array>();
const separation = 256;
const maxPasses = 2;
const lookahead = 4;

export function shareSubjectWriterHomes(admission: Admission, buffer: SharedArrayBuffer) {
  advice.set(admission, new Int32Array(buffer));
}

/** The listener owns a bounded queue of original writers. Only an active
 * original may request Normal service. No transaction, authority or connection
 * is acquired while it waits. A backoff keeps its place through the retry. */
class Writers {
  private readonly queue = new Set<Waiter>();
  private active = 0;
  private limit: number;
  private readonly ceiling: number;
  private generation = 0;
  private completed = 0;
  private conflicts = 0;
  private constrained = false;
  private readonly homes: Int32Array;

  constructor(
    private readonly admission: Admission,
    sessions: number | undefined,
  ) {
    // A clean commit is evidence about conflicts, not available backends.
    // Keep excess originals ahead of Normal when their lane is full.
    this.ceiling = Math.min(admission.normalConcurrency, sessions ?? admission.normalConcurrency);
    this.limit = Math.min(2, this.ceiling);
    this.homes = advice.get(admission) ?? new Int32Array(this.ceiling);
  }

  // B-tree predicates can span neighboring homes. Prefer the earliest
  // sufficiently distant job. A stale peer hint only changes preference.
  private distance(home: number | undefined) {
    let gap = separation;
    if (home !== undefined)
      for (let i = 0; i < this.homes.length; i++) {
        const active = Atomics.load(this.homes, i);
        if (active) gap = Math.min(gap, Math.abs(home + 1 - active));
      }
    return gap;
  }

  private dispatch() {
    const front: Waiter[] = [];
    let selected = 0;
    let best = -1;
    let nearHead = false;
    for (const waiter of this.queue) {
      const gap = this.distance(waiter.home);
      if (front.length === 0) nearHead = gap < separation;
      if (gap > best) {
        selected = front.length;
        best = gap;
      }
      front.push(waiter);
      if (best === separation || front.length === lookahead || waiter.passed >= maxPasses) break;
    }
    if (front[selected]!.ready(selected, nearHead)) for (let i = 0; i < selected; i++) front[i]!.passed++;
  }

  private start(home: number | undefined, skipped: number, passed: number, nearHead?: boolean) {
    this.active++;
    const near = this.distance(home) < separation;
    let slot = -1;
    if (home !== undefined)
      for (let i = 0; i < this.homes.length; i++) {
        if (Atomics.compareExchange(this.homes, i, 0, home + 1) !== 0) continue;
        slot = i;
        break;
      }
    return {
      slot,
      skipped,
      passed,
      nearHead: nearHead ?? near,
      queued: nearHead !== undefined,
      near,
      width: this.limit,
    };
  }

  private enter(context: JobContext, home: number | undefined) {
    requireLiveJob(context);
    if (this.active < this.limit) return this.start(home, 0, 0);
    // Leave queue space for readers and their continuations under a write burst.
    this.constrained = true;
    const release = this.queue.size < this.admission.normalWaitShare && this.admission.reserveNormalFollower(context);
    if (!release) throw new AdmissionRefusal({ lane: 'normal', stage: 'entry', reason: 'lane_queue_full' });
    // A full queue can otherwise spend every grant starting a command at its
    // deadline. Leave a quarter of the remaining budget for actual service.
    // A promoted original keeps its full deadline, including on a retry.
    const now = Date.now();
    const startBy = context.deadline - Math.ceil((context.deadline - now) / 4);
    return new Promise<ReturnType<Writers['start']>>((resolve, reject) => {
      const expired = () => waiter.fail(new AdmissionRefusal({ lane: 'normal', stage: 'entry', reason: 'deadline' }));
      const aborted = () =>
        waiter.fail(context.signal?.reason ?? new DOMException('The operation was aborted', 'AbortError'));
      const leave = () => {
        if (!this.queue.delete(waiter)) return false;
        clearTimeout(timer);
        context.signal?.removeEventListener('abort', aborted);
        release();
        return true;
      };
      const waiter: Waiter = {
        home,
        passed: 0,
        ready: (skipped, nearHead) => {
          if (context.signal?.aborted || startBy <= Date.now()) {
            if (context.signal?.aborted) aborted();
            else expired();
            return false;
          }
          if (!leave()) return false;
          resolve(this.start(home, skipped, waiter.passed, nearHead));
          return true;
        },
        fail(reason) {
          if (leave()) reject(reason);
        },
      };
      this.queue.add(waiter);
      const timer = setTimeout(expired, Math.max(1, startBy - Date.now()));
      context.signal?.addEventListener('abort', aborted, { once: true });
    });
  }

  /** Price aborted attempts per new committed original at a fixed width. A
   * displaced generation cannot vote on the next width. Only excess demand
   * permits growth. Existing writers always finish with their own deadline. */
  private sample(generation: number, fresh: boolean, conflicts: number) {
    if (generation !== this.generation || (!fresh && !conflicts)) return;
    this.completed += Number(fresh);
    this.conflicts += conflicts;
    const width = this.limit;
    if (this.completed + this.conflicts < Math.max(8, 2 * width)) return;
    if (this.conflicts * 2 > this.completed) this.limit = Math.max(1, Math.floor(width / 2));
    else if (this.constrained && this.conflicts * 4 <= this.completed) this.limit = Math.min(this.ceiling, width + 1);
    this.generation++;
    this.completed = this.conflicts = 0;
    this.constrained = this.queue.size !== 0;
  }

  async run<T extends { replayed: boolean }>(context: JobContext, execute: Execute<T>, home?: number): Promise<T> {
    const entry = this.enter(context, home);
    const { slot, ...placement } = entry instanceof Promise ? await entry : entry;
    const generation = this.generation;
    let fresh = false;
    let conflicts = 0;
    try {
      if (placements.hasSubscribers && slot >= 0) placements.publish(placement);
      const result = await this.admission.run('normal', context, (permit) =>
        execute(permit, () => {
          conflicts++;
        }),
      );
      fresh = !result.replayed;
      return result;
    } finally {
      if (slot >= 0) Atomics.store(this.homes, slot, 0);
      this.active--;
      this.sample(generation, fresh, conflicts);
      while (this.active < this.limit && this.queue.size) this.dispatch();
    }
  }
}

const writers = new WeakMap<Admission, Writers>();

export function runSubjectCreation<T extends { replayed: boolean }>(
  admission: Admission,
  context: JobContext,
  type: string,
  sessions: number | undefined,
  execute: Execute<T>,
  home?: number,
): Promise<T> {
  if (type !== 'schema:Book') return admission.run('normal', context, (permit) => execute(permit, quiet));
  let lane = writers.get(admission);
  if (!lane) writers.set(admission, (lane = new Writers(admission, sessions)));
  return lane.run(context, execute, home);
}
