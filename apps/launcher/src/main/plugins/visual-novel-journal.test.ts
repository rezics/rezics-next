import { createLauncher } from '@rezics/launcher-core';
import { afterEach, expect, mock, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PickOpenPath, PickSavePath } from '../rpc-types';
import { visualNovelJournalDesktop } from './visual-novel-journal';

const scratch = fileURLToPath(new URL('../../../../../.temp/', import.meta.url));
const roots: string[] = [];
const draft = { status: 'reading' as const, rating: 7, routes: [], notes: 'Hidden note' };

async function setup() {
  await mkdir(scratch, { recursive: true });
  const root = await realpath(await mkdtemp(join(scratch, 'journal-rpc-')));
  roots.push(root);
  const core = createLauncher({
    dataDir: join(root, 'profile'),
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    launcherVersion: '0.1.0',
    openExternal: async () => {
      throw new Error('Unexpected browser.');
    },
  });
  const executable = join(root, 'Story.exe');
  await writeFile(executable, 'fixture', { mode: 0o700 });
  const { id } = await core.importInstance({ kind: 'visual-novel', name: 'Frost', executable });
  const pick = mock<PickOpenPath>(async () => null);
  const save = mock<PickSavePath>(async () => null);
  return { id, pick, save, api: visualNovelJournalDesktop(core, pick, save), file: join(root, 'portable.json') };
}

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

test('journal RPC rejects injected paths, malformed revision checks and non-boolean privacy flags before opening a dialog', async () => {
  const { id, pick, save, api, file } = await setup();
  const revision = '1'.repeat(64);
  for (const request of [
    () => api.listVisualNovelJournals(file),
    () => api.readVisualNovelJournal('../elsewhere'),
    () => api.readVisualNovelJournal(id, 'true'),
    () => api.updateVisualNovelJournal(id, draft),
    () => api.updateVisualNovelJournal(id, draft, ''),
    () => api.updateVisualNovelJournal(id, { ...draft, path: file }, null),
    () => api.importVisualNovelJournal(file),
    () => api.exportVisualNovelJournal(id, null, true),
    () => api.exportVisualNovelJournal(id, revision, 'false'),
    () => api.exportVisualNovelJournal(id, revision, true, file),
  ])
    await expect(request()).rejects.toThrow();
  expect(pick).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(await api.listVisualNovelJournals()).toEqual([]);
});

test('native picker cancellation preserves the saved journal and importing the selected JSON only previews it', async () => {
  const { id, pick, save, api, file } = await setup();
  const first = await api.readVisualNovelJournal(id);
  const saved = await api.updateVisualNovelJournal(id, draft, first.revision);
  expect(await api.exportVisualNovelJournal(id, saved.revision, false)).toBe(false);
  expect(await api.importVisualNovelJournal()).toBeNull();
  save.mockResolvedValueOnce(file);
  expect(await api.exportVisualNovelJournal(id, saved.revision, false)).toBe(true);
  expect(await readFile(file, 'utf8')).not.toContain(draft.notes);
  expect(save.mock.calls.at(-1)?.[0].title).toContain('without notes');
  const current = await api.updateVisualNovelJournal(id, { ...draft, status: 'completed' }, saved.revision);
  pick.mockResolvedValueOnce(file);
  expect(await api.importVisualNovelJournal()).toEqual({ title: 'Frost', draft: { ...draft, notes: null } });
  expect(pick.mock.calls.at(-1)?.[0].properties).toEqual(['openFile']);
  expect(await api.readVisualNovelJournal(id)).toEqual(current);
  expect(await api.listVisualNovelJournals()).toEqual([
    {
      instanceId: id,
      status: 'completed',
      rating: 7,
      completedRoutes: 0,
      totalRoutes: 0,
      updatedAt: current.updatedAt!,
    },
  ]);
});
