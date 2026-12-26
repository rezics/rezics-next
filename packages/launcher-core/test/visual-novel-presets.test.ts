import { afterEach, expect, test } from 'bun:test';
import { fixtureDirectories } from './fixtures/directories.ts';
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createLauncher } from '../src/index.ts';
import { Instances } from '../src/instances.ts';
import { createVisualNovelPresets } from '../src/plugins/visual-novel-presets.ts';
import { Locks } from '../src/storage.ts';

const directories = fixtureDirectories('vn-presets-');
afterEach(directories.cleanup);
const native = process.platform === 'win32' ? '.exe' : '';
const signature = Buffer.from(
  process.platform === 'win32' ? '4d5a0000' : process.platform === 'darwin' ? 'cffaedfe' : '7f454c46',
  'hex',
);

async function fixture() {
  const folder = await directories.create();
  const data = join(folder, 'profile');
  const game = join(folder, '星の物語 Game');
  const work = join(game, 'patch data');
  const saves = join(folder, 'save files');
  await mkdir(work, { recursive: true });
  await mkdir(saves);
  const direct = join(game, 'Original' + native);
  const patched = join(game, 'Translated Edition' + native);
  for (const file of [direct, patched]) await writeFile(file, signature, { mode: 0o755 });
  const instances = new Instances(data);
  const { id } = await instances.local({
    kind: 'visual-novel',
    name: 'Story',
    executable: direct,
    saveDirectory: saves,
  });
  const instance = await instances.visualNovel(id);
  let running = false;
  const make = () =>
    createVisualNovelPresets(data, instances, new Locks(), () => {
      if (running) throw new Error('Close the game');
    });
  const plugin = make();
  const read = () => plugin.api.readVisualNovelPresets(id);
  const edit = plugin.api.editVisualNovelPresets;
  const file = join(instances.directory(id), 'visual-novel-presets.json');
  return {
    data,
    game,
    work,
    direct,
    patched,
    saves,
    instances,
    instance,
    id,
    file,
    plugin,
    make,
    read,
    edit,
    setRunning: (value: boolean) => (running = value),
  };
}

test('switch translated and direct editions without moving the original installation, journal or save target', async () => {
  const { instance, id, read, edit, plugin, make, direct, patched, work, saves, instances } = await fixture();
  const before = await read();
  expect(before.active).toBeNull();
  expect(await plugin.launch(instance)).toBeUndefined();
  const args = ['--scenario', 'Route A & B', '%LOCALAPPDATA%', '--private-option=synthetic-private'];
  const saved = await edit(
    id,
    {
      action: 'save',
      label: 'Translation',
      language: 'English',
      patch: 'Harbor 1.4',
      executable: patched,
      workingDirectory: work,
      args,
    },
    before.revision,
  );
  expect(saved.active).toBe(saved.presets[0]!.id);
  expect(saved.saveDirectory).toBe(saves);
  await expect(make().launch(instance, before.revision)).rejects.toThrow('Launch setup changed');
  expect(saved.presets[0]).toMatchObject({ label: 'Translation', argumentCount: 4 });
  expect(JSON.stringify(saved)).not.toContain('synthetic-private');
  expect(await make().launch(instance)).toEqual({
    session: { kind: 'preset', id: saved.active!, label: 'Translation', language: 'English', patch: 'Harbor 1.4' },
    executable: patched,
    workingDirectory: work,
    args,
  });
  expect(await instances.visualNovel(id)).toEqual(instance);
  expect(await instances.saveRoots(instance)).toEqual([{ id: 'selected', path: saves }]);
  expect(JSON.stringify(await instances.list())).not.toContain('synthetic-private');
  const another = await edit(id, { action: 'save', label: 'Windowed', args: ['--windowed'] }, saved.revision);
  expect(await plugin.launch(instance)).toEqual({
    session: { kind: 'preset', id: another.active!, label: 'Windowed' },
    executable: direct,
    workingDirectory: instance.workingDirectory,
    args: ['--windowed'],
  });
  const changed = await edit(id, { action: 'save', id: saved.active!, label: 'Renamed' }, another.revision);
  expect(await plugin.launch(instance)).toEqual({
    session: { kind: 'preset', id: saved.active!, label: 'Renamed', language: 'English', patch: 'Harbor 1.4' },
    executable: patched,
    workingDirectory: work,
    args,
  });
  expect((await make().api.readVisualNovelPresets(id)).presets[0]).toMatchObject({
    language: 'English',
    patch: 'Harbor 1.4',
  });
  const original = await edit(id, { action: 'select', id: null }, changed.revision);
  expect(await plugin.launch(instance)).toBeUndefined();
  const active = await edit(id, { action: 'select', id: saved.active }, original.revision);
  await instances.setLocalGameArchived(id, true, async () => {});
  await expect(read()).rejects.toThrow();
  await instances.setLocalGameArchived(id, false, async () => {});
  expect(await make().launch(instance)).toEqual({
    session: { kind: 'preset', id: saved.active!, label: 'Renamed', language: 'English', patch: 'Harbor 1.4' },
    executable: patched,
    workingDirectory: work,
    args,
  });
  const cleared = await edit(
    id,
    {
      action: 'save',
      id: active.active!,
      label: 'Renamed',
      language: null,
      patch: null,
      executable: null,
      workingDirectory: null,
      args: [],
    },
    active.revision,
  );
  expect(await plugin.launch(instance)).toEqual({
    session: { kind: 'preset', id: cleared.active!, label: 'Renamed' },
    executable: direct,
    workingDirectory: instance.workingDirectory,
    args: [],
  });
  expect(cleared.presets[0]!.language).toBeUndefined();
  expect(cleared.presets[0]!.patch).toBeUndefined();
  const removed = await edit(id, { action: 'remove', id: cleared.active! }, cleared.revision);
  expect(removed.active).toBeNull();
  expect(removed.presets).toHaveLength(1);
  expect(await readFile(patched)).toEqual(signature);
});

