import { afterEach, expect, test } from 'bun:test';
import { execFile } from 'node:child_process';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ProtectedGameInput, ProtectedGamePlan } from '../src/protected-game/contract.ts';
import { linuxPlan, prepareLinux } from '../src/protected-game/linux.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

type Host = Parameters<typeof linuxPlan>[1];
type File = NonNullable<Awaited<ReturnType<Host['inspect']>>>;
const directory = '/home/player/Games/Space Game';
const input: ProtectedGameInput = {
  directory,
  executable: directory + '/--play game',
  saves: directory + '/saves',
  network: false,
  sessionId: 'private-host-session',
};

function desktop() {
  const probes: ProtectedGamePlan[] = [];
  const files = new Map<string, File>();
  const add = (path: string, kind: File['kind'], uid = 0, mode = 0o755, rdev = 0) =>
    files.set(path, { kind, uid, mode, rdev, nlink: 1 });
  const python = '/usr/bin/python3.13';
  const runtime = '/run/user/1000';
  for (const path of [
    '/usr',
    '/usr/bin',
    '/usr/lib',
    '/usr/lib/x86_64-linux-gnu',
    '/usr/lib/python3.13',
    '/usr/lib/python3',
    '/usr/lib/python3/dist-packages',
  ]) {
    add(path, 'directory');
  }
  add('/usr/bin/bwrap', 'file');
  add(python, 'file');
  add('/usr/lib/python3/dist-packages/seccomp.cpython-313-x86_64-linux-gnu.so', 'file');
  add('/run/systemd/resolve/stub-resolv.conf', 'file', 992, 0o644);
  add(runtime, 'directory', 1000, 0o700);
  add(runtime + '/wayland-2', 'socket', 1000);
  add(runtime + '/bus', 'socket', 1000);
  add(runtime + '/pulse/native', 'socket', 1000);
  add('/dev/dri/renderD128', 'device', 0, 0o660, 226 * 256 + 128);
  add('/dev/dri/card0', 'device', 0, 0o660, 226 * 256);
  add('/dev/snd/pcmC0D0p', 'device', 0, 0o660, 116 * 256 + 16);
  add('/dev/snd/pcmC0D0c', 'device', 0, 0o660, 116 * 256 + 24);
  add('/dev/snd/controlC0', 'device', 0, 0o660, 116 * 256);
  add(directory, 'directory', 1000);
  add(input.executable, 'file', 1000);
  add(input.saves, 'directory', 1000, 0o700);
  const host: Host = {
    arch: 'x64',
    uid: 1000,
    runtime,
    display: 'wayland-2',
    inspect: async (path) => files.get(path),
    resolve: async (path) => (path === '/usr/bin/python3' ? python : '/run/systemd/resolve/stub-resolv.conf'),
    mounts: async () => '22 1 8:1 / / rw - ext4 /dev/root rw\n',
    async probe(plan) {
      probes.push(plan);
    },
  };
  return { host, probes, files, add };
}

function options(args: string[], name: string, length = 2) {
  return args
    .slice(0, args.indexOf('--'))
    .flatMap((arg, index) => (arg === name ? [args.slice(index + 1, index + 1 + length)] : []));
}

