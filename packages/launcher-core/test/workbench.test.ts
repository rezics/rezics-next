import { extensionActivityLimit, maxExtensionBytes, type ExtensionManifest } from '@rezics/launcher-contract';
import { afterEach, expect, test } from 'bun:test';
import { fixtureDirectories } from './fixtures/directories.ts';
import { mkdir, readFile, readdir, rename, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { planModChange } from '../src/extensions/mods.ts';
import { evaluateProvider, runProvider } from '../src/extensions/runtime.ts';
import { createLauncher, type Launcher } from '../src/index.ts';
import { Instances } from '../src/instances.ts';

const directories = fixtureDirectories('workbench-');
afterEach(directories.cleanup);
const local = (file: string) => ({ kind: 'file' as const, file });
const sample = (name: string) =>
  local(join(import.meta.dir, '../../../examples/launcher/extensions', name, 'manifest.json'));
const text = (path: string) => readFile(path, 'utf8');
const manifest = async (name: string): Promise<ExtensionManifest> => JSON.parse(await text(sample(name).file));

async function install(workbench: Launcher['workbench'], source: ReturnType<typeof local>) {
  const { revision } = await workbench.preview(source);
  await workbench.install(source, revision);
}

async function fixture(extensions: string[] = [], saves = 'Saves') {
  const root = await directories.create();
  const profile = join(root, 'profile');
  const game = join(root, 'game');
  const executable = join(game, 'Starlight.exe');
  const saveDirectory = join(game, saves);
  await mkdir(saveDirectory, { recursive: true });
  await writeFile(executable, 'offline fixture');
  const offline = async (): Promise<never> => {
    throw new Error('Unexpected network or browser request');
  };
  const open = () =>
    createLauncher({
      dataDir: profile,
      catalogUrl: 'https://catalog.example.invalid',
      webUrl: 'https://rezics.example.invalid',
      launcherVersion: '0.1.0',
      openExternal: offline,
      fetch: Object.assign(offline, { preconnect: offline }),
    });
  const launcher = open();
  const { workbench } = launcher;
  const { id: instanceId } = await launcher.importInstance({
    name: 'Starlight',
    kind: 'local',
    executable,
    saveDirectory,
  });
  for (const name of extensions) await install(workbench, sample(name));
  return {
    open,
    workbench,
    root,
    profile,
    game,
    instanceId,
    skins: { instanceId, loader: 'example.starlight-folders/skins' },
    packs: { instanceId, loader: 'example.starlight-folders/packs' },
    mods: { instanceId, loader: 'example.starlight-loader/mods' },
  };
}

test('local reviews bind the bytes and installation, including racing updates and disabled settings', async () => {
  const { root, workbench, open } = await fixture(['starlight-loader']);
  const [original] = (await workbench.list()).extensions;
  const { id } = original.manifest;
  const configured = await workbench.edit({
    action: 'configure',
    id,
    revision: original.revision,
    key: 'details',
    value: false,
  });
  await expect(workbench.edit({ action: 'remove', id, revision: original.revision })).rejects.toThrow('changed');
  const source = local(join(root, 'update.rezext'));
  const update = { ...original.manifest, version: '1.1.0' };
  await writeFile(source.file, JSON.stringify(update));
  const first = await workbench.preview(source);
  expect(first.replaces).toEqual({ version: '1.0.0', enabled: true, identical: false });
  await writeFile(source.file, JSON.stringify({ ...update, version: '1.2.0' }));
  await expect(workbench.install(source, first.revision)).rejects.toThrow('Review it again');
  const second = await workbench.preview(source);
  await workbench.edit({ action: 'disable', id, revision: configured.extensions[0].revision });
  await expect(workbench.install(source, second.revision)).rejects.toThrow('Review it again');
  const approved = await workbench.preview(source);
  expect(approved.replaces).toEqual({ version: '1.0.0', enabled: false, identical: false });
  const cancelled = AbortSignal.abort(new Error('Cancelled local review'));
  await expect(workbench.install(source, approved.revision, cancelled)).rejects.toThrow('Cancelled local review');
  const results = await Promise.allSettled([
    workbench.install(source, approved.revision),
    workbench.install(source, approved.revision),
  ]);
  expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  expect((await open().workbench.list()).extensions).toMatchObject([
    { manifest: { id, version: '1.2.0' }, enabled: false, settings: { details: false } },
  ]);
});

test('server sources follow activation and retain reviewed destinations until an update is approved', async () => {
  const { root, workbench, open } = await fixture();
  const list = await manifest('sunday');
  list.dependencies = [{ id: 'example.starlight', version: '^1.0.0' }];
  const source = local(join(root, 'servers.rezext'));
  await writeFile(source.file, JSON.stringify(list));
  await install(workbench, source);
  expect(await workbench.serverSources()).toEqual([]);
  await install(workbench, sample('starlight'));
  const sources = await open().workbench.serverSources();
  expect(sources).toMatchObject([
    {
      id: list.id,
      title: list.name,
      servers: [
        {
          name: 'Lantern Valley',
          address: 'lantern.example:25565',
          game: 'Minecraft Java',
          region: 'Europe',
          version: '1.21.1',
        },
        { name: 'Cedar Island', address: 'cedar.example:25566' },
      ],
    },
  ]);
  list.version = '1.1.0';
  list.contributes.servers![0].address = 'NEW.example:25565';
  await writeFile(source.file, JSON.stringify(list));
  const review = await workbench.preview(source);
  expect(review.permissions).toMatchObject({
    added: [{ kind: 'servers', address: 'new.example:25565' }],
    retained: [{ kind: 'servers', address: 'cedar.example:25566' }],
    removed: [{ kind: 'servers', address: 'lantern.example:25565' }],
  });
  expect(await workbench.serverSources()).toEqual(sources);
  await workbench.install(source, review.revision);
  expect((await workbench.serverSources())[0].servers[0].address).toBe('new.example:25565');
  await workbench.edit({ action: 'safe-mode', enabled: true });
  expect(await workbench.serverSources()).toEqual([]);
  const { extensions } = await workbench.edit({ action: 'safe-mode', enabled: false });
  const { revision } = extensions.find(({ manifest }) => manifest.id === list.id)!;
  await workbench.edit({ action: 'disable', id: list.id, revision });
  expect(await workbench.serverSources()).toEqual([]);
});

test('game contributions resolve across extensions and disappear with the game provider', async () => {
  const { profile, workbench, instanceId, root } = await fixture(['shelves', 'minecraft-info']);
  // Put the dependent provider first in both installation and registry sort order.
  const source = local(join(root, 'loader.rezext'));
  const provider = { ...(await manifest('starlight-loader')), id: 'adapter.starlight-loader' };
  await writeFile(source.file, JSON.stringify(provider));
  await install(workbench, source);
  const mods = { instanceId, loader: provider.id + '/mods' };
  const instances = new Instances(profile);
  const instance = await instances.find(instanceId);
  const command = { instanceId, command: provider.id + '/help' };
  expect((await workbench.context()).libraries.map((layout) => layout.layout)).toEqual(['grid', 'compact']);
  expect((await workbench.context(instanceId)).loaders).toEqual([]);
  await expect(workbench.invoke(command)).rejects.toThrow('unavailable');
  await install(workbench, sample('starlight'));
  expect((await workbench.context(instanceId)).loaders.map((loader) => loader.id)).toEqual([mods.loader]);
  expect(await workbench.invoke(command)).toContain('Mods/loader.json');
  expect(await workbench.panels(instance)).toMatchObject([{ id: 'workbench:example.starlight/guide' }]);
  const mc = await instances.minecraft(
    { name: 'Local world', loader: 'vanilla' },
    { version: '1.21.1', loader: 'vanilla' },
  );
  expect(await workbench.invoke({ instanceId: mc.id, command: 'example.minecraft-info/release' })).toBe(
    'Local world: Minecraft 1.21.1 (vanilla)',
  );
  expect((await workbench.context(mc.id)).loaders).toEqual([]);
  await expect(workbench.readMods({ ...mods, instanceId: mc.id })).rejects.toThrow('unavailable');
  await workbench.edit({ action: 'safe-mode', enabled: true });
  expect((await workbench.context()).libraries).toEqual([]);
  expect(await workbench.panels(instance)).toEqual([]);
  await expect(workbench.readMods(mods)).rejects.toThrow('unavailable');
  const state = await workbench.edit({ action: 'safe-mode', enabled: false });
  const id = 'example.starlight';
  const revision = state.extensions.find((entry) => entry.manifest.id === id)!.revision;
  const disabled = await workbench.edit({ action: 'disable', id, revision });
  await expect(workbench.invoke(command)).rejects.toThrow('unavailable');
  const enabled = await workbench.edit({
    action: 'enable',
    id,
    revision: disabled.extensions.find((entry) => entry.manifest.id === id)!.revision,
  });
  expect(await workbench.invoke(command)).toContain('Mods/loader.json');
  await workbench.edit({
    action: 'remove',
    id,
    revision: enabled.extensions.find((entry) => entry.manifest.id === id)!.revision,
  });
  expect(await workbench.panels(instance)).toEqual([]);
  await expect(workbench.readMods(mods)).rejects.toThrow('unavailable');
});

test('favorites use a separate compare-and-set without installing extensions or changing safe mode', async () => {
  const { workbench, open } = await fixture();
  await workbench.edit({ action: 'safe-mode', enabled: true });
  const ids = ['example.missing'];
  expect(await workbench.syncFavorites(ids, [])).toEqual(ids);
  await expect(workbench.syncFavorites(['example.other'], [])).rejects.toThrow('Local favorites changed');
  await expect(workbench.syncFavorites([...ids, ...ids], ids)).rejects.toThrow('distinct');
  const tooMany = Array.from({ length: 101 }, (_, i) => 'example.favorite-' + i);
  await expect(workbench.syncFavorites(tooMany, ids)).rejects.toThrow('100');
  await expect(workbench.syncFavorites(['../other'], ids)).rejects.toThrow('extension ID');
  expect(await open().workbench.list()).toMatchObject({ safeMode: true, extensions: [], favorites: ids });
});

test('registry corruption isolates one bad extension and unreadable preferences suspend the rest', async () => {
  const { workbench, profile, instanceId } = await fixture(['starlight', 'shelves']);
  const folder = join(profile, 'workbench');
  await writeFile(join(folder, 'extension-example.shelves.json'), '{');
  const instance = await new Instances(profile).find(instanceId);
  expect(await workbench.panels(instance)).toHaveLength(1);
  expect((await workbench.list()).issues[0]).toContain('example.shelves');
  await writeFile(join(folder, 'preferences.json'), '{');
  expect((await workbench.list()).safeMode).toBe(true);
  expect(await workbench.panels(instance)).toEqual([]);
  await expect(workbench.favorites()).rejects.toThrow();
});

test('repair backs up only reviewed damage and never activates an extension on preference reset', async () => {
  const { workbench, profile, open } = await fixture(['starlight', 'shelves']);
  const folder = join(profile, 'workbench');
  const record = join(folder, 'extension-example.shelves.json');
  const settings = join(folder, 'preferences.json');
  const original = await text(record);
  await writeFile(record, 'broken');
  await writeFile(settings, 'broken preferences');
  const { repairs } = await workbench.list();
  const damaged = repairs!.find(({ id }) => id === 'example.shelves')!;
  const preferences = repairs!.find(({ id }) => id === 'preferences')!;
  expect(damaged).toBeDefined();
  expect(preferences).toBeDefined();
  await writeFile(record, original);
  await expect(workbench.edit({ action: 'quarantine', ...damaged })).rejects.toThrow('changed');
  expect(await text(record)).toBe(original);
  await writeFile(record, 'new damage');
  await expect(workbench.edit({ action: 'quarantine', ...damaged })).rejects.toThrow('changed');
  const refreshed = (await workbench.list()).repairs!.find(({ id }) => id === damaged.id)!;
  await workbench.edit({ action: 'quarantine', ...refreshed });
  const repaired = await workbench.edit({ action: 'quarantine', ...preferences });
  expect(repaired.issues).toEqual([]);
  expect(repaired.safeMode).toBe(true);
  expect(repaired.extensions.map(({ manifest }) => manifest.id)).toEqual(['example.starlight']);
  const backups = (await readdir(folder)).filter((name) => name.endsWith('.bak'));
  expect((await Promise.all(backups.map((name) => text(join(folder, name))))).sort()).toEqual([
    'broken preferences',
    'new damage',
  ]);
  await install(workbench, sample('shelves'));
  expect((await open().workbench.list()).safeMode).toBe(true);
  expect((await workbench.edit({ action: 'safe-mode', enabled: false })).extensions).toHaveLength(2);
});

test('review rejects invalid files, unsafe loader paths and script syntax before install', async () => {
  const { root, workbench } = await fixture();
  const source = local(join(root, 'review.rezext'));
  await expect(workbench.preview(local('relative.json'))).rejects.toThrow('absolute');
  await writeFile(source.file, new Uint8Array([0xff]));
  await expect(workbench.preview(source)).rejects.toThrow('UTF-8');
  await writeFile(source.file, new Uint8Array(maxExtensionBytes + 1));
  await expect(workbench.preview(source)).rejects.toThrow('size limit');
  const extension = await manifest('starlight-loader');
  const loader = extension.contributes.loaders![0];
  for (const change of [
    { directory: '../Saves' },
    { directory: 'C:/Mods' },
    { extensions: ['.exe'] },
    { stateFile: 'mod.pak' },
  ]) {
    await writeFile(
      source.file,
      JSON.stringify({ ...extension, contributes: { loaders: [{ ...loader, ...change }] } }),
    );
    await expect(workbench.preview(source)).rejects.toThrow('manifest');
  }
  extension.contributes.commands![0].script = '() =>';
  await writeFile(source.file, JSON.stringify(extension));
  await expect(workbench.preview(source)).rejects.toThrow('syntax');
  expect((await workbench.list()).extensions).toEqual([]);
});

test('commands receive only portable data, with independent guests and bounded text', async () => {
  const { root, workbench, instanceId } = await fixture();
  const source = local(join(root, 'commands.rezext'));
  const scripts = {
    inspect:
      'input => JSON.stringify({ input, host: [typeof process, typeof Bun, typeof require, typeof fetch, typeof module] })',
    fresh: '() => { const old = globalThis.marker; globalThis.marker = true; return typeof old; }',
    large: '() => "x".repeat(16385)',
    object: '() => ({ value: true })',
  };
  await writeFile(
    source.file,
    JSON.stringify({
      schemaVersion: 1,
      id: 'example.test',
      name: 'Commands',
      version: '1.0.0',
      contributes: {
        commands: Object.entries(scripts).map(([id, script]) => ({ id, script, title: id, game: 'rezics.local' })),
      },
    } satisfies ExtensionManifest),
  );
  await install(workbench, source);
  const invoke = (name: string, argument = '') =>
    workbench.invoke({ instanceId, command: 'example.test/' + name, argument });
  expect(JSON.parse(await invoke('inspect', 'line\n"quote"'))).toEqual({
    input: { instance: { name: 'Starlight', kind: 'local' }, argument: 'line\n"quote"', settings: {} },
    host: Array(5).fill('undefined'),
  });
  expect(await invoke('fresh')).toBe('undefined');
  expect(await invoke('fresh')).toBe('undefined');
  await expect(invoke('inspect', 'x'.repeat(4097))).rejects.toThrow('4096');
  await expect(invoke('large')).rejects.toThrow('16384');
  await expect(invoke('object')).rejects.toThrow('text');
});

test('a reviewed WebAssembly command runs on the selected game and rejects implicit startup during review', async () => {
  const { root, open } = await fixture(['fabric-check']);
  const core = open();
  const command = 'example.fabric-check/check';
  const fabric = await core.createMinecraft({ name: 'Sky', loader: 'fabric' });
  const vanilla = await core.createMinecraft({ name: 'Sea', loader: 'vanilla' });
  expect(await core.workbench.invoke({ command, instanceId: fabric.id })).toBe(
    'Choose a Fabric mod for this Minecraft version.',
  );
  expect(await core.workbench.invoke({ command, instanceId: vanilla.id, argument: '"loader":"fabric"' })).toBe(
    'Select a Fabric instance before installing Fabric mods.',
  );
  const candidate = await manifest('fabric-check');
  const source = local(join(root, 'update.rezext'));
  // A valid module with the expected memory and run function, plus (start $init) where $init traps.
  candidate.contributes.commands![0].script = {
    wasm: 'AGFzbQEAAAABDAJgAABgBH9/f38BfwMDAgABBQQBASAgBxACBm1lbW9yeQIAA3J1bgABCAEACgoCAwAACwQAQQAL',
  };
  await writeFile(source.file, JSON.stringify({ ...candidate, version: '1.1.0' }));
  await expect(core.workbench.preview(source)).rejects.toThrow('Invalid WebAssembly provider');
  expect((await core.workbench.listActivity())[0]).toEqual({
    at: expect.any(Number),
    action: 'review',
    outcome: 'wasm',
    target: null,
  });
});

test('script errors and interrupts cover serialization and leave the next provider usable', async () => {
  await expect(evaluateProvider('() => { throw Error("guest diagnostics"); }', {})).rejects.toThrow(
    /^The extension failed\./u,
  );
  await expect(evaluateProvider('() => undefined', {})).rejects.toThrow('JSON value');
  await expect(evaluateProvider('() => 1', 'x'.repeat(512 * 1024))).rejects.toThrow('input is too large');
  await expect(evaluateProvider('() => "x".repeat(512 * 1024)', {})).rejects.toThrow('output is too large');
  await expect(evaluateProvider('() => { while (true) {} }', {})).rejects.toThrow('time limit');
  await expect(evaluateProvider('() => ({ get data() { while (true) {} } })', {})).rejects.toThrow('time limit');
  expect(await evaluateProvider('({ value }) => value', { value: 'recovered' })).toBe('recovered');
});

test('the parent stops stalled or broken workers without echoing their diagnostics or executing a fallback', async () => {
  const request = { scripts: ['() => "fallback"'], data: '{}', compileOnly: false };
  const helper = (code: string) => ({ command: { executable: process.execPath, args: ['-e', code] } });
  const stalled = helper('setInterval(() => {}, 1000)');
  await expect(runProvider(request, { ...stalled, timeout: 150 })).rejects.toThrow('time limit');
  const play = new AbortController();
  const running = runProvider(request, { ...stalled, signal: play.signal });
  play.abort();
  await expect(running).rejects.toThrow('game startup');
  await expect(runProvider(request, helper('console.log("private diagnostics")'))).rejects.toThrow(
    /^The isolated extension runtime is unavailable/u,
  );
  await expect(runProvider(request, helper('process.stdout.write("x".repeat(600000))'))).rejects.toThrow(
    'output is too large',
  );
  await expect(
    runProvider(request, { command: { executable: join(await directories.create(), 'missing'), args: [] } }),
  ).rejects.toThrow('runtime is unavailable');
  expect(await evaluateProvider('() => "fresh"', {})).toBe('fresh');
});

test('a running command releases the game panel read and leaves only local action metadata after a timeout', async () => {
  const { workbench, open, root, profile, instanceId } = await fixture(['starlight']);
  const source = local(join(root, 'private.rezext'));
  const command = 'fixture.runtime/stall';
  await writeFile(
    source.file,
    JSON.stringify({
      schemaVersion: 1,
      id: 'fixture.runtime',
      name: 'Private name',
      version: '1.0.0',
      contributes: {
        commands: [
          { id: 'stall', title: 'Stall', script: '() => { while (true) {} }' },
          { id: 'echo', title: 'Echo', script: '({ argument }) => argument' },
        ],
      },
    } satisfies ExtensionManifest),
  );
  await install(workbench, source);
  const instance = await new Instances(profile).find(instanceId);
  const stopped = workbench.invoke({ command, argument: 'private text' }).catch((error: Error) => error.message);
  const panels = workbench.panels(instance);
  expect(await Promise.race([stopped, panels])).toMatchObject([{ id: 'workbench:example.starlight/guide' }]);
  expect(await stopped).toContain('time limit');
  expect(await workbench.invoke({ command: 'fixture.runtime/echo', argument: 'private text' })).toBe('private text');
  const rows = await open().workbench.listActivity();
  expect(rows.slice(0, 3)).toEqual([
    { at: expect.any(Number), action: 'command', target: 'fixture.runtime/echo', outcome: 'completed' },
    { at: expect.any(Number), action: 'command', target: command, outcome: 'timeout' },
    { at: expect.any(Number), action: 'install', target: 'fixture.runtime', outcome: 'completed' },
  ]);
  const persisted = await text(join(profile, 'workbench', 'activity.json'));
  expect(persisted).not.toContain('private');
  expect(persisted).not.toContain('while');
  expect(persisted).not.toContain(instanceId);
  expect(await workbench.list()).not.toHaveProperty('activity');
  await workbench.clearActivity();
  expect(await open().workbench.listActivity()).toEqual([]);
  expect((await workbench.list()).extensions).toHaveLength(2);
});

test('a timed-out loader cannot publish a pending change or keep the game locked', async () => {
  const { workbench, game, root, mods, instanceId, open } = await fixture(['starlight']);
  const extension = await manifest('starlight-loader');
  const loader = extension.contributes.loaders![0];
  if (loader.strategy !== 'script') throw new Error('Expected a script loader.');
  loader.script =
    '({ files, mods }) => { if (mods) while (true) {} return files.map(name => ({ name, enabled: true })); }';
  const source = local(join(root, 'busy-loader.rezext'));
  await writeFile(source.file, JSON.stringify(extension));
  await install(workbench, source);
  const directory = join(game, 'Mods');
  await mkdir(directory);
  await writeFile(join(directory, 'alpha.pak'), 'original');
  await writeFile(join(directory, 'loader.json'), 'unchanged');
  await expect(workbench.previewMods({ ...mods, action: 'toggle', name: 'alpha.pak', enabled: false })).rejects.toThrow(
    'time limit',
  );
  expect(await text(join(directory, 'loader.json'))).toBe('unchanged');
  expect((await workbench.listActivity())[0]).toMatchObject({
    target: mods.loader,
    action: 'preview-mods',
    outcome: 'timeout',
  });
  const launcher = open();
  const pending = launcher.workbench.readMods(mods);
  const startup = launcher.launch('missing-game').catch(() => undefined);
  await expect(pending).rejects.toThrow('game startup');
  await startup;
  expect((await launcher.workbench.readMods(mods)).instanceId).toBe(instanceId);
});

test('history rotates, rejects untrusted records, and can be reset independently of safe mode', async () => {
  const { workbench, profile } = await fixture(['shelves']);
  const file = join(profile, 'workbench', 'activity.json');
  const row = { at: 1, target: null, action: 'pause', outcome: 'completed' };
  await writeFile(file, JSON.stringify(Array.from({ length: extensionActivityLimit }, (_, i) => ({ ...row, at: i }))));
  await workbench.edit({ action: 'safe-mode', enabled: true });
  const rows = await workbench.listActivity();
  expect(rows).toHaveLength(extensionActivityLimit);
  expect(rows.at(-1)?.at).toBe(extensionActivityLimit - 2);
  await writeFile(file, JSON.stringify([{ ...row, target: '/private/path', diagnostic: 'secret' }]));
  await expect(workbench.listActivity()).rejects.toThrow('Could not read extension activity');
  await workbench.edit({ action: 'safe-mode', enabled: false });
  expect((await workbench.context()).libraries).toHaveLength(2);
  await workbench.clearActivity();
  expect(await workbench.listActivity()).toEqual([]);
  expect((await workbench.list()).safeMode).toBe(false);
});

const folders = ['starlight-folders', 'starlight'];

test('rename loader binds approval to the imported and renamed bytes without overwriting a destination', async () => {
  const { workbench, game, root, skins } = await fixture(folders);
  const folder = join(game, 'Skins');
  const file = join(root, 'gold.skin');
  const copy = { ...skins, action: 'import', file } as const;
  await writeFile(file, 'old');
  await expect(workbench.previewMods({ ...copy, file: 'gold.skin' })).rejects.toThrow('absolute');
  await expect(workbench.previewMods({ ...copy, file: join(root, 'gold.exe') })).rejects.toThrow('supported');
  const previous = await workbench.previewMods(copy);
  await writeFile(file, 'new');
  await expect(workbench.applyMods(copy, previous.revision)).rejects.toThrow('plan has changed');
  expect(await readdir(game)).not.toContain('Skins');
  const copied = await workbench.applyMods(copy, (await workbench.previewMods(copy)).revision);
  expect(copied).toMatchObject({ orderable: false, mods: [{ name: 'gold.skin', enabled: true }] });
  await expect(workbench.previewMods(copy)).rejects.toThrow('new file name');
  const toggle = { ...skins, action: 'toggle', name: 'gold.skin', enabled: false } as const;
  const before = await workbench.previewMods(toggle);
  const active = join(folder, 'gold.skin');
  const disabled = active + '.disabled';
  expect(await text(active)).toBe('new');
  await writeFile(active, 'mod');
  await expect(workbench.applyMods(toggle, before.revision)).rejects.toThrow('plan has changed');
  await workbench.applyMods(toggle, (await workbench.previewMods(toggle)).revision);
  expect(await readdir(folder)).toEqual(['gold.skin.disabled']);
  expect(await text(disabled)).toBe('mod');
  const enable = { ...toggle, enabled: true };
  const review = await workbench.previewMods(enable);
  await writeFile(active, 'different');
  await expect(workbench.applyMods(enable, review.revision)).rejects.toThrow('duplicate');
  expect(await text(active)).toBe('different');
  expect(await text(disabled)).toBe('mod');
});

async function packsFixture() {
  const fixtureData = await fixture(folders);
  const { packs, game } = fixtureData;
  const folder = join(game, 'Packs');
  const config = join(folder, 'enabled.txt');
  await mkdir(folder);
  for (const name of ['a.pak', 'b.pak', 'c.pak', 'ignored.dat']) await writeFile(join(folder, name), name);
  const move = { ...packs, action: 'move', direction: 'up', name: 'b.pak' } as const;
  const restore = { ...packs, action: 'restore' } as const;
  return { ...fixtureData, config, move, restore };
}

test('list loader moves only enabled files, preserves BOM and CRLF and restores exact bytes after restart', async () => {
  const { workbench, config, move, restore, open } = await packsFixture();
  const original = '\uFEFFa.pak\r\nb.pak\r\n';
  await writeFile(config, original);
  await expect(workbench.previewMods({ ...move, name: 'c.pak' })).rejects.toThrow('enabled mod');
  await expect(workbench.previewMods({ ...move, name: 'a.pak' })).rejects.toThrow('further');
  const review = await workbench.previewMods(move);
  expect(review).toMatchObject({ before: original, after: '\uFEFFb.pak\r\na.pak\r\n', orderable: true });
  expect(await text(config)).toBe(original);
  const result = await workbench.applyMods(move, review.revision);
  expect(result.mods).toEqual([
    { name: 'b.pak', enabled: true },
    { name: 'a.pak', enabled: true },
    { name: 'c.pak', enabled: false },
  ]);
  expect(await text(config)).toBe(review.after!);
  const reopened = open().workbench;
  const undo = await reopened.previewMods(restore);
  expect(undo.after).toBe(original);
  await reopened.applyMods(restore, undo.revision);
  expect(await text(config)).toBe(original);
});

test('a complete loader order requires all 100 files and restores one exact checkpoint', async () => {
  const { workbench, game, config, packs, restore, open } = await packsFixture();
  const names = ['a.pak', 'b.pak', 'c.pak', ...Array.from({ length: 97 }, (_, i) => 'pack' + i + '.pak')];
  const install = async (name: string) => writeFile(join(game, 'Packs', name), name);
  for (const name of names.slice(3, -3)) await install(name);
  const before = names.slice(0, -3).join('\n') + '\n';
  await writeFile(config, before);
  const request = {
    ...packs,
    action: 'order' as const,
    files: names.toReversed().map((name) => ({ name, enabled: true })),
  };
  await expect(workbench.previewMods(request)).rejects.toThrow('complete set');
  for (const name of names.slice(-3)) await install(name);
  const review = await workbench.previewMods(request);
  expect(review.after).toBe(names.toReversed().join('\n') + '\n');
  await writeFile(config, 'a.pak\n');
  await expect(workbench.applyMods(request, review.revision)).rejects.toThrow('plan has changed');
  expect(await text(config)).toBe('a.pak\n');
  await writeFile(config, before);
  await workbench.applyMods(request, (await workbench.previewMods(request)).revision);
  const restarted = open().workbench;
  expect(await text(config)).toBe(review.after!);
  await restarted.applyMods(restore, (await restarted.previewMods(restore)).revision);
  expect(await text(config)).toBe(before);
});

test('an interrupted backup promotion is readable and the next edit leaves one checkpoint', async () => {
  const { workbench, config, move, restore, packs, open, profile } = await packsFixture();
  const folder = join(profile, 'workbench');
  const backups = async () => (await readdir(folder)).filter((name) => name.startsWith('restore-'));
  await writeFile(config, 'a.pak\nb.pak\n');
  await workbench.applyMods(move, (await workbench.previewMods(move)).revision);
  const [name] = await backups();
  const checkpoint = join(folder, name);
  const firstBackup = await text(checkpoint);
  const first = await text(config);
  const enable = { ...packs, action: 'toggle', name: 'c.pak', enabled: true } as const;
  await workbench.applyMods(enable, (await workbench.previewMods(enable)).revision);
  const second = await text(config);
  // Simulate a stop after replacing the configuration but before promoting the staged backup.
  await rename(checkpoint, checkpoint + '.pending');
  await writeFile(checkpoint, firstBackup);
  const reopened = open().workbench;
  expect((await reopened.previewMods(restore)).after).toBe(first);
  const disable = { ...enable, enabled: false };
  await reopened.applyMods(disable, (await reopened.previewMods(disable)).revision);
  expect(await backups()).toEqual([name]);
  const undo = await reopened.previewMods(restore);
  expect(undo.after).toBe(second);
  await reopened.applyMods(restore, undo.revision);
  expect(await text(config)).toBe(second);
});

test('a stale final write leaves the last successful loader backup restorable after restart', async () => {
  const { workbench, config, move, restore, packs, open, profile } = await packsFixture();
  const original = 'a.pak\nb.pak\n';
  await writeFile(config, original);
  await workbench.applyMods(move, (await workbench.previewMods(move)).revision);
  const current = await text(config);
  const instance = await new Instances(profile).find(packs.instanceId);
  if (instance.kind !== 'local') throw new Error('Expected a local game.');
  const { extensions } = await workbench.list();
  const owner = extensions.find((entry) => entry.manifest.id === 'example.starlight-folders')!;
  const loader = owner.manifest.contributes.loaders!.find((entry) => entry.id === 'packs')!;
  const targetRevision = extensions.find((entry) => entry.manifest.id === 'example.starlight')!.revision;
  const next = await planModChange(
    { profile, instance, loader, owner, targetRevision },
    { ...packs, action: 'toggle', name: 'c.pak', enabled: true },
  );
  // Change the file after the plan has been revalidated but before the final publish check.
  await writeFile(config, 'c.pak\n');
  await expect(next.publish()).rejects.toThrow('files changed');
  expect(await text(config)).toBe('c.pak\n');
  expect((await readdir(join(profile, 'workbench'))).some((name) => name.endsWith('.pending'))).toBe(false);
  await writeFile(config, current);
  const reopened = open().workbench;
  const undo = await reopened.previewMods(restore);
  expect(undo.after).toBe(original);
  await reopened.applyMods(restore, undo.revision);
  expect(await text(config)).toBe(original);
});

test('a reviewed list change is invalidated by a game adapter update and external edits block restore', async () => {
  const { root, workbench, config, move, restore, packs } = await packsFixture();
  const original = 'a.pak\nb.pak\n';
  await writeFile(config, original);
  const stale = await workbench.previewMods(move);
  const source = local(join(root, 'updated-game.rezext'));
  await writeFile(source.file, JSON.stringify({ ...(await manifest('starlight')), version: '2.0.0' }));
  await install(workbench, source);
  await expect(workbench.applyMods(move, stale.revision)).rejects.toThrow('plan has changed');
  expect(await text(config)).toBe(original);
  await workbench.applyMods(move, (await workbench.previewMods(move)).revision);
  const undo = await workbench.previewMods(restore);
  await writeFile(config, 'c.pak\n');
  await expect(workbench.applyMods(restore, undo.revision)).rejects.toThrow('changed outside');
  expect(await text(config)).toBe('c.pak\n');
  for (const invalid of ['a.pak\na.pak\n', 'missing.pak\n']) {
    await writeFile(config, invalid);
    await expect(workbench.readMods(packs)).rejects.toThrow('one installed mod name');
  }
});

test('script loader preserves unrelated settings and distinguishes an absent configuration from an empty file', async () => {
  const { game, workbench, mods } = await fixture(['starlight', 'starlight-loader']);
  const folder = join(game, 'Mods');
  const config = join(folder, 'loader.json');
  await mkdir(folder);
  await writeFile(join(folder, 'a.pak'), 'a');
  const enable = { ...mods, action: 'toggle', name: 'a.pak', enabled: true } as const;
  const restore = { ...mods, action: 'restore' } as const;
  let previousRestore: string | undefined;
  for (const before of [undefined, '', '{"theme":"dark","enabled":[]}', '\uFEFF{"theme":"light","enabled":[]}']) {
    if (before !== undefined) await writeFile(config, before);
    const review = await workbench.previewMods(enable);
    expect(review.before).toBe(before ?? '');
    const bom = before?.startsWith('\uFEFF') ? '\uFEFF' : '';
    const expected = { ...JSON.parse(before?.slice(bom.length) || '{}'), enabled: ['a.pak'] };
    expect(review.after).toBe(bom + JSON.stringify(expected, null, 2) + '\n');
    await workbench.applyMods(enable, review.revision);
    expect(await text(config)).toBe(review.after!);
    const undo = await workbench.previewMods(restore);
    expect(undo.change).toBe(before === undefined ? 'Remove loader.json (originally absent)' : 'Restore loader.json');
    if (previousRestore)
      await expect(workbench.applyMods(restore, previousRestore)).rejects.toThrow('plan has changed');
    previousRestore = undo.revision;
    await workbench.applyMods(restore, undo.revision);
    if (before === undefined) expect(await readdir(folder)).toEqual(['a.pak']);
    else expect(await text(config)).toBe(before);
  }
});

test('invalid provider results cannot replace the configuration or invent mod files', async () => {
  const { root, game, workbench, mods } = await fixture(['starlight']);
  const folder = join(game, 'Mods');
  const config = join(folder, 'loader.json');
  await mkdir(folder);
  await writeFile(join(folder, 'a.pak'), 'a');
  await writeFile(config, '{}');
  const source = local(join(root, 'provider.rezext'));
  const extension = await manifest('starlight-loader');
  const loader = extension.contributes.loaders![0];
  if (loader.strategy !== 'script') throw new Error('Expected script loader fixture.');
  const toggle = { ...mods, action: 'toggle', name: 'a.pak', enabled: true } as const;
  for (const [script, error] of [
    ['() => []', 'each file once'],
    ['() => [{ name: "other.pak", enabled: false }]', 'invalid or duplicate'],
    ['({ mods }) => mods ? "{}" : [{ name: "a.pak", enabled: false }]', 'requested load order'],
    ['({ mods }) => mods ? "x".repeat(131073) : [{ name: "a.pak", enabled: false }]', 'bounded UTF-8'],
  ]) {
    loader.script = script;
    await writeFile(source.file, JSON.stringify(extension));
    await install(workbench, source);
    await expect(workbench.previewMods(toggle)).rejects.toThrow(error);
    expect(await text(config)).toBe('{}');
  }
});

test('a loader cannot traverse a linked folder, treat directories as mods or manage a save folder', async () => {
  const { workbench, game, root, skins, packs } = await fixture(folders, 'Packs');
  await expect(workbench.readMods(packs)).rejects.toThrow('save folder');
  const folder = join(game, 'Skins');
  const outside = join(root, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, 'gold.skin'), 'untouched');
  await symlink(outside, folder, 'junction');
  await expect(workbench.readMods(skins)).rejects.toThrow('link');
  expect(await text(join(outside, 'gold.skin'))).toBe('untouched');
  const second = await fixture(folders);
  await mkdir(join(second.game, 'Skins', 'folder.skin'), { recursive: true });
  await expect(second.workbench.readMods(second.skins)).rejects.toThrow('regular mod files');
});

