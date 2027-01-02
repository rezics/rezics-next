import type { LocalGameSettingsPatch, OpenSourceReleaseReview } from '@rezics/launcher-contract';
import { afterEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fixtureDirectories } from './fixtures/directories.ts';
import { link, mkdir, readFile, realpath, rename, symlink, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';
import { createLauncher } from '../src/index.ts';
import { Instances } from '../src/instances.ts';
import { createLocalGamePlugin } from '../src/plugins/local-game-plugin.ts';

const directories = fixtureDirectories('local-game-');
afterEach(directories.cleanup);

async function fixture() {
  const root = await realpath(await directories.create());
  const dataDir = join(root, 'profile');
  const launcher = createLauncher({
    dataDir,
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    launcherVersion: '0.1.0',
    openExternal: async () => {},
  });
  const game = join(root, 'Original game');
  const executable = join(game, 'Game.exe');
  await mkdir(game);
  await writeFile(executable, 'fixture', { mode: 0o700 });
  const instance = await launcher.importInstance({
    kind: 'local',
    name: 'Original',
    executable,
    subjectId: 'a1234567-982e-478a-aaaa-deadbeefcafe',
  });
  const settings = () => launcher.readLocalGameSettings(instance.id);
  return { launcher, store: new Instances(dataDir), dataDir, root, game, executable, instance, settings };
}

test('correcting the source and Subject keeps this installation and drops obsolete Steam metadata', async () => {
  const { launcher, store, instance, settings } = await fixture();
  const { id, subjectId } = instance;
  const before = await settings();
  const steam = { platform: 'steam', steamAppId: '456' } as const;
  await launcher.updateLocalGameSettings(id, { installSource: steam, subjectId: null }, before.revision);
  expect(await store.list()).toEqual([{ id, kind: 'local', name: instance.name, installSource: steam }]);
  await expect(launcher.updateLocalGameSettings(id, { installSource: null }, before.revision)).rejects.toThrow(
    'changed',
  );
  await launcher.updateLocalGameSettings(
    id,
    { installSource: { platform: 'gog' }, subjectId: subjectId! },
    (await settings()).revision,
  );
  expect(await store.list()).toEqual([{ ...instance, installSource: { platform: 'gog' } }]);
  expect(await settings()).toMatchObject({ installSource: { platform: 'gog' }, subjectId });
  const custom = { platform: 'custom', platformId: '018943aa-abcd-4abc-9abc-0123456789ad', title: 'Harbour' } as const;
  await launcher.updateLocalGameSettings(id, { installSource: custom }, (await settings()).revision);
  expect(await store.list()).toEqual([{ ...instance, installSource: custom }]);
  expect(await settings()).toMatchObject({ installSource: custom, subjectId });
  await launcher.updateLocalGameSettings(id, { installSource: null }, (await settings()).revision);
  expect(await store.list()).toEqual([instance]);
});

test('rename keeps the Subject, backup and unrelated stored fields and rejects a stale draft', async () => {
  const { launcher, store, instance, game, settings } = await fixture();
  const { id } = instance;
  const original = { ...(await store.find(id)), customMetadata: { favorite: true } };
  await store.write(original);
  await mkdir(join(game, 'saves'));
  await writeFile(join(game, 'saves', 'slot'), 'progress');
  const backup = await launcher.createSnapshot(id);
  const before = await settings();
  const update = (name: string) => launcher.updateLocalGameSettings(id, { name }, before.revision);
  const first = update('  Renamed  ');
  const second = update('Overwritten');
  await expect(second).rejects.toThrow('settings changed');
  expect(await first).toEqual({ ...instance, name: 'Renamed' });
  expect(await store.find(id)).toEqual({ ...original, name: 'Renamed' });
  expect((await settings()).revision).not.toBe(before.revision);
  expect(await launcher.listSnapshots(id)).toEqual([backup]);
  await expect(update('Renamed')).rejects.toThrow('settings changed');
});

test('a move and a concurrent local import can only claim the new program once', async () => {
  const { launcher, game, root, instance, settings, store } = await fixture();
  const executable = join(game, 'Moved.exe');
  await writeFile(executable, 'fixture', { mode: 0o700 });
  const before = await settings();
  const results = await Promise.allSettled([
    launcher.updateLocalGameSettings(instance.id, { executable }, before.revision),
    launcher.importLocalGame({ name: 'Concurrent import', executable, workingDirectory: root }),
  ]);
  const winner = results.find((result) => result.status === 'fulfilled');
  const conflict = results.find((result) => result.status === 'rejected');
  expect(conflict?.reason.message).toContain('Another installation');
  const owners = (await store.localGameLocations()).filter((record) => record.executable === executable);
  expect(owners.map((record) => record.id)).toEqual([winner?.value.id]);
  if (winner?.value.id !== instance.id) expect(await settings()).toEqual(before);
});

test('locating a moved executable follows the default folders without rebuilding the game or its backup', async () => {
  const {
    launcher,
    instance: { id },
    game,
    root,
    settings,
  } = await fixture();
  await mkdir(join(game, 'saves'));
  await writeFile(join(game, 'saves', 'slot'), 'original');
  const snapshot = await launcher.createSnapshot(id);
  const moved = join(root, 'New folder');
  await rename(game, moved);
  const missing = await settings();
  expect(missing.issues.executable).toBeTruthy();
  expect(missing.issues.workingDirectory).toBeTruthy();
  await expect(launcher.instanceFolder(id)).rejects.toThrow('working folder');
  await expect(launcher.launch(id)).rejects.toThrow('could not be started');
  const executable = join(moved, 'Game.exe');
  await launcher.updateLocalGameSettings(id, { executable }, missing.revision);
  expect(await settings()).toMatchObject({
    executable,
    workingDirectory: moved,
    saveDirectory: join(moved, 'saves'),
    defaultWorkingDirectory: true,
    defaultSaveDirectory: true,
    issues: {},
  });
  expect(await launcher.instanceFolder(id)).toBe(moved);
  expect((await launcher.previewRestore(id, snapshot.id)).targets[0]?.path).toBe(join(moved, 'saves'));
  expect(await readFile(join(moved, 'saves', 'slot'), 'utf8')).toBe('original');
});

test('custom work and save folders stay selected across a move and reset independently', async () => {
  const {
    launcher,
    instance: { id },
    game,
    root,
    settings,
  } = await fixture();
  const work = join(root, 'Work');
  const saves = join(root, 'Progress');
  await mkdir(work);
  await mkdir(saves);
  await writeFile(join(saves, 'slot'), 'progress');
  await launcher.updateLocalGameSettings(
    id,
    { workingDirectory: work, saveDirectory: saves },
    (await settings()).revision,
  );
  const backup = await launcher.createSnapshot(id);
  const moved = join(root, 'New game');
  await rename(game, moved);
  await launcher.updateLocalGameSettings(id, { executable: join(moved, 'Game.exe') }, (await settings()).revision);
  expect(await settings()).toMatchObject({
    workingDirectory: work,
    defaultWorkingDirectory: false,
    saveDirectory: saves,
    defaultSaveDirectory: false,
  });
  expect(await launcher.instanceFolder(id)).toBe(work);
  await launcher.updateLocalGameSettings(id, { workingDirectory: null }, (await settings()).revision);
  expect((await launcher.previewRestore(id, backup.id)).targets[0]?.path).toBe(saves);
  await launcher.updateLocalGameSettings(id, { saveDirectory: null }, (await settings()).revision);
  expect(await settings()).toMatchObject({
    workingDirectory: moved,
    saveDirectory: join(moved, 'saves'),
    defaultWorkingDirectory: true,
    defaultSaveDirectory: true,
  });
  expect(await launcher.listSnapshots(id)).toEqual([backup]);
  expect(await readFile(join(saves, 'slot'), 'utf8')).toBe('progress');
});

test('invalid edits fail as a unit, including bad argument arrays, unsafe folders and bare commands', async () => {
  const {
    launcher,
    instance: { id },
    dataDir,
    executable,
    game,
    root,
    settings,
  } = await fixture();
  const { revision } = await settings();
  const patches = [
    {},
    { name: '  ' },
    { name: 'x'.repeat(121) },
    { executable: 'Game.exe' },
    { executable: game },
    { executable: join(root, 'missing.exe') },
    { workingDirectory: executable },
    { workingDirectory: dataDir },
    { saveDirectory: parse(root).root },
    { saveDirectory: root },
    { saveDirectory: game },
    { saveDirectory: dataDir },
    { saveDirectory: executable },
    { launchArguments: 'one two' },
    { launchArguments: ['a\0b'] },
    { launchArguments: ['a\nb'] },
    { launchArguments: [' '] },
    { launchArguments: [42] },
    { launchArguments: ['a'.repeat(1025)] },
    { launchArguments: Array(65).fill('a') },
    { launchArguments: Array(9).fill('a'.repeat(1024)) },
    { subjectId: 'bad' },
    { installSource: { platform: 'steam', steamAppId: 'token' } },
    { installSource: { platform: 'steam', key: 'private' } },
    { installSource: { platform: 'gog', steamAppId: '1' } },
    { installSource: { platform: 'constructor' } },
    { installSource: { platform: 'custom', platformId: 'invalid', title: 'Harbour' } },
    { installSource: { platform: 'custom', platformId: '018943aa-abcd-4abc-9abc-0123456789ad', title: ' ' } },
    {
      installSource: { platform: 'custom', platformId: '018943aa-abcd-4abc-9abc-0123456789ad', title: 'a'.repeat(161) },
    },
    {
      installSource: {
        platform: 'custom',
        platformId: '018943aa-abcd-4abc-9abc-0123456789ad',
        title: 'Local',
        token: 'private',
      },
    },
    { openSource: {} },
    { shell: true },
  ];
  for (const patch of patches) {
    await expect(launcher.updateLocalGameSettings(id, patch as LocalGameSettingsPatch, revision)).rejects.toThrow();
  }
  await expect(
    launcher.updateLocalGameSettings(id, { name: 'Changed', saveDirectory: game }, revision),
  ).rejects.toThrow();
  expect((await settings()).revision).toBe(revision);
});

test('restart before the game directory was published recovers the verified file without a second download', async () => {
  const dataDir = await directories.create();
  const { gameDownloads } = new Instances(dataDir);
  const bytes = Buffer.from('fixture game');
  const artifact = {
    platform: 'linux' as const,
    arch: 'x64' as const,
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    url: 'https://example.invalid/build',
  };
  const offer: Pick<OpenSourceReleaseReview, 'package' | 'artifact' | 'release'> = {
    package: { id: 'studio.game', kind: 'native-game', title: 'Game', publisher: 'Studio', summary: '' },
    release: {
      id: 'release-1',
      version: '1',
      packageId: 'studio.game',
      compatibility: { kind: 'native-game' },
      provenance: { repository: 'https://github.com/studio/game', commit: '1'.repeat(40), license: 'MIT' },
      artifacts: [artifact],
      requires: [],
    },
    artifact,
  };
  const install = { packageId: offer.package.id, releaseId: offer.release.id, version: '1', artifact };
  const staging = await gameDownloads.createStage(install);
  let requests = 0;
  const fetcher = (async () => {
    requests++;
    return new Response(bytes);
  }) as typeof fetch;
  await gameDownloads.transfer(offer, fetcher, (path) => rename(path, join(staging, 'verified-game')));

  const reopened = new Instances(dataDir).gameDownloads;
  const paused = await reopened.list();
  expect(paused.items.map((item) => item.bytes)).toEqual([bytes.length]);
  const installed = join(dataDir, 'published');
  await reopened.transfer(offer, fetcher, (path) => rename(path, installed));
  expect(requests).toBe(1);
  expect(await readFile(installed)).toEqual(bytes);
  expect((await reopened.list()).items).toEqual([]);
});

test('managed releases expose read-only details, and Minecraft and visual novels reject the local editor', async () => {
  const { launcher, store, executable } = await fixture();
  const release = { packageId: 'sample', releaseId: 'stable', version: '1.0' };
  const managed = await store.installOpenSourceGame(
    'game-managed',
    'Managed',
    undefined,
    {
      ...release,
      artifact: {
        platform: process.platform === 'win32' ? 'win32' : 'linux',
        arch: 'x64',
        url: 'https://example.invalid/game',
        sha256: 'a'.repeat(64),
        size: 7,
      },
    },
    async (file, publish) => {
      await writeFile(file, 'fixture', { mode: 0o700 });
      const recovery = file + '.download';
      await writeFile(recovery, 'fixture');
      return publish(recovery);
    },
  );
  const original = await store.find(managed.id);
  const settings = await launcher.readLocalGameSettings(managed.id);
  expect(settings.openSource).toEqual(release);
  expect(await launcher.instanceFolder(managed.id)).toBe(store.gamePath(managed.id));
  await expect(
    launcher.updateLocalGameSettings(
      managed.id,
      { name: 'Other', executable, launchArguments: ['--flag'] },
      settings.revision,
    ),
  ).rejects.toThrow('imported');
  expect(await store.find(managed.id)).toEqual(original);
  const novel = await launcher.importInstance({ kind: 'visual-novel', name: 'Story', executable });
  const minecraft = await launcher.createMinecraft({ name: 'Blocks', loader: 'vanilla' });
  for (const { id } of [novel, minecraft]) {
    await expect(launcher.readLocalGameSettings(id)).rejects.toThrow('Choose a local game');
    await expect(launcher.updateLocalGameSettings(id, { name: 'Other' }, settings.revision)).rejects.toThrow(
      'Choose a local game',
    );
  }
});

test('managed saves use the declared subfolder and keep other files local', async () => {
  const { launcher, store } = await fixture();
  for (const portable of [false, true]) {
    const saves = { directory: 'saves/linux', format: 'puzzle-1', portable };
    const game = await store.installOpenSourceGame(
      'game-puzzle-' + portable,
      'Puzzle',
      undefined,
      {
        packageId: 'studio.puzzle',
        releaseId: 'release-1',
        version: '1.0',
        artifact: {
          platform: process.platform === 'win32' ? 'win32' : 'linux',
          arch: 'x64',
          url: 'https://example.invalid/play',
          size: 7,
          sha256: 'a'.repeat(64),
          saves,
        },
      },
      async (file, publish) => {
        await writeFile(file, 'fixture', { mode: 0o700 });
        await writeFile(file + '.download', 'fixture');
        return publish(file + '.download');
      },
    );
    expect(game.openSource?.saves).toEqual(saves);
    const path = join(store.gamePath(game.id), saves.directory);
    await writeFile(join(path, 'slot.sav'), 'abc');
    await writeFile(join(dirname(path), 'sibling.sav'), 'unrelated');
    const backup = await launcher.createSnapshot(game.id);
    expect(backup.bytes).toBe(3);
    const inventory = await launcher.localCloudHistory(game.id);
    expect(inventory.snapshots.map((row) => row.id)).toEqual(portable ? [backup.id] : []);
    if (portable) expect(inventory.folder?.path).toBe(path);
  }
});

test('launch passes literal arguments and the chosen working folder, and blocks edits until exit', async () => {
  const {
    launcher,
    game,
    instance: { id },
    settings,
  } = await fixture();
  const script = join(game, 'record arguments.mjs');
  await writeFile(
    script,
    `import { writeFileSync } from 'node:fs';
writeFileSync('received.json', JSON.stringify(process.argv.slice(2)));
console.error(process.argv.slice(2));
process.exitCode = 2;
setTimeout(() => {}, 600);`,
  );
  const args = ['--profile', 'Player One', 'a&b', '$HOME', '%PATH%', 'quoted"value'];
  const before = await settings();
  await launcher.updateLocalGameSettings(
    id,
    {
      executable: process.execPath,
      workingDirectory: game,
      launchArguments: [script, ...args],
    },
    before.revision,
  );
  const configured = await settings();
  expect(configured.issues.saveDirectory).toBeTruthy();
  expect(configured.launchArguments).toEqual([script, ...args]);
  const session = await launcher.launch(id);
  expect(session).toMatchObject({ instanceId: id, title: 'Original' });
  try {
    await expect(launcher.updateLocalGameSettings(id, { name: 'Changed' }, configured.revision)).rejects.toThrow(
      'Close the game',
    );
    await expect(
      launcher.workbench.previewSave({
        instanceId: id,
        game: 'rezics.local',
        directory: 'save',
        evidenceRevision: 'a'.repeat(64),
      }),
    ).rejects.toThrow('Close the game');
  } finally {
    await launcher.waitForGameWork();
  }
  expect(JSON.parse(await readFile(join(game, 'received.json'), 'utf8'))).toEqual(args);
  expect(await launcher.readLaunchReport(id)).toMatchObject({
    state: 'failed', output: '', outputSuppressed: 'launch-arguments',
  });
  const copy = await launcher.launchDiagnosticText(id);
  expect(copy).toContain('Output capture disabled');
  expect(copy).not.toContain('Player One');
  await launcher.updateLocalGameSettings(id, { launchArguments: [] }, configured.revision);
  expect((await settings()).launchArguments).toEqual([]);
  expect((await launcher.listInstances())[0]).not.toHaveProperty('launchArguments');
});

test('a pending restore must recover against the previous save location before a path edit can commit', async () => {
  const {
    launcher,
    store,
    instance: { id },
    root,
    settings,
  } = await fixture();
  const current = await settings();
  const destination = join(root, 'Other saves');
  await mkdir(destination);
  const journal = join(store.directory(id), 'restore-journal.json');
  const operation = 'f1234567-982e-478a-aaaa-deadbeefcafe';
  const stage = (target: string) =>
    writeFile(
      journal,
      JSON.stringify({
        version: 3,
        operation,
        phase: 'staging',
        items: [{ rootId: 'local', target, before: null }],
      }),
    );
  const commit = () =>
    launcher.updateLocalGameSettings(id, { name: 'Repaired', saveDirectory: destination }, current.revision);
  await stage(destination);
  await expect(commit()).rejects.toThrow('interrupted save restore');
  expect((await settings()).revision).toBe(current.revision);
  await stage(current.saveDirectory);
  expect(await commit()).toMatchObject({ id, name: 'Repaired' });
  await expect(readFile(journal)).rejects.toMatchObject({ code: 'ENOENT' });
  expect((await settings()).saveDirectory).toBe(destination);
});

test('corrupt arguments are recoverable in Settings and checked again by the launch path', async () => {
  const {
    launcher,
    store,
    dataDir,
    instance: { id },
    settings,
  } = await fixture();
  const original = await store.find(id);
  if (original.kind !== 'local') throw new Error('Missing local fixture.');
  const corrupt = { ...original, launchArguments: ['invalid\nargument'] };
  await store.write(corrupt);
  const plugin = createLocalGamePlugin({ instances: store, dataDir });
  await expect(plugin.launchArguments(corrupt)).rejects.toThrow('one argument per line');
  const broken = await settings();
  expect(broken.issues.launchArguments).toContain('clear');
  expect(broken.launchArguments).toEqual([]);
  await expect(launcher.launch(id)).rejects.toThrow('could not be started');
  await launcher.updateLocalGameSettings(id, { launchArguments: [] }, broken.revision);
  expect((await settings()).issues.launchArguments).toBeUndefined();
});

test('desktop backup cancellation before publication leaves the previous snapshot and live save intact', async () => {
  const { launcher, instance, game } = await fixture();
  const slot = join(game, 'saves', 'slot');
  await mkdir(join(game, 'saves'));
  await writeFile(slot, 'older');
  const previous = await launcher.createSnapshot(instance.id);
  await writeFile(slot, 'newer');
  const controller = new AbortController();
  const cancelled = launcher.createSnapshot(instance.id, undefined, undefined, controller.signal, () => {
    controller.abort(new Error('Task cancelled.'));
    controller.signal.throwIfAborted();
  });
  await expect(cancelled).rejects.toThrow('Task cancelled.');
  expect(await launcher.listSnapshots(instance.id)).toEqual([previous]);
  expect(await readFile(slot, 'utf8')).toBe('newer');
  const retry = await launcher.createSnapshot(instance.id);
  expect(retry.id).not.toBe(previous.id);
  expect(await launcher.listSnapshots(instance.id)).toHaveLength(2);
});

const portableGames = [
  ['RPG Maker MV', 'www/js/rpg_core.js', 'www/data/System.json', 'www/save', 'file1.rpgsave', 'global.rpgsave'],
  ['RPG Maker MV', 'js/rpg_core.js', 'data/System.json', 'save', 'file5.rpgsave', 'config.rpgsave'],
  ['RPG Maker MZ', 'js/rmmz_core.js', 'data/System.json', 'save', 'file0.rmmzsave', 'global.rmmzsave'],
  ["Ren'Py", 'renpy/__init__.py', 'renpy/bootstrap.py', 'game/saves', 'quick-1-LT1.save', 'persistent'],
] as const;

async function portable(layout: (typeof portableGames)[number]) {
  const context = await fixture();
  const [, script, system, directory, file, companion] = layout;
  const folder = join(context.game, directory);
  const slot = join(folder, file);
  const marker = join(context.game, script);
  for (const path of [marker, join(context.game, system), slot, join(folder, companion)]) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, 'fixture bytes');
  }
  return { ...context, folder, slot, marker };
}

