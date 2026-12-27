import { expect, test } from 'bun:test';
import { at, heads, safeContent, type PreviewView } from '../src/history';
import { discloses, prepareRestore, previewSource, restoreWrites } from '../src/restore';
import { passwordPage, splitLogin, validateLinks } from '../src/credentials';
import { ledger } from './ledger';
import type { Entry } from '../src/client';
import { organization, organizationEdits, folderPath } from '../src/organization';
import { content } from '../src/content';
import { encryptEdits } from '../src/operations';

const item = crypto.randomUUID();

test('sharing a password from one save cannot reveal the account notes, path, file or authenticator', async () => {
  const { write, timeline, directory } = await ledger();
  const otp = { algorithm: 'SHA1', digits: 6, period: 30 } as const;
  const username = 'member';
  const drafts = splitLogin({
    item,
    parents: [],
    attachment: new File(['invoice'], 'invoice.txt'),
    value: {
      kind: 'login',
      title: 'Shop',
      username,
      url: 'https://shop.example/invite?key=private',
      secret: 'password',
      notes: 'private note',
      fields: [{ name: 'personal', value: 'private' }],
      otpSecret: 'setup',
      otp,
    },
  });
  const [root, password, code] = drafts;
  expect(new Set(drafts.map((e) => e.item)).size).toBe(3);
  expect(root!.value.secret).toBeUndefined();
  expect(root!.value.otpSecret).toBeUndefined();
  expect(password!.value).toEqual({
    kind: 'password',
    title: 'Shop',
    account: item,
    username,
    url: 'https://shop.example',
    secret: 'password',
  });
  expect(code!.value).toEqual({
    kind: 'totp',
    title: 'Shop',
    account: item,
    username,
    url: 'https://shop.example',
    otp,
    secret: 'setup',
  });
  expect(() => content({ ...password!.value, notes: 'leak' })).toThrow();
  const changed = { ...password!, parents: [crypto.randomUUID()], value: { ...password!.value, url: root!.value.url } };
  expect(splitLogin(changed)[0]!.value.url).toBe('https://shop.example');
  expect(() => content(changed.value)).toThrow();
  expect(() => splitLogin({ ...changed, value: { ...changed.value, url: 'https://user@shop.example' } })).toThrow();
  const view = await timeline().project();
  expect(() => validateLinks(view, [password!])).toThrow();
  validateLinks(view, drafts);
  const singleReader = {
    ...directory.members[0]!,
    id: crypto.randomUUID(),
    item: password!.item,
    write: false,
    history: false,
  };
  directory.members.push(singleReader);
  const batch = await write(...drafts);
  expect(batch.revisions.map((r) => r.keys.some((k) => k.recipient === singleReader.id))).toEqual([false, true, false]);
  expect(batch.revisions.map((r) => !!r.chunks)).toEqual([true, false, false]);
});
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
  expect(preview.changes[0]!.versions.map((v) => [v.title, v.deleted])).toEqual([
    ['Trash', true],
    ['Offline', false],
  ]);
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

test('undoing a login deletion leaves passwords retired in earlier commits in trash', async () => {
  const { write, timeline, profile } = await ledger();
  const drafts = splitLogin({ item, parents: [], value: { kind: 'login', title: 'Mail', secret: 'current' } });
  const old = { ...drafts[1]!, item: crypto.randomUUID(), value: { ...drafts[1]!.value, secret: 'retired' } };
  const batch = await write(...drafts, old);
  await write({ ...old, parents: [batch.revisions[2]!.id], deleted: true });
  const t = timeline();
  const live = await t.project();
  const key: Entry = {
    ...entry('Key', [], crypto.randomUUID()),
    value: { kind: 'passkey', title: 'Key', account: item },
  };
  const view = { ...live, heads: [...live.heads, key] };
  const remove = await prepareRestore(t, view, profile.id, { mode: 'discard', source: batch.revisions[0]!.id });
  expect(remove.preview.skipped).toEqual([{ item: key.item, title: 'Key', reason: 'passkey' }]);
  expect(remove.plan.map((e) => e.item)).toEqual([item, drafts[1]!.item]);
  const trash = await write(...remove.plan);
  const saved = timeline(),
    after = await saved.project();
  const request = { mode: 'trash' as const, source: trash.revisions[0]!.id };
  const { preview } = await prepareRestore(saved, after, profile.id, request);
  const { plan } = await restoreWrites(saved, after, profile.id, preview);
  expect(plan.map((e) => e.value.secret)).toEqual([undefined, 'current']);
  const only = await prepareRestore(saved, after, profile.id, { ...request, includeMethods: false });
  expect(only.plan.map((e) => e.item)).toEqual([item]);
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
  const value = {
    kind: 'password' as const,
    title: 'Shop',
    username: 'mina',
    url: 'https://shop.example',
    secret: 'one',
  };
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

test('a notes restore retains the live password version and file, even when both changed after the selected source', async () => {
  const { write, timeline, profile, directory, host } = await ledger();
  const value = { kind: 'password' as const, title: 'Invoice', secret: 'earlier', notes: 'Earlier memo' };
  const previous = (await write({ item, parents: [], value, attachment: new File(['before'], 'before.txt') }))
    .revisions[0]!;
  const latest = (
    await write({
      item,
      parents: [previous.id],
      value: { ...value, title: 'Paid', secret: 'current', notes: 'Now' },
      attachment: new File(['after'], 'after.txt'),
    })
  ).revisions[0]!;
  const t = timeline(),
    view = await t.project();
  const request = { mode: 'fields' as const, current: latest.id, source: previous.id, fields: ['notes' as const] };
  const { preview } = await prepareRestore(t, view, profile.id, request);
  expect(preview.changes[0]!.versions[0]!.title).toBe('Paid');
  const rename = await prepareRestore(t, view, profile.id, { ...request, fields: ['title'] });
  expect(rename.preview.changes[0]!.versions[0]!.title).toBe('Invoice');
  const { review, plan } = await restoreWrites(t, view, profile.id, preview);
  expect(plan[0]!.value).toMatchObject({ title: 'Paid', secret: 'current', notes: 'Earlier memo' });
  const batch = await encryptEdits(host, profile.id, directory, plan, view, t, [], undefined, undefined, review);
  const revision = batch.revisions[0]!;
  expect(revision.fileVersion).toBe(latest.fileVersion);
  expect(revision.chunks).toEqual(latest.chunks);
  expect(JSON.parse(JSON.parse(revision.ciphertext).payload)).toMatchObject({
    restoredFields: ['notes'],
    credentialVersion: latest.id,
  });
  await expect(
    restoreWrites(t, view, profile.id, { ...preview, request: { ...request, fields: ['file'] } }),
  ).rejects.toThrow('preview changed');
});

test('independent folder moves can form a cycle after sync, then one repair preserves every credential', () => {
  const login = { ...entry('Mail'), value: { kind: 'password' as const, title: 'Mail', secret: 'unchanged' } };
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
