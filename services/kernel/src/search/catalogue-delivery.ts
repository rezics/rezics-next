import { AsyncLocalStorage } from 'node:async_hooks';
import { withRequestDeadline } from '../request/deadline.ts';

type Delivery = {
  seek(index: string, after: number, deadline: number): Promise<number | undefined>;
  settle(index: string, home: number, deadline: number): Promise<boolean>;
  report(error: unknown): void;
};

type Timers = {
  now(): number;
  schedule(run: () => Promise<void>, delay: number): () => void;
};

const timers: Timers = {
  now: Date.now,
  schedule(run, delay) {
    const timer = setTimeout(() => void run(), delay);
    return () => clearTimeout(timer);
  },
};

type Cursor = {
  index: string;
  after: number;
  nextPassAt: number;
  retry: Map<number, { due: number; delay: number }>;
};

// Keep only scheduling hints for the current target, at most one per native home.
// The durable behind index and the two receiver checks remain authoritative.
export function createCatalogueDelivery(delivery: Delivery, clock: Timers = timers) {
  // A wake may originate inside a scheduled relay or a short discovery request.
  const inWorker = AsyncLocalStorage.snapshot();
  let current: Cursor | undefined;
  let paused = false;
  let stopped = false;
  let running: Promise<void> | undefined;
  let cancel: (() => void) | undefined;
  let scheduledAt = Infinity;
  let seekAfter = 0;

  async function step(cursor: Cursor, deadline: number) {
    const home = await delivery.seek(cursor.index, cursor.after, deadline);
    if (paused || stopped || cursor !== current) return Infinity;
    if (home === undefined) {
      // Wrap promptly after progress. An idle pass disarms the timer.
      const next = cursor.nextPassAt;
      cursor.after = -1;
      cursor.nextPassAt = Infinity;
      if (next === Infinity) cursor.retry.clear();
      return next;
    }

    // Visit each dirty home once per pass, including after refusal or failure.
    cursor.after = home;
    let retry = cursor.retry.get(home);
    if (!retry || retry.due <= clock.now()) {
      try {
        if (await delivery.settle(cursor.index, home, deadline)) {
          cursor.retry.delete(home);
          cursor.nextPassAt = 0;
          return 0;
        }
      } catch (error) {
        delivery.report(error);
      }
      const delay = Math.min(5000, retry ? retry.delay * 2 : 250);
      retry = { due: clock.now() + delay, delay };
      cursor.retry.set(home, retry);
    }
    cursor.nextPassAt = Math.min(cursor.nextPassAt, retry.due);
    return 0;
  }

  function schedule(at: number) {
    if (paused || stopped || running || !current || !Number.isFinite(at)) return;
    const now = clock.now();
    // One seek and at most one receipt per turn. Yield even during continuous delivery.
    const due = Math.max(at, seekAfter, now + 10);
    if (cancel && scheduledAt <= due) return;
    cancel?.();
    scheduledAt = due;
    cancel = inWorker(() => clock.schedule(run, due - now));
  }

  function run() {
    cancel = undefined;
    const cursor = current;
    if (paused || stopped || !cursor) return Promise.resolve();
    const deadline = clock.now() + 2000;
    let next = 0;
    running = withRequestDeadline(deadline, () => step(cursor, deadline))
      .then((at) => {
        next = at;
      })
      .catch((error) => {
        // No home was selected. Retain the cursor during a database outage.
        seekAfter = clock.now() + 1000;
        delivery.report(error);
      })
      .finally(() => {
        running = undefined;
        schedule(current === cursor ? Math.min(next, cursor.nextPassAt) : 0);
      });
    return running;
  }

  function wake(index: string) {
    if (paused || stopped || !current || current.index !== index) return;
    // Coalesce changes behind a running seek, including a newly dirty lower home.
    if (running || current.after >= 0) current.nextPassAt = 0;
    schedule(0);
  }

  function pause() {
    paused = true;
    cancel?.();
    cancel = undefined;
    return running ?? Promise.resolve();
  }

  return {
    discover(index: string | undefined) {
      // An explicit paused refresh may replace the active target. Remember it
      // without admitting any work until resume.
      if (stopped) return;
      if (current?.index !== index) {
        cancel?.();
        cancel = undefined;
        current = index ? { index, after: -1, nextPassAt: Infinity, retry: new Map() } : undefined;
      }
      if (!cancel) schedule(0);
    },
    wake,
    pause,
    resume() {
      if (!paused || stopped) return;
      paused = false;
      if (current) wake(current.index);
    },
    stop() {
      stopped = true;
      current = undefined;
      return pause();
    },
  };
}
