import { afterEach, expect, test } from 'bun:test';
import type { MinecraftFolderChoice, MinecraftFolderPreview, MinecraftSelection } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile, readdir, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Instances } from '../src/instances.ts';
import { MinecraftVersions } from '../src/minecraft-versions.ts';
import { MinecraftFolders } from '../src/plugins/minecraft-folder.ts';
import { prismSelection, profileSelection } from '../src/plugins/minecraft-folder-layout.ts';

const scratch = fileURLToPath(new URL('../../../.temp/', import.meta.url));
const roots: string[] = [];
const builtIn = { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.14' } as const;
const vanilla = { version: '1.21.1', loader: 'vanilla' } as const;
const signal = new AbortController().signal;
const prism = {
  formatVersion: 1,
  components: [
    { uid: 'org.lwjgl3', version: '3.3.1' },
    { uid: 'net.minecraft', version: builtIn.version },
    { uid: 'net.fabricmc.intermediary', version: builtIn.version },
    { uid: 'net.fabricmc.fabric-loader', version: builtIn.fabricVersion },
  ],
};

async function fixture() {
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'mc-folder-'));
  roots.push(root);
  const data = join(root, 'launcher');
  const source = join(root, 'Isolated game');
  const instances = new Instances(data);
  const requests: string[] = [];
  const versions = new MinecraftVersions((async (request: RequestInfo | URL) => {
    requests.push(String(request));
    return Response.json({ versions: [] });
  }) as typeof fetch);
  const folders = new MinecraftFolders(data, instances, versions);
  return { root, data, source, instances, folders, requests };
}

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { force: true, recursive: true });
});

async function put(dir: string, path: string, data: string | Buffer) {
  const target = join(dir, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, data);
  return target;
}

function level(version: string) {
  const release = Buffer.from(version);
  const header = Buffer.from('\x0a\x00\x00\x0a\x00\x04Data\x0a\x00\x07Version\x01\x00\x08Snapshot\x00\x08\x00\x04Name');
  return gzipSync(Buffer.concat([header, Buffer.from([0, release.length]), release, Buffer.alloc(3)]));
}

function choice(
  review: MinecraftFolderPreview,
  selection: MinecraftSelection = review.selection ?? vanilla,
): MinecraftFolderChoice {
  return {
    name: 'My copy',
    selection,
    items: review.items.map((_, index) => index),
    confirmNewerWorlds: false,
    allowCatalogue: false,
  };
}

