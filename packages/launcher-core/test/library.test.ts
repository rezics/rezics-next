import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { LibraryChange, WorkbenchState } from '@rezics/launcher-contract';
import { GameLibraryStore } from '../src/library.ts';
import type { StoredInstance } from '../src/instances.ts';

async function fixture(
  run: (setup: {
    store: () => GameLibraryStore;
    active: StoredInstance[];
    extensions: WorkbenchState;
    path: string;
  }) => Promise<void>,
) {
  const base = resolve(import.meta.dir, '../.temp');
  await mkdir(base, { recursive: true });
  const dir = await mkdtemp(join(base, 'library-'));
  const active: StoredInstance[] = [
    {
      id: 'game-a',
      name: 'Survival',
      kind: 'minecraft',
      minecraft: { version: '1.21.1', loader: 'vanilla', prepared: false },
    },
    { id: 'game-b', name: 'Pinwheel', kind: 'local', workingDirectory: dir, executable: join(dir, 'Pinwheel.exe') },
  ];
  const extensions: WorkbenchState = { safeMode: false, issues: [], favorites: [], extensions: [] };
  const store = () =>
    new GameLibraryStore(dir, { activeRecords: async () => active }, { list: async () => extensions });
  try {
    await run({ store, active, extensions, path: join(dir, 'game-library.json') });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('provider detach survives restart, archive and restoration without mutating games or allowing a foreign game', () =>
  fixture(async ({ store, active, extensions }) => {
    const api = store();
    const change = async (input: LibraryChange) => api.edit({ ...input, revision: (await api.list()).revision });
    const id = 'rezics.minecraft';
    expect((await api.list()).providers).toEqual([
      { id, title: 'Minecraft', eligible: ['game-a'] },
      { id: 'rezics.visual-novel', title: 'Visual novels', eligible: [] },
    ]);
    await change({ action: 'membership', id, instanceIds: ['game-a'], include: false });
    const mc = active.shift()!;
    expect((await store().list()).providers[0]!.eligible).toEqual([]);
    active.push(mc);
    expect((await store().list()).excluded[id]).toEqual(['game-a']);
    await expect(change({ action: 'membership', id, instanceIds: ['game-b'], include: true })).rejects.toThrow(
      /supported/,
    );
    expect((await change({ action: 'membership', id, instanceIds: ['game-a'], include: true })).excluded).toEqual({});
    extensions.extensions.push({
      enabled: true,
      settings: {},
      revision: 'reviewed',
      source: { kind: 'file', sha256: 'a'.repeat(64) },
      manifest: {
        schemaVersion: 1,
        id: 'sample.games',
        name: 'Games',
        version: '1.0.0',
        contributes: { games: [{ id: 'pin', title: 'Pinwheel', executable: 'Pinwheel.exe', collection: true }] },
      },
    });
    expect((await api.list()).providers.find((entry) => entry.id === 'sample.games/pin')?.eligible).toEqual(['game-b']);
    await change({ action: 'membership', id: 'sample.games/pin', instanceIds: ['game-b'], include: false });
    extensions.safeMode = true;
    expect((await api.list()).providers).toHaveLength(2);
    extensions.safeMode = false;
    expect((await store().list()).excluded['sample.games/pin']).toEqual(['game-b']);
    expect((await store().list()).instances).toHaveLength(2);
    expect(JSON.stringify(await api.list())).not.toContain('Pinwheel.exe');
    expect(active[1]).toBe(mc);
  }));

test('collection edits are atomic, stale writes fail and dynamic filters cannot accept manual overrides', () =>
  fixture(async ({ store }) => {
    const api = store();
    const initial = await api.list();
    const saved = await api.edit({ action: 'create', title: ' Campaigns ', revision: initial.revision });
    const id = saved.collections[0]!.id;
    expect(saved.collections[0]!.title).toBe('Campaigns');
    await expect(api.edit({ action: 'create', title: 'Offline', revision: initial.revision })).rejects.toThrow(
      /changed/,
    );
    const write = {
      action: 'membership',
      revision: saved.revision,
      id,
      include: true,
      instanceIds: ['game-a', 'game-b'],
    };
    await expect(api.edit({ ...write, instanceIds: ['game-a', 'game-missing'] })).rejects.toThrow();
    const results = await Promise.allSettled([api.edit(write), api.edit(write)]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    const restored = await store().list();
    expect(restored.collections[0]).toMatchObject({ members: write.instanceIds });
    const favorites = await api.edit({ ...write, id: 'favorites', revision: restored.revision });
    const dynamic = await api.edit({
      action: 'create',
      title: 'Favorites today',
      filter: { favorite: true, installPlatforms: ['steam', 'unknown', 'platform:018943aa-abcd-4abc-9abc-0123456789ad'] },
      revision: favorites.revision,
    });
    expect((await store().list()).collections[1]).toMatchObject({
      filter: { favorite: true, installPlatforms: ['steam', 'unknown', 'platform:018943aa-abcd-4abc-9abc-0123456789ad'] },
    });
    await expect(api.edit({ ...write, id: dynamic.collections[1]!.id, revision: dynamic.revision })).rejects.toThrow(
      /dynamic/i,
    );
    const filtered = await api.edit({
      action: 'filter',
      id: dynamic.collections[1]!.id,
      filter: { loaders: ['fabric'] },
      revision: dynamic.revision,
    });
    const removed = await api.edit({ action: 'delete', id, revision: filtered.revision });
    expect(removed.collections).toHaveLength(1);
    expect(removed.favorites).toEqual(write.instanceIds);
    await api.recordLaunch('game-b', 12345678);
    expect((await store().list()).lastPlayed['game-b']).toBe(12345678);
  }));

test('invalid filters and damaged preferences leave installations readable and the original file intact', () =>
  fixture(async ({ store, path }) => {
    const api = store();
    const request = { action: 'create', title: 'Filter', revision: (await api.list()).revision };
    for (const filter of [
      { kinds: ['unknown'] },
      { installPlatforms: ['steam', 'steam'] },
      { installPlatforms: ['toString'] },
      { installPlatforms: ['platform:not-an-id'] },
      {
        installPlatforms: Array.from(
          { length: 65 },
          (_, i) => `platform:018943aa-abcd-4abc-9abc-${String(i).padStart(12, '0')}`,
        ),
      },
      { loaders: ['forge', 'forge'] },
      { reading: ['finished'] },
      { reading: ['plan', 'plan'] },
      { query: 'a'.repeat(161) },
      { path: 'private' },
    ]) {
      await expect(api.edit({ ...request, filter })).rejects.toThrow(/filters/);
    }
    await writeFile(path, 'bad');
    expect((await api.list()).instances).toHaveLength(2);
    await expect(api.edit(request)).rejects.toThrow(/could not be read/);
    await expect(api.recordLaunch('game-a', 123)).rejects.toThrow();
    expect(await readFile(path, 'utf8')).toBe('bad');
  }));

test('creating a collection from a game is atomic and a stored reading filter contains no journal data', () =>
  fixture(async ({ store, path }) => {
    const api = store();
    const request = { action: 'create', title: 'Play soon', revision: (await api.list()).revision };
    const filter = { reading: ['plan', 'paused'], favorite: false };
    for (const instanceIds of [['game-missing'], ['game-a', 'game-a'], []]) {
      await expect(api.edit({ ...request, instanceIds })).rejects.toThrow();
    }
    await expect(api.edit({ ...request, instanceIds: ['game-a'], filter })).rejects.toThrow();
    const saved = await api.edit({ ...request, instanceIds: ['game-b'] });
    expect(saved.collections[0]).toMatchObject({ mode: 'manual', members: ['game-b'] });
    const withQueue = await api.edit({ ...request, revision: saved.revision, title: 'Read soon', filter });
    expect((await store().list()).collections).toEqual(withQueue.collections);
    expect(withQueue.collections[1]).toMatchObject({ mode: 'dynamic', filter });
    expect(await readFile(path, 'utf8')).not.toMatch(/notes|routes|workingDirectory|executable/);
  }));

test('portable import uses the reviewed revision, rejects missing members and preserves unrelated groups', () =>
  fixture(async ({ store }) => {
    const api = store();
    const signal = new AbortController().signal;
    const before = await api.list();
    const manual = {
      id: 'collection-018943aa-abcd-4abc-9abc-0123456789ac',
      title: 'Story',
      mode: 'manual',
      members: ['game-b'],
    } as const;
    const item = { ...manual, members: [...manual.members] };
    await api.importCollection(item, before.revision, signal);
    const local = await api.list();
    await expect(api.importCollection({ ...item, title: 'Stale' }, before.revision, signal)).rejects.toThrow('Review');
    await expect(api.importCollection({ ...item, members: ['game-missing'] }, local.revision, signal)).rejects.toThrow(
      'Link',
    );
    const dynamic = {
      id: 'collection-018943aa-abcd-4abc-9abc-0123456789ad',
      title: 'Local games',
      mode: 'dynamic' as const,
      filter: { linked: false },
    };
    await api.importCollection(dynamic, local.revision, signal);
    expect((await store().list()).collections).toEqual([item, dynamic]);
  }));
