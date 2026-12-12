import { expect, mock, test } from 'bun:test';
import type { Instance, LocalGameSettingsPatch } from '@rezics/launcher-contract';
import type { Picker } from '../../shared/desktop';
import { localGameDesktop } from './local-game';

test('local settings accept only the latest native choice for each field and require a revision', async () => {
  const selected = new Map<Picker, string>([
    ['executable', '/chosen/game.exe'],
    ['workingDirectory', '/work'],
  ]);
  const revision = 'c'.repeat(64);
  const instance: Instance = { id: 'game-id', kind: 'local', name: 'Orbit' };
  const publish = mock(() => {});
  const update = mock(async (_id: string, _patch: LocalGameSettingsPatch, expected: string) => {
    if (expected !== revision) throw new Error('Stale settings');
    return instance;
  });
  const { handlers } = localGameDesktop(
    {
      readLocalGameSettings: async () => {
        throw new Error('Unexpected read');
      },
      updateLocalGameSettings: update,
    },
    (value, field) => {
      if (typeof value === 'string' && selected.get(field) === value) return value;
      throw new Error('Choose the path again');
    },
    () => selected.clear(),
    publish,
  );
  const edit = (patch: unknown, expected: unknown = revision) =>
    handlers.updateLocalGameSettings(instance.id, patch, expected);
  for (const patch of [
    { executable: 'game.exe' },
    { executable: '/elsewhere/game.exe' },
    { executable: '/work' },
    { saveDirectory: '/work' },
    { workingDirectory: '/chosen/game.exe' },
    { launchArguments: '--flag' },
    { launchArguments: ['--flag\0'] },
    { name: 'Game', kind: 'visual-novel' },
    { command: 'game' },
    { shell: true },
  ])
    await expect(edit(patch)).rejects.toThrow();
  await expect(edit({ name: 'Game' }, null)).rejects.toThrow('current game settings');
  expect(update).not.toHaveBeenCalled();
  const patch = {
    executable: '/chosen/game.exe',
    workingDirectory: '/work',
    saveDirectory: null,
    launchArguments: ['two words'],
  };
  await expect(edit(patch, 'a'.repeat(64))).rejects.toThrow('Stale settings');
  expect(publish).not.toHaveBeenCalled();
  expect(await edit(patch)).toEqual(instance);
  expect(update).toHaveBeenLastCalledWith(instance.id, patch, revision);
  expect(publish).toHaveBeenCalledTimes(1);
  await expect(edit(patch)).rejects.toThrow('Choose the path again');
});

test('built-in save selections carry only a reviewed evidence revision and provider selection', async () => {
  const { providerSave } = await import('../workbench-values');
  const selection = { instanceId: 'game-id', game: 'rezics.local', directory: 'www/save' };
  expect(() => providerSave(selection)).toThrow('detected saves');
  expect(() => providerSave({ ...selection, evidenceRevision: 'bad' })).toThrow('detected saves');
  const reviewed = { ...selection, evidenceRevision: '7'.repeat(64) };
  expect(providerSave({ ...reviewed, proposed: '/other' })).toEqual(reviewed);
});
