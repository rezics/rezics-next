import { execFile } from 'node:child_process';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { posix } from 'node:path';
import { promisify } from 'node:util';
import type { ProtectedGameInput, ProtectedGamePlan } from './contract';

const bwrap = '/usr/bin/bwrap';
const runtime = '/run/player';
const missingTools = 'Protected play requires a Debian-style system with Bubblewrap, Python 3 and python3-seccomp.';
const needDisplay = 'Start REZICS Library in a local Wayland session to use protected play.';
const invalidGame = 'Choose a dedicated Linux game folder with an executable and an unlinked saves folder.';

// Runs inside Bubblewrap. Isolated Python never searches the game or user site for imports.
// All code is constant. The only game argument to this guard is the guest executable path.
const guard = `
import ctypes, errno, os, sys
sys.path.append('/usr/lib/python3/dist-packages')
import seccomp

online = sys.argv[1] == 'online'
if online:
    # Landlock ABI 6. Sharing the network would otherwise expose abstract X11 and bus sockets.
    # The syscall numbers are common to Linux x86-64 and arm64.
    syscall = ctypes.CDLL(None).syscall
    if syscall(444, None, 0, 1) < 6:  # LANDLOCK_CREATE_RULESET_VERSION
        sys.exit(1)
    rules = (ctypes.c_uint64 * 3)(0, 0, 1)  # LANDLOCK_SCOPE_ABSTRACT_UNIX_SOCKET
    fd = syscall(444, ctypes.byref(rules), ctypes.sizeof(rules), 0)
    if fd < 0 or syscall(446, fd, 0) != 0:
        sys.exit(1)
    os.close(fd)

policy = seccomp.SyscallFilter(defaction=seccomp.ALLOW)
deny = seccomp.ERRNO(errno.EPERM)
for name in ('keyctl', 'add_key', 'request_key', 'ptrace', 'process_vm_readv', 'process_vm_writev',
             'bpf', 'perf_event_open', 'io_uring_setup', 'mount', 'setns', 'unshare'):
    policy.add_rule(deny, name)
# AF_UNIX only, plus AF_INET and AF_INET6 for a network-approved run.
if online:
    policy.add_rule(deny, 'socket', seccomp.Arg(0, seccomp.GT, 10))
    for family in (0, 3, 4, 5, 6, 7, 8, 9):
        policy.add_rule(deny, 'socket', seccomp.Arg(0, seccomp.EQ, family))
else:
    policy.add_rule(deny, 'socket', seccomp.Arg(0, seccomp.NE, 1))
policy.add_rule(deny, 'socketpair', seccomp.Arg(0, seccomp.NE, 1))
policy.load()
if len(sys.argv) == 3:
    os.execv(sys.argv[2], [sys.argv[2]])
`;

async function inspect(path: string) {
  const file = await lstat(path);
  if (file.isSymbolicLink() || (await realpath(path)) !== path) return;
  return {
    kind: file.isDirectory()
      ? 'directory'
      : file.isFile()
        ? 'file'
        : file.isSocket()
          ? 'socket'
          : file.isCharacterDevice()
            ? 'device'
            : 'other',
    uid: file.uid,
    mode: file.mode,
    nlink: file.nlink,
    rdev: file.rdev,
  };
}

type LinuxHost = {
  arch: 'x64' | 'arm64';
  uid: number;
  display: string | undefined;
  runtime: string | undefined;
  inspect: typeof inspect;
  resolve: (path: string) => Promise<string>;
  mounts: () => Promise<string>;
  probe: (plan: ProtectedGamePlan) => Promise<void>;
};

async function systemPath(host: LinuxHost, path: string, kind: 'file' | 'directory' = 'directory') {
  const entry = await host.inspect(path);
  return entry?.kind === kind && entry.uid === 0 && !(entry.mode & 0o022) && entry;
}

async function program(host: LinuxHost, path: string) {
  const entry = await systemPath(host, path, 'file');
  return entry && !(entry.mode & 0o6000) && (entry.mode & 0o001) !== 0;
}

