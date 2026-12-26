import { expect, test } from 'bun:test';
import { at, heads, safeContent, type PreviewView } from '../src/history';
import { restorePlan } from '../src/operations';
import type { Entry } from '../src/client';
import { organization, organizationEdits, folderPath } from '../src/organization';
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
      members: [],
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

test('a concurrent edit and deletion both survive and restore in one batch with independent parents', () => {
  const initial = entry('Initial');
  const deleted = { ...entry('Trash', [initial]), deleted: true };
  const updated = entry('Offline', [initial]);
  const merged = entry('Merged', [updated, deleted]);
  const second = entry('Second', [], crypto.randomUUID());
  const v = timeline([initial], [deleted], [updated], [merged, second]);
  expect(at(v, '2')).toEqual([deleted, updated]);
  const preview = v.heads.map((e) => e.id);
  expect(restorePlan(v, 'owner', '2', preview)).toEqual([
    { item, parents: [merged.id], value: deleted.value, restoredFrom: deleted.id, deleted: true },
    { item, parents: [merged.id], value: updated.value, restoredFrom: updated.id, deleted: false },
    { item: second.item, parents: [second.id], value: second.value, deleted: true },
  ]);
  // A member with current-only sharing cannot infer when the other item was created.
  expect(restorePlan(v, 'member', '2', preview).map((edit) => edit.item)).toEqual([item, item]);
  const concurrent = entry('Another device', [merged]);
  const changed = timeline([initial], [deleted], [updated], [merged, second], [concurrent]);
  expect(() => restorePlan(changed, 'owner', '2', preview)).toThrow('preview changed');
});

test('an erased middle revision cannot turn its previous credential into a live conflict', () => {
  const previous = entry('Previous');
  const removed = { ...entry('Unavailable', [previous]), destroyed: true, deleted: true };
  const current = entry('Current', [removed]);
  const v = timeline([previous], [removed], [current]);
  expect(at(v, '0')).toEqual([previous]);
  expect(at(v, '1')).toEqual([removed]);
  expect(restorePlan(v, 'owner', '1', [current.id])).toEqual([]);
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

test('independent folder moves can form a cycle after sync, then one repair preserves every credential', () => {
  const login = { ...entry('Mail'), value: { kind: 'login' as const, title: 'Mail', secret: 'unchanged' } };
  const view = timeline([login]);
  const work = crypto.randomUUID(),
    home = crypto.randomUUID(),
    tag = crypto.randomUUID();
  const change = (...changes: import('../src/client').OrganizationChange[]) =>
    organizationEdits(view, 'personal', changes).map((e) => ({ ...e, id: crypto.randomUUID(), deleted: false }));
  const labels = change(
    { type: 'folder', item: work, title: 'Work' },
    { type: 'folder', item: home, title: 'Home' },
    { type: 'tag', item: tag, title: 'Important' },
    { type: 'membership', target: item, tag, active: true },
    { type: 'location', target: item, folder: work },
  );
  expect(labels.every((e) => e.item !== item && !e.value.secret && !e.value.file)).toBe(true);
  view.personal = labels;
  const first = change({ type: 'location', target: work, folder: home });
  const other = change({ type: 'location', target: home, folder: work });
  view.personal = [...labels, ...first, ...other];
  let org = organization(view);
  expect(org.places.get(work)?.conflict).toEqual([home]);
  expect(org.places.get(home)?.conflict).toEqual([work]);
  expect(org.places.get(item)?.folder).toBe(work);
  expect(organization(view, 'shared').places.size).toBe(0);
  const repair = change(
    { type: 'location', target: home },
    { type: 'tag', item: tag, title: 'Important', removed: true },
  );
  view.personal = heads([...view.personal, ...repair]);
  org = organization(view);
  expect(folderPath(org, work).map((label) => label.title)).toEqual(['Home', 'Work']);
  expect(org.places.get(item)?.tags.size).toBe(0);
  expect(organization({ ...view, heads: [] }).places.has(item)).toBe(false);
  expect(view.heads).toEqual([login]);
});
