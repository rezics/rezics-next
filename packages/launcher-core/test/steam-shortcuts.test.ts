import { afterEach, expect, test } from 'bun:test';
import { link, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { crc32 } from 'node:zlib';
import { createLauncher } from '../src/index.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('steam-shortcuts-');
afterEach(directories.cleanup);
const prior = Buffer.from(
  '\x00shortcuts\x00\x002\x00\x01AppName\x00Port\x00\x01LaunchOptions\x00other-private-argument\x00' +
    '\x00Extra\x00\x02Value\x00\x01\x02\x03\x04\x08\x08\x08\x08',
);

async function fixture(profile = 'Launcher profile') {
  const root = await directories.create();
  const dataDir = join(root, profile);
  const configDirectory = join(root, 'Steam', 'userdata', '123', 'config');
  const hostExecutable = join(root, 'REZICS Launcher', 'rezics-launcher-host.exe');
  await mkdir(configDirectory, { recursive: true });
  await mkdir(dirname(hostExecutable));
  await writeFile(hostExecutable, 'fixture');
  const launcher = createLauncher({
    dataDir,
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    launcherVersion: '0.1.0',
    openExternal: async () => {},
  });
  const executable = join(root, 'Game.exe');
  await writeFile(executable, 'fixture', { mode: 0o700 });
  const instance = await launcher.importInstance({ name: '森 & Sea', kind: 'local', executable });
  const request = { instanceId: instance.id, configDirectory, hostExecutable };
  const file = join(configDirectory, 'shortcuts.vdf');
  return { request, launcher, shortcuts: launcher.steamShortcuts, dataDir, file };
}

const consent = { confirmWrite: true, steamStopped: true };

test('appends a reviewed host command without disclosing or rewriting other Steam entries', async () => {
  const { request, shortcuts, file, dataDir } = await fixture();
  await writeFile(file, prior);
  const preview = await shortcuts.preview(request);
  expect(JSON.stringify(preview)).not.toContain('other-private-argument');
  expect(await readdir(request.configDirectory)).toEqual(['shortcuts.vdf']);
  expect(await readFile(file)).toEqual(prior);
  const { backup } = await shortcuts.apply(request, { ...consent, revision: preview.revision });
  expect(await readFile(backup!)).toEqual(prior);
  const bytes = await readFile(file);
  expect(bytes.subarray(0, prior.length - 2)).toEqual(prior.subarray(0, -2));
  const added = bytes.subarray(prior.length - 2);
  const start = Buffer.from('\x000\x00\x02appid\x00');
  expect(added.subarray(0, start.length)).toEqual(start);
  const exe = `"${request.hostExecutable}"`;
  const appId = (crc32(Buffer.from(exe + '森 & Sea')) | 0x8000_0000) >>> 0;
  expect(added.readUInt32LE(start.length)).toBe(appId);
  expect(preview.gameId).toBe(String((BigInt(appId) << 32n) | 0x0200_0000n));
  expect(added.includes(`\x01exe\x00${exe}\x00`)).toBe(true);
  expect(added.includes(`\x01LaunchOptions\x00--data-dir "${dataDir}" steam-play ${request.instanceId}\x00`)).toBe(
    true,
  );
  expect(added.subarray(-4)).toEqual(Buffer.from([8, 8, 8, 8]));
  await expect(shortcuts.preview({ ...request, title: 'Another title' })).rejects.toThrow('already has');
});

test('a new Steam file needs both confirmations and a current installation and destination review', async () => {
  const { request, shortcuts, launcher, file } = await fixture();
  const { revision } = await shortcuts.preview(request);
  await expect(shortcuts.apply(request, { ...consent, revision, steamStopped: false })).rejects.toThrow();
  await expect(shortcuts.apply(request, { ...consent, revision, confirmWrite: false })).rejects.toThrow();
  const settings = await launcher.readLocalGameSettings(request.instanceId);
  await launcher.updateLocalGameSettings(request.instanceId, { name: 'New title' }, settings.revision);
  await expect(shortcuts.apply(request, { ...consent, revision })).rejects.toThrow('changed');
  expect(await readdir(request.configDirectory)).toEqual([]);
  const approval = { ...consent, revision: (await shortcuts.preview(request)).revision };
  await writeFile(file, prior);
  await expect(shortcuts.apply(request, approval)).rejects.toThrow('changed');
  expect(await readFile(file)).toEqual(prior);
  await rm(file);
  expect((await shortcuts.apply(request, approval)).backup).toBeNull();
  const unprepared = await launcher.createMinecraft({ name: 'New title', loader: 'vanilla' });
  await expect(shortcuts.preview({ ...request, instanceId: unprepared.id })).rejects.toThrow('Install');
  const other = await launcher.importInstance({
    name: 'New title',
    kind: 'visual-novel',
    executable: settings.executable,
  });
  const second = { ...request, instanceId: other.id };
  await expect(shortcuts.preview(second)).rejects.toThrow('app ID');
  expect((await shortcuts.preview({ ...second, title: 'Second' })).title).toBe('Second');
});

test('refuses malformed or linked Steam files and mismatched backups without replacing them', async () => {
  const { request, shortcuts, file } = await fixture();
  await writeFile(file, prior.subarray(0, -1));
  await expect(shortcuts.preview(request)).rejects.toThrow('damaged');
  await writeFile(file, prior);
  const preview = await shortcuts.preview(request);
  await link(file, preview.backup!);
  await expect(shortcuts.apply(request, { ...consent, revision: preview.revision })).rejects.toThrow('links');
  await rm(preview.backup!);
  await writeFile(preview.backup!, 'different');
  await expect(shortcuts.apply(request, { ...consent, revision: preview.revision })).rejects.toThrow('backup');
  expect(await readFile(preview.backup!, 'utf8')).toBe('different');
  expect(await readFile(file)).toEqual(prior);
});

test('rejects Steam command substitution in a real profile path', async () => {
  const { request, shortcuts } = await fixture('profile %command%');
  await expect(shortcuts.preview(request)).rejects.toThrow('represented safely');
});

test('Steam accounts disclose only the local display name and distinguish a friend from the player', async () => {
  const { request, shortcuts } = await fixture();
  const first = request.configDirectory;
  const userdata = dirname(dirname(first));
  const second = join(userdata, '456', 'config');
  await mkdir(second, { recursive: true });
  await mkdir(join(userdata, '789'));
  await writeFile(
    join(first, 'localconfig.vdf'),
    `"UserLocalConfigStore" {
    "friends" {
      "456" { "PersonaName" "Private friend" }
      "PersonaName" "嵐"
    }
    "Software" { "LaunchOptions" "private" }
  }`,
  );
  await writeFile(
    join(second, 'localconfig.vdf'),
    '"UserLocalConfigStore" { "friends" { "456" { "PersonaName" "Wrong user" } } }',
  );
  expect(await shortcuts.accounts(userdata)).toEqual([
    { id: '123', name: '嵐', configDirectory: first },
    { id: '456', configDirectory: second },
  ]);
  await rm(join(second, 'localconfig.vdf'));
  await link(join(first, 'localconfig.vdf'), join(second, 'localconfig.vdf'));
  expect(await shortcuts.accounts(second)).toEqual([{ id: '456', configDirectory: second }]);
});
