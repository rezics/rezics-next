import { expect, test } from 'bun:test';
import type { Platform } from '../src/ports';
import { fresh, type Disk } from '../src/storage';
import { Refused, Remote, synchronize } from '../src/sync';
import type { Directory } from '../src/protocol';

function fixture() {
  const profile = {
    id: crypto.randomUUID(),
    publicKey: 'local',
    signingKey: 'signing',
    wrappedKey: 'key',
    recovery: 'recovery',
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
  const disk: Disk = {
    ...fresh(),
    profile,
    replicas: [{ directory, published: true, cursor: 0, commits: [], pending: [batch] }],
  };
  // No operation should need to decrypt, seal or sign during a locked download.
  const host = {} as Platform;
  function server(read: (path: string) => unknown) {
    return new (class extends Remote {
      override async request<T>(path: string): Promise<T> {
        if (path === '/profile') return profile as T;
        if (path === '/vaults') return [{ ...directory, head: 65 }] as T;
        if (path === '/devices') return [] as T;
        return read(path) as T;
      }
    })('https://sync.example.org', disk.device);
  }
  return { disk, host, batch, server };
}

test('a locked pull reconciles a lost acknowledgement beyond an invisible page without mutating the stored queue', async () => {
  const { disk, host, batch, server } = fixture();
  const api = server((path) => {
    if (path.endsWith('/changes?after=0&epoch=1')) return { head: 65, epoch: 1, next: 64, commits: [] };
    if (path.endsWith('/changes?after=64&epoch=1'))
      return {
        head: 65,
        epoch: 1,
        next: 65,
        commits: [{ ...batch, seq: 65, recorded: batch.created, actor: disk.profile!.id, device: disk.device }],
      };
    throw Error('Unexpected request');
  });
  const { next, dirty } = await synchronize(host, api, disk, false);
  expect(dirty).toBe(true);
  expect(next.replicas[0]?.cursor).toBe(65);
  expect(next.replicas[0]?.pending).toEqual([]);
  expect(next.replicas[0]?.commits.map((c) => c.id)).toEqual([batch.id]);
  expect(disk.replicas[0]?.pending).toEqual([batch]);
  expect(disk.replicas[0]?.cursor).toBe(0);
});

test('a revoked grant causes a new directory read while a revoked device requires approval', async () => {
  const { disk, host, server } = fixture();
  for (const status of [403, 410, 423]) {
    const api = server(() => {
      throw new Refused(status);
    });
    await expect(synchronize(host, api, disk, false)).rejects.toMatchObject({ status: status === 423 ? 423 : 409 });
    expect(disk.replicas[0]?.pending).toHaveLength(1);
  }
});
