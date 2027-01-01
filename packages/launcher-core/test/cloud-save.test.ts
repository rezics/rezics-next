import { afterEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { cloudWorldId, decodeCloudSave, encodeCloudSave } from '../src/cloud-save.ts';
import { Saves } from '../src/saves.ts';
import { nativeSaveScope } from '../src/local-cloud-save.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('cloud-world-');
afterEach(directories.cleanup);
const signal = new AbortController().signal;
const selection = { kind: 'world', id: '小村 🌲' } as const;
const scope = { profileId: randomUUID(), kind: 'minecraft-world', worldId: cloudWorldId(selection.id) } as const;
const context = { version: '1.21.1', loader: 'vanilla', mods: ['local-pack-name'] } as const;

async function checkpoint() {
  const root = await directories.create();
  const world = join(root, 'saves', selection.id);
  const sibling = join(root, 'saves', 'Other');
  await mkdir(join(world, 'empty'), { recursive: true });
  await mkdir(sibling);
  await writeFile(join(world, 'level.dat'), 'original');
  await writeFile(join(sibling, 'level.dat'), 'sibling secret');
  const roots = [{ id: 'world', path: world }];
  const store = new Saves(join(root, 'instance'), async () => roots, 'minecraft');
  const release = { ...context, mods: [...context.mods] };
  const record = await store.create(roots, release, 'private label', selection);
  const folder = await store.exportSnapshot(record.id, root);
  const archive = await encodeCloudSave(folder, scope, signal);
  const bytes = await buffer(archive.content());
  return { root, folder, release, world, sibling, store, record, bytes, roots };
}

async function unpack(bytes: Buffer, expected: Parameters<typeof decodeCloudSave>[2] = scope) {
  const dir = await directories.create();
  const handle = await open(join(await directories.create(), 'download'), 'wx+');
  try {
    await handle.writeFile(bytes);
    await decodeCloudSave(handle, dir, expected, 7, signal);
    return dir;
  } finally {
    await handle.close();
  }
}

test('only the selected world travels and a missing world can be recovered after import and review', async () => {
  const { bytes, world, sibling, store, release, roots, record, root } = await checkpoint();
  for (const excluded of [root, 'sibling secret', 'private label', 'local-pack-name']) {
    expect(bytes.includes(excluded)).toBeFalse();
  }
  await store.setPinned(record.id, true);
  const again = await encodeCloudSave(await store.exportSnapshot(record.id, root), scope, signal);
  expect(await buffer(again.content())).toEqual(bytes);
  await rm(world, { recursive: true });
  const downloaded = await store.importSnapshot(await unpack(bytes), 'minecraft', async () => roots);
  expect(downloaded.selection).toEqual(selection);
  expect(downloaded.label).toBe('REZICS backup #7');
  expect(await readdir(join(root, 'saves'))).toEqual(['Other']);
  const preview = await store.preview(downloaded.id, roots, release.version);
  expect(preview.currentSaves).toEqual({});
  expect(preview.review).toBeDefined();
  await store.restore(downloaded.id, release, undefined, { review: preview.review!, allowedRoots: roots });
  expect(await readFile(join(world, 'level.dat'), 'utf8')).toBe('original');
  expect(await readdir(join(world, 'empty'))).toEqual([]);
  expect(await readFile(join(sibling, 'level.dat'), 'utf8')).toBe('sibling secret');
});

test('rejects all-world backups, another profile, mismatched worlds, traversal and changed root contents', async () => {
  const { root, bytes, release, store, roots, world } = await checkpoint();
  const all = await store.create([{ id: 'worlds', path: join(root, 'saves') }], release);
  const folder = await store.exportSnapshot(all.id, root);
  await expect(encodeCloudSave(folder, scope, signal)).rejects.toThrow('scope');
  await expect(unpack(bytes, { ...scope, profileId: randomUUID() })).rejects.toThrow('scope');
  await expect(unpack(bytes, { ...scope, worldId: cloudWorldId('Other') })).rejects.toThrow('scope');
  const traversal = Buffer.from(bytes);
  traversal.write('../escape', traversal.indexOf('level.dat'));
  await expect(unpack(traversal)).rejects.toThrow('scope');
  const altered = Buffer.from(bytes);
  altered.write('injected', altered.indexOf('original'));
  const before = await store.list();
  await expect(store.importSnapshot(await unpack(altered), 'minecraft', async () => roots)).rejects.toThrow('manifest');
  expect(await store.list()).toEqual(before);
  expect(await readFile(join(world, 'level.dat'), 'utf8')).toBe('original');
});

test('a local archive needs exactly one selected root and cannot be relabeled as a VN save', async () => {
  const root = await directories.create();
  const path = join(root, 'saves');
  await mkdir(path);
  const slot = join(path, 'slot.sav');
  await writeFile(slot, 'safe content');
  const local = { profileId: randomUUID(), kind: 'local-save', worldId: null } as const;
  const vn = { ...local, kind: 'vn-save' } as const;
  const store = new Saves(join(root, 'instance'), async () => [{ id: 'selected', path }], 'local');
  async function make(id: string) {
    const snapshot = await store.create([{ id, path }], undefined);
    return store.exportSnapshot(snapshot.id, root);
  }
  await expect(encodeCloudSave(await make('local'), local, signal)).rejects.toThrow('scope');
  const source = await make('selected');
  const native = { ...local, nativeScope: 'a'.repeat(64) };
  await expect(encodeCloudSave(source, native, signal)).rejects.toThrow('scope');
  const encoded = await encodeCloudSave(source, local, signal);
  const bytes = await buffer(encoded.content());
  expect(encoded.files).toEqual([{ name: 'slot.sav', bytes: 12 }]);
  await expect(unpack(bytes, vn)).rejects.toThrow('scope');
  await expect(unpack(bytes, { ...local, worldId: 'world' })).rejects.toThrow('scope');
  await expect(unpack(bytes, { ...local, profileId: randomUUID() })).rejects.toThrow('scope');
  const header = JSON.parse(bytes.toString('utf8', 4, 4 + bytes.readUInt32BE()));
  header.manifest.snapshot.bytes = 2 * 1024 ** 3 + 1;
  header.manifest.roots[0].bytes = header.manifest.snapshot.bytes;
  const oversized = Buffer.from(JSON.stringify(header));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(oversized.length);
  await expect(unpack(Buffer.concat([length, oversized]), local)).rejects.toThrow('scope');
  const legacy = await encodeCloudSave(source, vn, signal);
  await expect(unpack(await buffer(legacy.content()), local)).rejects.toThrow('scope');
  for (const [original, replacement] of [
    ['slot.sav', 'game.exe'],
    ['slot.sav', '../x.sav'],
    ['safe content', 'MZprogram...'],
    ['safe content', 'password=123'],
  ] as const) {
    const altered = Buffer.from(bytes);
    altered.write(replacement, altered.indexOf(original));
    await expect(unpack(altered, local)).rejects.toThrow();
  }
  for (const contents of [
    'MZbinary',
    '#!/bin/sh',
    'token=private',
    ['-----BEGIN', 'OPENSSH PRIVATE KEY-----'].join(' '),
  ]) {
    await writeFile(slot, contents);
    const unsafe = await encodeCloudSave(await make('selected'), local, signal);
    await expect(buffer(unsafe.content())).rejects.toThrow('credentials');
  }
});

async function nativeGame(platform: 'linux' | 'win32', format = 'journey-1', releaseId = 'stable', portable = true) {
  const dataDir = await directories.create();
  const id = 'game-journey-' + platform;
  const home = join(dataDir, 'instances', id);
  const workingDirectory = join(home, 'game');
  const executable = join(workingDirectory, 'play');
  const saves = { directory: 'saves/' + platform, format, portable };
  const path = join(workingDirectory, saves.directory);
  const slot = join(path, 'slot.sav');
  await mkdir(path, { recursive: true });
  await writeFile(executable, 'game');
  await writeFile(slot, platform);
  const release = { packageId: 'games.journey', releaseId, version: '1' };
  const artifact = {
    platform,
    arch: 'x64',
    size: 4,
    sha256: 'a'.repeat(64),
    url: 'https://example.org/play',
    saves,
  } as const;
  const game = {
    id,
    kind: 'local',
    name: 'Journey',
    workingDirectory,
    executable,
    openSource: { ...release, artifact },
  } as const;
  const roots = [{ id: 'selected', path }];
  const store = new Saves(home, async () => roots, 'local', undefined, { game, dataDir, activeGames: async () => [] });
  const save = await store.create(roots, undefined);
  const folder = await store.exportSnapshot(save.id, dataDir);
  return { folder, store, roots, slot, nativeScope: nativeSaveScope({ ...release, saves }) };
}

test('private and offline native bundles keep the release and format across platform-specific folders', async () => {
  const source = await nativeGame('linux');
  const target = await nativeGame('win32');
  const local = { profileId: randomUUID(), kind: 'local-save', worldId: null } as const;
  const archive = await encodeCloudSave(source.folder, { ...local, nativeScope: source.nativeScope }, signal);
  const bytes = await buffer(archive.content());
  await expect(unpack(bytes, local)).rejects.toThrow('scope');
  for (const mismatch of [
    await nativeGame('win32', 'journey-2'),
    await nativeGame('win32', 'journey-1', 'test'),
    await nativeGame('linux', 'journey-1', 'stable', false),
  ]) {
    await expect(unpack(bytes, { ...local, nativeScope: mismatch.nativeScope })).rejects.toThrow('scope');
    await expect(mismatch.store.importSnapshot(source.folder, 'local', async () => mismatch.roots)).rejects.toThrow(
      'save format',
    );
    expect(await mismatch.store.list()).toHaveLength(1);
  }
  const { roots, slot, store } = target;
  const downloaded = await unpack(bytes, { ...local, nativeScope: target.nativeScope });
  const { folder } = await store.localCloudHistory();
  const incoming = await store.importSnapshot(downloaded, 'local', async () => roots, {
    revision: folder!.revision,
    signal,
    beforeCommit: async () => {},
  });
  expect(await readFile(slot, 'utf8')).toBe('win32');
  async function restore(id: string) {
    const preview = await store.preview(id, roots);
    return store.restore(id, undefined, undefined, { review: preview.review!, allowedRoots: roots });
  }
  const first = await restore(incoming.id);
  expect(await readFile(slot, 'utf8')).toBe('linux');
  await writeFile(slot, 'another session');
  const second = await restore(incoming.id);
  expect(second.recoverySnapshotId).not.toBe(first.recoverySnapshotId);
  const stale = await store.preview(second.recoverySnapshotId!, roots);
  await writeFile(slot, 'latest session');
  await expect(
    store.restore(second.recoverySnapshotId!, undefined, undefined, { review: stale.review!, allowedRoots: roots }),
  ).rejects.toThrow();
  expect(await readFile(slot, 'utf8')).toBe('latest session');
  await restore(second.recoverySnapshotId!);
  expect(await readFile(slot, 'utf8')).toBe('another session');
});

test('explicitly selected native slots travel with their exact companions and still undergo content review', async () => {
  const local = { profileId: randomUUID(), kind: 'local-save', worldId: null } as const;
  for (const [directory, slot, companions] of [
    ['game/saves', 'quick-2-LT123.save', ['persistent', 'persistent.bak']],
    ['www/save', 'file1.rpgsave', ['config.rpgsave.bak', 'global.rpgsave', 'file1.rpgsave.bak']],
    ['save', 'file0.rmmzsave', ['config.rmmzsave', 'global.rmmzsave.bak', 'file0.rmmzsave.bak']],
  ] as const) {
    const root = await directories.create();
    const path = join(root, directory);
    const executable = join(root, 'play.exe');
    const dataDir = join(root, 'profile');
    await mkdir(path, { recursive: true });
    await writeFile(executable, 'local program');
    const game = { kind: 'local', id: 'game-portable', name: 'Portable', executable, workingDirectory: root } as const;
    const roots = [{ id: 'selected', path }];
    const store = new Saves(join(dataDir, game.id), async () => roots, 'local', undefined, {
      dataDir,
      game: { ...game, saveDirectory: path },
      activeGames: async () => [game],
    });
    for (const name of companions) await writeFile(join(path, name), 'companion');
    await store.create(roots, undefined);
    expect((await store.localCloudHistory()).snapshots).toHaveLength(0);
    await writeFile(join(path, slot), 'recorded progress');
    if (directory === 'game/saves') {
      const implicitRoots = [{ id: 'local', path }];
      const implicit = new Saves(join(dataDir, game.id), async () => implicitRoots, 'local', undefined, {
        dataDir,
        game,
        activeGames: async () => [game],
      });
      await implicit.createAutomatic(implicitRoots, undefined);
      expect((await implicit.localCloudHistory()).folder).toBeUndefined();
      expect((await store.localCloudHistory()).snapshots).toHaveLength(0);
    }
    const source = await store.create(roots, undefined);
    const { snapshots, folder } = await store.localCloudHistory();
    expect(snapshots).toEqual([source]);
    const exportArchive = async (id: string) => {
      const bundle = await store.exportSnapshot(id, root, { revision: folder!.revision, signal });
      const archive = await encodeCloudSave(bundle, local, signal);
      return buffer(archive.content());
    };
    const bytes = await exportArchive(source.id);
    const unpacked = await unpack(bytes, local);
    expect((await readdir(join(unpacked, 'data', 'selected'))).sort()).toEqual([slot, ...companions].sort());
    await writeFile(join(path, companions[0]), 'token=private');
    await expect(exportArchive((await store.create(roots, undefined)).id)).rejects.toThrow('credentials');
    const missingSlot = Buffer.from(bytes);
    missingSlot.write('x'.repeat(slot.length - 4) + '.sav', missingSlot.indexOf(slot));
    await expect(unpack(missingSlot, local)).rejects.toThrow('unsupported');
    const altered = Buffer.from(bytes);
    altered.write('MZprogram', altered.indexOf('companion'));
    await expect(unpack(altered, local)).rejects.toThrow('credentials');
    if (directory === 'game/saves') {
      await writeFile(join(path, companions[0]), 'companion');
      await writeFile(join(path, slot), 'PK\x03\x04compressed');
      await expect(exportArchive((await store.create(roots, undefined)).id)).rejects.toThrow('ZIP-based');
    }
  }
});

test('native companions never grant general backup suffixes or mixed save formats', async () => {
  const root = await directories.create();
  const path = join(root, 'save');
  await mkdir(path);
  const roots = [{ id: 'selected', path }];
  const store = new Saves(join(root, 'instance'), async () => roots, 'local');
  const local = { profileId: randomUUID(), kind: 'local-save', worldId: null } as const;
  await writeFile(join(path, 'file1.rpgsave'), 'slot');
  for (const name of [
    'other.bak',
    'other.rpgsave',
    'other.rpgsave.bak',
    'file1234567.rpgsave.bak',
    'global.rmmzsave.bak',
    'persistent',
    'persistent.bak.bak',
    'Persistent.bak',
  ]) {
    await writeFile(join(path, name), 'unexpected');
    const source = await store.create(roots, undefined);
    const archive = await encodeCloudSave(await store.exportSnapshot(source.id, root), local, signal);
    await expect(buffer(archive.content())).rejects.toThrow('unsupported');
    await rm(join(path, name));
  }
});
