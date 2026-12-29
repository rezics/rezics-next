import { afterAll, expect, spyOn, test } from 'bun:test';
import { channel } from 'node:diagnostics_channel';
import type { PoolClient } from 'pg';
import { createPool } from '../src/database/pool.ts';
import { Admission } from '../src/http/admission.ts';
import { ADMISSION_LIMITS } from '../src/http/admission-limits.ts';
import { claimBookDetailAdmission, issueBookDetailAdmission } from '../src/http/book-detail-admission.ts';
import { createListenerAdmission } from '../src/http/listeners.ts';
import { createApp, REQUEST_DEADLINE_MS } from '../src/http/app.ts';
import { ProblemError } from '../src/http/problem.ts';
import openingAdmission from '../src/access/gates/opening-admission.sql';
import { searchRoutes } from '../src/search/http/routes.ts';
import { linksCaughtUp } from '../src/semantic/link-freshness.ts';
import { observeSql } from './content/support/sql-observer.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(databaseUrl);
afterAll(() => pool.end());

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
}
const later = () => ({ deadline: Date.now() + 5000 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test('default admission bounds native work, health checks and bearer verification', () => {
  expect(ADMISSION_LIMITS).toEqual({ permits: 8, reserved: 2, bearer: 4, queue: 32 });
});

test('at most eight jobs run at once and waiters start in arrival order', async () => {
  const admission = new Admission();
  const blocker = gate();
  const order: number[] = [];
  const jobs = Array.from({ length: 11 }, (_, n) =>
    admission.run('normal', later(), async () => {
      order.push(n);
      if (n < 8) await blocker.opened;
      return n;
    }),
  );
  await settle();
  expect(admission.running).toEqual({ normal: 8, reserved: 0, bearer: 0 });
  expect(admission.waiting).toBe(3);
  expect(order).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  blocker.open();
  expect(await Promise.all(jobs)).toEqual(Array.from({ length: 11 }, (_, n) => n));
  expect(order).toEqual(Array.from({ length: 11 }, (_, n) => n));
  expect(admission.running).toEqual({ normal: 0, reserved: 0, bearer: 0 });
});

test('a full queue is refused at once as overloaded with Retry-After', async () => {
  const admission = new Admission();
  const blocker = gate();
  const held = Array.from({ length: 8 + 32 }, () => admission.run('normal', later(), () => blocker.opened));
  await settle();
  expect(admission.waiting).toBe(32);
  const started = Date.now();
  const refused = await admission.run('normal', later(), async () => 'ran').catch((error: unknown) => error);
  expect(Date.now() - started).toBeLessThan(1000);
  expect(refused).toBeInstanceOf(ProblemError);
  expect(refused).toMatchObject({ code: 'overloaded', headers: { 'retry-after': '1' } });
  blocker.open();
  await Promise.all(held);
});

test('a configured normal queue preserves reserved permits and the shared waiting limit', async () => {
  for (const normalQueue of [0, 2]) {
    const admission = new Admission({ permits: 2, reserved: 1, queue: 3, normalQueue });
    const blocker = gate();
    const normal = Array.from({ length: 2 + normalQueue }, () =>
      admission.run('normal', later(), () => blocker.opened),
    );
    const reserved = [admission.run('reserved', later(), () => blocker.opened)];
    try {
      expect(admission.running).toEqual({ normal: 2, reserved: 1, bearer: 0 });
      expect(admission.waiting).toBe(normalQueue);
      await expect(admission.run('normal', later(), async () => {})).rejects.toMatchObject({
        code: 'overloaded',
        headers: { 'retry-after': '1' },
      });
      await expect(admission.verify(later(), true, async () => 'unexpected checkout')).rejects.toMatchObject({
        admission: { stage: 'capacity_check', reason: 'lane_queue_full' },
      });
      for (let i = normalQueue; i < 3; i++) reserved.push(admission.run('reserved', later(), () => blocker.opened));
      expect(admission.waiting).toBe(3);
      await expect(admission.run('reserved', later(), async () => {})).rejects.toMatchObject({ code: 'overloaded' });
    } finally {
      blocker.open();
      await Promise.all([...normal, ...reserved]);
    }
    expect(admission.waiting).toBe(0);
    expect(admission.running).toEqual({ normal: 0, reserved: 0, bearer: 0 });
  }
});

test('a waiter leaves the queue when its deadline passes or its client goes away', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const blocker = gate();
  const holder = admission.run('normal', later(), () => blocker.opened);
  let ran = false;
  const expired = admission
    .run('normal', { deadline: Date.now() + 40 }, async () => {
      ran = true;
    })
    .catch((error: unknown) => error);
  const client = new AbortController();
  const abandoned = admission
    .run('normal', { deadline: Date.now() + 5000, signal: client.signal }, async () => {
      ran = true;
    })
    .catch((error: unknown) => error);
  await settle();
  expect(admission.waiting).toBe(2);
  client.abort();
  expect(await abandoned).toMatchObject({ name: 'AbortError' });
  expect(admission.waiting).toBe(1);
  expect(await expired).toMatchObject({ code: 'overloaded' });
  expect(admission.waiting).toBe(0);
  const gone = new AbortController();
  gone.abort();
  expect(
    await admission.run('normal', { deadline: Date.now() + 5000, signal: gone.signal }, async () => 1).catch((e) => e),
  ).toMatchObject({ name: 'AbortError' });
  expect(await admission.run('normal', { deadline: Date.now() - 1 }, async () => 1).catch((e) => e)).toMatchObject({
    code: 'overloaded',
  });
  blocker.open();
  await holder;
  expect(ran).toBe(false);
  expect(admission.running).toEqual({ normal: 0, reserved: 0, bearer: 0 });
});

test('a failed job gives its permit back', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 1 });
  const failure = new Error('job failed');
  expect(await admission.run('normal', later(), () => Promise.reject(failure)).catch((e) => e)).toBe(failure);
  expect(await admission.run('normal', later(), async () => 'next')).toBe('next');
  expect(admission.running).toEqual({ normal: 0, reserved: 0, bearer: 0 });
});

