import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  countedSample,
  countedViolations,
  type CountedCheck,
  type CountedValues,
} from '../../kernel/test/support/growth-counters.ts';
import { ImportSession } from '../src/runtime/import-session.ts';
import {
  applyRetentionOnDatabase,
  buildRetentionPlan,
  listRetentionOnDatabase,
  retentionCatalog,
} from '../src/ops/retention/retention.ts';
import { RUN_TABLES, RunStore, type SourceProjection } from '../src/runtime/run-store.ts';
import { createSqliteProbe } from './support/sqlite-growth.ts';
import { complete, snapshot, staged } from './support/retention-growth.ts';

const source = 'wikidata';
const unrelated = 'bangumi';
const constant: CountedCheck = {
  read: (value: unknown) => value as CountedValues,
  bounds: { 'sqlite statements': 'constant', 'sqlite returned rows': 'constant' },
  slack: {
    'sqlite statements': { absolute: 2, relative: 0.1 },
    'sqlite returned rows': { absolute: 2, relative: 0.1 },
  },
};
const linear: CountedCheck = {
  read: (value: unknown) => value as CountedValues,
  bounds: { 'sqlite statements': 'linear', 'sqlite returned rows': 'linear' },
  slack: {
    'sqlite statements': { absolute: 8, relative: 0.2 },
    'sqlite returned rows': { absolute: 8, relative: 0.2 },
  },
};

function abandoned(store: RunStore<SourceProjection>, recordSource: string, count: number, salt: number) {
  for (let i = 0; i < count; i++) {
    const run = store.begin(recordSource);
    if (run === 'busy') throw new Error('busy');
    store.stage(run, staged(recordSource, `H${salt}-${i}`, (salt + i).toString(16).padStart(64, '0')));
    expect(store.seal(run, { complete: true }).status).toBe('ready');
    expect(store.abandon(run)).toBe('abandoned');
  }
}

test('retention plan, apply and restart stay indexed as selected-capture rows and unrelated history grow', async () => {
  const listSamples: { scale: number; counted: ReturnType<typeof countedSample> }[] = [];
  const restartSamples: { scale: number; counted: ReturnType<typeof countedSample> }[] = [];
  const historySamples: { scale: number; counted: ReturnType<typeof countedSample> }[] = [];
  for (const scale of [32, 128, 512]) {
    const dir = mkdtempSync('/dev/shm/retention-growth-');
    const state = join(dir, 'state.sqlite');
    const planPath = join(dir, 'plan.json');
    try {
      const writer = new RunStore<SourceProjection>(state, { projectionMode: 'source-record' });
      let selectedId: string;
      try {
        abandoned(writer, source, 8, 1_000_000);
        const keys = Array.from({ length: scale }, (_, i) => `Q${i}`);
        selectedId = complete(writer, source, keys, 2_000_000).id;
        complete(writer, source, keys, 3_000_000);
        complete(
          writer,
          unrelated,
          Array.from({ length: scale }, (_, i) => `B${i}`),
          4_000_000,
        );
      } finally {
        writer.close();
      }
      const session = new ImportSession(state);
      try {
        const catalog = retentionCatalog(session.store.database);
        session.store.database.exec('ANALYZE');
        const before = snapshot(session.store.database);
        const probe = createSqliteProbe(session.store.database, { growingTables: RUN_TABLES });
        const listed = probe.measure(() =>
          listRetentionOnDatabase(session.store.database, { source, limit: 20 }, catalog, state),
        );
        probe.verifyPlans();
        expect(listed.value.generations.some((row) => row.id === selectedId && row.eligible)).toBe(true);
        listSamples.push({
          scale,
          counted: countedSample([
            {
              'sqlite statements': listed.counts['sqlite statements'],
              'sqlite returned rows': listed.counts['sqlite returned rows'],
            },
          ]),
        });
        const planned = await buildRetentionPlan({
          state,
          source,
          generations: [selectedId],
          output: planPath,
        });
        const own = session.acquire(source);
        if (own === 'busy') throw new Error('busy');
        let crashed = false;
        try {
          probe.measure(() =>
            applyRetentionOnDatabase(session.store.database, planned, session, own, state, catalog, {
              pageSize: 32,
              observer: {
                beforePage() {
                  if (!crashed) {
                    crashed = true;
                    throw new Error('growth-crash');
                  }
                },
              },
            }),
          );
        } catch (error) {
          expect((error as Error).message).toBe('growth-crash');
        }
        const restarted = probe.measure(() =>
          applyRetentionOnDatabase(session.store.database, planned, session, own, state, catalog, { pageSize: 32 }),
        );
        probe.verifyPlans();
        expect(restarted.value.status).toBe('complete');
        restartSamples.push({
          scale,
          counted: countedSample([
            {
              'sqlite statements': restarted.counts['sqlite statements'],
              'sqlite returned rows': restarted.counts['sqlite returned rows'],
            },
          ]),
        });
        const after = snapshot(session.store.database);
        expect(after.sources).toEqual(before.sources);
        expect(after.ack).toEqual(before.ack);
        expect(after.payloads).toEqual(before.payloads);
        expect(after.bindings).toEqual(before.bindings);
        session.release(own);
      } finally {
        session.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    const historic = mkdtempSync('/dev/shm/retention-history-');
    const historicState = join(historic, 'state.sqlite');
    try {
      const writer = new RunStore<SourceProjection>(historicState, { projectionMode: 'source-record' });
      try {
        abandoned(writer, source, scale, 5_000_000);
        complete(writer, source, ['Q0', 'Q1'], 6_000_000);
        complete(writer, source, ['Q0', 'Q1'], 7_000_000);
      } finally {
        writer.close();
      }
      const session = new ImportSession(historicState);
      try {
        const catalog = retentionCatalog(session.store.database);
        session.store.database.exec('ANALYZE');
        const probe = createSqliteProbe(session.store.database, { growingTables: RUN_TABLES });
        const listed = probe.measure(() =>
          listRetentionOnDatabase(session.store.database, { source, limit: 8 }, catalog, historicState),
        );
        probe.verifyPlans();
        expect(listed.value.generations).toHaveLength(8);
        expect(listed.value.end).toBe('more');
        historySamples.push({
          scale,
          counted: countedSample([
            {
              'sqlite statements': listed.counts['sqlite statements'],
              'sqlite returned rows': listed.counts['sqlite returned rows'],
            },
          ]),
        });
      } finally {
        session.close();
      }
    } finally {
      rmSync(historic, { recursive: true, force: true });
    }
  }
  expect(countedViolations(constant, listSamples)).toEqual([]);
  expect(countedViolations(constant, historySamples)).toEqual([]);
  expect(countedViolations(linear, restartSamples)).toEqual([]);
});
