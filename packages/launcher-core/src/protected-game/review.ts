import { createHash } from 'node:crypto';
import { constants, type BigIntStats } from 'node:fs';
import { access, lstat, mkdir, open, opendir, readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { pathContains, pathOverlaps, type Instances, type StoredInstance } from '../instances.ts';
import { LaunchFailure, launchIssues } from '../launch-issues.ts';
import { boundaryFor, libraryGameBinary, safeLibrarySegment } from '../library-import-scan.ts';
import { portableSaveLimits } from '../save-tree.ts';
import { storagePath } from '../storage.ts';
import { windowsAttributes } from '../windows-file-attributes.ts';

export type ProtectedGameReview = {
  id: string;
  platform: 'win32' | 'linux';
  directory: string;
  executable: string;
  saves: string;
  directoryId: string;
  savesId?: string;
  files: string;
  revision: string;
};

export function protectedDestination(review: ProtectedGameReview) {
  const { id, executable, directory, directoryId, saves, savesId } = review;
  return createHash('sha256')
    .update(JSON.stringify([id, executable, directory, directoryId, saves, savesId]))
    .digest('hex');
}

const unsafe =
  'Use a dedicated, accessible local game folder without hidden files, credentials, links or mounted folders.';
const stale = 'The game files or settings changed. Review protected play again.';
const privateEntry =
  /(?:^appdata$|^programdata$|^userdata$|^login data$|^local state$|^cookies(?:\.|$)|^id_(?:dsa|ecdsa)|^hosts?\.sqlite$|^\.|\.(?:pem|pfx|p12|key|kdbx?|ppk|jks|keystore|ovpn)$|api[-_ ]?key|private[-_ ]?key|passphrase|oauth|^auth\.|auth[-_ ]?data|^instance\.json$)/iu;
const commonDirectory =
  /^(?:desktop|documents|downloads|games|pictures|videos|music|public|saves|saved games|onedrive|program files(?: \(x86\))?|steamapps|common|users)$/iu;

export function protectedFailure(summary: string) {
  return new LaunchFailure({ ...launchIssues.executable, summary });
}

function checkName(name: string) {
  if (
    !safeLibrarySegment(name) ||
    privateEntry.test(name) ||
    /[\u0080-\u009f\u200b-\u200f\u2028\u2029\ufeff\ufffd]/u.test(name)
  )
    throw protectedFailure(unsafe);
}

function identity(info: BigIntStats) {
  return [info.dev, info.ino].join(':');
}

function stamp(info: BigIntStats) {
  return [identity(info), info.mode, info.size, info.mtimeNs, info.ctimeNs].join(':');
}

async function checkNativeBinary(path: string, expected: BigIntStats) {
  await access(path, constants.X_OK);
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await handle.stat({ bigint: true });
    if (!info.isFile() || info.nlink !== 1n || stamp(info) !== stamp(expected)) throw protectedFailure(stale);
    const header = Buffer.alloc(4);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (
      bytesRead !== 4 ||
      !(process.platform === 'win32' ? header.readUInt16BE() === 0x4d5a : header.readUInt32BE() === 0x7f454c46)
    ) {
      throw protectedFailure(
        'Choose the native game executable for this computer. Scripts and installers are unsupported.',
      );
    }
  } finally {
    await handle.close();
  }
}

async function checkLocation(
  directory: string,
  profile: string,
  instances: Instances,
  id: string,
  signal: AbortSignal,
) {
  const drive = parse(directory).root;
  const parts = directory.slice(drive.length).split(sep);
  for (const part of parts) checkName(part);
  const home = await storagePath(homedir());
  if (
    directory !== resolve(directory) ||
    directory === drive ||
    pathOverlaps(directory, profile) ||
    pathOverlaps(directory, await storagePath(profile)) ||
    pathContains(directory, home) ||
    pathContains(directory, homedir()) ||
    commonDirectory.test(basename(directory)) ||
    (process.platform === 'linux' &&
      (/^\/(?:bin|boot|dev|etc|lib\d*|proc|root|run|sbin|sys|usr|var)(?:\/|$)/u.test(directory) ||
        /^\/(?:home(?:\/[^/]+)?|tmp|opt|media|mnt)$/u.test(directory))) ||
    (process.platform === 'win32' && /^(?:windows|program files(?: \(x86\))?|recovery)$/iu.test(parts[0]!))
  )
    throw protectedFailure('Move this game to its own folder separate from system, home and Library storage.');
  if (process.platform === 'linux') {
    // Device numbers alone cannot distinguish a bind mount from an ordinary subdirectory.
    const mounts = await readFile('/proc/self/mountinfo', { encoding: 'utf8', signal });
    for (const line of mounts.trim().split('\n')) {
      const fields = line.split(' ');
      const mount = fields[4]?.replace(/\\([0-7]{3})/gu, (_, value: string) => String.fromCharCode(parseInt(value, 8)));
      if (
        !mount ||
        (pathOverlaps(mount, directory) && (pathContains(directory, mount) || (mount !== '/' && fields[3] !== '/')))
      ) {
        throw protectedFailure(unsafe);
      }
    }
  }
  for (const other of await instances.localGameLocations(signal)) {
    if (other.id === id) continue;
    if (
      [dirname(other.executable), other.workingDirectory, other.saveDirectory].some(
        (folder) => folder && pathOverlaps(directory, folder),
      )
    )
      throw protectedFailure('Use a separate folder for this game. Another installation or save location overlaps it.');
  }
  return boundaryFor(directory, profile);
}

