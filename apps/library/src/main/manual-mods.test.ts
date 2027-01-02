import { createLauncher } from '@rezics/launcher-core';
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { manualModDesktop } from './manual-mods';

test('a mod collection opens only its pinned publisher and exports only the current native choice', async () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  await mkdir(temp, { recursive: true });
  const root = await mkdtemp(join(temp, 'desktop-mods-'));
  const dataDir = join(root, 'profile');
  const input = join(root, 'private-download.jar');
  const output = join(root, 'export.jar');
  const opened: string[] = [];
  const open = async (url: string) => {
    opened.push(url);
  };
  const core = createLauncher({
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    launcherVersion: '0.1.0',
    dataDir,
    openExternal: open,
  });
  const source = 'https://modrinth.com/mod/Compass';
  const item = {
    id: 'modrinth.Compass',
    algorithm: 'sha256' as const,
    digest: createHash('sha256').update('exact').digest('hex'),
    page: source,
  };
  let picked: string | null = null;
  const desktop = manualModDesktop(
    core,
    async () => picked,
    async () => output,
    open,
    async () => false,
    (english) => english,
  );
  const { handlers } = desktop;
  try {
    await mkdir(dataDir, { recursive: true });
    const { job } = await core.manualMods.begin([item]);
    const other = await core.manualMods.begin([{ ...item, page: 'https://modrinth.com.example.invalid/mod/Compass' }]);
    await expect(handlers.openManualModSource(other.job, item.id)).rejects.toThrow('source');
    await handlers.openManualModSource(job, item.id);
    expect(opened).toEqual([source]);
    await writeFile(input, 'exact');
    expect(await handlers.chooseManualModFile(job, item.id, input)).toBeNull();
    picked = input;
    const result = await handlers.chooseManualModFile(job, item.id);
    expect(result?.state).toBe('available');
    expect(JSON.stringify(result)).not.toContain(input);
    const cancelled = await handlers.chooseManualModExport(job, item.id);
    await handlers.finishManualModExport(cancelled!.revision, false);
    await expect(handlers.finishManualModExport(cancelled!.revision, true)).rejects.toThrow('destination');
    const stale = await handlers.chooseManualModExport(job, item.id);
    await desktop.abandon();
    await expect(handlers.finishManualModExport(stale!.revision, true)).rejects.toThrow('destination');
    const review = await handlers.chooseManualModExport(job, item.id);
    expect(review?.file).toBe(output);
    await handlers.finishManualModExport(review!.revision, true);
    expect(await readFile(output, 'utf8')).toBe('exact');
  } finally {
    await desktop.abandon();
    await rm(root, { recursive: true, force: true });
  }
});