test('subject freshness polling yields its normal permit between database checks', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 2 });
  const seen = [{ partition: 0, epoch: 2_147_483_647, position: 999_999_999_999_999_999n }];
  const subject = '00000000-0000-7000-8000-000000000001';
  let yielded = 0;
  const caughtUp = await admission.run('normal', later(), async (yieldPermit) => {
    expect(admission.running.normal).toBe(1);
    const ready = await linksCaughtUp(pool, seen, subject, Date.now() + 1000, [], async (wait) => {
      const result = await yieldPermit(async () => {
        expect(admission.running.normal).toBe(0);
        const waited = await wait();
        expect(admission.running.normal).toBe(0);
        yielded += 1;
        return waited;
      });
      expect(admission.running.normal).toBe(1);
      return result;
    });
    expect(admission.running.normal).toBe(1);
    return ready;
  });
  expect(caughtUp).toBe(false);
  expect(yielded).toBeGreaterThan(0);
  expect(admission.running).toEqual({ normal: 0, reserved: 0, bearer: 0 });
});

test('health checks use a reserved permit and checkout while resource work is saturated', async () => {
  const admission = new Admission();
  const blocker = gate();
  const held = Array.from({ length: 8 + 32 }, () => admission.run('normal', later(), () => blocker.opened));
  await settle();
  const healthPool = createPool(databaseUrl, { max: 1 });
  const leased: PoolClient[] = [];
  try {
    for (let index = 0; index < pool.options.max; index++) leased.push(await pool.connect());
    const app = createApp({ pool, healthPool, admission });
    const health = await app.handle(new Request('http://kernel.test/health'));
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok' });
    expect(admission.running.reserved).toBe(0);
  } finally {
    leased.forEach((client) => client.release());
    await healthPool.end();
    blocker.open();
    await Promise.all(held);
  }
});

test('a request carries a deadline two seconds from its arrival and its client signal', async () => {
  expect(REQUEST_DEADLINE_MS()).toBe(2000);
  const seen: { deadline: number; aborted: boolean }[] = [];
  const app = createApp({ pool }).get('/probe/deadline', ({ job }) => {
    seen.push({ deadline: job.deadline, aborted: job.signal?.aborted ?? true });
    return { ok: true };
  });
  const before = Date.now();
  const response = await app.handle(new Request('http://kernel.test/probe/deadline'));
  const after = Date.now();
  expect(response.status).toBe(200);
  expect(seen).toHaveLength(1);
  expect(seen[0]!.deadline).toBeGreaterThanOrEqual(before + 2000);
  expect(seen[0]!.deadline).toBeLessThanOrEqual(after + 2000);
  expect(seen[0]!.aborted).toBe(false);
});

