import { requireLiveJob, type Admission, type AdmissionYield, type JobContext } from '../../http/admission.ts';
import { AdmissionRefusal } from '../../http/problem-error.ts';

type Waiter = {
  ready(): void;
  fail(reason: unknown): void;
};
type Execute<T> = (permit: AdmissionYield, conflict: () => void) => Promise<T>;
const quiet = () => {};

/** The listener owns a bounded FIFO of original writers. Only an active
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

  constructor(
    private readonly admission: Admission,
    sessions: number | undefined,
  ) {
    // A clean commit is evidence about conflicts, not available backends.
    // Keep excess originals ahead of Normal when their lane is full.
    this.ceiling = Math.min(admission.normalConcurrency, sessions ?? admission.normalConcurrency);
    this.limit = Math.min(2, this.ceiling);
  }

  private enter(context: JobContext) {
    requireLiveJob(context);
    if (this.active < this.limit) {
      this.active++;
      return;
    }
    // Leave queue space for readers and their continuations under a write burst.
    this.constrained = true;
    const release = this.queue.size < this.admission.normalWaitShare && this.admission.reserveNormalFollower(context);
    if (!release) throw new AdmissionRefusal({ lane: 'normal', stage: 'entry', reason: 'lane_queue_full' });
    return new Promise<void>((resolve, reject) => {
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
        ready: () => {
          if (context.signal?.aborted) return aborted();
          if (context.deadline <= Date.now()) return expired();
          if (leave()) {
            this.active++;
            resolve();
          }
        },
        fail(reason) {
          if (leave()) reject(reason);
        },
      };
      this.queue.add(waiter);
      const timer = setTimeout(expired, Math.max(1, context.deadline - Date.now()));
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

  async run<T extends { replayed: boolean }>(context: JobContext, execute: Execute<T>): Promise<T> {
    const waiting = this.enter(context);
    if (waiting) await waiting;
    const generation = this.generation;
    let fresh = false;
    let conflicts = 0;
    try {
      const result = await this.admission.run('normal', context, (permit) =>
        execute(permit, () => {
          conflicts++;
        }),
      );
      fresh = !result.replayed;
      return result;
    } finally {
      this.active--;
      this.sample(generation, fresh, conflicts);
      for (const waiter of this.queue) {
        if (this.active >= this.limit) break;
        waiter.ready();
      }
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
): Promise<T> {
  if (type !== 'schema:Book') return admission.run('normal', context, (permit) => execute(permit, quiet));
  let lane = writers.get(admission);
  if (!lane) writers.set(admission, (lane = new Writers(admission, sessions)));
  return lane.run(context, execute);
}
