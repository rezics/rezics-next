import { afterEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { ZipFile } from 'yazl';
import { applyGamePack, listGamePacks, reviewGamePack, type GamePackTarget } from '../src/game-packs.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('game-pack-');
afterEach(directories.cleanup);

async function fixture(game: GamePackTarget['game'], gameVersion: string, files: Record<string, string>) {
  const root = await directories.create();
  const directory = join(root, game === 'terraria' ? 'ResourcePacks' : 'mods');
  await mkdir(directory);
  const zip = new ZipFile();
  for (const [name, data] of Object.entries(files)) zip.addBuffer(Buffer.from(data), name);
  zip.end();
  const bytes = await buffer(zip.outputStream);
  const file = join(root, 'Sunset.zip');
  await writeFile(file, bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const request = { action: 'install' as const, root, game, gameVersion, file, size: bytes.length, sha256 };
  return { directory, request, bytes };
}

const locale = {
  'sky/info.json': JSON.stringify({
    name: 'blue-sky',
    title: 'Blue sky',
    author: 'Player',
    version: '1.0.1',
    factorio_version: '2.0',
    dependencies: ['base >= 2.0.12'],
  }),
  'sky/locale/en/sky.cfg': '[item-name]\nblue-sky=Blue sky',
};
const content = {
  'mod.json': JSON.stringify({ name: 'sunset', minGameVersion: '160.3', version: '1.0.0' }),
  'content/items/sun.json': '{"color":"ffaa33"}',
};
const resource = {
  'pack.json': JSON.stringify({
    Name: 'Sunset',
    Author: 'Player',
    Description: 'Sky',
    Version: { major: 1, minor: 0 },
  }),
  'Content/Localization/en-US.json': '{"ItemName":{"Torch":"Sun"}}',
};

test('Factorio checks the release line and base dependency, then publishes and removes the original ZIP', async () => {
  const { directory, request, bytes } = await fixture('factorio', '2.0.16', locale);
  for (const gameVersion of ['2.1.0', '2.0.9']) {
    await expect(reviewGamePack({ ...request, gameVersion })).rejects.toThrow('Factorio');
  }
  const review = await reviewGamePack(request);
  expect(review.name).toBe('blue-sky_1.0.1.zip');
  await expect(applyGamePack({ ...request, gameVersion: '2.0.17' }, review.revision)).rejects.toThrow('changed');
  expect(await readdir(directory)).toEqual([]);
  await applyGamePack(request, review.revision);
  expect(await readFile(join(directory, review.name))).toEqual(bytes);
  expect((await listGamePacks(request)).managed).toEqual([
    { name: review.name, size: bytes.length, sha256: request.sha256, status: 'installed' },
  ]);
  const remove = { ...request, action: 'remove' as const, name: review.name };
  await applyGamePack(remove, (await reviewGamePack(remove)).revision);
  expect(await readdir(directory)).toEqual([]);
});

test('Mindustry blocks scripts, older builds, case aliases and same-byte unmanaged replacements', async () => {
  const unsafe = await fixture('mindustry', '160.4', { ...content, 'scripts/main.js': 'exit()' });
  await expect(reviewGamePack(unsafe.request)).rejects.toThrow('Unsupported');
  const { directory, request, bytes } = await fixture('mindustry', '160.10', content);
  await expect(reviewGamePack({ ...request, gameVersion: '160.2' })).rejects.toThrow('minimum build');
  const review = await reviewGamePack(request);
  const alias = join(directory, 'SUNSET.ZIP');
  await writeFile(alias, bytes);
  await expect(applyGamePack(request, review.revision)).rejects.toThrow('already exists');
  expect((await listGamePacks(request)).unmanaged).toEqual(['SUNSET.ZIP']);
  await unlink(alias);
  await applyGamePack(request, review.revision);
  const remove = { ...request, action: 'remove' as const, name: 'sunset.zip' };
  const preview = await reviewGamePack(remove);
  const path = join(directory, remove.name);
  await unlink(path);
  await writeFile(path, bytes);
  await expect(applyGamePack(remove, preview.revision)).rejects.toThrow('changed');
  expect(await readFile(path)).toEqual(bytes);
  expect((await listGamePacks(request)).managed[0]?.status).toBe('changed');
});

test('Terraria binds the selected folder and bytes and can finish interrupted removal', async () => {
  const { directory, request } = await fixture('terraria', '1.4.4.9', resource);
  await expect(reviewGamePack({ ...request, sha256: '0'.repeat(64) })).rejects.toThrow('SHA-256');
  const review = await reviewGamePack(request);
  expect(review.name).toBe('Sunset.zip');
  const other = directory + '-moved';
  await rename(directory, other);
  await symlink(other, directory, 'junction');
  await expect(applyGamePack(request, review.revision)).rejects.toThrow('links');
  expect(await readdir(other)).toEqual([]);
  await unlink(directory);
  await rename(other, directory);
  await applyGamePack(request, review.revision);
  await unlink(join(directory, review.name));
  expect((await listGamePacks(request)).managed[0]?.status).toBe('detached');
  const remove = { ...request, action: 'remove' as const, name: review.name };
  await applyGamePack(remove, (await reviewGamePack(remove)).revision);
  expect(await readdir(directory)).toEqual([]);
});