test('reject concurrent, cross-game, busy and malformed edits without returning argument values', async () => {
  const { read, id, edit, instances, direct, setRunning } = await fixture();
  const { revision } = await read();
  const save = { action: 'save' as const, label: 'Test' };
  const local = await instances.local({ kind: 'local', name: 'Other', executable: direct });
  await expect(edit(local.id, save, revision)).rejects.toThrow();
  setRunning(true);
  await expect(edit(id, save, revision)).rejects.toThrow('Close the game');
  setRunning(false);
  await expect(edit(id, { ...save, args: ['a\nprivate'] }, revision)).rejects.toThrow('one argument');
  await expect(edit(id, { ...save, args: Array(65).fill('a') }, revision)).rejects.toThrow('64');
  await expect(edit(id, { ...save, label: ' ' }, revision)).rejects.toThrow();
  await expect(edit(id, { ...save, label: ' Direct launch ' }, revision)).rejects.toThrow('reserved');
  const competing = await Promise.allSettled([edit(id, save, revision), edit(id, save, revision)]);
  expect(competing.map((item) => item.status)).toEqual(['fulfilled', 'rejected']);
  const next = await read();
  await expect(edit(id, { ...save, label: 'test' }, next.revision)).rejects.toThrow('different');
  expect((await read()).revision).toBe(next.revision);
});

test('refuse unsafe paths, tools, links and unavailable targets', async () => {
  const { id, game, data, work, edit, read } = await fixture();
  const { revision } = await read();
  const junction = join(game, 'linked');
  await symlink(work, junction, process.platform === 'win32' ? 'junction' : 'dir');
  const paths = ['relative', '//host/share/game.exe', join(game, 'missing' + native)];
  for (const path of [
    join(game, 'LEProc' + native),
    join(game, 'cmd' + native),
    join(game, 'start.cmd'),
    join(game, 'Launcher' + native),
    join(data, 'internal' + native),
    join(work, 'Redirect' + native),
  ]) {
    await writeFile(path, signature, { mode: 0o755 });
    paths.push(path);
  }
  paths.pop();
  paths.push(join(junction, 'Redirect' + native));
  for (const executable of paths) {
    await expect(edit(id, { action: 'save', label: 'Wrong target', executable }, revision)).rejects.toThrow();
  }
  await expect(
    edit(id, { action: 'save', label: 'Linked work', workingDirectory: junction }, revision),
  ).rejects.toThrow();
  expect((await read()).active).toBeNull();
});

