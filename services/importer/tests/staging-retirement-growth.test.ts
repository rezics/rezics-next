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
import { captureFileIdentity } from '../src/runtime/staging-checkpoint.ts';
import {
  applyStagingRetirementOnDatabase,
  buildStagingRetirementPlan,
  reviewStagingRetirementOnDatabase,
} from '../src/ops/retention/staging-retirement.ts';
import { retentionCatalog } from '../src/ops/retention/retention.ts';
import { RUN_TABLES, RunStore, type SourceProjection } from '../src/runtime/run-store.ts';
import { createSqliteProbe } from './support/sqlite-growth.ts';
import { complete, snapshot, staged } from './support/retention-growth.ts';

const source = 'wikidata';
const unrelated = 'bangumi';
const constant: CountedCheck = {
  read: (value: unknown) => value as CountedValues,
  bounds: { 'sqlite statements': 'constant', 'sqlite returned rows': 'constant' },
  slack: {
    'sqlite statements': { absolute: 4, relative: 0.15 },
    'sqlite returned rows': { absolute: 4, relative: 0.15 },
  },
};
const linear: CountedCheck = {
  read: (value: unknown) => value as CountedValues,
  bounds: { 'sqlite statements': 'linear', 'sqlite returned rows': 'linear' },
  slack: {
    'sqlite statements': { absolute: 12, relative: 0.25 },
    'sqlite returned rows': { absolute: 12, relative: 0.25 },
  },
};

test('staging retirement review, apply and restart stay indexed as selected rows and unrelated history grow', async () => {
  const reviewSamples: { scale: number; counted: ReturnType<typeof countedSample> }[] = [];
  const restartSamples: { scale: number; counted: ReturnType<typeof countedSample> }[] = [];
  const historySamples: { scale: number; counted: ReturnType<typeof countedSample> }[] = [];
  for (const scale of [32, 128, 512]) {
    const dir = mkdtempSync('/dev/shm/staging-retirement-growth-');
    const state = join(dir, 'state.sqlite');
    const planPath = join(dir, 'plan.json');
    try {
      const writer = new RunStore<SourceProjection>(state, { projectionMode: 'source-record' });
      let selectedId: string;
      try {
        complete(
          writer,
          source,
          Array.from({ length: 8 }, (_, i) => `B${i}`),
          1_000_000,
        );
        complete(
          writer,
          unrelated,
          Array.from({ length: scale }, (_, i) => `U${i}`),
          2_000_000,
        );
        const identity = captureFileIdentity({
          compression: 'none',
          sha256: (3_000_000 + scale).toString(16).padStart(64, '0'),
          bytes: scale,
          sourceAlias: source,
          sourceKind: 'wikidata',
          converterRevision: 'test@1',
          disappearanceThreshold: 0.2,
        });
        const capture = writer.beginCheckpointed(source, identity);
        if (capture === 'busy') throw new Error('busy');
        selectedId = capture.id;
        for (let i = 0; i < scale; i++) {
          const key = `Q${i}`;
          const digest = (4_000_000 + i).toString(16).padStart(64, '0');
          writer.stage(capture, staged(source, key, digest));
          writer.commitStagingRecord(capture, { memberIndex: 0, ordinal: i + 1, recordKey: key, digest });
        }
      } finally {
        writer.close();
      }
      const session = new ImportSession(state);
      try {
        const catalog = retentionCatalog(session.store.database);
        session.store.database.exec('ANALYZE');
        const before = snapshot(session.store.database);
        const probe = createSqliteProbe(session.store.database, { growingTables: RUN_TABLES });
        const reviewed = probe.measure(() =>
          reviewStagingRetirementOnDatabase(
            session.store.database,
            { source, generation: selectedId, statePath: state },
            catalog,
          ),
        );
        expect(reviewed.value.eligible).toBe(true);
        reviewSamples.push({
          scale,
          counted: countedSample([
            {
              'sqlite statements': reviewed.counts['sqlite statements'],
              'sqlite returned rows': reviewed.counts['sqlite returned rows'],
            },
          ]),
        });
        const planned = await buildStagingRetirementPlan({
          state,
          source,
          generation: selectedId,
          output: planPath,
        });
        const own = session.acquire(source);
        if (own === 'busy') throw new Error('busy');
        let crashed = false;
        try {
          probe.measure(() =>
            applyStagingRetirementOnDatabase(session.store.database, planned, session, own, state, catalog, {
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
          applyStagingRetirementOnDatabase(session.store.database, planned, session, own, state, catalog, {
            pageSize: 32,
          }),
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
    const historic = mkdtempSync('/dev/shm/staging-retirement-history-');
    const historicState = join(historic, 'state.sqlite');
    try {
      const writer = new RunStore<SourceProjection>(historicState, { projectionMode: 'source-record' });
      try {
        for (let i = 0; i < scale; i++) {
          const run = writer.begin(source);
          if (run === 'busy') throw new Error('busy');
          writer.stage(run, staged(source, `H${i}`, (5_000_000 + i).toString(16).padStart(64, '0')));
          expect(writer.seal(run, { complete: true }).status).toBe('ready');
          expect(writer.abandon(run)).toBe('abandoned');
        }
        const identity = captureFileIdentity({
          compression: 'none',
          sha256: 'ab'.repeat(32),
          bytes: 8,
          sourceAlias: source,
          sourceKind: 'wikidata',
          converterRevision: 'test@1',
          disappearanceThreshold: 0.2,
        });
        const capture = writer.beginCheckpointed(source, identity);
        if (capture === 'busy') throw new Error('busy');
        writer.stage(capture, staged(source, 'Q0', 'cd'.repeat(32)));
        writer.commitStagingRecord(capture, { memberIndex: 0, ordinal: 1, recordKey: 'Q0', digest: 'cd'.repeat(32) });
        writer.database.exec('ANALYZE');
        const probe = createSqliteProbe(writer.database, { growingTables: RUN_TABLES });
        const catalog = retentionCatalog(writer.database);
        const reviewed = probe.measure(() =>
          reviewStagingRetirementOnDatabase(
            writer.database,
            { source, generation: capture.id, statePath: historicState },
            catalog,
          ),
        );
        probe.verifyPlans();
        expect(reviewed.value.eligible).toBe(true);
        historySamples.push({
          scale,
          counted: countedSample([
            {
              'sqlite statements': reviewed.counts['sqlite statements'],
              'sqlite returned rows': reviewed.counts['sqlite returned rows'],
            },
          ]),
        });
      } finally {
        writer.close();
      }
    } finally {
      rmSync(historic, { recursive: true, force: true });
    }
  }
  expect(countedViolations(constant, reviewSamples)).toEqual([]);
  expect(countedViolations(constant, historySamples)).toEqual([]);
  expect(countedViolations(linear, restartSamples)).toEqual([]);
});
