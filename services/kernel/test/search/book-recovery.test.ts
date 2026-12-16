import { expect, spyOn, test } from 'bun:test';
import { encodeDiscoveryCursor, decodeDiscoveryCursor, type DiscoveryCursorState } from '../../src/search/cursor.ts';
import type { Admission, JobContext } from '../../src/http/admission.ts';
import { createListenerAdmission } from '../../src/http/listeners.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import { createPublicBookIssuers } from '../../src/search/http/public-book-issuers.ts';
import {
  bookSessionAvailable,
  createBookRankContinuations,
  createStockBookRankOpenings,
} from '../../src/search/http/stock-book-rank-openings.ts';

const job = (signal?: AbortSignal) => ({ deadline: Date.now() + 2_000, ...(signal && { signal }) });
const receiver = (permits = 4, queue = 8, dedicated = true) =>
  createListenerAdmission({ permits, queue, reserved: 1, bearer: 1, returning: 2 }, dedicated);

function issuer(
  enter: ReturnType<typeof createPublicBookIssuers>,
  admission: Admission,
  key: string,
  original: JobContext = job(),
) {
  const position = enter(admission, key, original);
  if (!position || !('issue' in position)) throw new Error('Missing real issuer');
  return position.issue;
}

const share = {
  async check() {
    return true;
  },
  reply() {
    return undefined;
  },
};

test('the full dedicated receiver funds exactly one confirmed First and matching real Next', async () => {
  const admission = receiver(24, 96);
  const enter = createPublicBookIssuers((listener, key) => listener === admission && key === 'known');
  const credits = createBookRankContinuations();
  const open = createStockBookRankOpenings<number, string>();
  const block = Promise.withResolvers<void>();
  const ordinary = Array.from({ length: 23 }, () => admission.run('normal', job(), () => block.promise));
  const reservations = Array.from({ length: 96 }, () => admission.reserveNormalFollower(job()));
  try {
    expect(reservations.every(Boolean)).toBeTrue();
    expect(admission.running.normal).toBe(23);
    expect(admission.waiting).toBe(96);
    for (const stage of ['entry', 'continuation'] as const)
      await expect(admission.run('normal', job(), () => 0, stage)).rejects.toMatchObject({ code: 'overloaded' });
    const cold = issuer(enter, admission, 'unseen');
    expect(await cold.reserve(job())).toBeUndefined();
    cold.finished();
    const first = job();
    const issue = issuer(enter, admission, 'known', first);
    const recovery = await issue.reserve(first);
    if (!recovery) throw new Error('Missing publication turn');
    const before = first.deadline;
    const ring = { current: 1, keys: new Map([[1, crypto.getRandomValues(new Uint8Array(32))]]) };
    const binding = { operation: 'subjects.search', principal: 'anonymous', request: { text: 'known', limit: 1 } };
    const state = {
      release: 'release',
      registry: 'registry',
      queried: {
        consumer: {
          catalogue: null,
          physicalTarget: 'catalogue',
          incarnation: 'fixture',
          consumerGeneration: 'consumer',
          projectionGeneration: 'projection',
          meaningDigest: 'release',
          readDefinition: 'definition',
        },
        snapshot: { kind: 'pit', observation: '0:' + crypto.randomUUID(), pit: 'opaque' },
      },
      retained: { kind: 'complete-book-window', execution: crypto.randomUUID(), consumed: 1 },
      after: [],
    } satisfies DiscoveryCursorState;
    const result = await open('known', admission, first, {
      recovery,
      joinDuringCapture: true,
      share,
      async prepare(permit) {
        return admission.prepare(first, async () => admission.running.normal, permit);
      },
      async read(permit, count, stock) {
        if (stock?.kind !== 'open' || !stock.seal) throw new Error('Missing original stock opening');
        expect(open.enrolling(admission, 'known')).toBeFalse();
        expect(await stock.seal()).toEqual([]);
        expect(count).toBe(24);
        expect(await permit(async () => admission.running.normal, { reserveReturn: true })).toBe(24);
        expect(admission.waiting).toBe(96);
        const signed = await encodeDiscoveryCursor(ring, binding, state);
        credits.issue(admission, 'known', signed, undefined, undefined, issue.proposed());
        return signed;
      },
    });
    issue.finished();
    expect(first.deadline).toBe(before);
    for (let i = 0; i < 64; i++) credits.issue(admission, 'other', 'other-' + i);
    expect(credits.claim(receiver(), 'known', result)).toBeUndefined();
    expect(credits.claim(admission, 'other', result)).toBeUndefined();
    const finish = credits.claim(admission, 'known', result)?.pending?.resume();
    if (!finish?.recovery) throw new Error('Lost real return');
    expect(credits.claim(admission, 'known', result)).toBeUndefined();
    expect(credits.claim(admission, 'other', 'other-32')).toBeUndefined();
    const next = job();
    await finish.recovery
      .run(next, async (permit) => {
        expect(await admission.prepare(next, async () => admission.running.normal, permit)).toBe(24);
        expect(admission.waiting).toBe(96);
        expect(await decodeDiscoveryCursor(ring, binding, result)).toEqual({ ok: true, state });
        expect(await decodeDiscoveryCursor(ring, { ...binding, request: { text: 'other', limit: 1 } }, result)).toEqual(
          { ok: false, reason: 'invalid' },
        );
        enter.published(admission, 'known');
      })
      .finally(finish);
    expect(admission.running.normal).toBe(23);
    expect(admission.waiting).toBe(96);
    expect(enter.replacing(admission, 'known')).toBeFalse();
    await expect(recovery.run(job(), async () => {})).rejects.toThrow();
  } finally {
    reservations.forEach((release) => release?.());
    block.resolve();
    await Promise.all(ordinary);
  }
  expect([admission.running.normal, admission.waiting]).toEqual([0, 0]);
});