test('offline play exposes the reviewed folder and one persistent save mount, with a fresh home and process tree', async () => {
  const { host, probes } = desktop();
  const { command, args, cwd, env } = await linuxPlan(input, host);
  expect({ command, cwd, env }).toEqual({ command: '/usr/bin/bwrap', cwd: '/', env: {} });
  expect(probes).toHaveLength(1);
  expect(probes[0]!.args).not.toContain(directory);
  expect(probes[0]!.args).not.toContain(input.saves);
  expect(probes[0]!.args.at(-1)).toBe('offline');
  expect(args.slice(-2)).toEqual(['offline', '/game/--play game']);
  expect(args).not.toContain(input.sessionId);
  expect(args).not.toContain(input.executable);
  for (const flag of [
    '--clearenv',
    '--unshare-user',
    '--disable-userns',
    '--unshare-pid',
    '--unshare-ipc',
    '--unshare-uts',
    '--unshare-cgroup',
    '--unshare-net',
    '--die-with-parent',
    '--new-session',
  ]) {
    expect(args).toContain(flag);
  }
  expect(args).not.toContain('--share-net');
  expect(options(args, '--cap-drop', 1)).toEqual([['ALL']]);
  expect(options(args, '--chdir', 1)).toEqual([['/game']]);
  expect(options(args, '--tmpfs', 1)).toContainEqual(['/home/player']);
  expect(options(args, '--bind')).toEqual([[input.saves, '/game/saves']]);
  expect(options(args, '--ro-bind')).toContainEqual([directory, '/game']);
  const readonly = options(args, '--ro-bind').map(([path]) => path);
  expect(readonly).toContain('/run/user/1000/wayland-2');
  for (const privatePath of [
    '/',
    '/usr',
    '/usr/bin',
    '/usr/lib',
    '/home',
    '/home/player',
    '/etc',
    '/run/user/1000',
    '/run/user/1000/bus',
    '/run/user/1000/pulse/native',
    '/tmp/.X11-unix',
    '/run/systemd/resolve/stub-resolv.conf',
  ]) {
    expect(readonly).not.toContain(privatePath);
  }
  expect(Object.fromEntries(options(args, '--setenv'))).toEqual({
    HOME: '/home/player',
    LANG: 'C.UTF-8',
    XDG_RUNTIME_DIR: '/run/player',
    WAYLAND_DISPLAY: 'wayland-0',
    SDL_VIDEODRIVER: 'wayland',
    SDL_AUDIODRIVER: 'alsa',
  });
  expect(options(args, '--dev-bind').map(([path]) => path)).toEqual([
    '/dev/dri/renderD128',
    '/dev/snd/pcmC0D0p',
    '/dev/snd/controlC0',
  ]);
});

test('only an approved network run shares host networking and the system resolver, including in preflight', async () => {
  const { host, probes } = desktop();
  const online = await linuxPlan({ ...input, network: true }, host);
  for (const { args } of [online, probes[0]!]) {
    expect(args).toContain('--share-net');
    expect(args).not.toContain('--unshare-net');
    expect(options(args, '--ro-bind')).toContainEqual(['/run/systemd/resolve/stub-resolv.conf', '/etc/resolv.conf']);
    expect(args).toContain('online');
  }
  expect((await linuxPlan(input, host)).args).toContain('--unshare-net');
  const resolve = host.resolve;
  host.resolve = async (path) => (path === '/etc/resolv.conf' ? '/home/player/secret' : resolve(path));
  await expect(linuxPlan({ ...input, network: true }, host)).rejects.toThrow('system DNS');
  expect(probes).toHaveLength(2);
});

test('refuses unsafe or missing host programs and never follows an arbitrary display path or falls back to X11', async () => {
  for (const change of [
    ({ files }) => files.delete('/usr/bin/bwrap'),
    ({ add }) => add('/usr/bin/bwrap', 'file', 1000),
    ({ add }) => add('/usr/bin/bwrap', 'file', 0, 0o4755),
    ({ add }) => add('/usr/bin', 'directory', 0, 0o777),
    ({ add }) => add('/usr/bin/python3.13', 'file', 0, 0o775),
    ({ host }) => (host.uid = 0),
    ({ host }) => (host.display = undefined),
    ({ host }) => (host.display = '/run/user/1000/bus'),
    ({ host }) => (host.runtime = '/tmp/session'),
    ({ add }) => add('/run/user/1000', 'directory', 1000, 0o755),
    ({ add }) => add('/run/user/1000/wayland-2', 'file', 1000),
    ({ add }) => add('/run/user/1000/wayland-2', 'socket', 1001),
  ] satisfies Array<(fixture: ReturnType<typeof desktop>) => unknown>) {
    const fixture = desktop();
    change(fixture);
    await expect(linuxPlan(input, fixture.host)).rejects.toThrow();
    expect(fixture.probes).toHaveLength(0);
  }
});