for (const layout of portableGames) {
  const [engine, script, system, directory] = layout;
  test(`${engine} in ${directory} requires a closed-game review and backs up only the approved directory`, async () => {
    const { launcher, settings, game, instance, folder, slot, store } = await portable(layout);
    const before = await settings();
    const { selection } = before.saveSuggestion!;
    expect(before.saveSuggestion).toMatchObject({
      engine,
      evidence: [script, system],
      fileCount: 2,
      selection: { instanceId: instance.id, game: 'rezics.local', directory },
    });
    expect((await launcher.workbench.context(instance.id)).games).toEqual([]);
    expect(before.defaultSaveDirectory).toBe(true);
    const review = await launcher.workbench.previewSave(selection);
    expect(review).toMatchObject({ ...selection, current: join(game, 'saves'), proposed: folder });
    expect((await settings()).revision).toBe(before.revision);
    expect(await launcher.listSnapshots(instance.id)).toEqual([]);
    await launcher.workbench.applySave(review, review.revision);
    expect(await store.find(instance.id)).toMatchObject({ saveDirectory: folder });
    expect((await settings()).saveSuggestion).toBeUndefined();
    expect(await readFile(slot, 'utf8')).toBe('fixture bytes');
    const backup = await launcher.createSnapshot(instance.id);
    expect((await launcher.previewRestore(instance.id, backup.id)).targets.map(({ path }) => path)).toEqual([folder]);
    await expect(launcher.workbench.applySave(review, review.revision)).rejects.toThrow('changed');
  });
}