test('an overloaded request is served as a problem document', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 0 });
  const blocker = gate();
  const holder = admission.run('normal', later(), () => blocker.opened);
  const app = createApp({ pool, admission }).get('/probe/work', ({ admission: lanes, job }) =>
    lanes.run('normal', job, async () => ({ ok: true })),
  );
  const logger = spyOn(console, 'error').mockImplementation(() => {});
  const decisions: unknown[] = [];
  const capture = (decision: unknown) => decisions.push(decision);
  const rejections = channel('rezics.http.admission.rejection');
  rejections.subscribe(capture);
  try {
    await expect(admission.run('normal', later(), () => 'unreachable')).rejects.toMatchObject({ code: 'overloaded' });
    expect(decisions).toEqual([]);
    const response = await app.handle(new Request('http://kernel.test/probe/work'));
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('1');
    const problem = await response.json();
    expect(problem).toMatchObject({ code: 'overloaded', retryable: true, effect_status: 'not_applicable' });
    expect(logger).toHaveBeenCalledTimes(1);
    const record = JSON.parse(String(logger.mock.calls[0]?.[0]));
    expect(record).toMatchObject({
      request_id: problem.request_id,
      method: 'GET',
      code: 'overloaded',
      admission: { lane: 'normal', stage: 'entry', reason: 'shared_queue_full' },
    });
    expect(record).not.toHaveProperty('stack');
    expect(decisions).toEqual([{ lane: 'normal', stage: 'entry', reason: 'shared_queue_full' }]);
    expect(problem).not.toHaveProperty('admission');
  } finally {
    rejections.unsubscribe(capture);
    logger.mockRestore();
    blocker.open();
    await holder;
  }
});

function bookSearchRequest() {
  return new Request('http://kernel.test/v1/subjects:search', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      representation: 'discovery-v1',
      text: 'Book',
      filter: {
        and: [
          { type: { in: ['schema:Book'] } },
          { statement: { property: 'schema:keywords', in: ['00000000-0000-7000-8000-000000000001'] } },
          { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
        ],
      },
    }),
  });
}

test('mounted Book Search reads the current platform opening only when admitted', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 1 });
  const busy = gate();
  const running = admission.run('normal', later(), () => busy.opened);
  const first = admission.run('normal', later(), () => 'oldest');
  const app = searchRoutes(createApp({ pool, admission }), {
    pool,
    routeKey: new Uint8Array(32).fill(13),
    issueBookDetailAdmission,
  });
  const trace = observeSql(pool);
  const openings = () =>
    trace.records.filter(({ statement }) => statement.includes(openingAdmission.sql.trim().replace(/;$/, '')));
  const search = () => app.handle(bookSearchRequest());
  try {
    const overloaded = await search();
    expect(overloaded.status).toBe(503);
    expect(await overloaded.json()).toMatchObject({ code: 'overloaded' });
    expect(admission.waiting).toBe(1);
    expect(openings()).toHaveLength(0);
    busy.open();
    expect(await first).toBe('oldest');
    const response = await search();
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'platform_closed' });
    expect(openings()).toHaveLength(1);
  } finally {
    busy.open();
    await running;
    await trace.close();
  }
});

test('Search and ordinary reads keep independent capacity under pressure', async () => {
  const admission = createListenerAdmission({
    permits: 2,
    searchPermits: 1,
    bearer: 2,
    reserved: 1,
    queue: 2,
    returning: 2,
  });
  const search = admission.search!;
  const busy = gate();
  const held = [
    search.run('normal', later(), () => busy.opened),
    search.run('normal', later(), () => busy.opened),
    search.run('bearer', later(), () => busy.opened),
  ];
  const app = searchRoutes(
    createApp({ pool, admission }).get('/probe/read', { detail: { hide: true } }, ({ admission: lanes, job }) =>
      lanes.run('normal', job, () => ({ ok: true })),
    ),
    { pool, routeKey: new Uint8Array(32).fill(13), issueBookDetailAdmission },
  );
  try {
    expect(search.waiting).toBe(1);
    const signed = bookSearchRequest();
    signed.headers.set('authorization', 'Bearer refused');
    for (const request of [bookSearchRequest(), signed, new Request('http://kernel.test/v1/subjects:suggest?q=Book')]) {
      const response = await app.handle(request);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ code: 'overloaded' });
    }
    const read = await app.handle(new Request('http://kernel.test/probe/read'));
    expect(await read.json()).toEqual({ ok: true });
    expect(await admission.verify(later(), true, async () => 'verified')).toBe('verified');
    expect(admission.waiting).toBe(0);
  } finally {
    busy.open();
    await Promise.all(held);
  }
  expect(search.waiting).toBe(0);
  expect(search.running).toEqual({ normal: 0, bearer: 0, reserved: 0 });

  const ordinary = gate();
  const readers = Array.from({ length: 2 }, () => admission.run('normal', later(), () => ordinary.opened));
  try {
    const response = await app.handle(bookSearchRequest());
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'platform_closed' });
    expect(admission.waiting).toBe(1);
    const credit = issueBookDetailAdmission(search, 'confirmed', ['book'])!;
    expect(claimBookDetailAdmission(admission, credit, 'other')).toBe(false);
    expect(claimBookDetailAdmission(admission, credit, 'book')).toBe(true);
    expect(claimBookDetailAdmission(admission, credit, 'book')).toBe(false);
  } finally {
    ordinary.open();
    await Promise.all(readers);
  }
});

