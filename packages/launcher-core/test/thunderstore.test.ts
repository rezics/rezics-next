import { afterEach, expect, test } from 'bun:test';
import { thunderstoreRoots, thunderstoreSelection } from '@rezics/launcher-contract';
import { Instances } from '../src/instances.ts';
import { createThunderstorePlay } from '../src/thunderstore-play.ts';
import { mkdir, readFile, readdir, rmdir, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { ZipFile } from 'yazl';
import { ManualModAcquisition } from '../src/manual-mod-acquisition.ts';
import { ThunderstoreProfiles, type ThunderstoreRequest } from '../src/thunderstore.ts';
import { readZipEntry, withZipFile } from '../src/zip-read.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('thunderstore-');
afterEach(directories.cleanup);

async function archive(
  root: string,
  pin: string,
  files: Record<string, string>,
  dependencies: string[] = [],
  overrides = {},
) {
  const file = join(root, pin + '.zip');
  const name = pin.split('-').at(-2);
  const version_number = pin.split('-').at(-1);
  const manifest = { name, version_number, dependencies, description: '', website_url: '', ...overrides };
  const zip = new ZipFile();
  zip.addBuffer(Buffer.from(JSON.stringify(manifest)), 'manifest.json');
  zip.addBuffer(Buffer.from('readme'), 'README.md');
  zip.addBuffer(Buffer.from('icon'), 'icon.png');
  for (const [path, content] of Object.entries(files)) zip.addBuffer(Buffer.from(content), path);
  zip.end();
  await writeFile(file, await buffer(zip.outputStream));
  return { pin, file };
}

function portable(directory: string) {
  return withZipFile(join(directory, 'profile.r2z'), async (zip) => {
    const contents = new Map<string, string>();
    for await (const entry of zip.eachEntry()) {
      contents.set(entry.fileName, (await readZipEntry(zip, entry, 4 * 1024 ** 2)).toString());
    }
    return contents;
  });
}

test('Thunderstore resolves a pack once per exact pin and separates loader files, namespaced mods and shared config', async () => {
  const root = await directories.create();
  const profiles = new ThunderstoreProfiles(root);
  const loader = await archive(root, 'bbepis-BepInExPack-5.4.0', {
    'Pack/winhttp.dll': 'proxy',
    'Pack/BepInEx/core/BepInEx.Preloader.dll': 'loader',
    'Pack/doorstop_config.ini': 'default',
  });
  const mod = await archive(
    root,
    'Legacy-Team-Example-1.0.0',
    {
      'wrapped/BepInEx/plugins/sub/main.dll': 'plugin',
      'wrapped/extra.dll': 'extra',
      'pre.mm.dll': 'monomod',
      'patchers/a.dll': 'patcher',
      'config/main.cfg': 'default',
    },
    [loader.pin],
  );
  const pack = await archive(root, 'Team-Pack-1.0.0', {}, [mod.pin, loader.pin]);
  const request: ThunderstoreRequest = {
    profile: 'first',
    community: 'riskofrain2',
    roots: [pack.pin],
    packages: [pack, mod, { ...loader, loaderRoot: 'Pack' }, { pin: 'Other-Game-9.9.9', file: 'unused' }],
  };
  const first = await profiles.review(request);
  expect(first.packages.map((pkg) => pkg.pin)).toEqual([pack.pin, mod.pin, loader.pin]);
  expect(await readdir(root)).toHaveLength(3);
  expect(first.files.map((file) => file.path)).toEqual([
    'BepInEx/config/main.cfg',
    'BepInEx/core/BepInEx.Preloader.dll',
    'BepInEx/monomod/Legacy-Team-Example/pre.mm.dll',
    'BepInEx/patchers/Legacy-Team-Example/a.dll',
    'BepInEx/plugins/Legacy-Team-Example/extra.dll',
    'BepInEx/plugins/Legacy-Team-Example/sub/main.dll',
    'doorstop_config.ini',
    'winhttp.dll',
  ]);
  await profiles.apply(request, first.revision);
  const overlay = join(first.directory, 'overlay');
  expect(await readFile(join(overlay, 'winhttp.dll'), 'utf8')).toBe('proxy');
  const lock = JSON.parse(await readFile(join(first.directory, 'lock.json'), 'utf8'));
  expect(lock.packages[1].file).toBeUndefined();
  expect(lock.packages[1].sha256).toBe(first.packages[1].sha256);
  const share = await portable(first.directory);
  expect([...share.keys()]).toEqual(['export.r2x']);
  expect(JSON.parse(share.get('export.r2x')!).mods[2]).toMatchObject({
    name: 'bbepis-BepInExPack',
    version: { major: 5, minor: 4, patch: 0 },
  });
  await expect(profiles.apply(request, first.revision)).rejects.toThrow('Existing profiles');

  const saved = join(overlay, 'BepInEx/config/main.cfg');
  await writeFile(saved, 'edited');
  await writeFile(join(overlay, 'doorstop_config.ini'), 'custom');
  await writeFile(join(overlay, 'BepInEx/config/private.json'), 'private');
  const next = { ...request, profile: 'second', copyConfigFrom: 'first', exportConfig: ['BepInEx/config/main.cfg'] };
  const old = await profiles.review(next);
  await writeFile(saved, 'revised');
  await expect(profiles.apply(next, old.revision)).rejects.toThrow('changed');
  const second = await profiles.review(next);
  await profiles.apply(next, second.revision);
  expect(await readFile(join(second.directory, 'overlay/doorstop_config.ini'), 'utf8')).toBe('custom');
  expect(await readFile(join(second.directory, 'overlay/BepInEx/config/private.json'), 'utf8')).toBe('private');
  expect(await readFile(saved, 'utf8')).toBe('revised');
  const shared = await portable(second.directory);
  expect([...shared.keys()]).toEqual(['export.r2x', 'config/main.cfg']);
  expect(shared.get('config/main.cfg')).toBe('revised');
  expect(second.portable.matchesLocal).toBe(false);
  expect(
    await profiles.check({ profile: 'second', community: request.community, packages: request.packages }),
  ).toMatchObject({
    available: true,
    rebuildable: false,
    unavailable: [{ scope: 'rebuild', reason: expect.stringContaining('private settings') }],
  });

  const player = new ThunderstoreProfiles(await directories.create());
  const importProfile = join(second.directory, 'profile.r2z');
  const configPath = 'BepInEx/config/main.cfg';
  const incoming = await player.inspect(importProfile);
  expect(incoming.pins).toEqual([pack.pin, mod.pin, loader.pin]);
  expect(incoming.roots).toEqual([pack.pin]);
  expect(incoming.packages[1]).toMatchObject({ sha256: first.packages[1].sha256, dependencies: [loader.pin] });
  expect(incoming.packages[2].loaderRoot).toBe('Pack');
  expect(incoming.config.map((entry) => entry.path)).toEqual([configPath]);
  expect(incoming.text).toBeUndefined();
  expect((await player.inspect(importProfile, configPath)).text).toBe('revised');
  const receive = { importProfile, community: request.community, profile: 'friend', packages: request.packages };
  await expect(player.review({ ...receive, community: 'other' })).rejects.toThrow('another community');
  const defaults = await player.review(receive);
  expect(defaults.files.find((file) => file.path === configPath)?.action).toBe('seed');
  const accepted = { ...receive, importConfig: [configPath] };
  await expect(player.apply(accepted, defaults.revision)).rejects.toThrow('changed');
  const preview = await player.review(accepted);
  expect(preview.imported?.sha256).toBe(incoming.sha256);
  expect(preview.matchesImported).toBe(true);
  expect(defaults.matchesImported).toBe(false);
  expect(preview.files.find((file) => file.path === configPath)?.action).toBe('import');
  await player.apply(accepted, preview.revision);
  expect(await readFile(join(preview.directory, 'overlay', configPath), 'utf8')).toBe('revised');
  expect([...(await portable(preview.directory)).keys()]).toEqual(['export.r2x']);
});

test('An offline profile rejects a republished version, forged output, missing dependency, disabled pin or bundled plugin', async () => {
  const root = await directories.create();
  const player = new ThunderstoreProfiles(root);
  const file = join(root, 'profile.r2z');
  const main = await archive(root, 'Team-Mod-1.0.0', { 'main.dll': 'main' });
  const source = { community: 'test', profile: 'original', roots: [main.pin], packages: [main] };
  const original = await player.apply(source, (await player.review(source)).revision);
  const raw = (await portable(original.directory)).get('export.r2x')!;
  const manifest = JSON.parse(raw);
  const imported = { community: 'test', profile: 'friend', importProfile: file, packages: [main] };
  async function write(extra?: string) {
    const zip = new ZipFile();
    zip.addBuffer(Buffer.from(JSON.stringify(manifest)), 'export.r2x');
    if (extra) zip.addBuffer(Buffer.from('plugin'), extra);
    zip.end();
    await writeFile(file, await buffer(zip.outputStream));
  }
  manifest.mods[0].enabled = false;
  await write();
  await expect(player.inspect(file)).rejects.toThrow('disabled packages');
  manifest.mods[0].enabled = true;
  await write('plugins/plugin.dll');
  await expect(player.inspect(file)).rejects.toThrow('under config/');
  manifest.mods[0].dependencies = ['Team-Library-1.0.0'];
  await write();
  await expect(player.inspect(file)).rejects.toThrow('absent from the shared profile');
  manifest.mods[0].dependencies = [];
  manifest.rezics.outputSha256 = '0'.repeat(64);
  await write();
  await expect(player.review(imported)).rejects.toThrow('locked output');
  manifest.rezics.outputSha256 = original.overlaySha256;
  await write();
  await archive(root, main.pin, { 'main.dll': 'replaced' });
  await expect(player.review(imported)).rejects.toThrow('SHA-256');
});

test('Manual acquisition survives host restarts and keeps installed availability independent of rebuilding', async () => {
  const source = await directories.create();
  const author = new ThunderstoreProfiles(source);
  const first = await archive(source, 'Team-Loader-1.0.0', { 'Pack/BepInEx/core/pre.dll': 'loader' });
  const second = await archive(source, 'Team-Plugin-1.0.0', { 'plugin.dll': 'plugin' }, [first.pin]);
  const input = {
    community: 'test',
    profile: 'original',
    roots: [second.pin],
    packages: [{ ...first, loaderRoot: 'Pack' }, second],
  };
  const exported = await author.apply(input, (await author.review(input)).revision);
  const importProfile = join(exported.directory, 'profile.r2z');
  const root = await directories.create();
  const pending = await new ThunderstoreProfiles(root).acquire(importProfile);
  expect(pending.state).toBe('waiting');
  const { job } = pending;
  const original = new ManualModAcquisition(root);
  expect((await original.provide(job, first.pin, first.file)).items.find((item) => item.id === first.pin)?.status).toBe(
    'available',
  );
  await unlink(first.file);
  const queue = new ManualModAcquisition(root);
  const player = new ThunderstoreProfiles(root, undefined, queue);
  expect(await queue.list()).toEqual([job]);
  expect((await player.acquire(importProfile)).items.filter((item) => item.status === 'missing')).toMatchObject([
    { id: second.pin, page: 'https://thunderstore.io/c/test/p/Team/Plugin/' },
  ]);
  const local = { profile: 'friend', community: 'test' };
  const request = { ...local, job, importProfile };
  await expect(player.review(request)).rejects.toThrow('missing or changed');
  await expect(queue.provide(job, second.pin, importProfile)).rejects.toThrow();
  expect((await queue.provide(job, second.pin, second.file)).state).toBe('available');
  const result = await player.apply(request, (await player.review(request)).revision);
  expect(result.overlaySha256).toBe(exported.overlaySha256);
  expect(await player.check(local)).toMatchObject({ available: true, rebuildable: true });
  const target = join(result.directory, 'overlay/BepInEx/plugins/Team-Plugin/plugin.dll');
  await writeFile(target, 'modified');
  expect(await player.check(local)).toMatchObject({ available: false, rebuildable: true });
  await writeFile(target, 'plugin');
  await queue.cancel(job);
  expect(await player.check(local)).toMatchObject({ available: true, rebuildable: false });
  expect(await readFile(target, 'utf8')).toBe('plugin');
});

test('Missing, incompatible, changed or misidentified archives cannot silently change an exact profile', async () => {
  const root = await directories.create();
  const profiles = new ThunderstoreProfiles(root);
  const mod = await archive(root, 'Team-Main-1.0.0', {}, ['Team-Shared-1.0.0']);
  const newer = await archive(root, 'Team-Shared-1.0.1', { 'lib.dll': 'new' });
  const input = { community: 'test', profile: 'preview', roots: [mod.pin], packages: [mod, newer] };
  await expect(profiles.review(input)).rejects.toThrow('Missing the exact Thunderstore archive for Team-Shared-1.0.0');
  await expect(profiles.review({ ...input, roots: [mod.pin, newer.pin] })).rejects.toThrow(
    'Conflicting Thunderstore pins',
  );
  await expect(profiles.review({ ...input, roots: ['Team-Main-1.0.0-beta'] })).rejects.toThrow(
    'exact Thunderstore pin',
  );
  const original = await archive(root, 'Team-Shared-1.0.0', { 'lib.dll': 'old' });
  input.packages.push(original);
  const preview = await profiles.review(input);
  await archive(root, original.pin, { 'lib.dll': 'tampered' });
  await expect(profiles.apply(input, preview.revision)).rejects.toThrow('changed');
  await expect(
    profiles.review({ ...input, packages: [mod, { ...original, sha256: preview.packages[1].sha256 }] }),
  ).rejects.toThrow('SHA-256');
  await archive(root, original.pin, { 'lib.dll': 'wrong' }, [], { name: 'Another' });
  await expect(profiles.review(input)).rejects.toThrow('identity');
  await archive(root, original.pin, { 'lib.dll': 'installer' }, [], { installers: [{}] });
  await expect(profiles.review(input)).rejects.toThrow('Custom Thunderstore installers');
  expect(await readdir(root)).toHaveLength(3);
});

test('Even identical defaults, flattened aliases and file-directory conflicts stop publication', async () => {
  const root = await directories.create();
  const profiles = new ThunderstoreProfiles(root);
  const first = await archive(root, 'Team-One-1.0.0', { 'config/common.cfg': 'same' });
  for (const name of ['common.cfg', 'COMMON.cfg', 'common.cfg/nested']) {
    const second = await archive(root, 'Team-Two-1.0.0', { ['wrapper/config/' + name]: 'same' });
    await expect(
      profiles.review({
        community: 'test',
        profile: 'new',
        packages: [first, second],
        roots: [first.pin, second.pin],
      }),
    ).rejects.toThrow('Conflicting paths');
  }
  const collision = await archive(root, 'Team-Mod-1.0.0', { 'a/m.dll': 'a', 'b/M.dll': 'b' });
  const request = { community: 'test', profile: 'new', packages: [collision], roots: [collision.pin] };
  await expect(profiles.review(request)).rejects.toThrow('Conflicting paths');
  await expect(profiles.review({ ...request, packages: [{ ...collision, loaderRoot: 'a' }] })).rejects.toThrow(
    'outside',
  );
  await archive(root, collision.pin, { 'plugins/CON.dll': 'device' });
  await expect(profiles.review(request)).rejects.toThrow('unsafe');
  await archive(root, collision.pin, { 'plugins/main.dll': 'plugin' });
  await expect(profiles.review({ ...request, exportConfig: ['BepInEx/plugins/Team-Mod/main.dll'] })).rejects.toThrow(
    'BepInEx/config',
  );
  const elsewhere = join(root, 'elsewhere');
  await mkdir(elsewhere);
  await symlink(elsewhere, join(root, 'thunderstore'), 'junction');
  await expect(profiles.review(request)).rejects.toThrow('without links');
  expect(await readdir(elsewhere)).toEqual([]);
});

test('selecting all downloaded ZIPs still permits removing the last consumer of a shared dependency or a cycle', () => {
  const mods = [
    { pin: 'loader', loaderRoot: '.', dependencies: [] },
    { pin: 'lib', dependencies: ['loader'] },
    { pin: 'one', dependencies: ['lib'] },
    { pin: 'two', dependencies: ['lib'] },
    { pin: 'a', dependencies: ['b'] },
    { pin: 'b', dependencies: ['a'] },
  ];
  const roots = thunderstoreRoots(
    mods,
    mods.map((pkg) => pkg.pin),
  );
  expect(roots).toHaveLength(3);
  expect(thunderstoreSelection(mods, roots).selected.size).toBe(6);
  expect([...thunderstoreSelection(mods, ['two']).selected].sort()).toEqual(['lib', 'loader', 'two']);
  expect([...thunderstoreSelection(mods, []).selected]).toEqual(['loader']);
});

async function playable() {
  const root = await directories.create();
  const folder = await directories.create();
  const executable = join(folder, 'Harbor.exe');
  await mkdir(join(folder, 'Harbor_Data'));
  await writeFile(executable, 'game', { mode: 0o700 });
  const instances = new Instances(root);
  const { id } = await instances.local({ kind: 'local', name: 'Harbor', executable });
  const profiles = new ThunderstoreProfiles(root);
  const loader = await archive(root, 'Team-BepInExPack-5.4.0', {
    'winhttp.dll': 'proxy',
    'doorstop_config.ini': 'config',
    'BepInEx/core/BepInEx.dll': 'core',
    'start_game.sh': 'other platform',
  });
  const mod = await archive(root, 'Team-Fog-1.0.0', { 'fog.dll': 'mod' }, [loader.pin]);
  const optional = await archive(root, 'Other-Radar-1.0.1', { 'radar.dll': 'radar' }, [loader.pin]);
  const key = { community: 'harbor', profile: 'weekend' };
  const input = { ...key, packages: [{ ...loader, loaderRoot: '.' }, mod, optional], roots: [mod.pin, optional.pin] };
  const review = await profiles.review(input);
  await profiles.apply(input, review.revision);
  const restart = () => createThunderstorePlay(root, instances, async (id, run) => run(await instances.find(id)));
  const play = restart();
  const selection = { ...key, roots: [mod.pin] };
  const check = await play.api.review(id, selection);
  return { folder, executable, id, selection, check, play, instances, restart };
}

test('Play requires the reviewed executable and exact setup, and never overwrites an existing loader', async () => {
  const { folder, executable, id, selection, check, play, instances } = await playable();
  expect(check.selection?.enabled).toBe(2);
  expect(check.skipped).toEqual(['start_game.sh']);
  expect(check.files.some((file) => file.path.includes('radar.dll'))).toBe(false);
  await writeFile(executable, 'new build');
  await expect(play.api.apply(id, selection, check.revision)).rejects.toThrow('changed');
  const fresh = await play.api.review(id, selection);
  const game = await play.api.apply(id, selection, fresh.revision);
  const instance = await instances.find(id);
  await expect(play.beforePlay(instance, null)).rejects.toThrow('changed');
  const foreign = join(folder, 'winhttp.dll');
  await writeFile(foreign, 'another loader');
  await expect(play.beforePlay(instance, game.modProfile!.revision)).rejects.toThrow('Mod profiles');
  expect(await play.api.pending(id)).toBe(false);
  const original = await play.api.review(id, null);
  expect((await play.api.apply(id, null, original.revision)).modProfile).toBeUndefined();
  expect(await readFile(foreign, 'utf8')).toBe('another loader');
  // Protected play rejects private folders anywhere under the mapped game directory.
  expect((await readdir(folder)).some((name) => name.startsWith('.rezics-'))).toBeFalse();
});

test('returning to original preserves the last choice for this installation without granting Play', async () => {
  const { id, selection, check, play, instances, restart } = await playable();
  await play.api.apply(id, selection, check.revision);
  const original = await play.api.review(id, null);
  await play.api.apply(id, null, original.revision);
  const reopened = restart();
  const key = { community: selection.community, profile: selection.profile };
  expect((await reopened.api.profile(id, key)).previousRoots).toEqual(selection.roots);
  const game = await instances.find(id);
  expect(game.modProfile).toBeUndefined();
  await reopened.beforePlay(game, null);
  expect(await reopened.api.pending(id)).toBeFalse();
  const executable = join(await directories.create(), 'another.exe');
  await writeFile(executable, 'other');
  const other = await instances.local({ kind: 'local', name: 'Other', executable });
  expect((await reopened.api.profile(other.id, key)).previousRoots).toBeUndefined();
});

test('a missing save folder still belongs to its archived registration during setup', async () => {
  const { folder, id, selection, check, play, instances } = await playable();
  const saveDirectory = join(folder, 'BepInEx');
  await mkdir(saveDirectory);
  const executable = join(await directories.create(), 'other.exe');
  await writeFile(executable, 'game');
  const other = await instances.local({ kind: 'local', name: 'Other', executable, saveDirectory });
  await instances.setLocalGameArchived(other.id, true, async () => {});
  await rmdir(saveDirectory);
  await expect(play.api.apply(id, selection, check.revision)).rejects.toThrow('Another game or save folder');
  expect((await instances.find(id)).modProfile).toBeUndefined();
});

test('restart recovers the owned BepInEx directory and generated settings while preserving an unrelated replacement', async () => {
  const { folder, id, selection, check, play, instances, restart } = await playable();
  const game = await play.api.apply(id, selection, check.revision);
  const instance = await instances.find(id);
  await play.beforePlay(instance, game.modProfile!.revision);
  const path = 'BepInEx/config/player.cfg';
  await mkdir(join(folder, 'BepInEx/config'), { recursive: true });
  await writeFile(join(folder, path), 'custom');
  const loader = join(folder, 'winhttp.dll');
  await unlink(loader);
  await writeFile(loader, 'unrelated');
  const after = restart();
  await expect(after.api.recover(id)).rejects.toThrow('preserve');
  expect(await readFile(loader, 'utf8')).toBe('unrelated');
  expect(await after.api.pending(id)).toBe(true);
  await unlink(loader);
  expect(await after.api.recover(id)).toBe(true);
  expect(await after.api.recover(id)).toBe(false);
  const next = await after.api.review(id, selection);
  expect(next.files.find((file) => file.path === path)?.action).toBe('session');
  expect(await readFile(join(next.runtime!, path), 'utf8')).toBe('custom');
  expect(await readdir(folder)).not.toContain('BepInEx');
  await writeFile(join(next.runtime!, 'BepInEx/plugins/unreviewed.dll'), 'unknown');
  await expect(after.beforePlay(instance, game.modProfile!.revision)).rejects.toThrow('Mod profiles');
  expect(await readdir(folder)).not.toContain('winhttp.dll');
});