async function systemRuntime(host: LinuxHost) {
  const python = await host.resolve('/usr/bin/python3').catch(() => '');
  const version = /^\/usr\/bin\/python(3\.\d+)$/.exec(python)?.[1];
  if (!version) throw new Error(missingTools);
  const triplet = host.arch === 'x64' ? 'x86_64-linux-gnu' : 'aarch64-linux-gnu';
  const libraries = `/usr/lib/${triplet}`;
  const standard = `/usr/lib/python${version}`;
  const filter = `/usr/lib/python3/dist-packages/seccomp.cpython-${version.replace('.', '')}-${triplet}.so`;
  const loader = host.arch === 'x64' ? 'ld-linux-x86-64.so.2' : 'ld-linux-aarch64.so.1';
  const loaderDir = host.arch === 'x64' ? '/lib64' : '/usr/lib';
  for (const path of ['/usr', '/usr/bin', '/usr/lib', libraries, standard, '/usr/lib/python3', posix.dirname(filter)]) {
    if (!(await systemPath(host, path))) throw new Error(missingTools);
  }
  if (!(await program(host, bwrap)) || !(await program(host, python)) || !(await systemPath(host, filter, 'file'))) {
    throw new Error(missingTools);
  }
  const args = [python, libraries, standard, filter].flatMap((path) => ['--ro-bind', path, path]);
  args.push('--symlink', 'usr/lib', '/lib', '--symlink', `${libraries}/${loader}`, `${loaderDir}/${loader}`);
  for (const path of [
    '/etc/fonts',
    '/usr/share/fonts',
    '/usr/share/alsa',
    '/usr/share/glvnd',
    '/usr/share/vulkan/icd.d',
  ]) {
    if (await systemPath(host, path)) args.push('--ro-bind', path, path);
  }
  return { python, args };
}

async function wayland(host: LinuxHost) {
  const root = `/run/user/${host.uid}`;
  if (host.runtime !== root || !host.display || !/^wayland-[0-9]+$/.test(host.display)) throw new Error(needDisplay);
  const path = `${root}/${host.display}`;
  const directory = await host.inspect(root);
  const socket = await host.inspect(path);
  if (
    directory?.kind !== 'directory' ||
    directory.uid !== host.uid ||
    (directory.mode & 0o777) !== 0o700 ||
    socket?.kind !== 'socket' ||
    socket.uid !== host.uid
  ) {
    throw new Error(needDisplay);
  }
  return path;
}

async function resolver(host: LinuxHost) {
  const message = 'Protected networking needs a system DNS configuration. Try again with networking off.';
  const path = await host.resolve('/etc/resolv.conf').catch(() => '');
  const allowed = [
    '/etc/resolv.conf',
    '/run/systemd/resolve/stub-resolv.conf',
    '/run/systemd/resolve/resolv.conf',
    '/run/NetworkManager/resolv.conf',
    '/run/NetworkManager/no-stub-resolv.conf',
  ];
  if (!allowed.includes(path)) throw new Error(message);
  const file = await host.inspect(path);
  if (file?.kind !== 'file' || file.uid >= 1000 || file.uid === host.uid || file.mode & 0o022) throw new Error(message);
  return path;
}

async function checkGame(input: ProtectedGameInput, host: LinuxHost) {
  const { directory, executable, saves } = input;
  if (
    !posix.isAbsolute(directory) ||
    directory === '/' ||
    posix.resolve(directory) !== directory ||
    posix.dirname(executable) !== directory ||
    posix.resolve(executable) !== executable ||
    saves !== posix.join(directory, 'saves')
  ) {
    throw new Error(invalidGame);
  }
  // Bind mounts are recursive, even for a nested mount on the same device.
  const mounts = await host.mounts();
  if (!mounts.trim()) throw new Error(invalidGame);
  for (const line of mounts.split('\n')) {
    if (!line) continue;
    const mount = line
      .split(' ', 5)[4]
      ?.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(parseInt(octal, 8)));
    if (!mount || mount === directory || mount.startsWith(directory + '/')) throw new Error(invalidGame);
  }
  const game = await host.inspect(directory);
  const target = await host.inspect(executable);
  const save = await host.inspect(saves);
  if (
    game?.kind !== 'directory' ||
    save?.kind !== 'directory' ||
    target?.kind !== 'file' ||
    target.nlink !== 1 ||
    !(target.mode & 0o111) ||
    target.mode & 0o6000
  ) {
    throw new Error(invalidGame);
  }
}

