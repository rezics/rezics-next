import { expect, mock, test } from 'bun:test';
import { createLauncher } from '@rezics/launcher-core';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Picker } from '../../shared/desktop';
import { localGameDesktop } from './local-game';

test('location approval binds the picked executable to one installation and checks new registrations again', async () => {
  const scratch = resolve(import.meta.dir, '../../../.temp');
  await mkdir(scratch, { recursive: true });
  const root = await realpath(await mkdtemp(join(scratch, 'game-paths-')));
  try {
    const core = createLauncher({
      dataDir: join(root, 'profile'),
      catalogUrl: 'https://catalog.example.invalid',
      webUrl: 'https://rezics.example.invalid',
      launcherVersion: '0.1.0',
      openExternal: async () => {},
    });
    const file = async (folder: string) => {
      await mkdir(join(root, folder));
      // A manually picked helper is deliberately absent from folder discovery.
      const path = join(root, folder, process.platform === 'win32' ? 'OrbitLauncher.exe' : 'OrbitLauncher');
      await writeFile(path, 'inert program', { mode: 0o755 });
      return path;
    };
    const add = (executable: string) => core.importInstance({ kind: 'local', name: 'Orbit', executable });
    const original = await add(await file('first'));
    const other = await add(await file('second'));
    const executable = await file('moved');
    const selected = new Map<Picker, string>([['executable', executable]]);
    const publish = mock(() => {});
    const { handlers, reviewLocalGameLocations } = localGameDesktop(
      core,
      (value, field) => {
        if (typeof value === 'string' && selected.get(field) === value) return value;
        throw new Error('Choose the path again');
      },
      () => selected.clear(),
      publish,
    );
    const { revision } = await core.readLocalGameSettings(original.id);
    const patch = { executable, launchArguments: ['two words'] };
    const edit = (approval?: string) => handlers.updateLocalGameSettings(original.id, patch, revision, approval);
    for (const invalid of [
      { executable: 'game.exe' },
      { saveDirectory: executable },
      { workingDirectory: executable },
      { launchArguments: '--flag' },
      { launchArguments: ['--flag\0'] },
      { name: 'Game', kind: 'visual-novel' },
      { command: 'game' },
      { shell: true },
    ])
      await expect(handlers.updateLocalGameSettings(original.id, invalid, revision)).rejects.toThrow();
    await expect(handlers.updateLocalGameSettings(original.id, { name: 'Game' }, null)).rejects.toThrow(
      'current game settings',
    );
    await expect(edit()).rejects.toThrow('game locations');
    const preview = await reviewLocalGameLocations(original.id, patch, revision);
    expect(preview.saveDirectory).toBe(join(root, 'moved', 'saves'));
    expect(preview.saveAvailable).toBeFalse();
    await expect(handlers.updateLocalGameSettings(other.id, patch, revision, preview.revision)).rejects.toThrow(
      'settings changed',
    );
    await writeFile(executable, 'changed program', { mode: 0o755 });
    await expect(edit(preview.revision)).rejects.toThrow('changed');
    const fresh = await reviewLocalGameLocations(original.id, patch, revision);
    const conflict = await core.importLocalGame({ name: 'Another copy', executable, workingDirectory: root });
    await expect(edit(fresh.revision)).rejects.toThrow('Another installation');
    await core.setLocalGameArchived(conflict.id, true);
    await expect(reviewLocalGameLocations(original.id, patch, revision)).rejects.toThrow('installation is archived');
    await expect(edit(fresh.revision)).rejects.toThrow('installation is archived');
    expect(publish).not.toHaveBeenCalled();
    expect((await core.readLocalGameSettings(original.id)).revision).toBe(revision);
    const replacement = await file('replacement');
    selected.set('executable', replacement);
    const change = { executable: replacement };
    const reviewed = await reviewLocalGameLocations(original.id, change, revision);
    const update = () => handlers.updateLocalGameSettings(original.id, change, revision, reviewed.revision);
    expect((await update()).id).toBe(original.id);
    await expect(core.importLocalGame({ name: 'Late import', executable: replacement })).rejects.toThrow(
      'Another installation',
    );
    expect(publish).toHaveBeenCalledTimes(1);
    await expect(update()).rejects.toThrow('Choose the path again');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('built-in save selections carry only a reviewed evidence revision and provider selection', async () => {
  const { providerSave } = await import('../workbench-values');
  const selection = { instanceId: 'game-id', game: 'rezics.local', directory: 'www/save' };
  expect(() => providerSave(selection)).toThrow('detected saves');
  expect(() => providerSave({ ...selection, evidenceRevision: 'bad' })).toThrow('detected saves');
  const reviewed = { ...selection, evidenceRevision: '7'.repeat(64) };
  expect(providerSave({ ...reviewed, proposed: '/other' })).toEqual(reviewed);
});
