import { expect, test } from 'bun:test';
import { Admission, type AdmissionYield, type JobContext } from '../../src/http/admission.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { createBookOwnerReadiness } from '../../src/search/book-owner-readiness.ts';

test('a cancelled or unadmitted waiter cannot decide a Book owner observation for its peers', async () => {
  const admission = new Admission({ permits: 2, reserved: 0, queue: 8 });
  const original = Promise.withResolvers<void>();
  const parked = Promise.withResolvers<void>();
  const cancelled = new AbortController();
  const readDeadlines: number[] = [];
  const shared = createBookOwnerReadiness(async () => {
    readDeadlines.push(deadlineFor(1000));
    if (readDeadlines.length === 1) await original.promise;
    return readDeadlines.length;
  });
  const read = (job: JobContext, waitStarted?: () => void, admit?: AdmissionYield) =>
    admission.run('normal', job, (wait) =>
      shared.observe('book', ['review'], {
        job,
        wait: (work) => {
          waitStarted?.();
          return wait(work);
        },
        admit: admit ?? ((work) => admission.run('normal', job, work)),
      }),
    );

  const now = Date.now();
  const first = read({ deadline: now + 3000 });
  const gone = read({ deadline: now + 6000, signal: cancelled.signal });
  const losing = read({ deadline: now + 5000 }, undefined, async () => {
    throw new Error('Permit refused before the owner read');
  });
  const live = read({ deadline: now + 4000 }, parked.resolve);
  const lost = expect(losing).rejects.toThrow('Permit refused before the owner read');
  const aborted = expect(gone).rejects.toThrow('Follower cancelled');
  try {
    await parked.promise;
    cancelled.abort(new Error('Follower cancelled'));
    await aborted;
    expect(readDeadlines).toEqual([now + 3000]);
    expect(admission.running.normal).toBe(1);
    original.resolve();
    await lost;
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
      admit: (read) => admission.run('normal', firstJob, read),
    }),
  );
  const next = admission.run('normal', nextJob, (wait) =>
    shared.observe('book', ['review'], {
      job: nextJob,
      wait: (read) => {
        parked.resolve();
        return wait(read);
      },
      admit: (read) => admission.run('normal', nextJob, read),
    }),
  );
  const aborted = expect(next).rejects.toThrow('Caller left during readiness');
  try {
    await parked.promise;
    firstRead.resolve();
    await nextStarted.promise;
    cancelled.abort(new Error('Caller left during readiness'));
    await aborted;
    let drained = false;
    const closing = shared.drain().then(() => (drained = true));
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(drained).toBe(false);
    expect(admission.running.normal).toBe(1);
    nextRead.resolve();
    await closing;
    expect(admission.running.normal).toBe(0);
  } finally {
    firstRead.resolve();
    nextRead.resolve();
    await Promise.allSettled([first, next]);
    await shared.drain();
  }
});
