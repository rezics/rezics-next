import { expect, test } from 'bun:test';
import { Admission } from '../../src/http/admission.ts';
import type { JobContext } from '../../src/http/job.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { createBookOwnerReadiness } from '../../src/search/book-owner-readiness.ts';

test('cancellation before the funded return leaves the Book owner read to a live peer', async () => {
  const admission = new Admission({ permits: 2, reserved: 0, queue: 8, returning: 3 });
  const original = Promise.withResolvers<void>();
  const parked = Promise.withResolvers<void>();
  const cancelled = new AbortController();
  const abortOnReturn = new AbortController();
  const readDeadlines: number[] = [];
  const shared = createBookOwnerReadiness(async () => {
    readDeadlines.push(deadlineFor(1000));
    if (readDeadlines.length === 1) await original.promise;
    return readDeadlines.length;
  });
  const read = (job: JobContext, waitStarted?: () => void, handoff?: () => void) =>
    admission.run('normal', job, (wait) =>
      shared.observe('book', ['review'], {
        job,
        wait: (work, options) => {
          waitStarted?.();
          return wait(async () => {
            const result = await work();
            handoff?.();
            return result;
          }, options);
        },
      }),
    );

  const now = Date.now();
  const first = read({ deadline: now + 3000 });
  const gone = read({ deadline: now + 6000, signal: cancelled.signal });
  const losing = read({ deadline: now + 5000, signal: abortOnReturn.signal }, undefined, () => {
    abortOnReturn.abort(new Error('Cancelled before the funded return'));
  });
  const live = read({ deadline: now + 4000 }, parked.resolve);
  const lost = losing.catch((error: unknown) => error);
  const aborted = gone.catch((error: unknown) => error);
  try {
    await parked.promise;
    cancelled.abort(new Error('Follower cancelled'));
    expect(await aborted).toHaveProperty('message', 'Follower cancelled');
    expect(readDeadlines).toEqual([now + 3000]);
    expect(admission.running.normal).toBe(1);
    original.resolve();
    expect(await lost).toHaveProperty('message', 'Cancelled before the funded return');
    expect(await first).toBe(1);
    expect(await live).toBe(2);
    expect(readDeadlines).toEqual([now + 3000, now + 4000]);
  } finally {
    original.resolve();
    await Promise.allSettled([first, gone, losing, live]);
  }
});

test('Book owner shutdown drains a shared read even after its last caller leaves', async () => {
  const admission = new Admission({ permits: 2, reserved: 0, queue: 8 });
  const firstRead = Promise.withResolvers<void>();
  const nextRead = Promise.withResolvers<void>();
  const nextStarted = Promise.withResolvers<void>();
  const parked = Promise.withResolvers<void>();
  const cancelled = new AbortController();
  let reads = 0;
  const shared = createBookOwnerReadiness(async () => {
    if (++reads === 1) return firstRead.promise;
    nextStarted.resolve();
    return nextRead.promise;
  });
  const deadline = Date.now() + 4000;
  const firstJob = { deadline };
  const nextJob = { deadline, signal: cancelled.signal };
  const first = admission.run('normal', firstJob, (wait) =>
    shared.observe('book', ['review'], {
      job: firstJob,
      wait,
    }),
  );
  const next = admission.run('normal', nextJob, (wait) =>
    shared.observe('book', ['review'], {
      job: nextJob,
      wait: (read, options) => {
        parked.resolve();
        return wait(read, options);
      },
    }),
  );
  const aborted = next.catch((error: unknown) => error);
  try {
    await parked.promise;
    firstRead.resolve();
    await nextStarted.promise;
    cancelled.abort(new Error('Caller left during readiness'));
    let drained = false;
    const closing = shared.drain().then(() => (drained = true));
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(drained).toBe(false);
    expect(admission.running.normal).toBe(1);
    nextRead.resolve();
    expect(await aborted).toHaveProperty('message', 'Caller left during readiness');
    await closing;
    expect(admission.running.normal).toBe(0);
  } finally {
    firstRead.resolve();
    nextRead.resolve();
    await Promise.allSettled([first, next]);
    await shared.drain();
  }
});

test('a funded Book owner observation returns through a subsequently full normal FIFO', async () => {
  const admission = new Admission({ permits: 2, reserved: 0, queue: 2, normalQueue: 2, returning: 1 });
  const firstRead = Promise.withResolvers<void>();
  const followerParked = Promise.withResolvers<void>();
  const releaseNative = Promise.withResolvers<void>();
  const queuedNative = Promise.withResolvers<void>();
  let reads = 0;
  const shared = createBookOwnerReadiness(async () => {
    if (++reads === 1) await firstRead.promise;
    return reads;
  });
  const job = { deadline: Date.now() + 3000 };
  const first = admission.run('normal', job, (wait) => shared.observe('book', ['review'], { job, wait }));
  const follower = admission.run('normal', job, (permit) =>
    shared.observe('book', ['review'], {
      job,
      wait: (work, options) =>
        permit(() => {
          followerParked.resolve();
          return work();
        }, options),
    }),
  );
  const nativeJobs: Promise<void>[] = [];
  try {
    await followerParked.promise;
    nativeJobs.push(admission.run('normal', job, () => releaseNative.promise));
    nativeJobs.push(
      admission.run('normal', job, () => {
        queuedNative.resolve();
        return releaseNative.promise;
      }),
    );
    expect(admission.waitingNormal).toBe(1);
    await expect(admission.run('normal', job, () => Promise.resolve())).rejects.toMatchObject({
      admission: { reason: 'lane_queue_full', stage: 'entry' },
    });
    firstRead.resolve();
    expect(await first).toBe(1);
    await queuedNative.promise;
    expect(reads).toBe(1);
    releaseNative.resolve();
    expect(await follower).toBe(2);
    await shared.drain();
  } finally {
    firstRead.resolve();
    releaseNative.resolve();
    await Promise.allSettled([first, follower, ...nativeJobs]);
  }
});

test.each([
  { hasQueuedNativeWork: () => true, returning: 1 },
  { hasQueuedNativeWork: () => false, returning: 0 },
])('unfunded or queued Book owner work stays on the acquired permit', async ({ hasQueuedNativeWork, returning }) => {
  const admission = new Admission({ permits: 2, reserved: 0, queue: 8, returning });
  const firstRead = Promise.withResolvers<void>();
  const firstStarted = Promise.withResolvers<void>();
  let reads = 0;
  const shared = createBookOwnerReadiness(async () => {
    const index = ++reads;
    if (index === 1) {
      firstStarted.resolve();
      await firstRead.promise;
    }
    return index;
  });
  const job = { deadline: Date.now() + 1000 };
  const first = admission.run('normal', job, (wait) => shared.observe('book', ['review'], { job, wait }));
  await firstStarted.promise;
  const second = admission.run('normal', job, (wait) =>
    shared.observe('book', ['review'], { job, wait, hasQueuedNativeWork }),
  );
  try {
    expect(await second).toBe(2);
    expect(admission.waitingNormal).toBe(0);
  } finally {
    firstRead.resolve();
    await Promise.allSettled([first, second]);
    await shared.drain();
  }
});
