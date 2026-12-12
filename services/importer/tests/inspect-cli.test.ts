import { expect, test } from 'bun:test';
import type { InspectionDocument } from '../src/ops/inspection/inspection-store.ts';
import { parseInspectionArgs, runInspectCli } from '../src/ops/inspection/inspect-cli.ts';
import { RunStore, type SourceProjection } from '../src/runtime/run-store.ts';
import { completeIgnored, staged, temporaryState } from './support/run-captures.ts';

async function expectClassifiedCounts(path: string, source: string) {
  const json = await runInspectCli(['--state', path, '--source', source, '--json']);
  expect(json.code).toBe(0);
  expect(json.stderr).toBe('');
  const document = JSON.parse(json.stdout) as InspectionDocument;
  expect(document.generation?.counts).toMatchObject({
    classified: 7,
    new: 1,
    changed: 1,
    unchanged: 4,
    vanished: 1,
  });

  const text = await runInspectCli(['--state', path, '--source', source]);
  expect(text.code).toBe(0);
  expect(text.stdout).toContain('classified records: new=1 changed=1 unchanged=4 vanished=1');
  expect(text.stdout).not.toContain('Private');
}

test('inspection help is self-contained and rejects every import-only option', async () => {
  expect(parseInspectionArgs(['--help'])).toBe('help');
  expect(() =>
    parseInspectionArgs(['--state', 'state.sqlite', '--source', 'wikidata', '--account-key', 'account.key']),
  ).toThrow('Unknown, import-only or repeated inspection flag');
  expect(() => parseInspectionArgs(['--state', 'state.sqlite', '--source', 'wikidata', '--limit', '20'])).toThrow(
    '--limit requires --page',
  );
  expect(() =>
    parseInspectionArgs(['--state', 'state.sqlite', '--source', 'wikidata', '--page', 'pending', '--limit', '020']),
  ).toThrow('integer from 1 through 100');
  const help = await runInspectCli(['--help']);
  expect(help.code).toBe(0);
  expect(help.stdout).toContain('local and read-only');
  expect(help.stdout).toContain('recorded API origin');
  expect(help.openHandles).toBe(0);
});

test('inspect preserves all four classified counts across a store restart', async () => {
  const fixture = temporaryState('inspect-cli-');
  try {
    const source = 'wikidata';
    const prior = ['Q-GONE', 'Q-STABLE', 'Q-CHANGED', 'Q-KEEP1', 'Q-KEEP2', 'Q-KEEP3'];
    completeIgnored(fixture.store, source, prior);

    const run = fixture.store.begin(source);
    if (run === 'busy') throw new Error('Expected an active generation');
    fixture.store.stage(run, staged(source, 'Q-STABLE'));
    fixture.store.stage(run, staged(source, 'Q-CHANGED', 'b'.repeat(64), 'revision-2'));
    for (const key of ['Q-KEEP1', 'Q-KEEP2', 'Q-KEEP3']) fixture.store.stage(run, staged(source, key));
    fixture.store.stage(run, staged(source, 'Q-NEW'));
    expect(fixture.store.seal(run, { complete: true }).status).toBe('ready');
    expect(fixture.store.classify(run, 'Q-NEW', { commands: [] })).toBe('new');
    expect(fixture.store.classify(run, 'Q-CHANGED', { commands: [] })).toBe('changed');
    expect(fixture.store.classify(run, 'Q-STABLE', { commands: [] })).toBe('unchanged');
    for (const key of ['Q-KEEP1', 'Q-KEEP2', 'Q-KEEP3'])
      expect(fixture.store.classify(run, key, { commands: [] })).toBe('unchanged');
    expect(fixture.store.classify(run, 'Q-GONE', { commands: [] })).toBe('vanished');

    await expectClassifiedCounts(fixture.path, source);
    fixture.store.close();
    const recovered = new RunStore<SourceProjection>(fixture.path, { projectionMode: 'source-record' });
    recovered.close();
    await expectClassifiedCounts(fixture.path, source);
  } finally {
    fixture.close();
  }
});
