import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { StudioRevision } from './contract';
import type { DeviceDraft, DeviceDraftScope } from './device-draft';
import { changeDeviceDraftRow, sealedDeviceDraft, type DeviceDraftStorage } from './device-draft-storage';
import { openGrantedStudioDeviceDraft, openStudioDeviceDraft, quarantineStudioDeviceDraft } from './device-draft-vault';

const scope: DeviceDraftScope = {
  accountId: 'author-a',
  authorizationEpoch: '4',
  projectId: 'private-book',
  postId: 'chapter-a',
};
const passphrase = 'Private writing recovery phrase';

function revision(revisionId: string, title: string): StudioRevision {
  return {
    exact: { postId: scope.postId, revisionId, sha256: 'a'.repeat(64) },
    title,
    body: fromPlainText(`${title} manuscript`, 'blocks'),
    savedAt: '2026-12-01T07:24:20.123456Z',
    mediaIds: [`media-${revisionId}`],
  };
}

function draft(): DeviceDraft {
  return {
    base: revision('base', 'Original saved title'),
    local: {
      title: 'Unsaved title and \n spacing',
      body: fromPlainText('Offline changes, 各章篇幅', 'blocks'),
      mediaIds: ['media-base', 'media-unsent'],
    },
    current: revision('head', 'Current server title'),
    receipt: revision('receipt', 'Last confirmed read'),
    submission: 'unknown',
  };
}

function fixture() {
  const rows = new Map<string, unknown>();
  const reads: string[] = [];
  let fail = false;
  const storage: DeviceDraftStorage = {
    async read(key, signal) {
      signal.throwIfAborted();
      reads.push(key);
      return structuredClone(rows.get(key));
    },
    async exchange(key, change, signal) {
      signal.throwIfAborted();
      if (fail) throw new Error('Storage quota');
      const result = changeDeviceDraftRow(rows.get(key), change);
      if (result.state === 'updated') {
        if (result.replacement) rows.set(key, structuredClone(result.replacement));
        else rows.delete(key);
      }
      return result.state;
    },
  };
  const open = (address = scope, password = passphrase, signal?: AbortSignal) =>
    openStudioDeviceDraft(address, password, signal, storage);
  const unlock = async () => {
    const session = await open();
    if (session.state !== 'ready') throw new Error(session.state);
    return session;
  };
  const sealed = () => {
    const record = sealedDeviceDraft([...rows.values()][0]);
    if (!record) throw new Error('Expected sealed record');
    return record;
  };
  const quarantine = (address = scope) => quarantineStudioDeviceDraft(address, undefined, storage);
  const readmitted = (address = scope, password = passphrase) =>
    openGrantedStudioDeviceDraft(address, password, undefined, storage);
  return { rows, reads, open, unlock, sealed, quarantine, readmitted, failWrites: () => (fail = true) };
}

test('a closed vault restores base, local, current and the original receipt from ciphertext', async () => {
  const store = fixture();
  const first = await store.unlock();
  expect(first.entry).toBeNull();
  const original = draft();
  const saved = await first.vault.write(original, null);
  if (saved.state !== 'saved') throw new Error(saved.state);
  const key = [...store.rows.keys()][0]!;
  const row = store.sealed();
  expect(key).toMatch(/^[0-9a-f]{64}$/);
  expect(Object.keys(row).sort()).toEqual(['ciphertext', 'iv', 'salt', 'token', 'version']);
  const ciphertext = new TextDecoder().decode(row.ciphertext);
  for (const value of [original.base.title, original.local.title, original.current!.title, original.receipt!.title])
    expect(ciphertext).not.toContain(value);

  first.vault.close();
  expect(await first.vault.read()).toEqual({ state: 'unavailable' });
  expect(await first.vault.write(original, saved.token)).toEqual({ state: 'unavailable' });
  const reopened = await store.unlock();
  expect(reopened.entry).toEqual({ token: saved.token, draft: original });
  reopened.vault.close();
});

