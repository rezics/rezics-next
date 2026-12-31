import { expect, spyOn, test } from 'bun:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool } from 'pg';
import { withConnection } from '../../src/database/pool.ts';
import { composeAccessApplication } from '../../src/composition/access.ts';
import type { NativeEffect } from '../../src/events/effects.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import type { WorkContext, WorkService } from '../../src/work/registry.ts';
import { handleRoute } from '../../src/access/handle-route.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { SUBJECT_ADOPTED, SUBJECT_REVISED } from '../../src/semantic/events.ts';
import {
  ACCOUNT_DISCOVERY_IDLE_MS as IDLE,
  ACCOUNT_DISCOVERY_START_DELAY_MS as START,
  ACCOUNT_DISCOVERY_STEP_MS as STEP,
  ACCOUNT_DISCOVERY_RETRY_MS as RETRY,
  ACCOUNT_DISCOVERY_MAX_RETRY_MS as MAX_RETRY,
  registerAccountDiscoveryWork,
  type AccountDiscoveryTimers,
} from '../../src/access/account-discovery-work.ts';

function fixture() {
  composeAccessApplication();
  let now = 0;
  const scheduled = new Map<() => Promise<void>, number>();
  const time: AccountDiscoveryTimers = {
    now: () => now,
    schedule(run, delay) {
      const timer = AsyncLocalStorage.bind(run);
      scheduled.set(timer, now + delay);
      return () => {
        scheduled.delete(timer);
      };
    },
  };
  const homes: number[] = [];
  const subjectHomes: number[] = [];
  const coverageHomes: number[] = [];
  const pendingCoverage = new Set<number>();
  const firstStatements: string[] = [];
  let statements = 0,
    held = 0,
    peak = 0,
    attempts = 0;
  let failure: Error | undefined;
  let beforeQuery: (() => Promise<void>) | undefined;
  const pool = {
    options: { max: 10 },
    totalCount: 0,
    idleCount: 0,
    waitingCount: 0,
    async connect() {
      attempts++;
      if (failure) throw failure;
      peak = Math.max(peak, ++held);
      let coverageHome: number | undefined;
      return {
        async query(statement: string | { text: string; values?: number[] }, args: number[] = []) {
          const sql = typeof statement === 'string' ? statement : statement.text;
          if (typeof statement !== 'string') args = statement.values ?? [];
          statements++;
          if (sql.includes('UPDATE core.history_event_consumer')) return { rows: [], rowCount: 1 };
          if (firstStatements.length < 8) firstStatements.push(sql);
          if (sql.startsWith('SELECT route, account_id') && sql.includes('account_discovery_claim_intent'))
            homes.push(args[0]! / 16);
          if (sql.includes('AND input_key=$2') && String(args[1]) === '["scope","subject"]')
            subjectHomes.push(args[0]!);
          await beforeQuery?.();
          if (
            sql.includes('SELECT * FROM semantic.public_filter_privacy_pending') &&
            !sql.includes('AND input_key=$2')
          ) {
            coverageHome = args[0];
            coverageHomes.push(args[0]!);
          }
          if (sql === 'COMMIT' && coverageHome !== undefined) pendingCoverage.delete(coverageHome);
          if (sql.startsWith('SELECT partition_no FROM semantic.public_filter_privacy_pending')) {
            const next = [...pendingCoverage].filter((home) => home >= args[0]!).sort((a, b) => a - b)[0];
            return { rows: next === undefined ? [] : [{ partition_no: next }], rowCount: next === undefined ? 0 : 1 };
          }
          const rows = sql.includes('SELECT epoch,write_state')
            ? [{ epoch: 1, write_state: 'active' }]
            : sql.includes('SELECT enrollment_generation')
              ? [{ enrollment_generation: '1' }]
              : [];
          return { rows, rowCount: rows.length };
        },
        release() {
          held--;
        },
      };
    },
  };
  let native: NativeEffect[] = [];
  let start!: () => WorkService | Promise<WorkService>;
  registerAccountDiscoveryWork(
    {
      pool,
      clock: () => new Date(now),
      addNativeEffects(value: NativeEffect[]) {
        native = value;
      },
      addService(value: typeof start) {
        start = value;
      },
    } as unknown as WorkContext,
    time,
  );
  const redrive = native.find((item) => item.name === 'account_discovery_redrive')!;
  let position = 0n;
  async function admitNative(type: string, data: unknown, subject?: string) {
    const effect = native.find((item) => item.types.includes(type));
    if (!effect) throw new Error('No native wake for ' + type);
    const event = { id: crypto.randomUUID(), type, subject, data } as CloudEvent;
    const envelope = { partition: 0, position: ++position, epoch: 1, events: [event] };
    await withConnection(pool as unknown as Pool, (client) =>
      effect.admit(client, event, { envelope, eventSeq: 0, workflowId: effectWorkflowId(envelope, 0, effect.name) }),
    );
  }
  return {
    pool,
    homes,
    subjectHomes,
    coverageHomes,
    firstStatements,
    pendingCoverage,
    start: () => start(),
    stats: () => ({ statements, held, peak, attempts }),
    fail: (error?: Error) => {
      failure = error;
    },
    pause: (run?: () => Promise<void>) => {
      beforeQuery = run;
    },
    // A previously queued delivery wakes the same service even during pool failure.
    wake: (home = 37) =>
      redrive.run!({
        type: 'com.rezics.access.account-updated.v1',
        data: { accountId: newId(home * 16) },
      } as CloudEvent),
    admitNative,
    registration: (kind: string, accountId: string, handle?: string) =>
      admitNative('com.rezics.access.' + kind + '.v1', { accountId, ...(handle && { handle }) }),
    admitVisibility: (home: number, visibility: 'hidden' | 'visible') =>
      admitNative('com.rezics.subject.visibility_changed.v1', { id: newId(home * 16), visibility }),
    next: () => Math.min(...scheduled.values()),
    async advance(ms: number) {
      const end = now + ms;
      while (scheduled.size) {
        const [run, at] = [...scheduled.entries()].sort((a, b) => a[1] - b[1])[0]!;
        if (at > end) break;
        now = at;
        scheduled.delete(run);
        await run();
      }
      now = end;
    },
  };
}

