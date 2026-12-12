import { expect } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { BatchCommand } from '@rezics/definitions/bulk';
import { type Run, RunStore, type SourceProjection } from '../../src/runtime/run-store.ts';

export function temporaryState(prefix: string) {
  const root = resolve(import.meta.dir, '../../../../.temp');
  mkdirSync(root, { recursive: true });
  const directory = mkdtempSync(join(root, prefix));
  const path = join(directory, 'state.sqlite');
  const store = new RunStore<SourceProjection>(path, { projectionMode: 'source-record' });
  return {
    directory,
    path,
    store,
    database: store.database,
    close() {
      try {
        store.close();
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
  };
}

export function staged(recordSource: string, key: string, digest = 'a'.repeat(64), recordRevision = 'revision-1') {
  return {
    row: {
      source: recordSource,
      recordKey: key,
      recordRevision,
      digest,
      converter_revision: 'test@1',
      state: 'present' as const,
    },
    projection: {
      sourceKind: 'wikidata' as const,
      normalizedRecord: { id: key, type: 'item', labels: {}, descriptions: {}, aliases: {}, claims: {} },
    } satisfies SourceProjection,
  };
}

export function command(recordSource: string, recordKey: string, digest = 'a'.repeat(64)): BatchCommand {
  return {
    op: 'create',
    key: `cmd-${recordKey}`,
    source: {
      source: recordSource,
      external_id: recordKey,
      record_revision: 'revision-1',
      digest,
      converter_revision: 'test@1',
      field_group: 'facts',
    },
    subject: { type: 'item', labels: { en: 'Private request body sentinel' } },
  };
}

export function digest(seed: string): string {
  return createHash('sha256').update(seed).digest('hex');
}

export function stagedForReview(source: string, key: string, kind: SourceProjection['sourceKind'] = 'wikidata') {
  return {
    row: {
      source,
      recordKey: key,
      recordRevision: 'revision-1',
      digest: digest(`${source}:${key}`),
      converter_revision: 'test@1',
      state: 'present' as const,
    },
    projection: { sourceKind: kind, normalizedRecord: { id: key } },
  };
}

export function finish(store: RunStore<SourceProjection>, run: Run) {
  let result = store.finalize(run, 100);
  while (result === 'more') result = store.finalize(run, 100);
  return result;
}

export function sealIgnored(store: RunStore<SourceProjection>, run: Run, keys: readonly string[]) {
  expect(store.seal(run, { complete: true }).status).toBe('ready');
  for (const key of keys) {
    store.classify(run, key, { commands: [] });
    store.acknowledgeNoEffects(run, key, { reason: 'no-owned-candidates' });
  }
  expect(finish(store, run)).toBe('complete');
}

export function completeIgnored(
  store: RunStore<SourceProjection>,
  recordSource: string,
  keys: readonly string[],
  digest = 'a'.repeat(64),
) {
  const run = store.begin(recordSource);
  if (run === 'busy') throw new Error('busy');
  for (const key of keys) store.stage(run, staged(recordSource, key, digest));
  sealIgnored(store, run, keys);
  return run;
}
