import type { ExtensionLoader, ModAction } from '@rezics/launcher-contract';
import { afterEach, expect, test } from 'bun:test';
import { fixtureDirectories } from './fixtures/directories.ts';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, link, mkdir, readFile, readdir, rename, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { commitImport, stagePath } from '../src/extensions/mod-files.ts';
import { inspectImport, prepareImport, publishImport } from '../src/extensions/mod-import.ts';
import { prepareToggle } from '../src/extensions/mod-toggle.ts';
import { planModChange, readLoader, type LoaderAccess } from '../src/extensions/mods.ts';
import { createLauncher } from '../src/index.ts';
import { Instances } from '../src/instances.ts';
import { Workbench } from '../src/extensions/workbench.ts';

const directories = fixtureDirectories('launcher-mod-');
afterEach(directories.cleanup);
const selection = { instanceId: 'game-orbit', loader: 'local.orbit/packs' };
const loader: ExtensionLoader = {
  id: 'packs',
  title: 'Packs',
  game: 'local.orbit/game',
  strategy: 'list',
  directory: 'Data/Mods',
  stateFile: 'active.txt',
  extensions: ['.pak'],
};
const text = (path: string) => readFile(path, 'utf8');
const sha = (bytes: string) => createHash('sha256').update(bytes).digest('hex');

async function fixture() {
  const root = await directories.create();
  const game = join(root, 'orbit');
  const directory = join(game, loader.directory);
  const profile = join(root, 'profile');
  const executable = join(game, 'Orbit.exe');
  await mkdir(game);
  await mkdir(profile);
  await writeFile(executable, 'local game');
  const access: LoaderAccess = {
    instance: { id: selection.instanceId, name: 'Orbit', kind: 'local', executable, workingDirectory: game },
    profile,
    loader,
    targetRevision: 'game',
    owner: {
      manifest: {
        id: 'local.orbit',
        name: 'Orbit',
        version: '1.0.0',
        schemaVersion: 1,
        contributes: { games: [{ id: 'game', title: 'Orbit', executable: 'Orbit.exe' }], loaders: [loader] },
      },
      enabled: true,
      revision: 'provider',
      settings: {},
      source: { kind: 'file', sha256: sha('source') },
    },
  };
  const reopen = () =>
    new Workbench({
      profile,
      fetcher: fetch,
      find: async () => access.instance,
      withClosedGame: async (_, use) => use(access.instance),
      refreshPanels: async () => {},
    });
  const source = { kind: 'file', file: join(root, 'orbit.rezext') } as const;
  const file = join(root, 'collection.ZIP');
  const request = { ...selection, action: 'import', file } as const;
  const config = join(directory, 'active.txt');
  async function zip(entries: [string, string, number?][], compress = false) {
    const zip = new ZipFile();
    for (const [name, data, mode] of entries) {
      zip.addBuffer(Buffer.from(data), name, { compress, ...(mode && { mode }) });
    }
    zip.end();
    await pipeline(zip.outputStream, createWriteStream(file));
  }
  return { root, game, directory, access, config, request, file, zip, source, workbench: reopen(), reopen };
}