test('empty indexed recovery idles, source wakes one home, and a missed wake at the last home is recovered', async () => {
  const f = fixture();
  expect(f.stats().attempts).toBe(0);
  const service = await f.start();
  await f.wake(); // Even a boot-time event respects the startup grace.
  await f.advance(START - 1);
  expect(f.stats().attempts).toBe(0);
  await f.advance(1 + STEP);
  expect(f.homes).toEqual([37]);
  expect(f.stats().statements).toBe(10);
  expect(f.firstStatements.map((sql) => sql.trim().split(/\s+/).slice(0, 2).join(' '))).toEqual([
    'SELECT route,',
    'SELECT route,',
    'BEGIN',
    'SET LOCAL',
    'SELECT epoch,write_state',
    'SELECT enrollment_generation::text',
    'SELECT *',
    'COMMIT',
  ]);
  await f.advance(IDLE - STEP);
  expect(f.homes).toEqual([37]);
  await f.admitVisibility(42, 'visible');
  await f.advance(0);
  expect(f.homes).toEqual([37]);
  await Promise.all([f.admitVisibility(42, 'hidden'), f.admitVisibility(42, 'hidden')]);
  await f.advance(0);
  expect(f.subjectHomes).toEqual([42]);
  f.pendingCoverage.add(4095);
  await f.advance(STEP);
  expect(f.homes).toEqual([37, 4095]);
  expect(f.pendingCoverage.size).toBe(0);
  await service.stop();
  expect(f.next()).toBe(Infinity);
});

