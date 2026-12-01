import { expect, test } from 'bun:test';
import {
  importCatalogueLinkRelayObservers,
  importCatalogueLinkTraceEnabled,
  importCatalogueLinkTraceLines,
} from '../../src/semantic/import-catalogue-link-trace.ts';

const walk = { REZICS_WALK_IMPORT_CATALOGUE: '1', REZICS_WALK_STACK_SLOT: '0' };
const optedIn = { ...walk, REZICS_WALK_TRACE_LINKS: '1' };

test('link tracing requires explicit admission to a development catalogue walk', () => {
  expect(importCatalogueLinkTraceEnabled(optedIn)).toBe(true);
  for (const env of [
    walk,
    { ...optedIn, NODE_ENV: 'production' },
    { ...optedIn, REZICS_WALK_IMPORT_CATALOGUE: '0' },
    { ...optedIn, REZICS_WALK_STACK_SLOT: undefined },
  ]) {
    expect(importCatalogueLinkRelayObservers('semantic_links', env)).toEqual({});
  }
});

test('link tracing limits relay observations and retains only complete private log records', () => {
  const entries: object[] = [];
  const trace = importCatalogueLinkRelayObservers('semantic_links', optedIn, (entry) => entries.push(entry));
  const scan = { kind: 'scan', session: 'test', sequence: 0, atMs: 0, homes: [] } as const;
  trace.observeSchedule?.({ ...scan, consumer: 'effects', homes: [] });
  trace.observeSchedule?.({ ...scan, consumer: 'semantic_links', homes: [] });
  trace.observeSchedule?.({ ...scan, consumer: 'semantic_links', homes: [], atMs: 999 });
  trace.observeSchedule?.({
    ...scan,
    consumer: 'semantic_links',
    homes: Array.from({ length: 6 }, (_, partition) => ({ partition, through: '10' })),
  });
  const projection = {
    session: 'test',
    sequence: 2,
    grantSequence: 1,
    batch: 0,
    consumer: 'semantic_links',
    partition: 1,
    atMs: 15,
    progress: { phase: 'checkpoint_advanced' },
  } as const;
  for (let index = 0; index < 2_501; index++) trace.observeProjection?.(projection);
  expect(entries).toHaveLength(2_500);
  expect(entries[0]).toMatchObject({ channel: 'schedule', homeCount: 0 });
  expect(entries[1]).toMatchObject({ channel: 'schedule', homeCount: 6 });
  expect((entries[1] as { homes: unknown[] }).homes).toHaveLength(5);
  expect(entries[2]).toMatchObject({ channel: 'projection', ...projection });

  expect(
    importCatalogueLinkTraceLines(
      'Reviewed link trace clipped head\nordinary diagnostic\nReviewed link trace {"channel":"checkpoint"}\nReviewed link trace partial tail',
      true,
    ),
  ).toBe('Reviewed link trace {"channel":"checkpoint"}');
});
