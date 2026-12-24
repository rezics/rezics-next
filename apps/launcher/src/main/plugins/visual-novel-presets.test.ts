import { expect, test } from 'bun:test';
import { visualNovelPresetsDesktop } from './visual-novel-presets';

test('bind each changed path to the correct picker, reject shell options, and consume successful choices', async () => {
  const revision = 'a'.repeat(64);
  const state = {
    revision,
    direct: { executable: 'original', workingDirectory: 'game' },
    presets: [],
    active: null,
    damaged: false,
  };
  const calls: unknown[] = [];
  const selected = new Map([
    ['executable', 'patch'],
    ['workingDirectory', 'game'],
  ]);
  const api = visualNovelPresetsDesktop(
    {
      async readVisualNovelPresets() {
        return state;
      },
      async editVisualNovelPresets(id, change) {
        calls.push([id, change]);
        return state;
      },
    },
    (value, key) => {
      if (typeof value !== 'string' || value !== selected.get(key)) throw new Error('Use the picker');
      return value;
    },
    () => selected.clear(),
  );
  const save = { action: 'save', label: 'Patched', executable: 'patch', workingDirectory: 'game', args: ['one value'] };
  for (const invalid of [
    { ...save, executable: 'game' },
    { ...save, workingDirectory: 'patch' },
    { ...save, language: 'English\nother' },
    { ...save, patch: 'a'.repeat(61) },
    { ...save, shell: true },
    { ...save, args: 'command' },
    { ...save, env: {} },
    { action: 'select', id: null, executable: 'patch' },
  ]) {
    await expect(api.editVisualNovelPresets('story', invalid, revision)).rejects.toThrow();
  }
  expect(calls).toEqual([]);
  await api.editVisualNovelPresets('story', save, revision);
  expect(calls).toEqual([['story', save]]);
  await expect(api.editVisualNovelPresets('story', save, revision)).rejects.toThrow('picker');
});