async function devices(host: LinuxHost) {
  const args: string[] = [];
  const render = '/dev/dri/renderD128';
  const playback = '/dev/snd/pcmC0D0p';
  const control = '/dev/snd/controlC0';
  const matches = async (path: string, major: number) => {
    const node = await host.inspect(path);
    return node?.kind === 'device' && node.uid === 0 && ((node.rdev >>> 8) & 0xfff) === major;
  };
  if (await matches(render, 226)) args.push('--dev-bind', render, render);
  if ((await matches(playback, 116)) && (await matches(control, 116))) {
    args.push('--dev-bind', playback, playback, '--dev-bind', control, control);
  }
  return args;
}

// Internal host seam for the policy tests. Only prepareLinux selects the actual host.
export async function linuxPlan(input: ProtectedGameInput, host: LinuxHost): Promise<ProtectedGamePlan> {
  if (!host.uid) throw new Error('Run REZICS Library as an ordinary desktop user to use protected play.');
  const system = await systemRuntime(host);
  const socket = await wayland(host);
  const online = input.network === true;
  const args = [
    '--die-with-parent',
    '--new-session',
    '--unshare-user',
    '--disable-userns',
    '--unshare-pid',
    '--unshare-ipc',
    '--unshare-uts',
    '--hostname',
    'game',
    '--unshare-cgroup',
    online ? '--share-net' : '--unshare-net',
    '--cap-drop',
    'ALL',
    '--clearenv',
    '--dev',
    '/dev',
    '--proc',
    '/proc',
    // Keep the host boot arguments and inherited key descriptions out of the guest process view.
    '--ro-bind',
    '/dev/null',
    '/proc/cmdline',
    '--ro-bind',
    '/dev/null',
    '/proc/keys',
    '--remount-ro',
    '/proc',
    '--tmpfs',
    '/tmp',
    '--perms',
    '0700',
    '--tmpfs',
    '/home/player',
    '--perms',
    '0700',
    '--tmpfs',
    runtime,
    '--ro-bind',
    socket,
    `${runtime}/wayland-0`,
    ...system.args,
  ];
  if (online) {
    args.push('--ro-bind', await resolver(host), '/etc/resolv.conf');
    const certificates = '/etc/ssl/certs/ca-certificates.crt';
    if (await systemPath(host, certificates, 'file')) args.push('--ro-bind', certificates, certificates);
  }
  args.push(...(await devices(host)));
  const env = {
    HOME: '/home/player',
    LANG: 'C.UTF-8',
    XDG_RUNTIME_DIR: runtime,
    WAYLAND_DISPLAY: 'wayland-0',
    SDL_VIDEODRIVER: 'wayland',
    SDL_AUDIODRIVER: 'alsa',
  };
  for (const [name, value] of Object.entries(env)) args.push('--setenv', name, value);
  const entry = [
    '--remount-ro',
    '/',
    '--',
    system.python,
    '-I',
    '-S',
    '-B',
    '-c',
    guard,
    online ? 'online' : 'offline',
  ];
  const plan = { command: bwrap, cwd: '/', env: {} };
  // Check mandatory kernel features and the credential filter without exposing game data or starting the game.
  await host.probe({ ...plan, args: [...args, ...entry] }).catch(() => {
    throw new Error(
      online
        ? 'Protected networking needs Landlock, Bubblewrap and python3-seccomp. Try again with networking off.'
        : 'Protected play needs Bubblewrap, enabled user namespaces and python3-seccomp.',
    );
  });
  await checkGame(input, host);
  args.push('--ro-bind', input.directory, '/game', '--bind', input.saves, '/game/saves', '--chdir', '/game');
  return { ...plan, args: [...args, ...entry, '/game/' + posix.basename(input.executable)] };
}

export async function prepareLinux(input: ProtectedGameInput): Promise<ProtectedGamePlan> {
  if (process.platform !== 'linux' || (process.arch !== 'x64' && process.arch !== 'arm64')) {
    throw new Error('Protected Linux play requires a 64-bit x86 or ARM Linux desktop.');
  }
  return linuxPlan(input, {
    arch: process.arch,
    uid: process.getuid!(),
    display: process.env.WAYLAND_DISPLAY,
    runtime: process.env.XDG_RUNTIME_DIR,
    inspect: (path) => inspect(path).catch(() => undefined),
    resolve: realpath,
    mounts: () =>
      readFile('/proc/self/mountinfo', 'utf8').catch(() => {
        throw new Error('Linux could not verify game mounts. Choose a local game folder.');
      }),
    async probe({ command, args, cwd, env }) {
      await promisify(execFile)(command, args, { cwd, env, timeout: 5000, killSignal: 'SIGKILL' });
    },
  });
}
