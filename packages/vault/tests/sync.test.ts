import { ledger } from './ledger';
import { makeGrant } from '../src/operations';
import { audience, profileAddress } from '../src/protocol';
import { expect, test } from 'bun:test';
import type { Platform } from '../src/ports';
import { syncPassword } from '../src/password';
import { backup, checkCopy } from '../src/archive';
import { log, Store, type Disk } from '../src/storage';
import { Refused, Remote, synchronize } from '../src/sync';
import type { Directory } from '../src/protocol';

import { storage, testPlatform } from './memory';
async function fixture() {
  const profile = {
    id: crypto.randomUUID(),
    publicKey: 'local',
    signingKey: 'signing',
    protectionId: crypto.randomUUID(),
    wrappedKey: 'key',
    recovery: 'recovery',
    recoveryVerifier: 'verifier',
  };
  const directory: Directory = {
    owner: profile.id,
    id: crypto.randomUUID(),
    epoch: 1,
    head: 0,
    destroyKey: 'destroy',
    members: [
      {
        id: profile.id,
        publicKey: profile.publicKey,
        signingKey: profile.signingKey,
        write: true,
        history: true,
        item: null,
      },
    ],
  };
  const batch = {
    id: crypto.randomUUID(),
    created: '2026-01-01T00:00:00.000Z',
    revisions: [
      {
        item: crypto.randomUUID(),
        id: crypto.randomUUID(),
        parents: [],
        ciphertext: 'encrypted',
        keys: [{ recipient: profile.id, box: 'envelope' }],
      },
    ],
  };
  const { host: adapter } = storage();
  const store = new Store(adapter);
  const pending = log();
  await store.reader().append(pending, [batch]);
  const disk: Disk = {
    ...store.state,
    profile,
    replicas: [{ directory, published: true, cursor: 0, commits: log(), pending }],
  };
  await store.put(store.state, disk);
  // No operation should need to decrypt, seal or sign during a locked download.
  const host = {} as Platform;
  function server(read: (path: string) => unknown) {
    return new (class extends Remote {
      override async request<T>(path: string): Promise<T> {
        if (path === '/sync') return { profile, directories: [{ ...directory, head: 65 }], devices: [] } as T;
        return read(path) as T;
      }
    })('https://sync.example.org', disk.device);
  }
  return { disk, host, batch, server, reader: store.reader() };
}

test('a locked pull reconciles a lost acknowledgement across a visibility gap without mutating the stored queue', async () => {
  const { disk, host, batch, server, reader } = await fixture();
  const api = server((path) => {
    if (path.endsWith('/changes?after=0&epoch=1'))
      return {
        head: 65,
        epoch: 1,
        next: 65,
        commits: [{ ...batch, seq: 65, recorded: batch.created, actor: disk.profile!.id, device: disk.device }],
      };
    throw Error('Unexpected request');
  });
  const { next, dirty } = await synchronize(host, api, disk, false, reader);
  expect(dirty).toBe(true);
  expect(next.replicas[0]?.cursor).toBe(65);
  expect(next.replicas[0]?.pending.length).toBe(0);
  expect((await reader.batch(next.replicas[0]!.commits, 1)).id).toBe(batch.id);
  expect(await reader.batch(disk.replicas[0]!.pending, 1)).toEqual(batch);
  expect(disk.replicas[0]?.cursor).toBe(0);
});

test('a revoked grant causes a new directory read while a revoked device requires approval', async () => {
  const { disk, host, server, reader } = await fixture();
  for (const status of [403, 410, 423]) {
    const api = server(() => {
      throw new Refused(status);
    });
    await expect(synchronize(host, api, disk, false, reader)).rejects.toMatchObject({
      status: status === 423 ? 423 : 409,
    });
    expect(disk.replicas[0]?.pending.length).toBe(1);
  }
});

test('a second device-only state cannot acknowledge or publish a stale offline password', async () => {
  const { disk, server } = await fixture();
  disk.account = 'owner';
  const old = crypto.randomUUID();
  const current = { ...disk.profile!, account: disk.account, protectionId: crypto.randomUUID(), wrappedKey: null };
  disk.passwordChange = { base: old };
  const writes: string[] = [];
  const api = server((path) => writes.push(path));
  await syncPassword(disk, current, api, true);
  expect(writes).toEqual([]);
  expect(disk.passwordChange.review).toBeTruthy();
  expect(disk.profile!.wrappedKey).toBe('key');

  // A deliberate password addition based on the current state can publish.
  disk.passwordChange = { base: current.protectionId };
  await syncPassword(disk, current, api, true);
  expect(writes).toEqual(['/profile/key']);
  expect(disk.passwordChange).toBeUndefined();
});