test('a changed binary blocks Play without silently launching a different edition and exposes no private arguments', async () => {
  const { data, id, read, edit, patched } = await fixture();
  const before = await read();
  const active = await edit(
    id,
    { action: 'save', label: 'Patch', executable: patched, args: ['sensitive-fixture'] },
    before.revision,
  );
  await writeFile(patched, Buffer.concat([signature, Buffer.from('changed')]));
  const launcher = createLauncher({
    dataDir: data,
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    launcherVersion: '0.1.0',
    openExternal: async () => {},
  });
  expect((await launcher.readVisualNovelPresets(id)).presets[0]!.issue).toBeTruthy();
  await expect(launcher.launch(id)).rejects.toThrow();
  expect(await launcher.currentSession()).toBeNull();
  const report = await launcher.readLaunchReport(id);
  expect(report).toMatchObject({
    state: 'failed',
    exitCode: null,
    issue: { kind: 'executable', action: 'presets' },
    visualNovelSetup: { presetId: active.active, outputSuppressed: false },
  });
  expect(JSON.stringify(report)).not.toContain('sensitive-fixture');
  expect(await launcher.launchDiagnosticText(id)).not.toContain('sensitive-fixture');
  const repaired = await launcher.editVisualNovelPresets(
    id,
    { action: 'save', id: active.active!, label: 'Patch' },
    active.revision,
  );
  expect(repaired.presets[0]!.issue).toBeUndefined();
  await rm(patched);
  const recovered = await launcher.editVisualNovelPresets(id, { action: 'select', id: null }, repaired.revision);
  expect(recovered.active).toBeNull();
  expect(recovered.presets[0]!.issue).toBeTruthy();
});

test('damaged local state needs an explicit revision-checked reset and does not alter other files', async () => {
  const { id, read, edit, instance, plugin, file } = await fixture();
  await writeFile(file, '{invalid sensitive-fixture');
  const damaged = await read();
  expect(damaged.damaged).toBeTrue();
  expect(JSON.stringify(damaged)).not.toContain('sensitive-fixture');
  await expect(plugin.launch(instance)).rejects.toThrow('damaged');
  await expect(edit(id, { action: 'save', label: 'New' }, damaged.revision)).rejects.toThrow();
  await writeFile(file, '{}');
  await expect(edit(id, { action: 'reset' }, damaged.revision)).rejects.toThrow('changed');
  const restored = await edit(id, { action: 'reset' }, (await read()).revision);
  expect(restored.damaged).toBeFalse();
  expect(await plugin.launch(instance)).toBeUndefined();
});
test('changing the canonical working folder invalidates earlier reviews until the player acknowledges the new path', async () => {
  const { id, read, edit, plugin, instances, instance, work } = await fixture();
  const first = await edit(id, { action: 'save', label: 'Options', args: ['--windowed'] }, (await read()).revision);
  const moved = await instances.editVisualNovel(instance, { workingDirectory: work });
  await instances.write(moved);
  const next = await read();
  expect(next.direct.workingDirectory).toBe(work);
  expect(next.presets[0]!.issue).toBeTruthy();
  await expect(plugin.launch(moved)).rejects.toThrow('changed');
  await expect(edit(id, { action: 'select', id: null }, first.revision)).rejects.toThrow('changed');
  const reviewed = await edit(id, { action: 'save', id: first.active!, label: 'Options' }, next.revision);
  expect(reviewed.presets[0]!.issue).toBeUndefined();
  expect(await plugin.launch(moved)).toMatchObject({ workingDirectory: work, args: ['--windowed'] });
});

test('alternate paths cannot reach sibling installations or use an external working folder as a second game root', async () => {
  const { id, read, edit, game, instances, instance, plugin } = await fixture();
  const other = game + ' II';
  await mkdir(other);
  const executable = join(other, 'Other' + native);
  await writeFile(executable, signature, { mode: 0o755 });
  const save = { action: 'save' as const, label: 'Translation' };
  const { revision } = await read();
  await expect(edit(id, { ...save, executable }, revision)).rejects.toThrow('installation');
  await instances.local({ kind: 'visual-novel', name: 'Other', executable });
  await expect(edit(id, { ...save, executable }, revision)).rejects.toThrow('installation');
  await expect(edit(id, { ...save, workingDirectory: other }, revision)).rejects.toThrow('installation');
  const moved = await instances.editVisualNovel(instance, { workingDirectory: other });
  await instances.write(moved);
  await expect(edit(id, { ...save, executable }, (await read()).revision)).rejects.toThrow('installation');
  expect(await plugin.launch(moved)).toBeUndefined();
});