test('preview a ZIP offline, import exactly the reviewed files, enable, reorder and restore once', async () => {
  const { game, directory, access, config, request, zip, source, workbench } = await fixture();
  await writeFile(source.file, JSON.stringify(access.owner.manifest));
  await workbench.install(source, (await workbench.preview(source)).revision);
  const data = 'orbit'.repeat(40000);
  await zip(
    [
      ['Wide.pak', data],
      ['Sky.PAK', 'sky'],
    ],
    true,
  );
  const review = await workbench.previewMods(request);
  expect(await readdir(game)).toEqual(['Orbit.exe']);
  expect(review.imports).toEqual([
    { name: 'Wide.pak', bytes: data.length, sha256: sha(data) },
    { name: 'Sky.PAK', bytes: 3, sha256: sha('sky') },
  ]);
  expect(review.mods).toEqual([
    { name: 'Sky.PAK', enabled: false },
    { name: 'Wide.pak', enabled: false },
  ]);
  expect(review.restore).toBe('missing');
  await expect(workbench.applyMods(request, 'unreviewed')).rejects.toThrow('plan has changed');
  const imported = await workbench.applyMods(request, review.revision);
  expect(imported.mods).toEqual(review.mods);
  expect((await readdir(directory)).sort()).toEqual(['Sky.PAK', 'Wide.pak']);
  expect(await text(join(directory, 'Wide.pak'))).toBe(data);
  async function update(change: ModAction) {
    const input = { ...selection, ...change };
    return workbench.applyMods(input, (await workbench.previewMods(input)).revision);
  }
  await update({ action: 'toggle', name: 'Wide.pak', enabled: true });
  await update({ action: 'toggle', name: 'Sky.PAK', enabled: true });
  expect(await text(config)).toBe('Wide.pak\nSky.PAK\n');
  await update({ action: 'move', name: 'Sky.PAK', direction: 'up' });
  expect(await text(config)).toBe('Sky.PAK\nWide.pak\n');
  expect((await workbench.readMods(selection)).restore).toBe('available');
  await writeFile(config, 'Sky.PAK\n');
  expect((await workbench.readMods(selection)).restore).toBe('changed');
  await writeFile(config, 'Sky.PAK\nWide.pak\n');
  await update({ action: 'restore' });
  expect(await text(config)).toBe('Wide.pak\nSky.PAK\n');
  expect((await workbench.readMods(selection)).restore).toBe('missing');
});

test('a changed ZIP invalidates the review and stale staged bytes leave the folder untouched', async () => {
  const { access, directory, zip, request } = await fixture();
  await zip([
    ['a.pak', 'A'],
    ['b.pak', 'B'],
  ]);
  const plan = await planModChange(access, request);
  await zip([
    ['a.pak', 'A'],
    ['b.pak', 'C'],
  ]);
  expect((await planModChange(access, request)).review.revision).not.toBe(plan.review.revision);
  await expect(plan.publish()).rejects.toThrow('files changed');
  expect(await readdir(directory)).toEqual([]);
});

test('a late destination collision rolls back earlier files and preserves the other writer', async () => {
  const { access, file, directory, zip } = await fixture();
  await zip([
    ['a.pak', 'A'],
    ['b.pak', 'B'],
  ]);
  const { imports } = await inspectImport(file, loader, []);
  // Insert a competing file after staging, just before exclusive publication.
  const conflict = join(directory, 'b.pak');
  await expect(publishImport(access, file, [], imports, () => writeFile(conflict, 'external'))).rejects.toThrow();
  expect(await readdir(directory)).toEqual(['b.pak']);
  expect(await text(conflict)).toBe('external');
});

test('reject linked, nested, duplicate, unsafe, damaged and excessive ZIP entries before creating any game files', async () => {
  const { access, game, file, zip, request } = await fixture();
  const bad: [string, string, number?][][] = [
    [],
    [['outside.pak', 'outside', 0o120777]],
    [['Extra/a.pak', 'A']],
    [
      ['a.pak', 'A'],
      ['A.PAK', 'B'],
    ],
    [
      ['Café.pak', 'A'],
      ['Cafe\u0301.pak', 'B'],
    ],
    [['CON.pak', 'A']],
    [
      ['a.pak', 'A'],
      ['active.txt', 'overwrite'],
    ],
    Array.from({ length: 257 }, (_, i) => [i + '.pak', 'A']),
  ];
  for (const entries of bad) {
    await zip(entries);
    await expect(planModChange(access, request)).rejects.toThrow();
  }
  await zip([['foo.pak', 'damage probe']]);
  const bytes = await readFile(file);
  bytes[bytes.indexOf('damage probe')] ^= 1;
  await writeFile(file, bytes);
  await expect(planModChange(access, request)).rejects.toThrow('checksum');
  await zip([['xx/a.pak', 'A']]);
  await writeFile(file, Buffer.from((await readFile(file)).toString('latin1').replaceAll('xx/', '../'), 'latin1'));
  await expect(planModChange(access, request)).rejects.toThrow();
  expect(await readdir(game)).toEqual(['Orbit.exe']);
});