test('a Prism player reviews files offline and imports an isolated selection with disabled mods', async () => {
  const { source, data, instances, folders, requests } = await fixture();
  const game = join(source, '.minecraft');
  const metadata = await put(source, 'mmc-pack.json', JSON.stringify(prism));
  await put(source, 'instance.cfg', 'PreLaunchCommand=never-run');
  await put(game, 'saves/Island/level.dat', level('1.21.1'));
  const region = Buffer.alloc(525410, 7);
  const original = await put(game, 'saves/Island/region/r.0.0.mca', region);
  await put(game, 'saves/Island/session.lock', 'lock');
  await put(game, 'saves/Island/logs/latest.log', 'unused');
  await put(game, 'saves/Island/stats/player.json', '{"minecraft:cookie":1}');
  await put(game, 'saves/Island/data.json', '{"refreshToken":"do not copy"}');
  await put(game, 'saves/Island/start.bat', 'unused');
  await put(game, 'saves/Other/level.dat', level('1.21.5'));
  await put(game, 'mods/alpha.jar', 'opaque mod');
  await put(game, 'mods/beta.jar.disabled', 'opaque disabled mod');
  await put(game, 'mods/evil.js', 'unused');
  await put(game, 'config/display/options.toml', 'zoom = 100');
  await put(game, 'config/accounts.json', '{"value":"do not copy"}');
  await put(game, 'config/unsafe.json', '{"accessToken":"do not copy"}');
  await put(game, 'config/YES_STEVE_MODEL/cache/metadata.json', '{"value":"do not copy"}');
  await put(game, 'config/yes_steve_model-client.toml', 'theme = "private"');
  await put(game, 'config/hooks/run.cfg', 'unused');
  await put(game, 'resourcepacks/Clouds.zip', 'opaque zip');
  await put(game, 'libraries/library.jar', 'unused');
  await put(game, 'launcher_accounts.json', 'do not copy');
  await put(game, 'logs/latest.log', 'unused');
  const review = await folders.inspect(source, signal);
  expect(review.layout).toBe('prism');
  expect(review.selection).toEqual(builtIn);
  expect(review.items.map((item) => item.name)).toEqual([
    'Island',
    'Other',
    'alpha.jar',
    'beta.jar.disabled',
    'display/options.toml',
    'Clouds.zip',
  ]);
  expect(review.items[0]?.worldVersion).toBe('1.21.1');
  expect(review.items[0]?.files[1]?.sha256).toBe(createHash('sha256').update(region).digest('hex'));
  expect(JSON.stringify(review)).not.toContain('do not copy');
  expect(await readdir(dirname(source))).toEqual(['Isolated game']);
  await expect(folders.import(source, review, choice(review), signal)).rejects.toThrow('newer worlds');
  await expect(folders.import(source, review, choice(review, vanilla), signal)).rejects.toThrow('exact release');
  const selected = { ...choice(review), items: [5, 4, 3, 2, 0] };
  const instance = await folders.import(source, review, selected, signal);
  expect(instance.minecraft).toEqual({ ...builtIn, prepared: false });
  const destination = instances.gamePath(instance.id);
  expect((await readdir(destination)).sort()).toEqual(['config', 'mods', 'resourcepacks', 'saves']);
  expect((await readdir(join(destination, 'mods'))).sort()).toEqual(['alpha.jar.disabled', 'beta.jar.disabled']);
  expect(await readdir(join(destination, 'config'))).toEqual(['display']);
  expect(await readdir(join(destination, 'saves'))).toEqual(['Island']);
  expect((await readdir(join(destination, 'saves/Island'))).sort()).toEqual(['level.dat', 'region', 'stats']);
  const copied = join(destination, 'saves/Island/region/r.0.0.mca');
  expect((await readFile(copied)).equals(region)).toBe(true);
  await writeFile(copied, 'independent');
  expect((await readFile(original)).equals(region)).toBe(true);
  expect(await readFile(metadata, 'utf8')).toBe(JSON.stringify(prism));
  expect(await readFile(join(game, 'mods/alpha.jar'), 'utf8')).toBe('opaque mod');
  await expect(
    folders.import(source, review, { ...selected, name: 'Retry', items: selected.items.reverse() }, signal),
  ).rejects.toThrow('Already imported');
  expect(await instances.list()).toEqual([instance]);
  await instances.archiveMinecraft(instance.id);
  await expect(folders.import(source, review, selected, signal)).rejects.toThrow('Archived');
  expect(await readdir(join(data, 'instances/.duplicate-staging'))).toEqual([]);
  expect(requests).toEqual([]);
}, 20_000);

test('the game and loader are extracted without resolving launcher URLs, hooks, libraries or runtime settings', () => {
  const profile = (value: object) => profileSelection(Buffer.from(JSON.stringify(value)));
  expect(profile({ id: '1.21.1', mainClass: 'unused', javaVersion: { majorVersion: 12 } })).toEqual(vanilla);
  expect(
    profile({
      id: 'HMCL',
      patches: [
        { id: 'game', version: '1.21.1' },
        { id: 'fabric', version: '0.16.14' },
      ],
    }),
  ).toEqual(builtIn);
  expect(
    profile({ inheritsFrom: '1.20.1', libraries: [{ name: 'net.minecraftforge:forge:1.20.1-47.2.0:universal' }] }),
  ).toEqual({ version: '1.20.1', loader: 'forge', forgeVersion: '47.2.0' });
  expect(profile({ clientVersion: '1.21.1', libraries: [{ name: 'net.neoforged:neoforge:21.1.5' }] })).toEqual({
    version: '1.21.1',
    loader: 'neoforge',
    neoForgeVersion: '21.1.5',
  });
  expect(() => profile({ id: '1.20', clientVersion: '1.21' })).toThrow('conflicting');
  expect(() => profile({ id: '24w13a' })).toThrow('Unsupported');
  expect(() => profile({ type: 'snapshot', id: 'custom' })).toThrow('Unsupported');
  expect(() => prismSelection(Buffer.from('bad'))).toThrow('metadata');
  expect(() =>
    prismSelection(
      Buffer.from(JSON.stringify({ components: [...prism.components, { uid: 'org.quiltmc.quilt-loader' }] })),
    ),
  ).toThrow('Unsupported');
});

