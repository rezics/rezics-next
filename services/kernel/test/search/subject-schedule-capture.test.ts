import { expect, test } from 'bun:test';
import type { RelayProjectionObservation, RelayScheduleObservation } from '../../src/events/relays.ts';
import {
  currentSubjectProjectionObservation,
  currentSubjectScheduleObservation,
  withSubjectScheduleObservation,
} from '../../src/search/subject-schedule-observation.ts';
import { createSubjectScheduleCapture, observeIndependentSubjectGrant } from './support/subject-schedule-capture.ts';

const base = (sequence: number) => ({ consumer: 'search_subjects_g1', session: 'runner', sequence, atMs: sequence });
const reset = (sequence: number): RelayScheduleObservation => ({ ...base(sequence), kind: 'reset' });
const scan = (sequence: number, homes: number): RelayScheduleObservation => ({
  ...base(sequence),
  kind: 'scan',
  homes: Array.from({ length: homes }, (_, partition) => ({ partition, through: '1' })),
});

test('the installed starter observation remains local to its asynchronous fixture', async () => {
  const first = createSubjectScheduleCapture();
  const second = createSubjectScheduleCapture();
  const firstProjection = projection(0);
  const resumeFirst = Promise.withResolvers<void>();
  const pending = withSubjectScheduleObservation(
    first.observe,
    async () => {
      await resumeFirst.promise;
      expect(currentSubjectScheduleObservation()).toBe(first.observe);
      expect(currentSubjectProjectionObservation()).toBe(first.observeProjection);
      currentSubjectScheduleObservation()?.(reset(1));
      currentSubjectProjectionObservation()?.(firstProjection);
    },
    first.observeProjection,
  );
  try {
    expect(currentSubjectScheduleObservation()).toBeUndefined();
    await withSubjectScheduleObservation(second.observe, async () => {
      await Promise.resolve();
      expect(currentSubjectScheduleObservation()).toBe(second.observe);
      expect(currentSubjectProjectionObservation()).toBeUndefined();
      currentSubjectScheduleObservation()?.(reset(2));
    });
  } finally {
    resumeFirst.resolve();
    await pending;
  }
  expect(currentSubjectScheduleObservation()).toBeUndefined();
  expect(currentSubjectProjectionObservation()).toBeUndefined();
  expect(first.snapshot().events).toEqual([reset(1)]);
  expect(first.snapshot().projections).toEqual({ events: [firstProjection], dropped: 0 });
  expect(second.snapshot().events).toEqual([reset(2)]);
  expect(second.snapshot().projections).toBeUndefined();
});

test('Subject capture retains the most recent events in arrival order across runner sessions', () => {
  const capture = createSubjectScheduleCapture({ maxEvents: 3, maxHomes: 10 });
  capture.observe(reset(0));
  capture.observe(scan(1, 1));
  const nextSession = { ...reset(0), session: 'replacement' };
  capture.observe(nextSession);
  capture.observe({ ...reset(1), session: nextSession.session });
  capture.observe({ ...reset(2), session: nextSession.session });

  const before = performance.now();
  const sampled = capture.snapshot();
  expect(sampled.sampledAtMs).toBeGreaterThanOrEqual(before);
  expect(sampled.sampledAtMs).toBeLessThanOrEqual(performance.now());
  expect(sampled.events.map(({ session, sequence }) => [session, sequence])).toEqual([
    ['replacement', 0],
    ['replacement', 1],
    ['replacement', 2],
  ]);
  expect(sampled.dropped).toBe(2);
});

test('Subject capture drops a whole prefix to stay under the total scan-home limit', () => {
  const capture = createSubjectScheduleCapture({ maxEvents: 8, maxHomes: 3 });
  capture.observe(scan(0, 2));
  capture.observe(reset(1));
  capture.observe(scan(2, 2));

  const sampled = capture.snapshot();
  expect(sampled.events).toEqual([reset(1), scan(2, 2)]);
  expect(sampled.dropped).toBe(1);
  const observedScan = sampled.events[1];
  if (observedScan?.kind !== 'scan') throw new Error('Expected a sampled scan');
  observedScan.homes.length = 0;
  expect(capture.snapshot().events).toEqual([reset(1), scan(2, 2)]);

  capture.observe(scan(3, 4));
  expect(capture.snapshot()).toMatchObject({ events: [], dropped: 4 });
  capture.observe(reset(4));
  expect(capture.snapshot()).toMatchObject({ events: [reset(4)], dropped: 4 });
});

