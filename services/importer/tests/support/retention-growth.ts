import type { RunStore, SourceProjection } from '../../src/runtime/run-store.ts';
import { sealIgnored } from './run-captures.ts';

export function staged(recordSource: string, key: string, digest: string) {
  return {
    row: {
      source: recordSource,
      recordKey: key,
      recordRevision: '1',
      digest,
      converter_revision: 'test@1',
      state: 'present' as const,
    },
    projection: {
      sourceKind: 'wikidata' as const,
      normalizedRecord: { id: key },
    } satisfies SourceProjection,
  };
}

export function complete(
  store: RunStore<SourceProjection>,
  recordSource: string,
  keys: readonly string[],
  salt: number,
) {
  const run = store.begin(recordSource);
  if (run === 'busy') throw new Error('busy');
  for (const [index, key] of keys.entries())
    store.stage(run, staged(recordSource, key, (salt + index).toString(16).padStart(64, '0')));
  sealIgnored(store, run, keys);
  return run;
}

export function snapshot(database: import('bun:sqlite').Database) {
  return {
    sources: database.query('SELECT source,sequence,generation,present_count FROM run_sources ORDER BY source').all(),
    ack: database.query('SELECT source,record_key,row_json FROM run_acknowledged ORDER BY source,record_key').all(),
    payloads: database.query('SELECT source,command_key,body FROM run_payloads ORDER BY source,command_key').all(),
    bindings: database.query('SELECT source,external_id,state FROM binding_records ORDER BY source,external_id').all(),
  };
}
