import { Database } from 'bun:sqlite';
import { expect } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RunStore, type SourceProjection } from '../../src/runtime/run-store.ts';

export async function dumpFile(directory: string, name: string, bytes: string | Uint8Array) {
  const path = join(directory, name);
  await writeFile(path, bytes);
  return path;
}

export function wikidataItems(count: number, title = (index: number) => `Item ${index}`) {
  const items = Array.from({ length: count }, (_, index) => ({
    type: 'item',
    id: `Q${1000 + index}`,
    lastrevid: 10 + index,
    labels: { en: { language: 'en', value: title(index) } },
    descriptions: {},
    aliases: {},
    claims: {},
    sitelinks: {},
  }));
  return `[\n${items.map((item) => JSON.stringify(item)).join(',\n')}\n]\n`;
}

export async function completedBaseline(path: string, keys: string[], converter = 'wikidata@1') {
  const database = new Database(path, { create: true, strict: true });
  const store = new RunStore<SourceProjection>(database, { projectionMode: 'source-record' });
  const source = 'wikidata';
  const run = store.begin(source);
  if (run === 'busy') throw new Error('expected generation');
  for (const key of keys) {
    store.stage(run, {
      row: {
        source,
        recordKey: key,
        recordRevision: '10',
        digest: 'a'.repeat(64),
        converter_revision: converter,
        state: 'present',
      },
      projection: { sourceKind: 'wikidata', normalizedRecord: { id: key, labels: { en: key } } },
    });
  }
  expect(store.seal(run, { complete: true }).status).toBe('ready');
  for (const key of keys) {
    store.classify(run, key, { commands: [] });
    store.acknowledgeNoEffects(run, key, { reason: 'no-owned-candidates' });
  }
  expect(store.finalize(run, 100)).toBe('complete');
  store.close();
}
