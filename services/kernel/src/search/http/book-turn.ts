import { requireLiveJob, type AdmissionYield, type JobContext } from '../../http/job.ts';
import type { Admission } from '../../http/request.ts';

type Start = () => void;

export type BookTurn = {
  run<T>(job: JobContext, work: (permit: AdmissionYield) => Promise<T>): Promise<T>;
  release(): void;
};

/** One active owner and FIFO waiters. Every waiting original pays from
 * the enclosing listener. No operation is created by the scheduler. */
export class BookTurns {
  private held = false;
  private readonly waiting = new Set<Start>();

  get idle() {
    return !this.held;
  }

  enter(admission: Admission, job: JobContext, until = job.deadline) {
    requireLiveJob(job);
    if (!this.held) return this.start(admission);
    if (until <= Date.now()) return;
    const release = admission.reserveNormalFollower(job);
    if (!release) return;
    return new Promise<BookTurn | undefined>((resolve) => {
      const finish = (selected: boolean) => {
        if (!this.waiting.delete(start)) return;
        clearTimeout(timer);
        job.signal?.removeEventListener('abort', cancel);
        release();
        const live = !job.signal?.aborted && Date.now() < Math.min(until, job.deadline);
        resolve(selected && live ? this.start(admission) : undefined);
      };
      const start = () => finish(true);
      const cancel = () => finish(false);
      const timer = setTimeout(cancel, Math.max(0, Math.min(until, job.deadline) - Date.now()));
      this.waiting.add(start);
      job.signal?.addEventListener('abort', cancel, { once: true });
    });
  }

  private start(admission: Admission): BookTurn {
    this.held = true;
    let closed = false;
    let running = false;
    let returned = false;
    const advance = () => {
      if (!closed || running || returned) return;
      returned = true;
      this.held = false;
      for (const start of this.waiting) {
        start();
        if (this.held) break;
      }
    };
    return {
      async run(job, work) {
        if (closed || running) throw new Error('Unavailable Book publication grant');
        running = true;
        try {
          return await admission.run('normal', job, work, 'publication');
        } finally {
          running = false;
          advance();
        }
      },
      release() {
        closed = true;
        advance();
      },
    };
  }
}