test('a version profile pins the exact metadata and same-length content before the copy is published', async () => {
  const { source, data, folders, instances } = await fixture();
  const profile = await put(source, 'Isolated game.json', '{"id":"1.21.1"}');
  const file = await put(source, 'config/display.json', '{"size":11}');
  const review = await folders.inspect(source, signal);
  expect(review.layout).toBe('version');
  expect(review.selection).toEqual(vanilla);
  await writeFile(file, '{"size":12}');
  await expect(folders.import(source, review, choice(review), signal)).rejects.toThrow('changed');
  await writeFile(file, '{"size":11}');
  await writeFile(profile, '{"id":"1.21.1","arguments":{}}');
  await expect(folders.import(source, review, choice(review), signal)).rejects.toThrow('changed');
  expect(await instances.list()).toEqual([]);
  expect(await readdir(join(data, 'instances/.duplicate-staging'))).toEqual([]);
  const next = await folders.inspect(source, signal);
  const imported = await folders.import(source, next, choice(next), signal);
  expect(await instances.list()).toEqual([imported]);
}, 20_000);

test('manual matching requires an official exact release and fresh selection, with explicit consent for newer worlds', async () => {
  const { source, folders, requests, instances } = await fixture();
  await put(source, 'saves/Island/level.dat', level('1.21.7'));
  const review = await folders.inspect(source, signal);
  expect(review.selection).toBeUndefined();
  const options = { ...choice(review), confirmNewerWorlds: true };
  for (const items of [[], [0, 0], [-1], [2]]) {
    await expect(folders.import(source, review, { ...options, items }, signal)).rejects.toThrow('Select files');
  }
  const other = { ...options, selection: { ...vanilla, version: '1.22.3' } };
  await expect(folders.import(source, review, other, signal)).rejects.toThrow('Connect');
  expect(requests).toEqual([]);
  await expect(folders.import(source, review, { ...other, allowCatalogue: true }, signal)).rejects.toThrow(
    'unavailable',
  );
  expect(requests).toEqual(['https://piston-meta.mojang.com/mc/game/version_manifest_v2.json']);
  expect(await instances.list()).toEqual([]);
  const instance = await folders.import(source, review, options, signal);
  expect(instance.minecraft).toEqual({ ...vanilla, prepared: false });
}, 15_000);

test('refuses data overlap, linked ancestors, hard links, mod name collisions and oversized files', async () => {
  const { source, root, data, folders } = await fixture();
  await expect(folders.inspect(root, signal)).rejects.toThrow('separate');
  await expect(folders.inspect(join(data, 'nested'), signal)).rejects.toThrow('separate');
  const entry = await put(source, 'mods/tool.jar', 'contents');
  const alias = join(root, 'alias');
  await symlink(source, alias, process.platform === 'win32' ? 'junction' : 'dir');
  await expect(folders.inspect(join(alias, 'mods'), signal)).rejects.toThrow('links');
  const target = join(source, 'config');
  await symlink(join(source, 'mods'), target, process.platform === 'win32' ? 'junction' : 'dir');
  await expect(folders.inspect(source, signal)).rejects.toThrow('links');
  await rm(target);
  const linked = join(root, 'external');
  await link(entry, linked);
  await expect(folders.inspect(source, signal)).rejects.toThrow('links');
  await rm(linked);
  const disabled = await put(source, 'mods/tool.jar.disabled', 'conflict');
  await expect(folders.inspect(source, signal)).rejects.toThrow('collide');
  await rm(disabled);
  const metadata = await put(source, 'version.json', '1');
  await truncate(metadata, 4 * 1024 ** 2 + 1);
  await expect(folders.inspect(source, signal)).rejects.toThrow('limits');
}, 20_000);

test('cancellation and a competing destination clear just the unpublished instance', async () => {
  const { data, instances } = await fixture();
  const revision = '1'.repeat(64);
  const controller = new AbortController();
  const run = (work: (path: string) => Promise<void>, active = signal) =>
    instances.publishMinecraftFolder(revision, 'Independent', vanilla, work, active);
  await expect(
    run(async (game) => {
      await put(game, 'config/display.cfg', 'new');
      controller.abort(new Error('Stopped'));
    }, controller.signal),
  ).rejects.toThrow('Stopped');
  const home = instances.directory('game-import-' + revision);
  await expect(
    run(async (game) => {
      await put(game, 'config/display.cfg', 'new');
      await put(home, 'other.txt', 'occupied');
    }),
  ).rejects.toThrow('already uses');
  expect(await readFile(join(home, 'other.txt'), 'utf8')).toBe('occupied');
  expect(await readdir(join(data, 'instances/.duplicate-staging'))).toEqual([]);
  expect(await instances.list()).toEqual([]);
});