test('a missing winner or absent Next never advances the pair or holds up another predicate indefinitely', async () => {
  const admission = receiver();
  const enter = createPublicBookIssuers(() => true);
  const calls: string[] = [];
  const first = issuer(enter, admission, 'first');
  const grant = await first.reserve(job());
  if (!grant) throw new Error('Missing turn');
  const pending = await grant.run(job(), async () => {
    calls.push('real First');
    return first.proposed();
  });
  first.finished();
  const second = issuer(enter, admission, 'other');
  const next = second.reserve(job());
  expect(admission.running.normal).toBe(0);
  expect(admission.waiting).toBe(1);
  const other = await next;
  if (!other) throw new Error('A missing return blocked a live request');
  expect(pending.resume().recovery).toBeUndefined();
  expect(enter.replacing(admission, 'first')).toBeFalse();
  await other.run(job(), async () => calls.push('different First'));
  second.finished();
  for (let i = 0; i < 5; i++) {
    const attempt = issuer(enter, admission, 'first');
    const slot = await attempt.reserve(job());
    if (!slot) throw new Error('No new turn');
    await slot.run(job(), async () => calls.push('no winner'));
    attempt.finished();
  }
  expect(calls).toEqual(['real First', 'different First', ...Array(5).fill('no winner')]);
  expect([admission.running.normal, admission.waiting]).toEqual([0, 0]);
  for (const other of [receiver(2), receiver(4, 8, false)]) {
    const ordinary = issuer(enter, other, 'cold');
    expect(other.publicationReserved).toBeFalse();
    expect(await ordinary.reserve(job())).toBeUndefined();
    ordinary.finished();
  }
});

