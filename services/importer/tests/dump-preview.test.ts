import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DumpPreview } from '../src/ops/planning/dump-preview.ts';
import { RecordStore } from '../src/runtime/record-store.ts';
import { completedBaseline, dumpFile, wikidataItems } from './support/preview.ts';

test('baseline comparison pages changed and vanished keys and withholds vanished on incomplete input', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dump-preview-compare-'));
  try {
    const baseline = join(directory, 'state.sqlite');
    const keys = Array.from({ length: 22 }, (_, index) => `Q${1000 + index}`);
    await completedBaseline(baseline, [...keys, 'Q1999']);
    const dump = await dumpFile(
      directory,
      'next.json',
      wikidataItems(22, (index) => (index === 0 ? 'Changed title \u202ehostile' : `Item ${index}`)),
    );
    const preview = await DumpPreview.build({ source: 'wikidata', dump, baseline });
    try {
      expect(preview.plan.complete).toBe(true);
      expect(preview.plan.viewKind).toBe('baseline-comparison');
      expect(preview.plan.prior).toBe(23);
      expect(preview.plan.vanishedCount).toBe(1);
      expect(preview.plan.changedCount + preview.plan.newCount + preview.plan.unchangedCount).toBe(22);
      const vanished = preview.page('vanished', { limit: 20 });
      expect(vanished.rows.map((row) => row.recordKey)).toEqual(['Q1999']);
      expect(vanished.end).toBe('end');
      const changed = preview.page('changed', { limit: 20 });
      expect(changed.rows.length).toBeGreaterThan(0);
      const first = preview.page('new', { limit: 20 });
      const next = first.end === 'more' ? preview.page('new', { limit: 20, cursor: first.nextCursor }) : first;
      expect(next.rows.length).toBeLessThanOrEqual(20);
      const detail = preview.record(keys[0]!);
      expect(detail.found).toBe(true);
      if (detail.found && detail.kind !== 'vanished') {
        expect(detail.displayJson).not.toContain('\u202e');
        expect(detail.provenanceJson).toContain(keys[0]!);
      }
      expect(preview.store.explainKindPage()).toMatch(/SEARCH/i);
    } finally {
      await preview.close();
    }

    const broken = await dumpFile(directory, 'broken.json', '[\n{"type":"item","id":"Q1"\n');
    const incomplete = await DumpPreview.build({ source: 'wikidata', dump: broken, baseline });
    try {
      expect(incomplete.plan.complete).toBe(false);
      expect(incomplete.plan.errorIdentity).toBe('invalid-input');
      expect(() => incomplete.page('vanished')).toThrow('vanished membership');
    } finally {
      await incomplete.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('source alias isolation, converter revision change, cancellation and Open Library keys', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dump-preview-alias-'));
  try {
    const records = new RecordStore(join(directory, 'records.sqlite'));
    records.put({
      source: 'openlibrary',
      recordKey: '/works/OL1W',
      recordRevision: '7',
      digest: 'a'.repeat(64),
      converter_revision: 'open-library@1',
      state: 'present',
    });
    expect(records.get('openlibrary', '/works/OL1W')?.recordKey).toBe('/works/OL1W');
    records.close();

    const baseline = join(directory, 'state.sqlite');
    await completedBaseline(baseline, ['Q1000'], 'old@1');
    const dump = await dumpFile(directory, 'one.json', wikidataItems(1));
    const aliased = await DumpPreview.build({
      source: 'wikidata',
      dump,
      sourceAlias: 'catalogue-wikidata',
      baseline,
    });
    try {
      expect(aliased.plan.source).toBe('catalogue-wikidata');
      expect(aliased.plan.viewKind).toBe('first-import');
      expect(aliased.plan.newCount).toBe(1);
    } finally {
      await aliased.close();
    }
    const changedRevision = await DumpPreview.build({ source: 'wikidata', dump, baseline });
    try {
      expect(changedRevision.plan.changedCount).toBe(1);
      expect(changedRevision.plan.converterRevision).not.toBe('old@1');
    } finally {
      await changedRevision.close();
    }

    const controller = new AbortController();
    controller.abort();
    await expect(DumpPreview.build({ source: 'wikidata', dump, signal: controller.signal })).rejects.toThrow(
      'cancelled',
    );

    const empty = join(directory, 'empty.sqlite');
    const emptyDb = new Database(empty, { create: true, strict: true });
    emptyDb.close();
    await expect(DumpPreview.build({ source: 'wikidata', dump, baseline: empty })).rejects.toThrow(
      /Unsupported importer state schema/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