test('missing or invalid optional devices leave the game without that device, never with a broader grant', async () => {
  const { host, files, add } = desktop();
  files.delete('/dev/snd/pcmC0D0p');
  add('/dev/dri/renderD128', 'file');
  expect(options((await linuxPlan(input, host)).args, '--dev-bind')).toEqual([]);
});

test('a rejected namespace or credential filter exposes no host diagnostic and returns no runnable plan', async () => {
  const { host } = desktop();
  host.probe = async () => {
    throw new Error('denied at /home/player/secret');
  };
  await expect(linuxPlan(input, host)).rejects.toThrow(/^(?!.*secret).*namespaces/);
  await expect(linuxPlan({ ...input, network: true }, host)).rejects.toThrow(/^(?!.*secret).*Landlock/);
});

test('the last mount check rejects redirects, special files and same-device submounts under a game with spaces', async () => {
  const { host, files, add } = desktop();
  await expect(linuxPlan({ ...input, saves: '/other/saves' }, host)).rejects.toThrow('dedicated');
  await expect(linuxPlan({ ...input, executable: directory + '/bin/game' }, host)).rejects.toThrow('dedicated');
  host.mounts = async () => '45 22 8:1 /private /home/player/Games/Space\\040Game/saves rw - ext4 /dev/root rw\n';
  await expect(linuxPlan(input, host)).rejects.toThrow('dedicated');
  host.mounts = desktop().host.mounts;
  add(input.executable, 'socket', 1000);
  await expect(linuxPlan(input, host)).rejects.toThrow('dedicated');
  add(input.executable, 'file', 1000);
  files.get(input.executable)!.nlink = 2;
  await expect(linuxPlan(input, host)).rejects.toThrow('dedicated');
  files.get(input.executable)!.nlink = 1;
  host.probe = async () => {
    files.delete(input.saves);
  };
  await expect(linuxPlan(input, host)).rejects.toThrow('dedicated');
});

const directories = fixtureDirectories('protected-linux-');
afterEach(directories.cleanup);

test.skipIf(process.platform !== 'linux' || process.env.REZICS_TEST_BWRAP !== '1')(
  'a native offline fixture writes a save while the game files, host profile and network remain closed',
  async () => {
    const root = await realpath(await directories.create());
    const game = join(root, 'game');
    const saves = join(game, 'saves');
    const executable = join(game, 'fixture');
    const hidden = join(root, 'profile');
    await mkdir(saves, { recursive: true });
    await writeFile(hidden, 'private fixture');
    const python = await realpath('/usr/bin/python3');
    await writeFile(
      executable,
      `#!${python} -I
import os, socket, sys
assert os.getcwd() == '/game'
assert sys.argv == ['/game/fixture']
assert os.environ['HOME'] == '/home/player'
assert 'DISPLAY' not in os.environ
assert 'DBUS_SESSION_BUS_ADDRESS' not in os.environ
assert not os.path.exists(${JSON.stringify(hidden)})
try:
    socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sys.exit(1)
except PermissionError:
    pass
try:
    open('/game/unreviewed', 'x')
    sys.exit(1)
except OSError as error:
    assert error.errno == 30
with open('saves/slot', 'w') as slot:
    slot.write('saved')
`,
      { mode: 0o700 },
    );
    const plan = await prepareLinux({ ...input, directory: game, executable, saves });
    await promisify(execFile)(plan.command, plan.args, { cwd: plan.cwd, env: plan.env, timeout: 5000 });
    expect(await readFile(join(saves, 'slot'), 'utf8')).toBe('saved');
    expect(await readFile(hidden, 'utf8')).toBe('private fixture');
  },
);