test('portable review fingerprints installed bytes in enabled order without including unrelated files', async () => {
  const { workbench, packs, game, config } = await packsFixture();
  await writeFile(config, 'b.pak\na.pak\n');
  const read = () => workbench.fingerprintMods(packs, new AbortController().signal);
  const before = await read();
  expect(before.files.map(({ name, enabled }) => [name, enabled])).toEqual([
    ['b.pak', true],
    ['a.pak', true],
    ['c.pak', false],
  ]);
  await writeFile(join(game, 'Packs', 'b.pak'), 'other');
  const after = await read();
  expect(after.files[0]!.digest).not.toBe(before.files[0]!.digest);
  expect(after.files.slice(1)).toEqual(before.files.slice(1));
  expect(await text(config)).toBe('b.pak\na.pak\n');
});

test('same executable, different evidence gates collections, save proposals and an independent loader offline', async () => {
  const { open, root } = await fixture(['orchard-loader', 'orchard']);
  const host = open();
  const { workbench } = host;
  async function edition(name: string) {
    const folder = join(root, name);
    const executable = join(folder, 'Game.exe');
    await mkdir(join(folder, 'Data'), { recursive: true });
    await mkdir(join(folder, 'Player', name), { recursive: true });
    await writeFile(executable, 'offline fixture', { mode: 0o755 });
    await writeFile(join(folder, 'Data', 'Orchard.dat'), 'base');
    await writeFile(join(folder, 'Data', name + '.dat'), name);
    return (await host.importInstance({ name, executable, kind: 'local' })).id;
  }
  const dawn = await edition('Dawn');
  const dusk = await edition('Dusk');
  const selection = { instanceId: dawn, game: 'example.orchard/dawn', directory: 'Player/Dawn' };
  const context = await workbench.context(dawn);
  expect(context.games.map((entry) => entry.id)).toEqual([selection.game]);
  expect(context.loaders.map((entry) => entry.id)).toEqual(['example.orchard-loader/packs']);
  expect((await workbench.context(dusk)).games.map((entry) => entry.id)).toEqual(['example.orchard/dusk']);
  expect((await workbench.context(dusk)).loaders).toHaveLength(0);
  const eligible = async () =>
    (await host.library.list()).providers.find((entry) => entry.id === selection.game)?.eligible;
  expect(await eligible()).toEqual([dawn]);
  await expect(workbench.previewSave({ ...selection, instanceId: dusk })).rejects.toThrow('unavailable');
  await expect(workbench.previewSave({ ...selection, directory: 'Data' })).rejects.toThrow('unavailable');
  const preview = await workbench.previewSave(selection);
  expect(preview.proposed).toBe(join(root, 'Dawn/Player/Dawn'));
  expect((await host.readLocalGameSettings(dawn)).defaultSaveDirectory).toBe(true);
  const marker = join(root, 'Dawn/Data/Dawn.dat');
  await rename(marker, marker + '.gone');
  expect(await eligible()).toEqual([]);
  await expect(workbench.applySave(selection, preview.revision)).rejects.toThrow('unavailable');
  await writeFile(marker, 'different edition build');
  await expect(workbench.applySave(selection, preview.revision)).rejects.toThrow('changed');

  // Relocating the installation requires another explicit review. Neither path supplies file contents.
  const beforeMove = await workbench.previewSave(selection);
  const moved = join(root, 'Relocated');
  await rename(join(root, 'Dawn'), moved);
  const settings = await host.readLocalGameSettings(dawn);
  await host.updateLocalGameSettings(dawn, { executable: join(moved, 'Game.exe') }, settings.revision);
  await expect(workbench.applySave(selection, beforeMove.revision)).rejects.toThrow('changed');
  const fresh = await workbench.previewSave(selection);
  await workbench.applySave(selection, fresh.revision);
  await workbench.edit({ action: 'safe-mode', enabled: true });
  expect((await open().readLocalGameSettings(dawn)).saveDirectory).toBe(join(moved, 'Player/Dawn'));
  expect((await open().readLocalGameSettings(dusk)).defaultSaveDirectory).toBe(true);
  await expect(workbench.previewSave(selection)).rejects.toThrow('unavailable');
});

test('linked markers and linked save proposals cannot identify or redirect an installation', async () => {
  const { game, workbench, instanceId, root } = await fixture();
  const source = local(join(root, 'marker.rezext'));
  const provider = await manifest('starlight');
  provider.contributes.games![0].evidence = ['Evidence/marker.dat'];
  provider.contributes.games![0].saveDirectories = ['Player'];
  await writeFile(source.file, JSON.stringify(provider));
  await install(workbench, source);
  await mkdir(join(root, 'outside'));
  await writeFile(join(root, 'outside/marker.dat'), 'file');
  await symlink(join(root, 'outside'), join(game, 'Evidence'), 'junction');
  expect((await workbench.context(instanceId)).games).toEqual([]);
  await rename(join(game, 'Evidence'), join(game, 'Player'));
  await mkdir(join(game, 'Evidence'));
  await writeFile(join(game, 'Evidence/marker.dat'), 'file');
  const selection = { instanceId, game: 'example.starlight/game', directory: 'Player' };
  await expect(workbench.previewSave(selection)).rejects.toThrow('without links');
});
