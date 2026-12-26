import { afterEach, expect, test } from 'bun:test';
import { link, mkdir, readFile, readdir, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { InstallationLocks } from '../src/installation-locks.ts';
import type { LocalInstance } from '../src/instances.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('installation-reservations-');
afterEach(directories.cleanup);

async function fixture() {
  const root = await directories.create();
  const dir = join(root, 'claims');
  const profile = join(root, 'first');
  const first = new InstallationLocks(profile, dir);
  const other = new InstallationLocks(join(root, 'second'), dir);
  async function game(id: string): Promise<LocalInstance> {
    const workingDirectory = join(root, id);
    const executable = join(workingDirectory, 'game.exe');
    await mkdir(workingDirectory, { recursive: true });
    await writeFile(executable, 'game');
    return { id, name: id, kind: 'local', executable, workingDirectory };
  }
  return { root, dir, profile, first, other, game };
}

test('two hosts reserve a whole set of files before either may play or restore', async () => {
  const { root, first, other, game } = await fixture();
  const a = await game('first-game');
  const b = await game('second-game');
  const save = join(root, 'cloud', 'save');
  const lease = await first.acquire(a, [save], 'run');
  try {
    await expect(other.acquire(b, [join(root, 'cloud')], 'saves')).rejects.toThrow('other Launcher');
    await expect(other.acquire(b, [join(save, 'slot')], 'saves')).rejects.toThrow('other Launcher');
    await other.use(b, [join(root, 'cloud2')], async () => {});
    await unlink(b.executable);
    await link(a.executable, b.executable);
    await expect(other.acquire(b, [], 'files')).rejects.toThrow('other Launcher');
  } finally {
    await lease.release();
  }
  const claims = await Promise.allSettled([first.acquire(a, [], 'run'), other.acquire(b, [], 'run')]);
  const granted = claims.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  for (const claim of granted) await claim.release();
  expect(granted.length).toBeLessThanOrEqual(1);
  await other.use(b, [save], async () => {});
});

test('same Steam depot and Proton prefix are shared, a changed manifest invalidates a launch', async () => {
  const { root, first, other, game } = await fixture();
  const steam = join(root, 'steamapps');
  const original = await game(join('steamapps', 'common', 'Orbit', 'bin'));
  const sibling = await game(join('steamapps', 'common', 'Orbit', 'tools'));
  const title: LocalInstance = { ...original, id: 'steam-42', installSource: { platform: 'steam', steamAppId: '42' } };
  const manifest = join(steam, 'appmanifest_42.acf');
  const record = '"AppState" { "appid" "42" "name" "Orbit" "installdir" "Orbit" "StateFlags" "4" }';
  await writeFile(manifest, record);
  const lease = await first.acquire(title, [], 'run');
  try {
    await expect(other.acquire({ ...sibling, id: 'editor' }, [], 'files')).rejects.toThrow('other Launcher');
    const b = await game('separate');
    await expect(other.acquire(b, [join(steam, 'compatdata', '42', 'pfx', 'drive_c')], 'saves')).rejects.toThrow(
      'other Launcher',
    );
    await writeFile(manifest, record.replace('Orbit', 'Update'));
    await expect(lease.verify()).rejects.toThrow('installation changed');
  } finally {
    await lease.release();
  }
});

test.skipIf(process.platform === 'win32')(
  'a folder alias remains blocked while another profile owes recovery',
  async () => {
    const { root, profile, first, other, game } = await fixture();
    const a = await game('original');
    const second = await game('unrelated');
    const alias = join(root, 'alias');
    await symlink(a.workingDirectory, alias);
    const marker = join(profile, 'instances', a.id, 'restore-journal.json');
    await mkdir(join(profile, 'instances', a.id), { recursive: true });
    await first.use(a, [], async () => {
      await writeFile(marker, '{}');
    });
    await expect(other.acquire(second, [join(alias, 'saves')], 'saves')).rejects.toThrow('other Launcher');
    await first.use(a, [], () => unlink(marker));
    await other.use(second, [join(alias, 'saves')], async () => {});
  },
);

test('a dead host does not release a running game until the original profile confirms closure', async () => {
  const { dir, profile, first, other, game } = await fixture();
  const a = await game('original');
  await first.acquire(a, [], 'run');
  const path = join(dir, (await readdir(dir))[0]!);
  const record = await readFile(path, 'utf8');
  expect(record).not.toContain(a.workingDirectory);
  await writeFile(path, JSON.stringify({ ...JSON.parse(record), pid: 2147483647 }));
  const reopened = new InstallationLocks(profile, dir);
  expect(reopened.interrupted()).toMatchObject({ instanceId: a.id, lifetime: 'interrupted' });
  await expect(other.acquire(a, [], 'run')).rejects.toThrow('other Launcher');
  await reopened.confirmClosed();
  await other.use(a, [], async () => {});
});