async function inspect(
  profile: string,
  instances: Instances,
  game: StoredInstance,
  signal: AbortSignal,
): Promise<ProtectedGameReview> {
  signal.throwIfAborted();
  const platform = process.platform;
  if (platform !== 'win32' && platform !== 'linux') {
    throw protectedFailure('Protected play requires Windows Sandbox or a compatible Linux desktop.');
  }
  if (game.kind !== 'local' || game.openSource !== undefined) {
    throw protectedFailure('Choose a portable local game you imported.');
  }
  const { id, executable, workingDirectory: directory } = game;
  const saves = join(directory, 'saves');
  if (
    !isAbsolute(executable) ||
    !isAbsolute(directory) ||
    dirname(executable) !== directory ||
    executable !== resolve(executable) ||
    !libraryGameBinary(basename(executable))
  )
    throw protectedFailure(
      'Choose the native game executable directly inside its own working folder. No installers or helpers.',
    );
  if (game.launchArguments !== undefined && (!Array.isArray(game.launchArguments) || game.launchArguments.length)) {
    throw protectedFailure('Clear launch arguments in Settings before using protected play.');
  }
  if (game.saveDirectory !== undefined && game.saveDirectory !== saves) {
    throw protectedFailure('Use the saves folder inside this game. Clear the custom save folder in Settings.');
  }
  const boundary = await checkLocation(directory, profile, instances, id, signal);
  signal.throwIfAborted();
  const attributes = platform === 'win32' ? windowsAttributes(signal, unsafe, true) : undefined;
  const hash = createHash('sha256').update(JSON.stringify([platform, game]));
  let entries = 0;
  let bytes = 0n;
  let savesId: string | undefined;
  let found = false;
  async function visit(path: string, depth: number, writable: boolean): Promise<string> {
    signal.throwIfAborted();
    if (++entries > portableSaveLimits.entries || depth > portableSaveLimits.depth) {
      throw protectedFailure('This game has too many files or nested folders for protected play.');
    }
    const info = await lstat(path, { bigint: true });
    if (
      info.ino === 0n ||
      info.dev !== boundary.device ||
      (!info.isDirectory() && !(info.isFile() && info.nlink === 1n)) ||
      (path === saves && !info.isDirectory()) ||
      relative(path, await realpath(path))
    )
      throw protectedFailure(unsafe);
    signal.throwIfAborted();
    await attributes?.check(path);
    // Creating the reviewed, empty saves folder may change its parent timestamps.
    // Bind that folder separately so all other files can still be compared before spawn.
    if (path !== saves) hash.update(JSON.stringify([path, depth === 0 ? identity(info) : stamp(info)]));
    if (info.isDirectory()) {
      const names: string[] = [];
      for await (const entry of await opendir(path)) {
        signal.throwIfAborted();
        checkName(entry.name);
        if (entries + names.length >= portableSaveLimits.entries)
          throw protectedFailure('Too many files for protected play.');
        names.push(entry.name);
      }
      signal.throwIfAborted();
      for (const name of names.sort()) {
        const child = join(path, name);
        if (depth === 0 && name.toLowerCase() === 'saves' && child !== saves) {
          throw protectedFailure('Use a single folder named saves inside the game.');
        }
        const key = await visit(child, depth + 1, writable || child === saves);
        if (child === saves) savesId = key;
      }
      signal.throwIfAborted();
      if (stamp(await lstat(path, { bigint: true })) !== stamp(info)) throw protectedFailure(stale);
    } else {
      if (writable && (bytes += info.size) > BigInt(portableSaveLimits.bytes)) {
        throw protectedFailure('The saves folder exceeds the protected backup size limit.');
      }
      if (path === executable) {
        await checkNativeBinary(path, info);
        found = true;
      }
    }
    return identity(info);
  }
  try {
    if (attributes) {
      let current = parse(directory).root;
      for (const part of directory.slice(current.length).split(sep)) {
        current = join(current, part);
        await attributes.check(current);
      }
    }
    const directoryId = await visit(directory, 0, false);
    if (!found) throw protectedFailure('Choose an accessible native game executable in Settings.');
    if (savesId) await access(saves, constants.R_OK | constants.W_OK | constants.X_OK);
    else await access(directory, constants.W_OK | constants.X_OK);
    const files = hash.digest('hex');
    const revision = createHash('sha256')
      .update(JSON.stringify([files, savesId]))
      .digest('hex');
    return { id, platform, directory, directoryId, executable, saves, ...(savesId && { savesId }), files, revision };
  } finally {
    attributes?.close();
  }
}

export async function reviewProtectedGame(
  profile: string,
  instances: Instances,
  game: StoredInstance,
  signal: AbortSignal = new AbortController().signal,
) {
  try {
    const result = await inspect(profile, instances, game, signal);
    signal.throwIfAborted();
    return result;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof LaunchFailure) throw error;
    throw protectedFailure(unsafe);
  }
}

export async function verifyProtectedPlan(profile: string, instances: Instances, approved: ProtectedGameReview) {
  const game = await instances.find(approved.id).catch(() => {
    throw protectedFailure(stale);
  });
  const current = await reviewProtectedGame(profile, instances, game);
  if (current.files !== approved.files || current.savesId !== approved.savesId) throw protectedFailure(stale);
}

export async function confirmProtectedGame(
  profile: string,
  instances: Instances,
  game: StoredInstance,
  revision: string,
) {
  const review = await reviewProtectedGame(profile, instances, game);
  if (review.revision !== revision) throw protectedFailure(stale);
  if (!review.savesId) {
    try {
      await mkdir(review.saves, { mode: 0o700 });
      const info = await lstat(review.saves, { bigint: true });
      if (!info.isDirectory() || relative(review.saves, await realpath(review.saves))) throw new Error();
      review.savesId = identity(info);
    } catch {
      throw protectedFailure('Could not create a private saves folder. Check permissions and review again.');
    }
  }
  return review;
}
