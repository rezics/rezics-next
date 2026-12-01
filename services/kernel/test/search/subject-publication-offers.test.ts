import { expect, test } from 'bun:test';
import { offerSubjectPublications } from './support/subject-publication-offers.ts';

const planned = (key: string, offsetMs: number) => ({ key, title: `Book ${key}`, offsetMs });
const originMs = 1_000;

function manualClock() {
  let now = originMs;
  const waits: { at: number; resolve: () => void }[] = [];
  return {
    now: () => now,
    sleep: (delayMs: number) =>
      new Promise<void>((resolve) => {
        waits.push({ at: now + delayMs, resolve });
      }),
    async reach(offsetMs: number) {
      now = originMs + offsetMs;
      for (const wait of waits.splice(0)) {
        if (wait.at <= now) wait.resolve();
        else waits.push(wait);
      }
      await Promise.resolve();
    },
  };
}

test('Subject offers keep their planned origin, skip at capacity and preserve ledger order after draining', async () => {
  const clock = manualClock();
  const plan = [planned('a', 0), planned('b', 10), planned('c', 20), planned('d', 30)] as const;
  const gates = new Map(['a', 'b', 'd'].map((key) => [key, Promise.withResolvers<{ id: string }>()]));
  const sent: string[] = [];
  const finished = offerSubjectPublications(
    plan,
    ({ key }) => {
      sent.push(key);
      return gates.get(key)!.promise;
    },
    { maxOutstanding: 2, originMs, clock },
  );
  expect(sent).toEqual(['a']);
  await clock.reach(14);
  expect(sent).toEqual(['a', 'b']);
  await clock.reach(20);
  expect(sent).toEqual(['a', 'b']);

  await clock.reach(23);
  gates.get('b')!.resolve({ id: 'book-b' });
  await Promise.resolve();
  await clock.reach(30);
  expect(sent).toEqual(['a', 'b', 'd']);

  await clock.reach(31);
  gates.get('d')!.resolve({ id: 'book-d' });
  await Promise.resolve();
  let drained = false;
  void finished.then(() => {
    drained = true;
  });
  await clock.reach(32);
  expect(drained).toBe(false);
  gates.get('a')!.resolve({ id: 'book-a' });

  expect(await finished).toEqual([
    { planned: plan[0], status: 'completed', sentOffsetMs: 0, completedOffsetMs: 32, book: { id: 'book-a' } },
    { planned: plan[1], status: 'completed', sentOffsetMs: 14, completedOffsetMs: 23, book: { id: 'book-b' } },
    {
      planned: plan[2],
      status: 'skipped',
      reason: 'outstanding-limit',
      sentOffsetMs: null,
      completedOffsetMs: null,
      skippedOffsetMs: 20,
    },
    { planned: plan[3], status: 'completed', sentOffsetMs: 30, completedOffsetMs: 31, book: { id: 'book-d' } },
  ]);
});

test('Subject offer failures yield stable strings without retrying or delaying later arrivals', async () => {
  const clock = manualClock();
  const plan = [planned('async', 0), planned('sync', 5), planned('later', 5)] as const;
  const failure = Promise.withResolvers<string>();
  const sent: string[] = [];
  const finished = offerSubjectPublications(
    plan,
    ({ key }) => {
      sent.push(key);
      if (key === 'async') return failure.promise;
      if (key === 'sync') throw 'request was rejected';
      return Promise.resolve('accepted');
    },
    { maxOutstanding: 2, originMs, clock },
  );
  await clock.reach(5);
  expect(sent).toEqual(['async', 'sync', 'later']);
  await clock.reach(6);
  failure.reject(new TypeError('response failed'));

  expect(await finished).toEqual([
    {
      planned: plan[0],
      status: 'failed',
      sentOffsetMs: 0,
      completedOffsetMs: 6,
      error: 'TypeError: response failed',
    },
    {
      planned: plan[1],
      status: 'failed',
      sentOffsetMs: 5,
      completedOffsetMs: 5,
      error: 'request was rejected',
    },
    { planned: plan[2], status: 'completed', sentOffsetMs: 5, completedOffsetMs: 5, book: 'accepted' },
  ]);
  expect(sent).toEqual(['async', 'sync', 'later']);
});

test('Subject offers validate the complete plan before starting a request', async () => {
  let sent = 0;
  const offer = async () => ++sent;
  const clock = manualClock();
  const options = { maxOutstanding: 1, originMs, clock };
  for (const plan of [
    [planned('a', 1), planned('b', 0)],
    [planned('a', 0), planned('a', 1)],
    [planned('a', 0), planned('b', -1)],
    [planned('a', 0), planned('b', Infinity)],
  ]) {
    await expect(offerSubjectPublications(plan, offer, options)).rejects.toThrow(RangeError);
  }
  await expect(offerSubjectPublications([planned('a', 0)], offer, { ...options, maxOutstanding: 0 })).rejects.toThrow(
    RangeError,
  );
  expect(sent).toBe(0);
});

test('Subject offer clock failure waits for started work before surfacing the failure', async () => {
  const gate = Promise.withResolvers<string>();
  const failure = new Error('synthetic timer stopped');
  const sent: string[] = [];
  const result = offerSubjectPublications(
    [planned('a', 0), planned('b', 1)],
    ({ key }) => {
      sent.push(key);
      return gate.promise;
    },
    { maxOutstanding: 1, originMs, clock: { now: () => originMs, sleep: () => Promise.reject(failure) } },
  );
  let rejected = false;
  void result.catch(() => {
    rejected = true;
  });
  await Promise.resolve();
  expect(rejected).toBe(false);
  gate.resolve('accepted');
  await expect(result).rejects.toBe(failure);
  expect(sent).toEqual(['a']);
});
