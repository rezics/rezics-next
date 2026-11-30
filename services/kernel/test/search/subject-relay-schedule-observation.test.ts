import { expect, mock, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import type { Pool } from 'pg';
import type { RelayProjectionObservation, RelayScheduleObservation } from '../../src/events/relays.ts';

const childFlag = 'REZICS_SUBJECT_SCHEDULE_OBSERVATION_CHILD';

async function until(observed: () => boolean, detail: string) {
  const deadline = performance.now() + 1_000;
  while (!observed()) {
    if (performance.now() >= deadline) throw new Error(detail);
    await Bun.sleep(2);
  }
}

async function observeSchedule() {
  const faulted = 11;
  const independent = 22;
  const queued = 33;
  const faultedHead = '9007199254740993';
  const consumer = 'search_test_subjects_g1';
  const first = { partition_no: faulted, position: faultedHead };
  const second = { partition_no: independent, position: '7' };
  const third = { partition_no: queued, position: '9' };
  let discovered = [first, second];
  mock.module('../../src/events/relay-discovery.ts', () => ({
    createRelayDiscovery: () => async () => new Map([[consumer, discovered]]),
  }));
  mock.module('../../src/events/scheduled-checkpoints.ts', () => ({
    withScheduledRelay: <T>(_pool: Pool, run: () => Promise<T>) => run(),
  }));

  const { startRelays } = await import('../../src/events/relays.ts');
  const outcomes = new Map([
    [faulted, Promise.withResolvers<void>()],
    [independent, Promise.withResolvers<void>()],
    [queued, Promise.withResolvers<void>()],
  ]);
  const heads = new Map([
    [faulted, faultedHead],
    [independent, second.position],
    [queued, third.position],
  ]);
  const events: RelayScheduleObservation[] = [];
  const projections: RelayProjectionObservation[] = [];
  const starts: number[] = [];
  const active = new Set<number>();
  let peak = 0;
  const pool = { options: { max: 3 } } as Pool;
  const scheduler = startRelays(
    pool,
    [
      {
        consumer,
        async run(partition, trace) {
          expect(active.has(partition)).toBe(false);
          active.add(partition);
          starts.push(partition);
          peak = Math.max(peak, active.size);
          trace?.({ phase: 'read' });
          try {
            await outcomes.get(partition)!.promise;
            if (partition === faulted) throw new Error('Injected Subject relay fault');
            trace?.({ phase: 'checkpoint_advanced' });
            return { status: 'read', envelopes: 1, position: BigInt(heads.get(partition)!) };
          } finally {
            active.delete(partition);
          }
        },
      },
    ],
    {
      intervalMs: 2,
      concurrency: 2,
      observeSchedule: (event) => events.push(event),
      observeProjection: (event) => projections.push(event),
    },
  );
  const released = (partition: number, outcome: 'read' | 'failed') =>
    events.some((event) => event.kind === 'release' && event.partition === partition && event.outcome === outcome);
  try {
    await until(() => starts.length === 2, 'The first two Subject homes were not admitted');
    expect(starts).toEqual([faulted, independent]);
    expect(events[0]).toMatchObject({
      kind: 'scan',
      homes: [
        { partition: faulted, through: faultedHead },
        { partition: independent, through: second.position },
      ],
    });
    expect(events[1]).toMatchObject({ kind: 'claim', partition: faulted, through: faultedHead });
    expect(events[2]).toMatchObject({ kind: 'claim', partition: independent, through: second.position });

    discovered = [first, second, third];
    await until(
      () => events.some((event) => event.kind === 'scan' && event.homes.some((home) => home.partition === queued)),
      'The scheduler did not observe the third Subject home',
    );
    expect(
      events.find((event) => event.kind === 'scan' && event.homes.some((home) => home.partition === queued)),
    ).toMatchObject({ kind: 'scan', homes: [{ partition: queued, through: third.position }] });
    expect(starts).toEqual([faulted, independent]);

    discovered = [first, third];
    outcomes.get(independent)!.resolve();
    await until(() => starts.includes(queued), 'The third Subject home did not receive the released slot');
    expect(released(independent, 'read')).toBe(true);
    const independentReleased = events.findIndex(
      (event) => event.kind === 'release' && event.partition === independent,
    );
    const queuedClaimed = events.findIndex((event) => event.kind === 'claim' && event.partition === queued);
    expect(queuedClaimed).toBeGreaterThan(independentReleased);
    expect([...active]).toEqual([faulted, queued]);

    discovered = [];
    outcomes.get(queued)!.resolve();
    await until(() => released(queued, 'read'), 'The third Subject home did not complete independently');
    expect([...active]).toEqual([faulted]);
    outcomes.get(faulted)!.resolve();
    await until(() => released(faulted, 'failed'), 'The faulted Subject home did not release its slot');
    expect(peak).toBe(2);
    expect(starts).toEqual([faulted, independent, queued]);
  } finally {
    const stopped = scheduler.stop();
    for (const outcome of outcomes.values()) outcome.resolve();
    await stopped;
  }
  expect(events.at(-1)).toMatchObject({ kind: 'reset' });
  const firstEvent = events[0]!;
  for (const [offset, event] of events.entries()) {
    expect(event).toMatchObject({ consumer, session: firstEvent.session, sequence: firstEvent.sequence + offset });
    expect(Number.isFinite(event.atMs)).toBe(true);
    if (offset) expect(event.atMs).toBeGreaterThanOrEqual(events[offset - 1]!.atMs);
  }
  expect(projections.map(({ partition, progress }) => [partition, progress.phase])).toEqual([
    [faulted, 'read'],
    [independent, 'read'],
    [independent, 'checkpoint_advanced'],
    [queued, 'read'],
    [queued, 'checkpoint_advanced'],
  ]);
  for (const [sequence, event] of projections.entries()) {
    const claim = events.find((edge) => edge.sequence === event.grantSequence);
    const release = events.find(
      (edge) => edge.kind === 'release' && edge.partition === event.partition && edge.sequence > event.grantSequence,
    );
    expect(event).toMatchObject({ consumer, session: firstEvent.session, sequence, batch: 0 });
    expect(claim).toMatchObject({ kind: 'claim', partition: event.partition });
    expect(release).toBeDefined();
    expect(event.atMs).toBeGreaterThanOrEqual(claim!.atMs);
    expect(event.atMs).toBeLessThanOrEqual(release!.atMs);
  }
}

test('ordinary Subject schedule observations preserve independent progress and a two-slot bound', async () => {
  if (process.env[childFlag] === '1') {
    await observeSchedule();
    return;
  }
  // Bun module mocks are process-wide. Keep the real relay modules visible to the other test files.
  const child = spawnSync(process.execPath, ['--no-env-file', 'test', import.meta.path], {
    env: { ...process.env, [childFlag]: '1' },
    encoding: 'utf8',
    timeout: 5_000,
  });
  if (child.status !== 0) {
    throw new Error(
      `Subject scheduler check failed: ${child.error ?? child.signal ?? child.status}\n${child.stdout}${child.stderr}`,
    );
  }
  expect(child.stderr).toContain('1 pass');
}, 6_000);
