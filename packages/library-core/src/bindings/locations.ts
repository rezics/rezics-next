import type { BindingLocation, BindingView, LibraryTarget } from '@rezics/library-contract';
import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  realpathSync,
  type BigIntStats,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';

export type FileLocation = Extract<BindingLocation, { path: string }>;
export type Checkout = { branch?: string; commit?: string };
export type Observation = Checkout & {
  identity: string;
  source: 'file' | 'folder' | 'git' | 'worktree' | 'instance';
  linked?: { root: string; admin: string };
};

export class Unusable extends Error {
  constructor(readonly status: Exclude<BindingView['status'], 'ready'>) {
    super('Library location is ' + status + '.');
  }
}

export function locationStatus(error: unknown): Unusable['status'] {
  if (error instanceof Unusable) return error.status;
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === 'ENOENT' || code === 'ENOTDIR' ? 'missing' : 'unavailable';
}

const windows = process.platform === 'win32';
const unsafe = /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u;
const privateName =
  /^(?:\.git|\.ssh|\.aws|\.gnupg|\.vault|\.netrc|\.npmrc|\.env(?:\..*)?|id_(?:rsa|ed25519|ecdsa)(?:\..*)?)$|(?:credential|password|secret|privatekey|keychain)|(?:^|[._-])(?:token|wallet)(?:[._-]|$)|\.(?:key|pem|p12|pfx)$/i;
const reserved = /[\\/:*?"<>|]|[. ]$|^(?:nul|prn|con|aux|com\d|lpt\d)(?:\.|$)/i;

function singleName(name: string) {
  return (
    !!name &&
    name !== '.' &&
    name !== '..' &&
    name.length <= 255 &&
    !unsafe.test(name) &&
    !/[\\/]/.test(name) &&
    (!windows || !reserved.test(name))
  );
}

export function safeSegment(name: string) {
  return singleName(name) && !privateName.test(name);
}

export function pathKey(path: string) {
  return windows ? path.toLowerCase() : path;
}

export function localPath(path: string, dataDir: string) {
  if (
    typeof path !== 'string' ||
    path.length > 4096 ||
    !isAbsolute(path) ||
    /^[\\/]{2}/.test(path) ||
    (windows && !/^[a-z]:[\\/]/i.test(path)) ||
    path.split(/[\\/]/).some((s) => s === '..' || s === '.')
  ) {
    throw new Unusable('incompatible');
  }
  const absolute = resolve(path);
  const parts = absolute.slice(parse(absolute).root.length).split(sep);
  const insideStore = relative(dataDir, absolute);
  if (
    parts.length > 96 ||
    !parts.every(safeSegment) ||
    (!isAbsolute(insideStore) && insideStore !== '..' && !insideStore.startsWith('..' + sep))
  ) {
    throw new Unusable('incompatible');
  }
  return absolute;
}

export function locationOf(input: BindingLocation, dataDir: string): BindingLocation {
  const { kind } = input;
  if ('path' in input && (kind === 'folder' || kind === 'file')) return { kind, path: localPath(input.path, dataDir) };
  if ('instanceId' in input && typeof input.instanceId === 'string' && /^[\w-]{1,160}$/u.test(input.instanceId)) {
    const { instanceId } = input;
    if (kind === 'game' || kind === 'tool' || kind === 'minecraft') return { kind, instanceId };
    if (input.kind === 'world' && typeof input.world === 'string' && singleName(input.world)) {
      return { kind: 'world', instanceId, world: input.world };
    }
  }
  throw new Unusable('incompatible');
}

export function locationKey(location: BindingLocation) {
  if ('path' in location) return JSON.stringify([location.kind, pathKey(location.path)]);
  return JSON.stringify([location.kind, location.instanceId, location.kind === 'world' ? location.world : null]);
}

export function projection(root: BindingLocation, target: LibraryTarget, dataDir: string): FileLocation {
  const parts = target.relativePath?.split('/');
  if (
    root.kind !== 'folder' ||
    (target.kind !== 'folder' && target.kind !== 'file') ||
    !parts?.length ||
    !parts.every(safeSegment)
  )
    throw new Unusable('incompatible');
  return { kind: target.kind, path: localPath(join(root.path, ...parts), dataDir) };
}

function objectId(stats: BigIntStats) {
  if (!stats.ino || !stats.birthtimeNs) throw new Unusable('unavailable');
  return [stats.dev, stats.ino, stats.birthtimeNs].join(':');
}

// Check a path one component at a time. A child can never widen an approved directory.
function checked(path: string, file: boolean, boundary?: string) {
  const root = boundary ?? parse(path).root;
  const suffix = relative(root, path);
  if (isAbsolute(suffix) || suffix.startsWith('..' + sep) || suffix === '..') throw new Unusable('incompatible');
  let current = root;
  const start = lstatSync(root, { bigint: true });
  if (!start.isDirectory()) throw new Unusable('replaced');
  let info = start;
  for (const part of suffix.split(sep)) {
    current = join(current, part);
    info = lstatSync(current, { bigint: true });
    if (
      (current === path && file ? !info.isFile() || info.nlink !== 1n : !info.isDirectory()) ||
      (boundary && info.dev !== start.dev)
    )
      throw new Unusable('replaced');
  }
  if (pathKey(realpathSync.native(path)) !== pathKey(path)) throw new Unusable('replaced');
  return info;
}

export function directoryVersion(path: string, root?: string) {
  const stats = checked(path, false, root);
  return [objectId(stats), stats.mtimeNs, stats.ctimeNs].join(':');
}

function fileVersion(stats: BigIntStats) {
  return [objectId(stats), stats.size, stats.mtimeNs, stats.ctimeNs].join(':');
}

function metadata(base: string, path: string, limit: number) {
  const info = checked(path, true, base);
  if (info.size < 1n || info.size > limit) throw new Unusable('unavailable');
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const version = fileVersion(info);
    if (fileVersion(fstatSync(fd, { bigint: true })) !== version) throw new Unusable('replaced');
    const bytes = Buffer.alloc(Number(info.size));
    if (
      readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length ||
      fileVersion(fstatSync(fd, { bigint: true })) !== version
    )
      throw new Unusable('replaced');
    return bytes.toString('utf8');
  } finally {
    closeSync(fd);
  }
}

