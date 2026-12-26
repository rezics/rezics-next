import { expect, test } from 'bun:test';
import { at, heads, safeContent, type PreviewView } from '../src/history';
import { discloses, prepareRestore, previewSource, restoreWrites } from '../src/restore';
import { passwordPage } from '../src/credentials';
import { ledger } from './ledger';
import type { Entry } from '../src/client';
import { content } from '../src/content';

const item = crypto.randomUUID();
function entry(title: string, parents: Entry[] = [], id = item): Entry {
  return {
    item: id,
    id: crypto.randomUUID(),
    value: { kind: 'note', title },
    parents: parents.map((p) => p.id),
    deleted: false,
  };
}
function timeline(...groups: Entry[][]): PreviewView {
  return {
    directory: {
      id: crypto.randomUUID(),
      members: ['owner', 'member'].map((id) => ({
        id,
        publicKey: id,
        signingKey: id,
        item: null,
        history: id === 'owner',
        write: true,
      })),
      epoch: 1,
      head: groups.length,
      owner: 'owner',
      destroyKey: 'key',
    },
    name: 'Personal',
    heads: heads(groups.flat()).filter((e) => !e.destroyed),
    history: groups.map((entries, i) => ({
      id: String(i),
      device: 'device',
      seq: i + 1,
      actor: 'owner',
      created: '',
      recorded: '',
      entries,
    })),
  };
}

test('a concurrent edit and deletion both survive and restore in one batch with independent parents', async () => {
  const initial = entry('Initial');
  const deleted = { ...entry('Trash', [initial]), deleted: true };
  const updated = entry('Offline', [initial]);
  const merged = entry('Merged', [updated, deleted]);
  const second = entry('Second', [], crypto.randomUUID());
  const v = timeline([initial], [deleted], [updated], [merged, second]);
  expect(at(v, '2')).toEqual([deleted, updated]);
  const request = { mode: 'point' as const, source: '2', removeLater: true };
  const { preview, plan } = await prepareRestore(previewSource(v), v, 'owner', request);
  expect(plan.map((e) => [e.item, e.parents, e.restoredFrom, e.deleted])).toEqual([
    [item, [merged.id], deleted.id, true],
    [item, [merged.id], updated.id, false],
    [second.item, [second.id], undefined, true],
  ]);
  expect((await prepareRestore(previewSource(v), v, 'owner', { ...request, removeLater: false })).plan).toHaveLength(2);
  // Current-only members cannot infer that the missing item had not been created.
  const member = await prepareRestore(previewSource(v), v, 'member', request);
  expect(member.plan.map((e) => e.item)).toEqual([item, item]);
  const concurrent = entry('Another device', [merged]);
  const changed = timeline([initial], [deleted], [updated], [merged, second], [concurrent]);
  await expect(restoreWrites(previewSource(changed), changed, 'owner', preview, true)).rejects.toThrow(
    'preview changed',
  );
});

test('an erased middle revision cannot turn its previous credential into a live conflict', async () => {
  const previous = entry('Previous');
  const removed = { ...entry('Unavailable', [previous]), destroyed: true, deleted: true };
  const current = entry('Current', [removed]);
  const v = timeline([previous], [removed], [current]);
  expect(at(v, '0')).toEqual([previous]);
  expect(at(v, '1')).toEqual([removed]);
  expect((await prepareRestore(previewSource(v), v, 'owner', { mode: 'point', source: '1' })).plan).toEqual([]);
  expect(at(v, '2')).toEqual([current]);
});

test('restoring an old recovery list preserves spending without copying discarded codes to new recipients', () => {
  const prior = {
    ...entry('Codes'),
    value: { kind: 'recovery' as const, title: 'Codes', secret: 'old\nused', spent: ['old', 'used'] },
  };
  const rotated = { ...prior.value, secret: 'used\nnew', spent: [] };
  expect(safeContent(rotated, [prior]).spent).toEqual(['used']);
  expect(() => content({ ...rotated, links: {} })).toThrow();
});

test('undoing an import preserves later edits, registrations and conflicts', async () => {
  const imported = Array.from({ length: 300 }, (_, i) => entry('Imported ' + i, [], crypto.randomUUID()));
  const passkey = { ...entry('Phone', [], crypto.randomUUID()), value: { kind: 'passkey' as const, title: 'Phone' } };
  const changes = imported.slice(0, 2).map((row) => entry('Updated', [row], row.item));
  const competing = entry('Offline', [imported[2]!], imported[2]!.item);
  const v = timeline([...imported, passkey], changes, [competing, entry('Other', [imported[2]!], competing.item)]);
  const { preview, plan } = await prepareRestore(previewSource(v), v, 'owner', { mode: 'undo', source: '0' });
  expect(plan).toHaveLength(297);
  expect(plan.every((edit) => edit.deleted)).toBe(true);
  expect(preview.skipped.map((e) => e.reason)).toEqual(['later', 'later', 'conflict', 'passkey']);
});

test('reader replacement without changing the number of grants invalidates a restore decision', async () => {
  const old = entry('Before');
  const latest = entry('After', [old]);
  const v = timeline([old], [latest]);
  const source = previewSource(v);
  const { preview } = await prepareRestore(source, v, 'owner', { mode: 'point', source: '0', items: [item] });
  expect(discloses(preview)).toBe(true);
  expect(preview.changes[0]!.readers).toEqual(['member']);
  await expect(restoreWrites(source, v, 'owner', preview)).rejects.toThrow('Confirm who');
  v.directory.members[1]!.publicKey = 'replacement';
  await expect(restoreWrites(source, v, 'owner', preview, true)).rejects.toThrow('preview changed');
});

test('a password shortcut reaches past a full page of notes without opening secret payloads', async () => {
  const { timeline, write, profile, reads } = await ledger();
  const value = { kind: 'login' as const, title: 'Shop', username: 'mina', url: 'https://shop.example', secret: 'one' };
  const first = (await write({ item, parents: [], value })).revisions[0]!;
  let latest = first;
  for (let i = 0; i < 56; i++) {
    const current = { ...value, secret: 'two', notes: 'Revision ' + i };
    latest = (await write({ item, parents: [latest.id], value: current })).revisions[0]!;
  }
  const history = timeline();
  const v = await history.project();
  reads.length = 0;
  const page = await passwordPage(v, latest.id, (id) => history.describe(id));
  expect(page.versions.map((row) => row.revision)).toEqual([first.id]);
  expect(reads.filter((key) => key.includes('/b/'))).toHaveLength(0);
  const request = { mode: 'password' as const, source: first.id, current: latest.id };
  const { preview } = await prepareRestore(history, v, profile.id, request);
  const { plan } = await restoreWrites(history, v, profile.id, preview);
  expect(plan[0]!.value).toEqual({ ...value, notes: 'Revision 55' });
});
