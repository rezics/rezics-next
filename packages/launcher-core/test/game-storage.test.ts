import { afterEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { localSaveFolder } from '../src/local-cloud-save.ts';
import { Instances, type LocalInstance } from '../src/instances.ts';
import { applyStorage, storageReview } from '../src/open-source-release/storage.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const dirs = fixtureDirectories('game-storage-');
afterEach(dirs.cleanup);

const id = 'game-journey';
const contents = 'published game';
const artifact = {
  platform: 'linux',
  arch: 'x64',
  sha256: createHash('sha256').update(contents).digest('hex'),
  size: contents.length,
  url: 'https://example.org/game',
} as const;
const receipt = { packageId: 'studio.journey', releaseId: 'release-one', version: '1.0', artifact };

async function install() {
  const instances = new Instances(await dirs.create());
  const home = instances.directory(id);
  const work = join(home, 'game');
  await mkdir(join(work, 'saves'), { recursive: true });
  await writeFile(join(work, 'play'), contents);
  await writeFile(join(home, 'verified-game'), contents);
  await writeFile(join(work, 'saves', 'chapter'), 'mine');
  await writeFile(join(work, 'custom.dat'), 'personal');
  const record: LocalInstance = {
    id,
    name: 'Journey',
    kind: 'local',
    workingDirectory: work,
    executable: join(work, 'play'),
    openSource: receipt,
  };
  await instances.write(record);
  return { instances, home, work, record };
}

test('a move resumes cleanup after switching the record, leaving personal files on both volumes', async () => {
  const { instances, home, work, record } = await install();
  const review = await storageReview(record, home, 'move', await dirs.create());
  expect(review.allocatedBytes).toBeGreaterThan(0);
  await expect(
    applyStorage(record, home, review, async (next) => {
      await instances.write(next);
      if (next.cleanupDirectory) throw new Error('interrupted');
    }),
  ).rejects.toThrow('interrupted');
  const switched = await instances.storageRecord(id);
  expect(await readFile(switched.executable, 'utf8')).toBe(contents);
  const retry = await storageReview(switched, home, 'cleanup');
  await applyStorage(switched, home, retry, (next) => instances.write(next));
  await expect(readFile(record.executable)).rejects.toThrow();
  for (const folder of [work, switched.workingDirectory]) {
    expect(await readFile(join(folder, 'saves', 'chapter'), 'utf8')).toBe('mine');
    expect(await readFile(join(folder, 'custom.dat'), 'utf8')).toBe('personal');
  }
});

test('moving an empty declared save folder keeps its scope and expires the old folder review', async () => {
  const { instances, home, work, record } = await install();
  const saves = { directory: 'saves/linux', format: 'story-1', portable: true };
  record.openSource = { ...receipt, artifact: { ...artifact, saves } };
  await mkdir(join(work, saves.directory));
  await instances.write(record);
  const folder = (game: LocalInstance) =>
    localSaveFolder({ game, dataDir: dirname(dirname(home)), activeGames: async () => [] });
  const before = await folder(record);
  expect(before?.path).toBe(join(work, saves.directory));
  const review = await storageReview(record, home, 'move', await dirs.create());
  await applyStorage(record, home, review, (next) => instances.write(next));
  const moved = await instances.storageRecord(id);
  const after = await folder(moved);
  expect(after?.path).toBe(join(review.destination!, 'game', saves.directory));
  expect(after?.source).toBe(before?.source);
  expect(after?.revision).not.toBe(before?.revision);
  expect(await instances.saveRoots(moved)).toEqual([{ id: 'selected', path: after?.path }]);
});

test('uninstall rechecks file identities and keeps modified files through an exact reinstall', async () => {
  const { instances, home, work, record } = await install();
  const stale = await storageReview(record, home, 'uninstall');
  await writeFile(record.executable, 'my program');
  await expect(applyStorage(record, home, stale, (next) => instances.write(next))).rejects.toThrow('changed');
  const fresh = await storageReview(record, home, 'uninstall');
  expect(fresh.allocatedBytes).toBeLessThan(stale.allocatedBytes);
  await applyStorage(record, home, fresh, (next) => instances.write(next));
  expect(await instances.gameInstallState(id)).toEqual({ local: 'uninstalled', restoreDirectory: home });
  expect(await instances.list()).toEqual([]);
  await expect(
    instances.installOpenSourceGame(id, record.name, undefined, receipt, async (file, publish) => {
      await writeFile(file, contents);
      const recovery = join(home, 'download');
      await writeFile(recovery, contents);
      return publish(recovery);
    }),
  ).rejects.toThrow('different file');
  expect(await readFile(record.executable, 'utf8')).toBe('my program');
  expect(await readFile(join(work, 'saves', 'chapter'), 'utf8')).toBe('mine');
});

test('unlink is reversible without deleting an external registration target', async () => {
  const { instances, home, record } = await install();
  delete record.openSource;
  await instances.write(record);
  const review = await storageReview(record, home, 'unlink');
  expect(review.allocatedBytes).toBe(0);
  await applyStorage(record, home, review, (next) => instances.write(next));
  expect((await instances.listArchivedInstances())[0]?.removed).toBe('unlinked');
  await instances.setLocalGameArchived(id, false, async () => {});
  expect(await readFile(record.executable, 'utf8')).toBe(contents);
});