export function validBranch(name: string) {
  return (
    typeof name === 'string' &&
    name.length <= 240 &&
    /^[\p{Letter}\p{Number}._/-]+$/u.test(name) &&
    !name.includes('..') &&
    name.split('/').every((part) => safeSegment(part) && !part.startsWith('.'))
  );
}

export function validCommit(id: string) {
  return typeof id === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(id);
}

// Only read bounded metadata at fixed Git names. Unknown formats leave checkout constraints unsatisfied.
export function checkout(root: string, admin = join(root, '.git')): Checkout {
  const git = join(root, '.git');
  const result: Checkout = {};
  try {
    const head = metadata(root, join(admin, 'HEAD'), 1024).trim();
    if (validCommit(head)) return { commit: head.toLowerCase() };
    const prefix = 'ref: refs/heads/';
    if (!head.startsWith(prefix)) return result;
    const branch = head.slice(prefix.length);
    if (!validBranch(branch)) return result;
    result.branch = branch;
    const ref = 'refs/heads/' + branch;
    let commit: string | undefined;
    try {
      commit = metadata(root, join(git, ref), 128).trim();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return result;
      const lines = metadata(root, join(git, 'packed-refs'), 32768).split(/\r?\n/);
      const suffix = ' ' + ref;
      commit = lines.find((line) => line.endsWith(suffix))?.slice(0, -suffix.length);
    }
    if (commit && validCommit(commit)) result.commit = commit.toLowerCase();
  } catch {
    // Missing or oversized refs do not prevent opening the selected folder by identity.
  }
  return result;
}

export function inspect(location: FileLocation, boundary?: string): Observation {
  const { path, kind } = location;
  const identity = objectId(checked(path, kind === 'file', boundary));
  if (kind === 'file') return { identity, source: 'file' };
  const marker = join(path, '.git');
  const stat = lstatSync(marker, { bigint: true, throwIfNoEntry: false });
  if (!stat) return { identity, source: 'folder' };
  if (stat.isDirectory()) {
    const git = checked(marker, false, path);
    return { identity: identity + '/git/' + objectId(git), source: 'git', ...checkout(path) };
  }
  const value = metadata(path, marker, 4096);
  const match = /^gitdir: ([^\0\r\n]+)\r?\n?$/.exec(value);
  if (!match) throw new Unusable('incompatible');
  const digest = createHash('sha256').update(value).digest('hex');
  const observation: Observation = {
    identity: [identity, 'worktree', objectId(stat), digest].join('/'),
    source: 'worktree',
  };
  // Treat the gitfile as untrusted data. Only a separately approved main checkout may supply its HEAD.
  const admin = resolve(path, match[1]!);
  const git = dirname(dirname(admin));
  if (basename(git) === '.git' && basename(dirname(admin)) === 'worktrees' && safeSegment(basename(admin))) {
    observation.linked = { root: dirname(git), admin };
  }
  return observation;
}
