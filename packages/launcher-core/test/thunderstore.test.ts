import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { ZipFile } from 'yazl';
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
      contents.set(entry.fileName, (await readZipEntry(zip, entry, 1024)).toString());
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

  const player = new ThunderstoreProfiles(await directories.create());
  const importProfile = join(second.directory, 'profile.r2z');
  const configPath = 'BepInEx/config/main.cfg';
  const incoming = await player.inspect(importProfile);
  expect(incoming.pins).toEqual([pack.pin, mod.pin, loader.pin]);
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
  expect(preview.files.find((file) => file.path === configPath)?.action).toBe('import');
  await player.apply(accepted, preview.revision);
  expect(await readFile(join(preview.directory, 'overlay', configPath), 'utf8')).toBe('revised');
  expect([...(await portable(preview.directory)).keys()]).toEqual(['export.r2x']);
});

test('Portable profiles cannot enable disabled pins, bundle plugins or introduce undeclared local dependencies', async () => {
  const root = await directories.create();
  const player = new ThunderstoreProfiles(root);
  const file = join(root, 'profile.r2z');
  const mod = { name: 'Team-Mod', version: { major: 1, minor: 0, patch: 0 }, source: 'Thunderstore', enabled: true };
  async function write(mods: (typeof mod)[], extra?: string) {
    const zip = new ZipFile();
    zip.addBuffer(Buffer.from(JSON.stringify({ profileName: 'original', community: 'test', mods })), 'export.r2x');
    if (extra) zip.addBuffer(Buffer.from('plugin'), extra);
    zip.end();
    await writeFile(file, await buffer(zip.outputStream));
  }
  await write([{ ...mod, enabled: false }]);
  await expect(player.inspect(file)).rejects.toThrow('disabled packages');
  await write([mod], 'plugins/plugin.dll');
  await expect(player.inspect(file)).rejects.toThrow('under config/');
  await write([mod]);
  const extra = await archive(root, 'Team-Library-1.0.0', { 'other.dll': 'extra' });
  const main = await archive(root, 'Team-Mod-1.0.0', { 'main.dll': 'main' }, [extra.pin]);
  await expect(
    player.review({
      community: 'test',
      profile: 'friend',
      importProfile: file,
      packages: [main, extra],
    }),
  ).rejects.toThrow('absent from the shared profile');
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