test('Play and selection reject a later registration under the same game, even after archiving it', async () => {
  const { id, read, edit, work, instances, instance, plugin, make } = await fixture();
  const executable = join(work, 'Translation' + native);
  await writeFile(executable, signature, { mode: 0o755 });
  const save = { action: 'save' as const, label: 'Translation', executable };
  const active = await edit(id, save, (await read()).revision);
  expect(await plugin.launch(instance)).toMatchObject({ executable });
  const other = await instances.local({ kind: 'local', name: 'Other', executable });
  await expect(plugin.launch(instance)).rejects.toThrow('installation');
  expect((await read()).presets[0]!.issue).toContain('installation');
  const direct = await edit(id, { action: 'select', id: null }, active.revision);
  await expect(edit(id, { action: 'select', id: active.active }, direct.revision)).rejects.toThrow('installation');
  await instances.setLocalGameArchived(other.id, true, async () => {});
  await expect(edit(id, { ...save, id: active.active! }, direct.revision)).rejects.toThrow('installation');
  await expect(edit(id, { action: 'save', label: 'Working', workingDirectory: work }, direct.revision)).rejects.toThrow(
    'installation',
  );
  expect(await make().launch(instance)).toBeUndefined();
});

test('a relocated game or overlapping registration invalidates a previously reviewed path without changing its bytes', async () => {
  const { id, read, edit, game, patched, work, instances, instance, plugin } = await fixture();
  const active = await edit(
    id,
    { action: 'save', label: 'Translation', executable: patched, workingDirectory: work },
    (await read()).revision,
  );
  const other = game + ' II';
  await mkdir(other);
  const executable = join(other, 'Other' + native);
  await writeFile(executable, signature, { mode: 0o755 });
  const second = await instances.local({ kind: 'visual-novel', name: 'Other', executable });
  const original = await instances.visualNovel(second.id);
  expect(await plugin.launch(instance)).toMatchObject({ executable: patched });
  await instances.write(await instances.editVisualNovel(original, { workingDirectory: work }));
  await expect(plugin.launch(instance)).rejects.toThrow('installation');
  await instances.write(original);
  await instances.write(await instances.editVisualNovel(instance, { executable }));
  await expect(plugin.launch(instance)).rejects.toThrow();
  await expect(plugin.launch(await instances.visualNovel(id))).rejects.toThrow();
  const next = await read();
  expect(next.presets[0]!.issue).toBeTruthy();
  await expect(edit(id, { action: 'save', id: active.active!, label: 'Translation' }, next.revision)).rejects.toThrow(
    'installation',
  );
});

test('shared roots and duplicate registrations cannot hide another owner during Play or archive checks', async () => {
  const { id, read, edit, direct, patched, instances, instance, plugin } = await fixture();
  await edit(id, { action: 'save', label: 'Translation', executable: patched }, (await read()).revision);
  const duplicate = await instances.local({ kind: 'local', name: 'Duplicate', executable: direct });
  await expect(plugin.launch(instance)).rejects.toThrow('installation');
  await instances.setLocalGameArchived(duplicate.id, true, async () => {
    await expect(plugin.launch(instance)).rejects.toThrow('installation');
  });
  await expect(plugin.launch(instance)).rejects.toThrow('installation');
});

test('a preset cannot outlive the original executable or follow a replacement folder link', async () => {
  const { id, read, edit, game, direct, work, instances, instance, plugin } = await fixture();
  const nested = join(work, 'Alternate' + native);
  await writeFile(nested, signature, { mode: 0o755 });
  await edit(id, { action: 'save', label: 'Translation', executable: nested }, (await read()).revision);
  await rm(direct);
  await expect(plugin.launch(instance)).rejects.toThrow('installation');
  await writeFile(direct, signature, { mode: 0o755 });
  const other = game + ' II';
  await mkdir(other);
  const executable = join(other, 'Alternate' + native);
  await writeFile(executable, signature, { mode: 0o755 });
  await instances.local({ kind: 'local', name: 'Other', executable });
  await rm(work, { recursive: true });
  await symlink(other, work, process.platform === 'win32' ? 'junction' : 'dir');
  await expect(plugin.launch(instance)).rejects.toThrow('installation');
});

test('an inherited working folder claimed by another game cannot redirect a translated edition', async () => {
  const { id, read, edit, game, patched, instances, instance, plugin } = await fixture();
  const folder = game + ' II';
  await mkdir(folder);
  const moved = await instances.editVisualNovel(instance, { workingDirectory: folder });
  await instances.write(moved);
  await edit(id, { action: 'save', label: 'Translation', executable: patched }, (await read()).revision);
  expect(await plugin.launch(moved)).toMatchObject({ executable: patched, workingDirectory: folder });
  const executable = join(folder, 'Other' + native);
  await writeFile(executable, signature, { mode: 0o755 });
  await instances.local({ kind: 'visual-novel', name: 'Other', executable });
  await expect(plugin.launch(moved)).rejects.toThrow('installation');
});