test('committed selection changes wake the exact home during idle, including under pool pressure', async () => {
  const f = fixture();
  const service = await f.start();
  await f.advance(START);
  const subject = newId(1797 * 16);
  const adoption = { id: subject, kind: 'adopt', revision: 8 };
  const moderation = 'com.rezics.subject.statement_visibility_changed.v1';
  const visibility = (id: string, mode: string) => ({
    id,
    candidate: newId(routeOf(id)!),
    visibility: mode,
    security_revision: 3,
  });
  await f.admitNative(SUBJECT_REVISED, { ...adoption, kind: 'propose' }, subject);
  await f.admitNative(moderation, visibility(subject, 'visible'), subject);
  expect(f.next()).toBe(START + IDLE);
  f.pool.waitingCount = 1;
  f.pendingCoverage.add(1); // A global seek would visit another home first.
  f.pendingCoverage.add(1797);
  await f.admitNative(SUBJECT_REVISED, adoption, subject);
  await f.admitNative(SUBJECT_REVISED, adoption, subject);
  await f.advance(0);
  expect(f.coverageHomes).toEqual([1797]);
  expect([...f.pendingCoverage]).toEqual([1]);
  expect(f.next()).toBe(START + IDLE);
  f.pool.waitingCount = 0;
  const hidden = newId(3 * 16);
  await f.admitNative(
    SUBJECT_ADOPTED,
    { context: newId(0), property: 'schema:wordCount', mode: 'replace', revision: 8, head: 1 },
    newId(2 * 16),
  );
  await f.admitNative(moderation, visibility(hidden, 'hidden'));
  await f.admitNative('com.rezics.statement.retracted.v1', { candidate: newId(4 * 16), revision: 8 }, newId(4 * 16));
  // Whole-Subject moderation must retain its own scope even for the same home.
  await f.admitVisibility(3, 'hidden');
  await f.advance(4 * STEP);
  expect(f.coverageHomes).toEqual([1797, 2, 3, 4]);
  expect(f.subjectHomes).toEqual([3]);
  expect(f.homes).toEqual([]);
  expect(f.stats()).toMatchObject({ peak: 1, held: 0 });
  await service.stop();
});

test('pool pressure admits live Source barriers ahead of ordinary recovery on one serial connection', async () => {
  const f = fixture(),
    service = await f.start();
  f.pool.totalCount = 9;
  await f.advance(START);
  expect(f.stats().attempts).toBe(1);
  expect(f.homes).toEqual([]);
  f.pool.idleCount = 1;
  f.pool.waitingCount = 1;
  await f.wake();
  await f.advance(RETRY);
  expect(f.stats().attempts).toBe(2);
  expect(f.homes).toEqual([]);
  // The public reads waiting for Subject coverage cannot release their own barrier.
  await f.admitVisibility(42, 'hidden');
  await f.advance(RETRY);
  expect(f.subjectHomes).toEqual([42]);
  expect(f.homes).toEqual([]);
  f.pendingCoverage.add(4095);
  await f.advance(STEP);
  expect(f.homes).toEqual([4095]);
  expect(f.pendingCoverage.size).toBe(0);
  f.pool.waitingCount = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.pause(() => gate);
  const inFlight = f.advance(RETRY);
  await Promise.resolve();
  await f.wake();
  let stopped = false;
  const stop = service.stop().then(() => {
    stopped = true;
  });
  await Promise.resolve();
  expect(stopped).toBe(false);
  release();
  await Promise.all([inFlight, stop]);
  expect(f.stats()).toMatchObject({ peak: 1, held: 0 });
  expect(f.next()).toBe(Infinity);
});

test.each([
  new Error('timeout exceeded when trying to connect'),
  Object.assign(new Error('connection lost'), { code: '08006' }),
  Object.assign(new Error('too many connections'), { code: '53300' }),
  Object.assign(new Error('statement timeout'), { code: '57014' }),
])('unavailability backs off exponentially, wakeups cannot bypass it, success resets it: %s', async (error) => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  const f = fixture(),
    service = await f.start();
  try {
    f.fail(error);
    await f.advance(START);
    let delay = RETRY;
    for (let i = 0; i < 8; i++) {
      const attempts = f.stats().attempts;
      await f.wake(0);
      await f.advance(delay - 1);
      expect(f.stats().attempts).toBe(attempts);
      await f.advance(1);
      expect(f.stats().attempts).toBe(attempts + 1);
      delay = Math.min(delay * 2, MAX_RETRY);
    }
    f.fail();
    await f.advance(delay);
    expect(f.homes).toEqual([0]);
    f.fail(error);
    await f.wake(0);
    await f.advance(STEP);
    const next = f.next();
    await f.advance(RETRY - 1);
    expect(f.next()).toBe(next);
    await f.advance(1);
    expect(f.next()).toBe(next + 2 * RETRY);
  } finally {
    await service.stop();
    log.mockRestore();
  }
});