test('paid distinct predicates advance FIFO after physical release and one failed successor cannot jump them', async () => {
  const admission = receiver(4, 6);
  const enter = createPublicBookIssuers(() => true);
  const a = issuer(enter, admission, 'A');
  const grant = await a.reserve(job());
  if (!grant) throw new Error('No initial grant');
  const failed = Promise.withResolvers<void>();
  const order: string[] = [];
  const inFlight = grant.run(job(), async () => {
    order.push('A');
    await failed.promise;
    throw new ProblemError('index_not_ready');
  });
  const b = issuer(enter, admission, 'B');
  const c = issuer(enter, admission, 'C');
  const d = issuer(enter, admission, 'D');
  const e = issuer(enter, admission, 'E');
  const abort = new AbortController();
  const waitingB = b.reserve(job());
  const waitingC = c.reserve(job(abort.signal));
  const waitingD = d.reserve(job());
  const waitingE = e.reserve(job());
  const successor = enter(admission, 'A', job());
  if (!successor || !('wait' in successor)) throw new Error('Missing funded successor');
  expect(admission.waiting).toBe(5);
  abort.abort();
  enter.published(admission, 'E');
  expect(await waitingC).toBeUndefined();
  expect(await waitingE).toBeUndefined();
  c.finished();
  expect(admission.waiting).toBe(3);
  a.finished();
  const replacement = await successor.wait;
  if (!replacement) throw new Error('Missing retry after early exit');
  expect(await replacement.reserve(job())).toBeUndefined();
  replacement.finished();
  expect([admission.running.normal, admission.waiting]).toEqual([1, 2]);
  expect(order).toEqual(['A']);
  failed.resolve();
  await expect(inFlight).rejects.toMatchObject({ code: 'index_not_ready' });
  const turnB = await waitingB;
  if (!turnB) throw new Error('B missed its turn');
  const offered = await turnB.run(job(), async () => {
    order.push('B');
    return b.proposed();
  });
  b.finished();
  const done = offered.resume();
  if (!done.recovery) throw new Error('No returning reader');
  await expect(
    done.recovery
      .run(job(), async () => {
        order.push('B Next');
        throw new ProblemError('forbidden');
      })
      .finally(done),
  ).rejects.toMatchObject({ code: 'forbidden' });
  const turnD = await waitingD;
  if (!turnD) throw new Error('D missed its turn');
  await turnD.run(job(), async () => order.push('D'));
  d.finished();
  expect(order).toEqual(['A', 'B', 'B Next', 'D']);
  expect([admission.running.normal, admission.waiting]).toEqual([0, 0]);
});

test('publication cannot be stolen by normal queue drain, bearer or funded returns', async () => {
  const admission = receiver(3, 4);
  const enter = createPublicBookIssuers(() => true);
  const issue = issuer(enter, admission, 'A');
  const turn = await issue.reserve(job());
  if (!turn) throw new Error('Missing turn');
  const gate = Promise.withResolvers<void>();
  const begin = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const waiter = Promise.withResolvers<void>();
  const work = admission.run('normal', job(), async (permit) => {
    await permit(
      async () => {
        begin.resolve();
        await release.promise;
      },
      { reserveReturn: true },
    );
    expect(admission.running.normal).toBeLessThanOrEqual(3);
  });
  const block = admission.run('normal', job(), () => gate.promise);
  await begin.promise;
  const ordinary = admission.run('normal', job(), () => waiter.promise);
  const queued = admission.run('normal', job(), () => 'ordinary');
  const publishing = turn.run(job(), async () => {
    expect(admission.running.normal).toBe(3);
    expect(await admission.verify(job(), false, async () => admission.running.bearer)).toBe(1);
    release.resolve();
    await Bun.sleep(0);
    expect(admission.waiting).toBe(2);
    waiter.resolve();
    await Promise.all([ordinary, queued, work]);
    expect(admission.running.normal).toBe(2);
  });
  try {
    await publishing;
  } finally {
    issue.finished();
    gate.resolve();
    waiter.resolve();
    release.resolve();
    await Promise.all([block, work, queued, ordinary]);
  }
  expect([admission.running.normal, admission.waiting]).toEqual([0, 0]);
});

