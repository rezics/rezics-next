import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { inspectWorkerHealth, publishWorkerHealth } from '../../src/composition/worker-health.ts';
import {
  observeRelayHealth,
  registerPageObservation,
  registerRelayObservation,
} from '../../src/events/relay-health.ts';
import { startPageService } from '../../src/work/registry.ts';

test('shutdown waits for the outstanding native page and retires its observation', async () => {
  const pool = new Pool();
  const health = observeRelayHealth(pool);
  const page = Promise.withResolvers<boolean>();
  let calls = 0;
  const service = startPageService(pool, { consumer: 'library_account_erasure', activeMs: 0, idleMs: 250 }, () => {
    calls++;
    return page.promise;
  });
  const stopping = service.stop();
  try {
    expect(health.snapshot(Date.now())[0]?.state).toBe('unknown');
    page.resolve(true);
    await stopping;
    expect(calls).toBe(1);
    expect(health.snapshot(Date.now())).toEqual([]);
  } finally {
    page.resolve(false);
    await stopping;
    health.close();
    await pool.end();
  }
});

test('a live polling process cannot cover a stalled relay or a stale peer executor', async () => {
  const main = new Pool();
  const relations = new Pool();
  const primary = observeRelayHealth(main);
  const peer = observeRelayHealth(relations);
  const temporary = resolve(import.meta.dir, '../../../../.temp');
  mkdirSync(temporary, { recursive: true });
  const directory = mkdtempSync(resolve(temporary, 'worker-health-'));
  const target = { file: resolve(directory, 'status'), run: crypto.randomUUID() };
  const local = publishWorkerHealth(target, 'main', primary);
  const remote = publishWorkerHealth(target, 'relations', peer);
  try {
    const now = Date.now();
    for (const name of ['semantic_links', 'semantic_subject_page_publication'])
      registerRelayObservation(relations, name, 100, false)!.observation.poll([], now);
    for (const name of ['effects', 'semantic_provider_review', 'rating_classification_ballot'])
      registerRelayObservation(main, name, 100, false)!.observation.poll([], now);
    const dynamic = registerRelayObservation(main, 'search_example', 100, false)!;
    const observer = dynamic.observation;
    const waiting = [{ partition_no: 7, oldest_pending_at: new Date(now - 70_000) }];
    observer.poll(waiting, now - 61_000);
    observer.failure('apply', now - 1_000);
    observer.poll(waiting, now);
    observer.dependencies(1, 1, now);
    expect(primary.snapshot(now).at(-1)).toMatchObject({
      dependencyCheck: { checked: 1, blocked: 1 },
      state: 'stalled',
      failures: 1,
      pendingHomes: 1,
      lastFailure: { kind: 'apply' },
    });
    observer.progress(now, 2);
    expect(primary.snapshot(now).at(-1)?.state).toBe('stalled');
    observer.progress(now, new Set([7]));
    expect(primary.snapshot(now).at(-1)?.state).toBe('working');
    observer.pause(true);
    expect(primary.snapshot(now).at(-1)?.state).toBe('paused');
    observer.pause(false);
    expect(primary.snapshot(now).at(-1)?.state).toBe('unknown');
    observer.poll([], now);
    expect(primary.snapshot(now).at(-1)?.state).toBe('idle');
    expect(primary.snapshot(now + 60_000).at(-1)?.state).toBe('unavailable');
    dynamic.retire();
    expect(primary.snapshot(now)).toHaveLength(3);
    const lifecycle = registerPageObservation(main, 'main_lifecycle', () => ({ stalledHomes: 1 }))!;
    lifecycle.observation.settle(now, false);
    local.start();
    remote.start();
    expect(inspectWorkerHealth(target.file, true)).toMatchObject({ ready: true, lagging: ['main_lifecycle'] });
    expect(inspectWorkerHealth(target.file, false).ready).toBe(false);
    expect(inspectWorkerHealth(target.file, true, now + 30_000).stale).toEqual(['main', 'relations']);
    const replacement = publishWorkerHealth({ ...target, run: crypto.randomUUID() }, 'main', primary);
    try {
      replacement.start();
      expect(inspectWorkerHealth(target.file, true).stale).toEqual(['relations']);
    } finally {
      replacement.stop();
    }
  } finally {
    local.stop();
    remote.stop();
    rmSync(directory, { recursive: true, force: true });
    await Promise.all([main.end(), relations.end()]);
  }
});