test('bearer, native and health permits are independent and native waiters can displace queued bearers', async () => {
  const admission = new Admission({ permits: 1, reserved: 2, bearer: 2, queue: 1 });
  const blocker = gate();
  const held = [admission.run('normal', later(), () => blocker.opened)];
  held.push(...Array.from({ length: 2 }, () => admission.run('bearer', later(), () => blocker.opened)));
  const untouched = admission.run('bearer', later(), () => 'verified').catch((e) => e);
  expect(admission.running).toEqual({ normal: 1, reserved: 0, bearer: 2 });
  expect(admission.waiting).toBe(1);
  const native = admission.run('normal', later(), () => 'served');
  expect(await untouched).toMatchObject({ code: 'overloaded', headers: { 'retry-after': '1' } });
  expect(await admission.run('reserved', later(), () => 'healthy')).toBe('healthy');
  blocker.open();
  expect(await native).toBe('served');
  await Promise.all(held);
});

test('cancellation and displacement retain the order of all other waiters', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, bearer: 1, queue: 5 });
  const blocker = gate();
  const held = (['normal', 'reserved', 'bearer'] as const).map((lane) =>
    admission.run(lane, later(), () => blocker.opened),
  );
  const open: string[] = [];
  const cancelled = new AbortController();
  const firstBearer = admission.run('bearer', later(), () => open.push('first bearer'));
  const firstNormal = admission.run('normal', later(), () => open.push('first normal'));
  const secondBearer = admission
    .run('bearer', { ...later(), signal: cancelled.signal }, () => open.push('cancelled bearer'))
    .catch((error: unknown) => error);
  const thirdBearer = admission.run('bearer', later(), () => open.push('third bearer'));
  const lastBearer = admission
    .run('bearer', later(), () => open.push('displaced bearer'))
    .catch((error: unknown) => error);
  const lastNormal = admission.run('normal', later(), () => open.push('last normal'));
  cancelled.abort();
  expect(admission.waiting).toBe(4);
  blocker.open();
  const [, , reason, , displaced] = await Promise.all([
    firstBearer,
    firstNormal,
    secondBearer,
    thirdBearer,
    lastBearer,
    lastNormal,
    ...held,
  ]);
  expect(reason).toBe(cancelled.signal.reason);
  expect(displaced).toMatchObject({ code: 'overloaded' });
  expect(open.filter((name) => name.endsWith('bearer'))).toEqual(['first bearer', 'third bearer']);
  expect(open.filter((name) => name.endsWith('normal'))).toEqual(['first normal', 'last normal']);
  expect(admission.waiting).toBe(0);
  expect(admission.running).toEqual({ normal: 0, reserved: 0, bearer: 0 });
});

test('a native-bound bearer rechecks capacity when verification starts', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, bearer: 1, queue: 1 });
  let reads = 0;
  const verification = admission.verify(later(), true, async () => ++reads);
  // The credential owns its bearer slot. Native demand arrives before its callback starts.
  const heldNormal = gate();
  const normal = admission.run('normal', later(), () => heldNormal.opened);
  const queued = admission.run('normal', later(), async () => {});
  try {
    await expect(verification).rejects.toMatchObject({ code: 'overloaded' });
    expect(reads).toBe(0);
  } finally {
    heldNormal.open();
    await Promise.all([normal, queued]);
  }
});