test('a loader that accepts ZIPs keeps the selected file intact and reserves disabled names', async () => {
  const { access, directory, file, request } = await fixture();
  access.loader = { ...loader, strategy: 'rename', extensions: ['.zip'] };
  await writeFile(file, 'opaque game container');
  const plan = await planModChange(access, request);
  expect(plan.review.mods).toEqual([{ name: 'collection.ZIP', enabled: true }]);
  await plan.publish();
  expect(await text(join(directory, 'collection.ZIP'))).toBe('opaque game container');
  await (
    await planModChange(access, { ...selection, action: 'toggle', name: 'collection.ZIP', enabled: false })
  ).publish();
  await expect(planModChange(access, request)).rejects.toThrow('new file name');
  expect(await readdir(directory)).toEqual(['collection.ZIP.disabled']);
});

test('interrupted toggles keep the reviewed file and never unlink an outside replacement', async () => {
  for (const stop of ['before', 'pair', 'after', 'replaced']) {
    const { access, directory } = await fixture();
    access.loader = {
      id: 'packs',
      title: 'Packs',
      strategy: 'rename',
      game: loader.game,
      directory: loader.directory,
      extensions: ['.pak'],
    };
    await mkdir(directory, { recursive: true });
    const source = join(directory, 'sky.pak');
    const target = source + '.disabled';
    await writeFile(source, 'sky');
    await prepareToggle(access, directory, 'sky.pak', false, sha('sky'));
    if (stop !== 'before') await link(source, target);
    if (stop === 'after') await unlink(source);
    if (stop === 'replaced') {
      await unlink(target);
      await writeFile(target, 'sky');
      await expect(readLoader(access, selection)).rejects.toThrow('recovery stopped');
      expect(await text(source)).toBe('sky');
      expect(await text(target)).toBe('sky');
      await unlink(target);
    }
    const { view } = await readLoader(access, selection);
    expect(view.recovery).toEqual({
      kind: 'toggle',
      name: 'sky.pak',
      completed: stop === 'after',
      enabled: stop !== 'after',
    });
    expect(await readdir(directory)).toEqual([stop === 'after' ? 'sky.pak.disabled' : 'sky.pak']);
    expect((await readLoader(access, selection)).view.recovery).toBeUndefined();
  }
});

test('content edits, linked game files and a relocated save root block stale mutations', async () => {
  const { root, access, directory, config, game } = await fixture();
  await mkdir(directory, { recursive: true });
  const path = join(directory, 'a.pak');
  await writeFile(path, 'one');
  const enable = { ...selection, action: 'toggle', name: 'a.pak', enabled: true } as const;
  const plan = await planModChange(access, enable);
  await writeFile(path, 'new content');
  expect((await planModChange(access, enable)).review.revision).not.toBe(plan.review.revision);
  await expect(plan.publish()).rejects.toThrow('files changed');
  const foreign = join(root, 'external.txt');
  await writeFile(foreign, 'a.pak\n');
  await link(foreign, config);
  await expect(readLoader(access, selection)).rejects.toThrow('links');
  expect(await text(foreign)).toBe('a.pak\n');
  access.instance.saveDirectory = join(game, 'Saves');
  await symlink(directory, access.instance.saveDirectory, 'junction');
  await expect(readLoader(access, selection)).rejects.toThrow('save folder');
});