test('a failed eight-member stock opening keeps independent replies and bounds retry concurrency', async () => {
  for (const bounded of [false, true]) {
    const admission = receiver(12, 24);
    const open = createStockBookRankOpenings<number, number>();
    const prepared: number[] = [];
    const reads: number[] = [];
    let current = 0;
    let peak = 0;
    const clients = Array.from({ length: 8 }, (_, id) => {
      const original = job();
      return open('vacant:A', admission, original, {
        ...(bounded && { limited: { key: 'A' } }),
        share,
        joinDuringCapture: true,
        prepare: (permit) =>
          admission.prepare(
            original,
            async () => {
              prepared.push(id);
              return id;
            },
            permit,
          ),
        async read(_permit, member, opening) {
          if (id === 0) {
            if (opening?.kind !== 'open' || !opening.seal) throw new Error('Invalid leader');
            expect(await opening.seal()).toHaveLength(7);
            throw new ProblemError('index_not_ready');
          }
          expect(opening).toBeUndefined();
          reads.push(member);
          peak = Math.max(peak, ++current);
          await Bun.sleep(2);
          current--;
          if (member === 3) throw new ProblemError('forbidden');
          return member;
        },
      });
    });
    const results = await Promise.allSettled(clients);
    expect(results[0]).toMatchObject({ status: 'rejected', reason: { code: 'index_not_ready' } });
    expect(results[3]).toMatchObject({ status: 'rejected', reason: { code: 'forbidden' } });
    for (let i = 1; i < 8; i++) {
      if (i !== 3) expect(results[i]).toEqual({ status: 'fulfilled', value: i });
      expect(prepared.filter((id) => id === i)).toHaveLength(2);
    }
    expect(reads.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(peak).toBe(bounded ? 1 : 7);
    await Bun.sleep(0);
    expect([admission.running.normal, admission.waiting]).toEqual([0, 0]);
  }
});

test('duplicate stock leaders and followers pay, cancel and reselect before preparing a stale read', async () => {
  const admission = receiver(5, 4);
  const open = createStockBookRankOpenings<string, string>();
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  let published = false;
  const executed: string[] = [];
  const visit = (name: string, key = 'A', signal?: AbortSignal) =>
    open('vacant:' + key, admission, job(signal), {
      limited: { key, published: () => published },
      share,
      joinDuringCapture: true,
      async prepare() {
        executed.push(name);
        return name;
      },
      async read(_permit, id, opening) {
        if (opening?.kind !== 'open' || !opening.seal) throw new Error('Expected a stock opening');
        await opening.seal();
        if (id === 'first') {
          started.resolve();
          await finish.promise;
        }
        return id;
      },
    });
  const first = visit('first');
  await started.promise;
  const controller = new AbortController();
  const cancelled = Promise.allSettled([
    visit('left', 'A', controller.signal),
    visit('left too', 'A', controller.signal),
  ]);
  expect(admission.waiting).toBe(2);
  controller.abort();
  expect((await cancelled).map((r) => r.status)).toEqual(['rejected', 'rejected']);
  expect(admission.waiting).toBe(0);
  const stale = Promise.allSettled(Array.from({ length: 4 }, (_, i) => visit('waiting ' + i)));
  expect(admission.waiting).toBe(4);
  await expect(visit('overflow')).rejects.toMatchObject({ code: 'overloaded' });
  expect(await visit('independent', 'B')).toBe('independent');
  expect(executed).toEqual(['first', 'independent']);
  published = true;
  finish.resolve();
  expect(await first).toBe('first');
  for (const result of await stale) {
    expect(result.status).toBe('rejected');
    if (result.status === 'rejected') expect(result.reason).toBe(bookSessionAvailable);
  }
  expect(executed).toEqual(['first', 'independent']);
  await Bun.sleep(0);
  expect([admission.running.normal, admission.waiting]).toEqual([0, 0]);
});

test('a delayed timer cannot transfer an expired publication turn to the late signed return', async () => {
  const admission = receiver();
  const enter = createPublicBookIssuers(() => true);
  const first = issuer(enter, admission, 'A');
  const grant = await first.reserve(job());
  if (!grant) throw new Error('No protected First');
  const pending = await grant.run(job(), async () => first.proposed());
  first.finished();
  const other = issuer(enter, admission, 'B');
  const waiting = other.reserve(job());
  // Advance wall and monotonic time before the already-scheduled timeout can fire.
  Bun.sleepSync(55);
  expect(pending.resume().recovery).toBeUndefined();
  expect(await waiting).toBeDefined();
  other.finished();
  expect([admission.running.normal, admission.waiting]).toEqual([0, 0]);
});

test('stock already waiting for a Normal grant reselects a later publication before any native preparation', async () => {
  const admission = receiver(3, 4);
  let ready = false;
  let prepared = 0;
  const enter = createPublicBookIssuers(() => !ready);
  const open = createStockBookRankOpenings<void, void>();
  const hold = Promise.withResolvers<void>();
  const occupied = [0, 1].map(() => admission.run('normal', job(), () => hold.promise));
  const stale = Promise.allSettled(
    [0, 1, 2, 3].map(() =>
      open('vacant:known', admission, job(), {
        limited: { key: 'known', published: () => ready },
        async prepare() {
          prepared++;
        },
        async read() {
          throw new Error('Stale opening touched a native rank');
        },
      }),
    ),
  );
  try {
    expect([admission.running.normal, admission.waiting]).toEqual([2, 4]);
    const first = issuer(enter, admission, 'known');
    const grant = await first.reserve(job());
    if (!grant) throw new Error('A stale roster blocked the issuer');
    const pending = await grant.run(job(), async () => first.proposed());
    first.finished();
    const done = pending.resume();
    if (!done.recovery) throw new Error('Missing return turn');
    await done.recovery
      .run(job(), async () => {
        ready = true;
        enter.published(admission, 'known');
      })
      .finally(done);
    expect(admission.waiting).toBe(4);
  } finally {
    hold.resolve();
    await Promise.all(occupied);
  }
  for (const result of await stale) {
    expect(result.status).toBe('rejected');
    if (result.status === 'rejected') expect(result.reason).toBe(bookSessionAvailable);
  }
  expect(prepared).toBe(0);
  expect([admission.running.normal, admission.waiting]).toEqual([0, 0]);
});

test('an expired waiter cannot evict the active replacement lane for the same predicate', async () => {
  const admission = receiver();
  const open = createStockBookRankOpenings<void, void>();
  const clock = spyOn(Date, 'now').mockReturnValue(10_000);
  const start = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const replacement = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const visit = (prefix: string, read: () => Promise<void>, original = job()) =>
    open(prefix + 'A', admission, original, { limited: { key: 'A' }, prepare: async () => {}, read });
  try {
    const first = visit('stock:', () => {
      start.resolve();
      return release.promise;
    });
    await start.promise;
    const expired = Promise.allSettled([visit('vacant:', async () => {}, { deadline: 10_100 })]);
    expect(admission.waiting).toBe(1);
    clock.mockReturnValue(10_200);
    release.resolve();
    // Run after handoff, before the expired waiter unwinds in its own microtask.
    for (let i = 0; i < 100 && admission.waiting; i++) await Promise.resolve();
    expect(admission.waiting).toBe(0);
    const active = visit('stock:', () => {
      replacement.resolve();
      return finish.promise;
    });
    await replacement.promise;
    expect((await expired)[0]!.status).toBe('rejected');
    const next = visit('vacant:', async () => {});
    const queued = admission.waiting;
    finish.resolve();
    await Promise.all([first, active, next]);
    expect(queued).toBe(1);
    expect(admission.waiting).toBe(0);
  } finally {
    release.resolve();
    finish.resolve();
    clock.mockRestore();
  }
});