test('device-only backups retain recovery and pending edits without installation authority', async () => {
  const { disk, reader, batch } = await fixture();
  disk.profile!.wrappedKey = null;
  disk.deviceLock = { id: 'local-id', credential: 'prf-id', installation: disk.device, sealed: 'device-only' };
  disk.trust = { id: 'authority', server: 'sync', protected: 'approval', deviceUnlock: true };
  disk.ticket = { ciphertext: 'session', box: 'ticket' };
  const host = testPlatform({ ...storage().host, authenticateArchive: async () => 'mac' });
  let json = '';
  for await (const part of backup(host, reader, () => {})) json += part;
  const archive = JSON.parse(json);
  expect(archive.records[0]).toEqual(['profile', { profile: disk.profile }]);
  expect(archive.records).toContainEqual(['pending', batch]);
  for (const local of [
    disk.device,
    disk.deviceLock.credential!,
    disk.deviceLock.sealed,
    disk.trust.protected,
    disk.ticket.ciphertext,
  ])
    expect(json).not.toContain(local);
});

test('checking a backup requires the final verification, even with a matching profile header', async () => {
  const { disk, reader } = await fixture();
  let checked = false;
  const host = testPlatform({
    ...storage().host,
    authenticateArchive: async () => 'sample',
    signingKey: async () => disk.profile!.signingKey,
    verifyArchive: async () => {
      checked = true;
      throw Error('Rejected archive');
    },
  });
  let file = '';
  for await (const part of backup(host, reader, () => {})) file += part;
  await expect(checkCopy(host, new Blob([file]), disk.profile!.id, () => true)).rejects.toThrow('Could not verify');
  expect(checked).toBe(true);
});

test('pending edits prevent releasing an older server head, without blocking unrelated grants', async () => {
  const { timeline, write, host } = await ledger();
  const item = crypto.randomUUID();
  await write({ item, parents: [], value: { kind: 'password', title: 'Rotated', secret: 'replacement' } });
  const t = timeline();
  await t.project();
  const member = {
    id: await profileAddress('independent', 'peer', 'sign'),
    publicKey: 'peer',
    signingKey: 'sign',
    item,
    write: false,
    history: false,
  };
  await expect(makeGrant(host, member, t)).rejects.toThrow('Sync the selected changes');
  await expect(makeGrant(host, { ...member, item: null }, t)).rejects.toThrow('Sync the selected changes');
  expect((await makeGrant(host, { ...member, item: crypto.randomUUID() }, t)).boxes).toEqual([]);
});

test('a changed audience isolates an offline restore and its descendants before rewrapping or upload', async () => {
  const { store, host, profile, directory } = await ledger();
  const item = crypto.randomUUID();
  const id = crypto.randomUUID();
  const row = { id, item, parents: [], keys: [{ recipient: profile.id, box: 'local' }], ciphertext: 'sealed' };
  const review = { epoch: directory.epoch, audience: await audience(directory, [item]) };
  const pending = log();
  const created = new Date().toISOString();
  await store.reader().append(pending, [
    // The same access race on another device can affect an ordinary
    // offline password before it reaches Sync.
    { id: crypto.randomUUID(), created, revisions: [{ ...row, id: crypto.randomUUID() }] },
    { id: crypto.randomUUID(), created, review, revisions: [row] },
    { id: crypto.randomUUID(), created, revisions: [{ ...row, id: crypto.randomUUID(), parents: [id] }] },
  ]);
  await store.put(store.state, {
    ...store.state,
    account: 'owner',
    replicas: [{ directory, published: true, pending, commits: log(), cursor: 0 }],
  });
  const updated = {
    ...directory,
    epoch: directory.epoch + 1,
    members: [
      ...directory.members,
      {
        id: await profileAddress('independent', 'later', 'key'),
        item,
        write: false,
        history: false,
        publicKey: 'later',
        signingKey: 'key',
        proof: 'grant',
      },
    ],
  };
  const api = new (class extends Remote {
    override async request<T>(path: string): Promise<T> {
      if (path !== '/sync') throw Error('Unexpected network request ' + path);
      return {
        profile: { ...profile, account: 'owner' },
        directories: [updated],
        devices: [],
        emergency: [],
        recovery: { trusted: [] },
      } as T;
    }
  })('https://sync.example.org', store.state.device);
  const { next } = await synchronize(host, api, store.state, true, store.reader());
  expect(next.unsent?.[0]?.batches.length).toBe(3);
  expect(next.replicas[0]?.pending.length).toBe(0);
});