test('wrong passphrases and changed account, grant epoch, project and draft scopes disclose no copy', async () => {
  const store = fixture();
  const first = await store.unlock();
  expect((await first.vault.write(draft(), null)).state).toBe('saved');
  first.vault.close();
  const key = [...store.rows.keys()][0]!;
  const row = store.sealed();
  expect(await store.open(scope, 'Different passphrase')).toEqual({ state: 'locked' });
  for (const address of [
    { ...scope, accountId: 'author-b' },
    { ...scope, authorizationEpoch: '5' },
    { ...scope, projectId: 'other-book' },
    { ...scope, postId: 'chapter-b' },
  ]) {
    const empty = await store.open(address);
    expect(empty).toMatchObject({ state: 'ready', entry: null });
    if (empty.state === 'ready') empty.vault.close();
    const wrongKey = store.reads.at(-1)!;
    store.rows.set(wrongKey, row);
    expect(await store.open(address)).toEqual({ state: 'locked' });
    store.rows.delete(wrongKey);
  }
  store.rows.set(key, { ...row, token: crypto.randomUUID() });
  expect(await store.open()).toEqual({ state: 'locked' });
});

test('stale and failed writers cannot supersede or delete the current device copy', async () => {
  const store = fixture();
  const { vault } = await store.unlock();
  const original = draft();
  const first = await vault.write(original, null);
  if (first.state !== 'saved') throw new Error(first.state);
  const other = await store.unlock();
  const firstIv = store.sealed().iv;
  const updated = { ...original, local: { ...original.local, title: 'newer full copy' } };
  const second = await vault.write(updated, first.token);
  if (second.state !== 'saved') throw new Error(second.state);
  expect(store.sealed().iv).not.toEqual(firstIv);
  expect(await other.vault.write(original, first.token)).toEqual({ state: 'changed' });
  expect(await other.vault.remove(first.token)).toEqual({ state: 'changed' });

  const foreign = { ...original, base: { ...original.base, exact: { ...original.base.exact, postId: 'foreign' } } };
  expect(await vault.write(foreign, second.token)).toEqual({ state: 'invalid' });
  const abort = new AbortController();
  abort.abort();
  expect(await store.open(scope, passphrase, abort.signal)).toEqual({ state: 'unavailable' });
  expect(await vault.remove(second.token, abort.signal)).toEqual({ state: 'unavailable' });
  store.failWrites();
  expect(await vault.write(original, second.token)).toEqual({ state: 'unavailable' });
  expect(await other.vault.read()).toEqual({ state: 'ready', entry: { token: second.token, draft: updated } });
  vault.close();
  other.vault.close();
});

test('an explicit denial survives closure and only exact re-admission can lift the persisted quarantine', async () => {
  const store = fixture();
  const { vault } = await store.unlock();
  const original = draft();
  const saved = await vault.write(original, null);
  if (saved.state !== 'saved') throw new Error(saved.state);
  expect(await store.quarantine()).toBe(true);
  expect(await vault.read()).toEqual({ state: 'locked' });
  expect(await vault.write(original, saved.token)).toEqual({ state: 'changed' });
  expect(await vault.remove(saved.token)).toEqual({ state: 'changed' });
  vault.close();
  expect(await store.open()).toEqual({ state: 'locked' });
  const otherEpoch = await store.readmitted({ ...scope, authorizationEpoch: '5' });
  expect(otherEpoch).toMatchObject({ state: 'ready', entry: null });
  if (otherEpoch.state === 'ready') otherEpoch.vault.close();
  expect(await store.readmitted(scope, 'Wrong passphrase')).toEqual({ state: 'locked' });
  expect(await store.open()).toEqual({ state: 'locked' });
  const restored = await store.readmitted();
  if (restored.state !== 'ready') throw new Error(restored.state);
  expect(restored.entry?.token).not.toBe(saved.token);
  expect(restored.entry?.draft).toEqual(original);
  restored.vault.close();
  const offline = await store.unlock();
  expect(offline.entry?.draft).toEqual(original);
  offline.vault.close();
});