function projection(sequence: number, session = 'runner'): RelayProjectionObservation {
  return {
    ...base(sequence),
    session,
    atMs: performance.now(),
    grantSequence: 4,
    batch: 1,
    partition: 7,
    progress: { phase: 'read' },
  };
}

test('Subject capture retains projection phases independently on the worker clock', () => {
  const capture = createSubjectScheduleCapture({ maxEvents: 2, maxHomes: 2, maxProjectionEvents: 2 });
  capture.observe(reset(0));
  capture.observe(scan(1, 2));
  expect(capture.snapshot().projections).toBeUndefined();

  capture.observeProjection(projection(0));
  const retained = [projection(1), projection(0, 'replacement')];
  for (const event of retained) capture.observeProjection(event);
  const sampled = capture.snapshot();
  expect(sampled.events).toEqual([reset(0), scan(1, 2)]);
  expect(sampled.dropped).toBe(0);
  expect(sampled.projections).toEqual({ events: retained, dropped: 1 });
  expect(sampled.projections?.events.every(({ atMs }) => atMs <= sampled.sampledAtMs)).toBe(true);

  capture.observe(scan(2, 3));
  sampled.projections!.events.pop();
  Reflect.set(sampled.projections!.events[0]!.progress, 'phase', 'mutated');
  expect(capture.snapshot()).toMatchObject({
    events: [],
    dropped: 3,
    projections: { events: retained, dropped: 1 },
  });
});

const claim = (sequence: number, partition: number, through: string) =>
  ({ ...base(sequence), kind: 'claim', partition, through }) as const;
const release = (
  sequence: number,
  partition: number,
  outcome: Extract<RelayScheduleObservation, { kind: 'release' }>['outcome'] = 'read',
) => ({ ...base(sequence), kind: 'release', partition, outcome }) as const;
const held = claim(4, 10, '20');
const other = { home: 12, birthPosition: 35n };
const independent = claim(6, other.home, '35');
const independentRelease = release(8, other.home);
const overlap = [held, { ...scan(5, 1), consumer: 'another_consumer' }, independent, scan(7, 1), independentRelease];
const observeOverlap = (events: RelayScheduleObservation[], target = other) =>
  observeIndependentSubjectGrant({ events, dropped: 3, sampledAtMs: 10 }, held, 5.5, target);

test('Subject overlap retains the contiguous held and independent grants on the worker clock', () => {
  expect(observeOverlap([reset(3), ...overlap, release(9, held.partition)])).toEqual({
    intervalMs: [5.5, 8],
    heldClaim: held,
    independentClaim: independent,
    independentRelease,
    observations: overlap,
  });
});

test.each([
  ['an evicted held claim', overlap.slice(1)],
  ['a mismatched held claim', [{ ...held, through: '19' }, ...overlap.slice(1)]],
  ['a raw sequence gap before the independent release', overlap.filter((event) => event.sequence !== 5)],
  ['a held grant released first', [...overlap.slice(0, 3), release(7, held.partition), independentRelease]],
  ['a scheduler reset', [...overlap.slice(0, 3), reset(7), independentRelease]],
  ['a runner session change', [...overlap.slice(0, 3), { ...scan(7, 1), session: 'replacement' }, independentRelease]],
  ['an unrelated home', [...overlap.slice(0, 2), claim(6, 13, '35'), scan(7, 1), release(8, 13)]],
  [
    'an independent grant below the exact Book birth',
    [...overlap.slice(0, 2), { ...independent, through: '34' }, ...overlap.slice(3)],
  ],
  [
    'an independent grant which started before the held sample',
    [...overlap.slice(0, 2), { ...independent, atMs: 5 }, ...overlap.slice(3)],
  ],
  ['a non-read independent release', [...overlap.slice(0, 4), release(8, other.home, 'busy')]],
  ['an independent release beyond the sample', [...overlap.slice(0, 4), { ...independentRelease, atMs: 11 }]],
] satisfies [string, RelayScheduleObservation[]][])('Subject overlap is unobservable with %s', (_name, events) => {
  expect(observeOverlap(events)).toBeUndefined();
});

test('Subject overlap requires distinct homes', () => {
  expect(observeOverlap(overlap, { ...other, home: held.partition })).toBeUndefined();
});
