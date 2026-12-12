import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, readFile, realpath, rmdir, symlink, writeFile } from 'node:fs/promises';
import { release } from 'node:os';
import { win32 } from 'node:path';
import type { ProtectedGameInput } from '../src/protected-game/contract.ts';
import { prepareWindows, windowsSandboxConfiguration } from '../src/protected-game/windows.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

function review(directory = 'D:\\Library\\星 & Moon'): ProtectedGameInput {
  return {
    directory,
    executable: `${directory}\\Adventure & More.exe`,
    saves: `${directory}\\saves`,
    network: false,
    sessionId: 'never-a-path-or-command',
  };
}

test('Windows Sandbox exposes only the reviewed game and saves with separate write permissions', () => {
  const input = review();
  const xml = windowsSandboxConfiguration(input);
  const folders = [...xml.matchAll(/<MappedFolder>([\s\S]*?)<\/MappedFolder>/g)];
  expect(folders).toHaveLength(2);
  expect(folders[0]![1]).toContain('<HostFolder>D:\\Library\\星 &amp; Moon</HostFolder>');
  expect(folders[0]![1]).toContain('<SandboxFolder>C:\\Game</SandboxFolder>');
  expect(folders[0]![1]).toContain('<ReadOnly>true</ReadOnly>');
  expect(folders[1]![1]).toContain('<HostFolder>D:\\Library\\星 &amp; Moon\\saves</HostFolder>');
  expect(folders[1]![1]).toContain('<SandboxFolder>C:\\Saves</SandboxFolder>');
  expect(folders[1]![1]).toContain('<ReadOnly>false</ReadOnly>');
  expect(xml).not.toContain('LogonCommand');
  expect(xml).not.toContain(win32.basename(input.executable));
  expect(xml).not.toContain(input.sessionId);
});

test('network approval changes only this run and preserves client and redirection restrictions', () => {
  const input = review();
  const offline = windowsSandboxConfiguration(input);
  expect(offline).toContain('<ProtectedClient>Enable</ProtectedClient>');
  for (const name of ['Networking', 'vGPU', 'AudioInput', 'VideoInput', 'PrinterRedirection', 'ClipboardRedirection']) {
    expect(offline).toContain(`<${name}>Disable</${name}>`);
  }
  const online = windowsSandboxConfiguration({ ...input, network: true });
  expect(online).toBe(offline.replace('<Networking>Disable', '<Networking>Enable'));
  expect(windowsSandboxConfiguration(input)).toBe(offline);
  expect(() => windowsSandboxConfiguration({ ...input, network: 'false' as unknown as boolean })).toThrow();
});

test('ambiguous, redirected, private and XML-controlled paths cannot become Sandbox mappings', () => {
  for (const directory of [
    'D:\\',
    'D:Game',
    '\\\\server\\share\\Game',
    '\\\\?\\D:\\Game',
    'C:\\Users',
    'C:\\Users\\Player',
    'C:\\Users\\Player\\AppData\\Local',
    'C:\\Users\\Player\\.ssh\\Game',
    'C:\\Windows\\System32',
    'D:\\Games\\%USERPROFILE%',
    'D:\\Games\\..\\Other',
    'D:\\Games\\Game. ',
    'D:\\Games\\Game:private',
    'D:\\Games\\CON.txt',
    'D:\\Games\\Game\nOther',
    'D:\\Games\\Game\u202eexe',
    'D:\\Games\\Game</HostFolder><LogonCommand>',
  ]) {
    expect(() => windowsSandboxConfiguration(review(directory))).toThrow('local portable');
  }
});

test('a changed executable, writable game root or unrelated save folder cannot widen the grant', () => {
  const input = review();
  for (const change of [
    { executable: 'D:\\Other\\Game.exe' },
    { executable: `${input.directory}\\Play.cmd` },
    { executable: `${input.directory}\\Play.exe:secret.exe` },
    { executable: `${input.directory}\\bin\\Play.exe` },
    { saves: input.directory },
    { saves: 'D:\\Other\\saves' },
    { saves: `${input.directory}\\mods` },
    { saves: `${input.directory}\\saves\\..\\saves` },
  ]) {
    expect(() => windowsSandboxConfiguration({ ...input, ...change })).toThrow();
  }
});

const supported =
  process.platform === 'win32' &&
  process.arch === 'x64' &&
  Number(release().split('.')[2]) >= 22000 &&
  existsSync('C:\\Windows\\System32\\WindowsSandbox.exe');

test.skipIf(supported)('missing Windows Sandbox refuses preparation without offering a host command', async () => {
  await expect(prepareWindows(review())).rejects.toThrow('Windows Sandbox');
});

const directories = fixtureDirectories('protected-windows-');
afterEach(directories.cleanup);

test.skipIf(!supported)('native preparation isolates and removes the configuration without starting a VM', async () => {
  const input = review(await realpath(await directories.create()));
  await mkdir(input.saves);
  await writeFile(input.executable, 'fixture');
  const plan = await prepareWindows(input);
  try {
    expect(plan.command).toBe('C:\\Windows\\System32\\WindowsSandbox.exe');
    expect(plan.cwd).toBe('C:\\Windows\\System32');
    expect(plan.env.PATH).toBe(plan.cwd);
    expect(plan.env.USERPROFILE).toBe('');
    expect(plan.env.NODE_OPTIONS).toBeUndefined();
    expect(plan.env.REZICS_TOKEN).toBeUndefined();
    expect(plan.args).toHaveLength(1);
    const config = plan.args[0]!;
    expect(win32.extname(config)).toBe('.wsb');
    expect(config.toLowerCase().startsWith(input.directory.toLowerCase() + '\\')).toBe(false);
    expect(await readFile(config, 'utf8')).toBe(windowsSandboxConfiguration(input));
  } finally {
    await plan.cleanup!();
  }
  expect(existsSync(win32.dirname(plan.args[0]!))).toBe(false);
  await plan.cleanup!();
  expect(await readFile(input.executable, 'utf8')).toBe('fixture');

  const other = await directories.create();
  await rmdir(input.saves);
  await symlink(other, input.saves, 'junction');
  await expect(prepareWindows(input)).rejects.toThrow('links');
}, 40_000);
