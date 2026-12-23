import { expect, test } from 'bun:test';
import { backup, recoverCopy } from '../src/archive';
import type { Content, Edit } from '../src/client';
import { content } from '../src/content';
import { encryptEdits } from '../src/operations';
import type { Platform } from '../src/ports';
import { Timeline } from '../src/projection';
import { log, Store, type Rows } from '../src/storage';
import { storage } from './memory';

test('editing an attached local key never publishes it and a portable restore cannot resolve either local code', async () => {
  const profile = {
    id: crypto.randomUUID(),
    publicKey: 'owner',
    signingKey: 'verify',
    protectionId: crypto.randomUUID(),
    wrappedKey: 'key',
    recovery: 'recovery',
    recoveryVerifier: 'verifier',
  };
  const directory = {
    id: crypto.randomUUID(),
    owner: profile.id,
    members: [
      {
        id: profile.id,
        publicKey: profile.publicKey,
        signingKey: profile.signingKey,
        item: null,
        write: true,
        history: true,
      },
    ],
    destroyKey: 'erase',
    epoch: 1,
    head: 0,
  };
  // Keep signed payloads visible so an accidentally serialized seed is detectable.
  const host = {
    ...storage().host,
    async signingKey() {
      return profile.signingKey;
    },
    async attest() {
      return 'signature';
    },
    async seal(_aad: string, ciphertext: string) {
      return { ciphertext, keys: [{ recipient: profile.id, box: 'test' }] };
    },
    async open(_aad: string, ciphertext: string) {
      return ciphertext;
    },
    async localIndex(rows: Rows, read: boolean) {
      return rows.map(([key, value]) => {
        if (!read) return btoa(key + ':' + value);
        const record = atob(value);
        if (!record.startsWith(key + ':')) throw Error('Mismatched record');
        return record.slice(key.length + 1);
      });
    },
    async verify() {},
    async unlock() {},
    async authenticateArchive(digest: string) {
      return digest;
    },
    async verifyArchive(digest: string, mac: string) {
      expect(mac).toBe(digest);
    },
  } as Platform;
  const store = new Store(storage().host);
  const replica = { directory, commits: log(), pending: log(), cursor: 0, published: false };
  await store.put(store.state, { ...store.state, profile, replicas: [replica] });
  const otp = { algorithm: 'SHA1', digits: 6, period: 30 } as const;
  const seed = 'ONXW2ZLTMVRXEZLU';
  const localOtp = { id: crypto.randomUUID(), seed };
  const login: Content = { kind: 'login', title: 'Mail', secret: 'login-password', otp, localOtp };
  const standalone: Content = { kind: 'totp', title: 'Studio', otp, localOtp };
  const ordinary: Content = { kind: 'totp', title: 'Portable', otp, secret: 'portable-seed' };
  const timeline = (s: Store) => new Timeline(s.reader(), host, s.state.replicas[0]!, () => true);
  const local: Rows = [];
  async function save(edits: Edit[]) {
    const history = timeline(store);
    const rows: Rows = [];
    const batch = await encryptEdits(host, profile.id, directory, edits, await history.project(), history, rows);
    expect(JSON.stringify(batch)).not.toContain(seed);
    const { pending, append } = await history.prepare(history.cache, batch);
    await store.put(store.state, { ...store.state, replicas: [{ ...replica, pending }] }, false, append, { rows });
    local.push(...rows);
    return batch.revisions;
  }
  const [attached, code, portable] = await save(
    [login, standalone, ordinary].map((value) => ({ item: crypto.randomUUID(), value, parents: [] })),
  );
  expect(local).toHaveLength(2);
  const first = (await timeline(store).entry(attached!.id))!;
  expect(first.value.localOtp?.seed).toBe(seed);
  expect(() => content(first.value)).toThrow();
  const [changed] = await save([
    { item: first.item, parents: [first.id], value: { ...first.value, title: 'Updated mail' } },
  ]);
  expect((await timeline(store).entry(changed!.id))?.value.localOtp?.seed).toBe(seed);
  expect(JSON.stringify(await timeline(store).project())).not.toContain(seed);

  let archive = '';
  for await (const chunk of backup(host, store.reader(), () => {})) archive += chunk;
  expect(archive).not.toContain(seed);
  for (const [, ciphertext] of local) expect(archive).not.toContain(ciphertext);
  const other = new Store(storage().host);
  const next = await recoverCopy(host, other.reader(), archive, 'password', false);
  await other.put(other.state, next);
  const restored = timeline(other);
  await restored.project();
  const account = (await restored.entry(changed!.id))!.value;
  expect(account).toEqual({ ...login, title: 'Updated mail', localOtp: { id: changed!.id } });
  expect((await restored.entry(code!.id))?.value).toEqual({ ...standalone, localOtp: { id: code!.id } });
  expect((await restored.entry(portable!.id))?.value).toEqual(ordinary);
  // Editing on a device without the seed preserves the original reference.
  const rows: Rows = [];
  const edit = { item: first.item, parents: [changed!.id], value: { ...account, title: 'Remote edit' } };
  const batch = await encryptEdits(host, profile.id, directory, [edit], await restored.project(), restored, rows);
  expect(rows).toHaveLength(0);
  const history = timeline(store);
  await history.project();
  const { pending, append } = await history.prepare(history.cache, batch);
  await store.put(store.state, { ...store.state, replicas: [{ ...replica, pending }] }, false, append);
  expect((await timeline(store).entry(batch.revisions[0]!.id))?.value.localOtp?.seed).toBe(seed);
});
