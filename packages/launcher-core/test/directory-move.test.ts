import { afterEach, expect, test } from 'bun:test';
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { moveDirectoryIfVacant, renameWindowsDirectory } from '../src/directory-move.ts';

const temporary = join(import.meta.dir, '../.temp');
const directories: string[] = [];
const denied = () => Object.assign(new Error('Briefly locked'), { code: 'EPERM' });

async function fixture() {
  await mkdir(temporary, { recursive: true });
  const root = await mkdtemp(join(temporary, 'directory-move-'));
  directories.push(root);
  const source = join(root, 'staging');
  await mkdir(source);
  return { root, source, destination: join(root, 'published') };
}

afterEach(async () => {
  for (const path of directories.splice(0)) await rm(path, { recursive: true, force: true });
});

test('a short Windows lock retries the same directory rename and preserves its identity', async () => {
  const { source, destination } = await fixture();
  await writeFile(join(source, 'save'), 'contents');
  const { ino } = await lstat(source, { bigint: true });
  let attempts = 0;
  await renameWindowsDirectory(source, destination, async (from, to) => {
    if (++attempts === 1) throw denied();
    return rename(from, to);
  });
  expect(attempts).toBeGreaterThan(1);
  expect((await lstat(destination, { bigint: true })).ino).toBe(ino);
  expect(await readFile(join(destination, 'save'), 'utf8')).toBe('contents');
  await expect(lstat(source)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('persistent Windows denial is bounded and unrelated failures propagate immediately', async () => {
  const { source, destination } = await fixture();
  for (const [error, expected] of [
    [denied(), 4],
    [Object.assign(new Error('Different drive'), { code: 'EXDEV' }), 1],
  ] as const) {
    let attempts = 0;
    const moving = renameWindowsDirectory(source, destination, async () => {
      attempts++;
      throw error;
    });
    await expect(moving).rejects.toBe(error);
    expect(attempts).toBe(expected);
  }
  expect(await readdir(source)).toEqual([]);
  await expect(lstat(destination)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('a late directory, regular file or junction blocks every further Windows attempt', async () => {
  for (const kind of ['directory', 'file', 'junction']) {
    const { root, source, destination } = await fixture();
    let attempts = 0;
    const moving = renameWindowsDirectory(source, destination, async () => {
      attempts++;
      if (kind === 'directory') await mkdir(destination);
      if (kind === 'file') await writeFile(destination, 'unrelated');
      if (kind === 'junction') await symlink(join(root, 'missing'), destination, 'junction');
      throw denied();
    });
    await expect(moving).rejects.toMatchObject({ code: 'EEXIST' });
    expect(attempts).toBe(1);
    expect(await readdir(source)).toEqual([]);
    if (kind === 'directory') expect(await readdir(destination)).toEqual([]);
    if (kind === 'file') expect(await readFile(destination, 'utf8')).toBe('unrelated');
    if (kind === 'junction') expect((await lstat(destination)).isSymbolicLink()).toBe(true);
  }
});

test('Windows retries stop when a source has been replaced by another directory or a junction', async () => {
  for (const kind of ['directory', 'junction']) {
    const { root, source, destination } = await fixture();
    const original = join(root, 'original');
    let attempts = 0;
    const error = denied();
    const moving = renameWindowsDirectory(source, destination, async () => {
      attempts++;
      await rename(source, original);
      if (kind === 'directory') await mkdir(source);
      else await symlink(original, source, 'junction');
      throw error;
    });
    await expect(moving).rejects.toBe(error);
    expect(attempts).toBe(1);
    if (kind === 'junction')
      await expect(renameWindowsDirectory(source, destination)).rejects.toMatchObject({ code: 'ENOTDIR' });
    await expect(lstat(destination)).rejects.toMatchObject({ code: 'ENOENT' });
  }
});

test.skipIf(process.platform !== 'win32')(
  'Windows publication preserves an existing regular file on its first attempt',
  async () => {
    const { source, destination } = await fixture();
    await writeFile(destination, 'keep');
    await expect(moveDirectoryIfVacant(source, destination)).rejects.toMatchObject({ code: 'EEXIST' });
    expect(await readFile(destination, 'utf8')).toBe('keep');
    expect(await readdir(source)).toEqual([]);
  },
);
