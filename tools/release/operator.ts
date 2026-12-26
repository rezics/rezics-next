// Production transport and operator files. Staging uses its own Docker context and profile.
import { spawn, spawnSync } from 'node:child_process';
import { lstatSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { read, repository, run } from './runtime.ts';

const checkout = resolve(import.meta.dir, '../..');

function privateDirectory(dir: string) {
  if (!isAbsolute(dir)) throw Error('Use an absolute operator path');
  const path = realpathSync(dir);
  const stat = lstatSync(path);
  if (
    path === checkout ||
    path.startsWith(checkout + sep) ||
    !stat.isDirectory() ||
    stat.uid !== process.getuid!() ||
    stat.mode & 0o077
  )
    throw Error('Use an owner-only operator directory outside the checkout');
  return path;
}

export function operatorRoot() {
  return privateDirectory(process.env.REZICS_SECRETS ?? resolve(checkout, '../.secrets'));
}

export function signingHome() {
  return privateDirectory(process.env.REZICS_SIGNING_HOME ?? join(operatorRoot(), 'application-signing'));
}

export function productionRoot() {
  return join(operatorRoot(), 'releases/production');
}

export function requirePublishedTool() {
  const revision = run(['git', 'rev-parse', 'HEAD'], checkout);
  if (run(['git', 'status', '--porcelain'], checkout))
    throw Error('Use a clean release checkout for production changes');
  const published = run(['gh', 'api', 'repos/' + repository + '/compare/' + revision + '...dev', '--jq', '.status']);
  if (!['identical', 'ahead'].includes(published)) throw Error('Use a release tool revision published on dev');
}

// Re-enter the selected operation under the shared OS lock. Keep provider credentials out of the parent environment.
export function acquireLock(root: string, production: boolean) {
  if (production && privateDirectory(root) !== root) throw Error('Use a direct production profile path');
  if (process.env.REZICS_RELEASE_LOCK === root) return true;
  const env: NodeJS.ProcessEnv = production ? {} : { ...process.env };
  if (production) {
    for (const key of [
      'HOME',
      'PATH',
      'LANG',
      'GH_CONFIG_DIR',
      'GH_TOKEN',
      'XDG_CONFIG_HOME',
      'DOCKER_CONFIG',
      'REZICS_SIGNING_HOME',
    ])
      if (process.env[key]) env[key] = process.env[key];
    env.REZICS_SECRETS = operatorRoot();
  }
  const result = spawnSync(
    'flock',
    [
      '--nonblocking',
      '--conflict-exit-code',
      '75',
      join(root, 'release.lock'),
      process.execPath,
      '--no-env-file',
      join(import.meta.dir, 'cli.ts'),
      ...process.argv.slice(2),
    ],
    { stdio: 'inherit', env: { ...env, REZICS_RELEASE_LOCK: root } },
  );
  if (result.error) throw result.error;
  if (result.status === 75) throw Error('Another release holds the environment lock');
  process.exitCode = result.status ?? 1;
  return false;
}

export async function withDocker(root: string, work: (host: string) => Promise<void>) {
  const privateRoot = operatorRoot();
  const { username, host } = read(join(privateRoot, 'secret.json')).api_server_info;
  const dir = mkdtempSync(join(root, 'ssh-'));
  const socket = join(dir, 'docker.sock');
  try {
    if (Buffer.byteLength(socket) >= 108) throw Error('Choose a shorter path for the production profile');
    const ssh = spawn(
      'ssh',
      [
        '-NT',
        '-o',
        'StrictHostKeyChecking=yes',
        '-o',
        'UpdateHostKeys=no',
        '-o',
        'BatchMode=yes',
        '-o',
        'IdentitiesOnly=yes',
        '-o',
        'ForwardAgent=no',
        '-o',
        'ControlPath=none',
        '-o',
        'ExitOnForwardFailure=yes',
        '-o',
        'ConnectTimeout=12',
        '-o',
        'ServerAliveInterval=12',
        '-o',
        'ServerAliveCountMax=4',
        '-i',
        join(privateRoot, 'server/a/operator-ed25519'),
        '-L',
        socket + ':/var/run/docker.sock',
        '--',
        username + '@' + host,
      ],
      { stdio: 'ignore' },
    );
    let failed = false;
    ssh.once('error', () => {
      failed = true;
    });
    try {
      const deadline = Date.now() + 20_000;
      while (!lstatSync(socket, { throwIfNoEntry: false })?.isSocket()) {
        if (failed || ssh.exitCode !== null || ssh.signalCode || Date.now() >= deadline)
          throw Error('Production SSH transport unavailable');
        await Bun.sleep(100);
      }
      const address = 'unix://' + socket;
      const probe = spawnSync('docker', ['--host', address, 'version', '--format', '{{.Server.Version}}'], {
        timeout: 20_000,
        stdio: 'ignore',
      });
      if (probe.status !== 0) throw Error('Production Docker connection failed');
      await work(address);
    } finally {
      if (ssh.pid && ssh.exitCode === null && !ssh.signalCode) ssh.kill();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
