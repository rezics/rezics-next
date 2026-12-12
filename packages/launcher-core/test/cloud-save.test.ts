import { afterEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { cloudWorldId, decodeCloudSave, encodeCloudSave } from '../src/cloud-save.ts';
import { Saves } from '../src/saves.ts';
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
  for (const contents of ['MZbinary', '#!/bin/sh', 'token=private', '-----BEGIN OPENSSH PRIVATE KEY-----']) {
    await writeFile(slot, contents);
    const unsafe = await encodeCloudSave(await make('selected'), local, signal);
    await expect(buffer(unsafe.content())).rejects.toThrow('credentials');
  }
});
