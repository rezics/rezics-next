import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, rename, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LocalInstance } from '../src/instances.ts';
import { verifiedGameFile } from '../src/open-source-release/reuse.ts';
import { gameIndex } from '../src/open-source-release/game-files.ts';
import { packGame } from '../src/open-source-release/pack.ts';
import { verifyInstalledFiles } from '../src/open-source-release/verify-files.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('native-verify-');
afterEach(directories.cleanup);
const gameTest = test.skipIf(process.platform !== 'linux' || !['x64', 'arm64'].includes(process.arch));

async function installed() {
  const profile = await directories.create();
  const id = 'game-voyage';
  const home = join(profile, 'other-drive', 'REZICS Games', id);
  const game = join(home, 'game');
  const executable = join(game, 'play');
  const archive = join(home, verifiedGameFile);
  const assets = join(game, 'assets');
  const url = 'https://games.example.invalid/voyage.zip';
  await mkdir(assets, { recursive: true });
  await writeFile(executable, 'test game');
  for (let i = 0; i < 7; i++) await writeFile(join(assets, String(i)), 'original');
  const artifact = await packGame(game, archive, 'linux', process.arch as 'x64' | 'arm64', url, url + '.index');
  const instance: LocalInstance = {
    id,
    kind: 'local',
    name: 'Voyage',
    workingDirectory: game,
    executable,
    managedDirectory: home,
    openSource: { packageId: 'studio.voyage', releaseId: 'may', version: '1.4', artifact },
  };
  return { instance, profile, game, assets, archive, index: join(home, gameIndex) };
}

gameTest('offline verification counts same-size edits beyond the sample and leaves personal files alone', async () => {
  const { instance, profile, game, assets } = await installed();
  await mkdir(join(game, 'saves'));
  const save = join(game, 'saves', 'player');
  await writeFile(save, 'not in the package');
  await symlink(save, join(game, 'personal'));
  const first = await verifyInstalledFiles(instance, profile);
  expect(first).toMatchObject({ checked: 8, index: 'verified', recovery: 'verified', next: 'none', releaseId: 'may' });
  expect(first.artifact).not.toHaveProperty('url');
  for (let i = 0; i < 6; i++) await writeFile(join(assets, String(i)), 'modified');
  await unlink(join(assets, '6'));
  const report = await verifyInstalledFiles(instance, profile);
  expect(report).toMatchObject({ checked: 8, missing: 1, changed: 6, blocked: 0, next: 'repair-local' });
  expect(report.examples).toHaveLength(5);
  expect(report.examples[0]).toEqual({ path: 'assets/0', status: 'changed' });
  expect(await readFile(join(assets, '0'), 'utf8')).toBe('modified');
  expect(await readFile(save, 'utf8')).toBe('not in the package');
});

gameTest(
  'linked asset folders are blocked, and a bad index suppresses installed-file results independently of ZIP damage',
  async () => {
    const { instance, profile, game, assets, index, archive } = await installed();
    const saves = join(game, 'saves');
    await rename(assets, saves);
    await symlink(saves, assets);
    expect(await verifyInstalledFiles(instance, profile)).toMatchObject({
      checked: 8,
      blocked: 7,
      next: 'check-access',
    });
    await unlink(archive);
    expect(await verifyInstalledFiles(instance, profile)).toMatchObject({
      index: 'verified',
      checked: 8,
      recovery: 'missing',
    });
    await writeFile(index, 'unverified index');
    expect(await verifyInstalledFiles(instance, profile)).toMatchObject({
      index: 'changed',
      recovery: 'missing',
      checked: 0,
      examples: [],
      next: 'repair-online',
    });
  },
);

gameTest('cancelling after index validation never produces a partial all-clear', async () => {
  const { instance, profile } = await installed();
  const controller = new AbortController();
  const phases: string[] = [];
  await expect(
    verifyInstalledFiles(instance, profile, {
      signal: controller.signal,
      report({ phase, total }) {
        phases.push(phase);
        if (phase === 'files' && total === 8) controller.abort(new Error('Cancelled by player'));
      },
    }),
  ).rejects.toThrow('Cancelled by player');
  expect(phases).toEqual(['index', 'files']);
});