test.each([new Error('private query and Account data'), new TypeError('unexpected driver defect'), null])(
  'unexpected query faults retain the original wake home and recover with bounded delay: %s',
  async (error) => {
    const log = spyOn(console, 'error').mockImplementation(() => {});
    const f = fixture(),
      service = await f.start();
    try {
      await f.wake(37);
      f.pause(async () => {
        throw error;
      });
      await f.advance(START);
      let delay = RETRY;
      for (let i = 0; i < 8; i++) {
        const attempts = f.stats().attempts;
        await Promise.all([f.wake(38), f.wake(38)]);
        await f.advance(delay - 1);
        expect(f.stats().attempts).toBe(attempts);
        await f.advance(1);
        expect(f.stats().attempts).toBe(attempts + 1);
        delay = Math.min(delay * 2, MAX_RETRY);
      }
      expect(new Set(f.homes)).toEqual(new Set([37]));
      expect(log.mock.calls[0]).toEqual([
        'Account discovery redrive failed',
        { home: 37, source: 'wake', reason: 'unexpected', retryInMs: RETRY },
      ]);
      expect(log.mock.calls.at(-1)?.[1]).toMatchObject({ retryInMs: MAX_RETRY });
      f.pause();
      await f.advance(delay + 2 * STEP);
      expect(f.homes.slice(-2)).toEqual([37, 38]);
      expect(f.stats()).toMatchObject({ peak: 1, held: 0 });
      await f.wake(39);
      const resumedAt = f.next();
      f.pause(async () => {
        throw error;
      });
      await f.advance(STEP);
      expect(f.next()).toBe(resumedAt + RETRY);
    } finally {
      await service.stop();
      log.mockRestore();
    }
    expect(f.next()).toBe(Infinity);
  },
);

test('stop drains a failing query and cancels its pending recovery', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  const f = fixture(),
    service = await f.start();
  try {
    let reject!: (error: Error) => void;
    const gate = new Promise<void>((_, fail) => {
      reject = fail;
    });
    f.pause(() => gate);
    const inFlight = f.advance(START);
    await Promise.resolve();
    let stopped = false;
    const stopping = service.stop().then(() => {
      stopped = true;
    });
    await Promise.resolve();
    expect(stopped).toBe(false);
    reject(new Error('query failed during shutdown'));
    await Promise.all([inFlight, stopping]);
    const attempts = f.stats().attempts;
    await f.wake();
    await f.advance(MAX_RETRY);
    expect(f.stats()).toMatchObject({ attempts, peak: 1, held: 0 });
    expect(f.next()).toBe(Infinity);
  } finally {
    await service.stop();
    log.mockRestore();
  }
});

test('registration wakes the account and the independently routed claim during idle recovery', async () => {
  const f = fixture();
  const service = await f.start();
  try {
    await f.advance(START + STEP);
    expect(f.homes).toEqual([]);
    const handle = 'newreader';
    const claim = partitionOf(handleRoute(handle));
    const home = (claim + 1) % 4096;
    const accountId = newId(home * 16);
    await f.registration('handle-reserved', accountId, handle);
    await f.registration('actor-pending', accountId);
    await f.registration('handle-claimed', accountId, handle);
    await f.registration('actor-activated', accountId);
    const changed = (claim + 2) % 4096;
    await f.admitNative('com.rezics.access.account-updated.v1', { accountId: newId(changed * 16) });
    await f.advance(STEP * 3);
    expect(f.homes).toEqual([claim, home, changed]);
    await f.registration('registration-handle-released', accountId, handle);
    await f.advance(STEP);
    expect(f.homes).toEqual([claim, home, changed, claim]);
    expect(f.stats().peak).toBe(1);
  } finally {
    await service.stop();
  }
});