test('a proposal is bound to its instance, approved directory, engine markers, slot identities and settings', async () => {
  const { launcher, settings, marker, slot, folder, instance, root } = await portable(portableGames[0]);
  const { workbench } = launcher;
  const original = await settings();
  const { selection } = original.saveSuggestion!;
  await expect(workbench.previewSave({ ...selection, directory: '../outside' })).rejects.toThrow('changed');
  await expect(workbench.previewSave({ ...selection, evidenceRevision: 'f'.repeat(64) })).rejects.toThrow('changed');
  const duplicate = await launcher.importInstance({
    kind: 'local',
    name: 'Second import',
    executable: original.executable,
  });
  await expect(workbench.previewSave({ ...selection, instanceId: duplicate.id })).rejects.toThrow('changed');
  const review = await workbench.previewSave(selection);
  await rename(marker, marker + '.old');
  await writeFile(marker, 'fixture bytes');
  await expect(workbench.applySave(review, review.revision)).rejects.toThrow('changed');
  const fresh = async () => workbench.previewSave((await settings()).saveSuggestion!.selection);
  const beforeWrite = await fresh();
  await writeFile(slot, 'later progress');
  await expect(workbench.applySave(beforeWrite, beforeWrite.revision)).rejects.toThrow('changed');
  const beforeLink = await fresh();
  const moved = join(root, 'moved saves');
  await rename(folder, moved);
  await symlink(moved, folder, 'junction');
  expect((await settings()).saveSuggestion).toBeUndefined();
  await expect(workbench.applySave(beforeLink, beforeLink.revision)).rejects.toThrow('changed');
  expect((await settings()).revision).toEqual(original.revision);
  await unlink(folder);
  await rename(moved, folder);
  const beforeManual = await fresh();
  const manual = join(root, 'manual');
  await mkdir(manual);
  await launcher.updateLocalGameSettings(instance.id, { saveDirectory: manual }, original.revision);
  await expect(workbench.applySave(beforeManual, beforeManual.revision)).rejects.toThrow('changed');
  expect((await settings()).saveSuggestion).toBeUndefined();
  expect((await settings()).saveDirectory).toBe(manual);
});

test('engine markers alone, mixed files, linked data, oversized roots and ambiguous layouts do not qualify', async () => {
  const { game, settings, slot, marker, root, folder } = await portable(portableGames[2]);
  const absent = async () => expect((await settings()).saveSuggestion).toBeUndefined();
  await unlink(slot);
  await absent();
  await writeFile(slot, 'progress');
  const unrelated = join(folder, 'program.exe');
  await writeFile(unrelated, 'unrelated');
  await absent();
  await unlink(unrelated);
  const alias = join(root, 'alias');
  for (const path of [slot, marker]) {
    await link(path, alias);
    await absent();
    await unlink(alias);
  }
  const second = join(game, 'js/rpg_core.js');
  await writeFile(second, 'different engine');
  await absent();
  await unlink(second);
  expect((await settings()).saveSuggestion).toBeDefined();
  for (let i = 1; i <= 255; i++) await writeFile(join(folder, `file${i}.rmmzsave`), 'slot');
  await absent();
});