test('active loaders cannot share state, capture another loader’s config or claim the same files', async () => {
  const { access, source, workbench } = await fixture();
  async function install(peer: ExtensionLoader) {
    const manifest = access.owner.manifest;
    await writeFile(
      source.file,
      JSON.stringify({
        ...manifest,
        contributes: { ...manifest.contributes, loaders: [loader, { ...peer, id: 'other' }] },
      }),
    );
    const review = await workbench.preview(source);
    await workbench.install(source, review.revision);
  }
  const other: ExtensionLoader = {
    ...loader,
    strategy: 'list',
    directory: 'data/mods',
    extensions: ['.texture'],
    stateFile: 'textures.txt',
  };
  await install(other);
  expect((await workbench.readMods(selection)).extensions).toEqual(['.pak']);
  for (const peer of [
    { ...other, stateFile: 'ACTIVE.txt' },
    { ...other, extensions: ['.pak'] },
    { ...other, directory: 'Data/Mods/active.txt/Inner' },
    { ...other, stateFile: 'config.ini', extensions: ['.txt'] },
  ]) {
    await install(peer);
    await expect(workbench.readMods(selection)).rejects.toThrow('local.orbit/other');
  }
});
async function interruptedImport(linkCount: number, provider: ExtensionLoader = loader) {
  const { access, directory, file, zip, source, workbench, reopen } = await fixture();
  access.loader = provider;
  access.owner.manifest.contributes.loaders = [provider];
  await writeFile(source.file, JSON.stringify(access.owner.manifest));
  await workbench.install(source, (await workbench.preview(source)).revision);
  await zip([
    ['first.pak', 'alpha'],
    ['second.pak', 'beta'],
  ]);
  const { imports } = await inspectImport(file, provider, []);
  const { receipt } = await prepareImport(access, file, [], imports, async () => {});
  // Stop between the same exclusive link operations used by publishImport.
  const paths = receipt.entries.map(({ token, name }) => ({
    stage: stagePath(directory, token),
    target: join(directory, name),
  }));
  for (const entry of paths.slice(0, linkCount)) await link(entry.stage, entry.target);
  const store = join(access.profile, 'workbench');
  const receipts = async () => (await readdir(store)).filter((name) => name.startsWith('mod-import-'));
  const before = join(store, (await receipts())[0]);
  return { access, directory, receipt, paths, before, receipts, read: () => reopen().readMods(selection) };
}

async function openLauncher(access: LoaderAccess) {
  await new Instances(access.profile).write(access.instance);
  return createLauncher({
    dataDir: access.profile,
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    launcherVersion: '0.1.0',
    openExternal: async () => {},
  });
}

test.skipIf(process.platform === 'win32')(
  'Play rolls back partial publication before spawn without executing a loader script',
  async () => {
    const { access, directory, receipts } = await interruptedImport(1, {
      ...loader,
      strategy: 'script',
      stateFile: 'active.txt',
      script: '() => { throw new Error("Do not evaluate this provider during launch"); }',
    });
    await writeFile(
      access.instance.executable,
      '#!/bin/sh\nif [ -e Data/Mods/first.pak ]; then exit 1; fi\nsleep 0.2\n',
    );
    await chmod(access.instance.executable, 0o700);
    const launcher = await openLauncher(access);
    const other = join(access.profile, '..', 'another-game');
    await mkdir(other);
    const executable = join(other, 'play');
    await writeFile(executable, '#!/bin/sh\nsleep 0.2\n', { mode: 0o700 });
    const separate = await launcher.importInstance({ name: 'Other game', kind: 'local', executable });
    await launcher.launch(separate.id);
    await launcher.waitForGameWork();
    expect(await receipts()).toHaveLength(1);

    const session = await launcher.launch(selection.instanceId);
    await launcher.waitForGameWork();
    expect(await launcher.readLaunchReport(session.instanceId)).toMatchObject({ state: 'exited', exitCode: 0 });
    expect(await receipts()).toEqual([]);
    expect(await readdir(directory)).toEqual([]);
  },
);

test('archive and a second registration cannot hide a partial import in a shared game directory', async () => {
  const { access, directory, paths, receipts } = await interruptedImport(1);
  const launcher = await openLauncher(access);
  const alias = await launcher.importInstance({
    kind: 'visual-novel',
    name: 'Other edition',
    executable: access.instance.executable,
  });
  await launcher.setLocalGameArchived(selection.instanceId, true);
  await expect(launcher.launch(alias.id)).rejects.toThrow('shared folder');
  expect(await receipts()).toHaveLength(1);
  expect(await text(paths[0].target)).toBe('alpha');
  await launcher.setLocalGameArchived(selection.instanceId, false);
  await launcher.workbench.readMods(selection);
  expect(await readdir(directory)).toEqual([]);
});

test('Play preserves unresolved toggles through protected review, extension removal and outside edits', async () => {
  const { access, directory, source } = await fixture();
  access.loader = {
    id: loader.id,
    title: loader.title,
    strategy: 'rename',
    game: loader.game,
    directory: loader.directory,
    extensions: loader.extensions,
  };
  access.owner.manifest.contributes.loaders = [access.loader];
  await writeFile(source.file, JSON.stringify(access.owner.manifest));
  const launcher = await openLauncher(access);
  const { workbench } = launcher;
  const install = async () => workbench.install(source, (await workbench.preview(source)).revision);
  await install();
  await mkdir(directory, { recursive: true });
  const mod = join(directory, 'sky.pak');
  const disabled = mod + '.disabled';
  await writeFile(mod, 'sky');
  const { toggle } = await prepareToggle(access, directory, 'sky.pak', false, sha('sky'));
  await link(mod, disabled);
  const { instanceId } = selection;
  await expect(launcher.reviewProtectedGame(instanceId)).rejects.toThrow('Manage mods');
  expect(await text(disabled)).toBe('sky');
  for (const action of ['disable', 'remove'] as const) {
    const [
      {
        manifest: { id },
        revision,
      },
    ] = (await workbench.list()).extensions;
    await workbench.edit({ action, id, revision });
    await expect(launcher.launch(instanceId)).rejects.toThrow(selection.loader);
    expect((await launcher.readLaunchReport(instanceId))?.issue?.kind).toBe('mods');
    expect(await text(toggle)).toContain('sky.pak');
  }
  await install();
  await writeFile(mod, 'new');
  await expect(launcher.launchProtectedGame(instanceId, '0'.repeat(64), false)).rejects.toThrow('Manage mods');
  await expect(launcher.launch(instanceId, 'confirm')).rejects.toThrow('Manage mods');
  expect(await text(disabled)).toBe('new');
  await writeFile(mod, 'sky');
  // Recovery can finish, but it must never authorize a stale protected launch.
  await expect(launcher.launchProtectedGame(instanceId, '0'.repeat(64), false)).rejects.toThrow();
  expect(await readdir(directory)).toEqual(['sky.pak']);
  await expect(readFile(toggle)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('restart rolls back interrupted publication and leaves unrelated files alone, even after a second interruption', async () => {
  for (const count of [0, 1, 2]) {
    const { directory, paths, receipts, read } = await interruptedImport(count);
    if (count === 2) {
      // A previous recovery removed the first pair and stopped before cleaning the second.
      await unlink(paths[0].target);
      await unlink(paths[0].stage);
    }
    await writeFile(join(directory, 'unrelated.pak'), 'mine');
    await writeFile(join(directory, '.rezics-unknown.tmp'), 'not a stage');
    expect((await read()).mods).toEqual([{ name: 'unrelated.pak', enabled: false }]);
    expect(await receipts()).toEqual([]);
    expect((await readdir(directory)).sort()).toEqual(['.rezics-unknown.tmp', 'unrelated.pak']);
    expect(await text(join(directory, 'unrelated.pak'))).toBe('mine');
    expect((await read()).mods).toHaveLength(1);
  }
});

test('restart after commit keeps both mods and finishes interrupted cleanup, including the last marker', async () => {
  for (const onlyAfter of [false, true]) {
    const { access, directory, receipt, paths, before, receipts, read } = await interruptedImport(2);
    await commitImport(access, directory, receipt);
    await unlink(paths[0].stage);
    if (onlyAfter) {
      await unlink(paths[1].stage);
      await unlink(before);
      const launcher = await openLauncher(access);
      await expect(launcher.reviewProtectedGame(selection.instanceId)).rejects.toThrow('Manage mods');
    }
    expect((await read()).mods.map(({ name }) => name)).toEqual(['first.pak', 'second.pak']);
    expect(await receipts()).toEqual([]);
    expect((await readdir(directory)).sort()).toEqual(['first.pak', 'second.pak']);
    expect(await text(paths[0].target)).toBe('alpha');
    expect(await text(paths[1].target)).toBe('beta');
  }
});

test('recovery preserves changed files and same-content replacements, and stops before removing any pair', async () => {
  for (const change of ['changed', 'replaced', 'committed', 'missing stage']) {
    const { access, directory, receipt, paths, receipts, read } = await interruptedImport(2);
    const second = paths[1];
    if (change === 'committed') await commitImport(access, directory, receipt);
    if (change === 'missing stage') await unlink(second.stage);
    else if (change === 'replaced') {
      await unlink(second.target);
      await writeFile(second.target, 'beta');
    } else await writeFile(second.target, 'user');
    const prior = await readdir(directory);
    const expected = await text(second.target);
    await expect(read()).rejects.toThrow('Check second.pak');
    expect(await readdir(directory)).toEqual(prior);
    expect(await text(second.target)).toBe(expected);
    expect(await text(paths[0].target)).toBe('alpha');
    expect((await receipts()).length).toBeGreaterThan(0);
  }
});

test('an external Steam update stops recovery even when every staged file still matches', async () => {
  const { access, game, root, file, zip } = await fixture();
  const steam = join(root, 'steamapps');
  const installed = join(steam, 'common', 'Orbit');
  await mkdir(join(steam, 'common'), { recursive: true });
  await rename(game, installed);
  access.instance.workingDirectory = installed;
  access.instance.executable = join(installed, 'Orbit.exe');
  access.instance.installSource = { platform: 'steam', steamAppId: '42' };
  const manifest = join(steam, 'appmanifest_42.acf');
  const before = '"AppState" { "appid" "42" "name" "Orbit" "installdir" "Orbit" "StateFlags" "4" "buildid" "41" }';
  await writeFile(manifest, before);
  await zip([['first.pak', 'alpha']]);
  const { imports } = await inspectImport(file, loader, []);
  const { directory, receipt } = await prepareImport(access, file, [], imports, async () => {});
  const published = join(directory, 'first.pak');
  await link(stagePath(directory, receipt.entries[0]!.token), published);
  await writeFile(manifest, before.replace('"41"', '"43"'));
  await expect(readLoader(access, selection)).rejects.toThrow('recovery');
  expect(await text(published)).toBe('alpha');
  await writeFile(manifest, before);
  expect((await readLoader(access, selection)).view.recovery?.completed).toBe(false);
  expect(await readdir(directory)).toEqual([]);
});

test('recovery rejects a damaged receipt or different loader scope without following saved paths', async () => {
  const { before, paths, read, access, directory } = await interruptedImport(1);
  const alternate = { ...access, loader: { ...loader, directory: 'OldMods' } };
  await expect(readLoader(alternate, selection)).rejects.toThrow('scope changed');
  const record = JSON.parse(await text(before));
  record.entries[0].name = '../other.pak';
  await writeFile(before, JSON.stringify(record));
  const prior = await readdir(directory);
  await expect(read()).rejects.toThrow('receipt is invalid');
  expect(await readdir(directory)).toEqual(prior);
  expect(await text(paths[0].target)).toBe('alpha');
});
test('a modified temporary file survives a failed pre-publication check', async () => {
  const { access, file, directory, zip } = await fixture();
  await zip([
    ['a.pak', 'alpha'],
    ['b.pak', 'beta'],
  ]);
  const { imports } = await inspectImport(file, loader, []);
  let changed = '';
  await expect(
    publishImport(access, file, [], imports, async () => {
      changed = (await readdir(directory))[0];
      await writeFile(join(directory, changed), 'user content');
      throw new Error('Interrupted');
    }),
  ).rejects.toThrow('Preserve the changed file');
  expect(await readdir(directory)).toEqual([changed]);
  expect(await text(join(directory, changed))).toBe('user content');
});

const routed = { ...loader, additionalRoots: [{ directory: 'Audio', extensions: ['.sound'] }] };

test('multi-root imports bind every destination and share one ordered configuration', async () => {
  const { access, zip, game, directory, config, request, workbench, source } = await fixture();
  access.owner.manifest.contributes.loaders = [routed];
  await writeFile(source.file, JSON.stringify(access.owner.manifest));
  await workbench.install(source, (await workbench.preview(source)).revision);
  await zip([
    ['map.pak', 'terrain'],
    ['rain.sound', 'audio'],
  ]);
  const plan = await workbench.previewMods(request);
  expect(plan.imports?.map((file) => file.directory)).toEqual(['Data/Mods', 'Audio']);
  expect(await readdir(game)).toEqual(['Orbit.exe']);
  const audio = join(game, 'Audio');
  await mkdir(audio);
  await writeFile(join(audio, 'wind.sound'), 'external edit');
  await expect(workbench.applyMods(request, plan.revision)).rejects.toThrow('plan has changed');
  const updated = await workbench.previewMods(request);
  await workbench.applyMods(request, updated.revision);
  expect(await text(join(directory, 'map.pak'))).toBe('terrain');
  expect(await text(join(audio, 'rain.sound'))).toBe('audio');
  const toggle = { ...selection, action: 'toggle', enabled: true, name: 'rain.sound' } as const;
  await workbench.applyMods(toggle, (await workbench.previewMods(toggle)).revision);
  expect(await text(config)).toBe('rain.sound\n');
  expect(await text(join(audio, 'wind.sound'))).toBe('external edit');
});

test('one receipt rolls back or completes every root after an intact installation move', async () => {
  for (const committed of [false, true]) {
    const { access, game, directory, root, file, zip, source, workbench, reopen } = await fixture();
    access.loader = routed;
    access.owner.manifest.contributes.loaders = [routed];
    await writeFile(source.file, JSON.stringify(access.owner.manifest));
    await workbench.install(source, (await workbench.preview(source)).revision);
    await zip([
      ['map.pak', 'terrain'],
      ['rain.sound', 'audio'],
    ]);
    const { imports } = await inspectImport(file, routed, []);
    const { receipt } = await prepareImport(access, file, [], imports, async () => {});
    for (const entry of receipt.entries.slice(0, committed ? 2 : 1)) {
      const folder = entry.name.endsWith('.pak') ? directory : join(game, 'Audio');
      await link(stagePath(folder, entry.token), join(folder, entry.name));
    }
    if (committed) await commitImport(access, directory, receipt);
    await unlink(file);
    const moved = join(root, 'moved');
    await rename(game, moved);
    access.instance.executable = join(moved, 'Orbit.exe');
    access.instance.workingDirectory = moved;
    const mods = (await reopen().readMods(selection)).mods;
    expect(mods.map((mod) => mod.name)).toEqual(committed ? ['map.pak', 'rain.sound'] : []);
    expect(await readdir(join(moved, 'Audio'))).toEqual(committed ? ['rain.sound'] : []);
    expect(await readdir(join(moved, 'Data/Mods'))).toEqual(committed ? ['map.pak'] : []);
  }
});

test('a conflicting or linked secondary root blocks the entire operation', async () => {
  const { access, game, root } = await fixture();
  access.loader = routed;
  access.peers = [{ id: 'other.audio/game', loader: { ...loader, directory: 'audio', extensions: ['.sound'] } }];
  await expect(readLoader(access, selection)).rejects.toThrow('other.audio/game');
  access.peers = [];
  await symlink(root, join(game, 'Audio'), 'junction');
  await expect(readLoader(access, selection)).rejects.toThrow('link');
});

test('a secondary-only import leaves the primary directory absent until its order is edited', async () => {
  const { access, game, config, zip, request } = await fixture();
  access.loader = routed;
  await zip([['rain.sound', 'audio']]);
  await (await planModChange(access, request)).publish();
  expect(await readdir(game)).not.toContain('Data');
  const toggle = { ...selection, action: 'toggle', enabled: true, name: 'rain.sound' } as const;
  await (await planModChange(access, toggle)).publish();
  expect(await text(config)).toBe('rain.sound\n');
  await (await planModChange(access, { ...selection, action: 'restore' })).publish();
  expect(await readdir(join(game, 'Data/Mods'))).toEqual([]);
  expect(await text(join(game, 'Audio/rain.sound'))).toBe('audio');
});

test('replacement of a secondary root stops recovery before touching published primary files', async () => {
  const { access, game, directory, file, zip } = await fixture();
  access.loader = routed;
  await zip([
    ['map.pak', 'terrain'],
    ['rain.sound', 'audio'],
  ]);
  const { imports } = await inspectImport(file, routed, []);
  const { receipt } = await prepareImport(access, file, [], imports, async () => {});
  const first = receipt.entries[0]!;
  const stage = stagePath(directory, first.token);
  const target = join(directory, first.name);
  await link(stage, target);
  await rename(join(game, 'Audio'), join(game, 'Previous'));
  await mkdir(join(game, 'Audio'));
  await expect(readLoader(access, selection)).rejects.toThrow('scope changed');
  expect(await text(stage)).toBe('terrain');
  expect(await text(target)).toBe('terrain');
});
