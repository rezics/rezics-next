import { isPortableFilename, type OpenSourceArtifact } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, copyFile, mkdir, open, rename, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Entry } from 'yauzl';
import { hashArtifactFile } from '../artifact.ts';
import { instanceFolder } from '../instance-files.ts';
import { fileInfo } from '../storage.ts';
import { withZipFile } from '../zip-read.ts';
import { partialInfo } from './partial.ts';

export const gameIndex = 'verified-game.index';
export const blockBytes = 1024 * 1024;
type GameFile = { path: string; size: number; sha256: string };
type GameBlock = { offset: number; size: number; sha256: string };
const digest = /^[a-f0-9]{64}$/u;
const invalidIndex = () => new Error('The game file index does not match the reviewed build.');

export function gamePathParts(path: string) {
  const parts = path.split('/');
  if (
    path.normalize('NFC') !== path ||
    Buffer.byteLength(path) > 4096 ||
    parts[0]!.toLowerCase() === 'saves' ||
    !parts.every((part) => isPortableFilename(part) && Buffer.byteLength(part) <= 255)
  ) {
    throw new Error('Choose portable game file names outside the saves folder.');
  }
  return parts;
}

export function gameEntryName(platform: OpenSourceArtifact['platform']) {
  return platform === 'win32' ? 'play.exe' : 'play';
}

// Publisher and reader use the same directory-first order. Adjacent paths suffice to reject
// aliases and file/directory conflicts, including differently cased intermediate directories.
export function orderedGamePath(previous: string | undefined, path: string) {
  const parts = gamePathParts(path);
  if (!previous) return;
  const before = previous.split('/');
  for (let i = 0; i < Math.min(parts.length, before.length); ++i) {
    if (before[i] === parts[i]) continue;
    if (before[i]!.toLowerCase() < parts[i]!.toLowerCase()) return;
    break;
  }
  throw new Error('Game file names must be distinct and in portable path order.');
}

// A stored ZIP lets the same public build serve direct downloads and incremental installation.
// Each member occupies its own range. Reject links, non-regular objects and inflated sizes.
export function assertGameEntry(entry: Entry, path: string, size: number) {
  const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
  if (
    entry.fileName !== path ||
    !entry.fileNameRaw.equals(Buffer.from(path)) ||
    (mode && mode !== 0x8000) ||
    entry.externalFileAttributes & 0x410 ||
    entry.compressionMethod !== 0 ||
    entry.generalPurposeBitFlag & 0x41 ||
    entry.compressedSize !== size ||
    entry.uncompressedSize !== size
  )
    throw new Error('This ZIP member does not match the game file index.');
}

// Byte framing keeps even a malformed line out of unbounded string buffers.
async function* indexLines(path: string, signal?: AbortSignal) {
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const line = Buffer.allocUnsafe(12288);
    let length = 0;
    for await (const data of handle.createReadStream()) {
      signal?.throwIfAborted();
      let offset = 0;
      while (offset < data.length) {
        const newline = data.indexOf(10, offset);
        const end = newline < 0 ? data.length : newline;
        if (end - offset > line.length - length) throw invalidIndex();
        data.copy(line, length, offset, end);
        length += end - offset;
        if (newline < 0) break;
        const value: unknown = JSON.parse(line.toString('utf8', 0, length));
        if (!Array.isArray(value)) throw invalidIndex();
        yield value as unknown[];
        offset = end + 1;
        length = 0;
      }
    }
    if (length) throw invalidIndex();
  } finally {
    await handle.close();
  }
}

export async function matchesGameFile(path: string, expected: Pick<GameFile, 'size' | 'sha256'>, signal?: AbortSignal) {
  const info = await partialInfo(path);
  return (
    info?.size === BigInt(expected.size) &&
    (await hashArtifactFile(path, expected.size, 'sha256', signal)) === expected.sha256
  );
}

async function* indexRecords(
  path: string,
  artifact: OpenSourceArtifact,
  signal?: AbortSignal,
): AsyncGenerator<GameFile | GameBlock> {
  if (!artifact.payload || !(await matchesGameFile(path, artifact.payload, signal))) throw invalidIndex();
  let previous: string | undefined;
  let executable = false;
  let offset = 0;
  let total = 0;
  for await (const row of indexLines(path, signal)) {
    const [name, bytes, sha256] = row;
    if (
      row.length !== 3 ||
      typeof sha256 !== 'string' ||
      !digest.test(sha256) ||
      typeof bytes !== 'number' ||
      !Number.isSafeInteger(bytes) ||
      bytes < 0
    )
      throw invalidIndex();
    if (name === null) {
      if (!bytes || bytes > blockBytes || bytes > artifact.size - offset) throw invalidIndex();
      yield { offset, size: bytes, sha256 };
      offset += bytes;
    } else {
      if (typeof name !== 'string' || bytes > artifact.size - total) throw invalidIndex();
      orderedGamePath(previous, name);
      previous = name;
      total += bytes;
      if (name === gameEntryName(artifact.platform)) executable = bytes > 0;
      yield { path: name, size: bytes, sha256 };
    }
  }
  if (!executable || offset !== artifact.size) throw invalidIndex();
}

export async function* gameBlocks(index: string, artifact: OpenSourceArtifact, signal?: AbortSignal) {
  for await (const record of indexRecords(index, artifact, signal)) if ('offset' in record) yield record;
}

/** One allocation per regular file and one initial block for each distinct directory. */
export async function gameAllocation(index: string, artifact: OpenSourceArtifact, unit: bigint, signal?: AbortSignal) {
  let blocks = 1n;
  let previous: string[] = [];
  for await (const file of indexRecords(index, artifact, signal)) {
    if (!('path' in file)) continue;
    const directory = file.path.split('/').slice(0, -1);
    let common = 0;
    while (common < directory.length && directory[common] === previous[common]) common++;
    blocks += BigInt(directory.length - common) + (BigInt(file.size) + unit - 1n) / unit;
    previous = directory;
  }
  return blocks * unit;
}

export async function* gameFiles(home: string, artifact: OpenSourceArtifact, signal?: AbortSignal) {
  if (!artifact.payload) {
    yield { path: gameEntryName(artifact.platform), size: artifact.size, sha256: artifact.sha256 };
    return;
  }
  for await (const record of indexRecords(join(home, gameIndex), artifact, signal)) if ('path' in record) yield record;
}

async function memberPath(directory: string, path: string, create = false) {
  const parts = gamePathParts(path);
  const leaf = parts.pop()!;
  let parent = directory;
  for (const part of parts) {
    parent = join(parent, part);
    if (!(await instanceFolder(parent, create))) return;
  }
  return join(parent, leaf);
}

type InstalledTree = { home: string; artifact: OpenSourceArtifact };

// Compare the sorted indices in one pass. Consider only publisher files present in
// both manifests. No recursive scan of player files or the saves directory is needed.
async function* previousMembers(source?: InstalledTree, signal?: AbortSignal) {
  if (!source?.artifact.payload || !constants.COPYFILE_FICLONE_FORCE) return;
  try {
    if (!(await instanceFolder(source.home)) || !(await instanceFolder(join(source.home, 'game')))) return;
    yield* gameFiles(source.home, source.artifact, signal);
  } catch {
    // The old release may have been moved or removed while downloading.
    signal?.throwIfAborted();
  }
}

function pathOrder(path: string) {
  return path.toLowerCase().replaceAll('/', '\0');
}

async function cloneMember(source: InstalledTree, file: GameFile, output: string, signal?: AbortSignal) {
  try {
    const old = await memberPath(join(source.home, 'game'), file.path, false);
    if (!old || (await partialInfo(old))?.size !== BigInt(file.size)) return false;
    await copyFile(old, output, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE_FORCE);
  } catch {
    return false;
  }
  await chmod(output, 0o600);
  if (await matchesGameFile(output, file, signal)) return true;
  // A local edit must never become part of a new release.
  await unlink(output);
  return false;
}

export async function stageGameArchive(
  verified: string,
  home: string,
  artifact: OpenSourceArtifact,
  signal?: AbortSignal,
  previous?: InstalledTree,
) {
  const directory = join(home, 'game');
  await instanceFolder(directory, true);
  let files = 0;
  let extractedBytes = 0;
  let clonedBytes = 0;
  await withZipFile(verified, async (zip) => {
    const entries = zip.eachEntry();
    const old = previousMembers(previous, signal);
    let candidate: GameFile | undefined;
    let lastEnd = 0;
    const central = Number(zip.readEntryCursor);
    try {
      for await (const file of gameFiles(home, artifact, signal)) {
        signal?.throwIfAborted();
        const next = await entries.next();
        if (next.done) throw invalidIndex();
        const entry = next.value;
        assertGameEntry(entry, file.path, file.size);
        const header = await zip.readLocalFileHeaderPromise(entry);
        if (
          !header.fileName.equals(entry.fileNameRaw) ||
          header.compressionMethod !== 0 ||
          entry.relativeOffsetOfLocalHeader < lastEnd ||
          header.fileDataStart > central - file.size
        )
          throw invalidIndex();
        lastEnd = header.fileDataStart + file.size;
        const output = join(directory, file.path);
        await mkdir(dirname(output), { recursive: true });
        let cloned = false;
        if (previous && file.size >= blockBytes) {
          const key = pathOrder(file.path);
          while (!candidate || pathOrder(candidate.path) < key) {
            const row = await old.next();
            if (row.done) break;
            candidate = row.value;
          }
          if (candidate?.path === file.path && candidate.sha256 === file.sha256 && candidate.size === file.size)
            cloned = await cloneMember(previous, file, output, signal);
        }
        if (cloned) clonedBytes += file.size;
        else {
          const target = await open(output, 'wx', 0o600);
          try {
            const hash = createHash('sha256');
            await pipeline(
              await zip.openReadStreamPromise(entry),
              new Transform({
                transform(data, _encoding, done) {
                  extractedBytes += data.byteLength;
                  hash.update(data);
                  done(null, data);
                },
              }),
              target.createWriteStream(),
              { signal },
            );
            if (hash.digest('hex') !== file.sha256) throw invalidIndex();
          } finally {
            await target.close();
          }
        }
        if (
          artifact.platform !== 'win32' &&
          (file.path === gameEntryName(artifact.platform) || (entry.externalFileAttributes >>> 16) & 0o111)
        )
          await chmod(output, 0o700);
        files++;
      }
      if (!(await entries.next()).done) throw invalidIndex();
    } finally {
      await old.return(undefined);
      await entries.return?.();
    }
  });
  return { files, extractedBytes, clonedBytes };
}

// Repair rewrites only publisher-owned paths. A side-by-side update always builds a fresh instance.
// Unknown files and the entire saves hierarchy stay in place.
export async function replaceGameFiles(home: string, staging: string, artifact: OpenSourceArtifact) {
  const directory = join(home, 'game');
  await instanceFolder(directory, true);
  for await (const file of gameFiles(staging, artifact)) {
    const target = await memberPath(directory, file.path, true);
    if (!target) throw invalidIndex();
    const info = await fileInfo(target);
    if (info && !info.isFile()) throw new Error('Move the conflicting game file before repairing this installation.');
    await rename(join(staging, 'game', file.path), target);
  }
}

export async function verifyGameEntry(home: string, artifact: OpenSourceArtifact, signal?: AbortSignal) {
  const executable = gameEntryName(artifact.platform);
  for await (const file of gameFiles(home, artifact, signal)) {
    if (file.path === executable) return matchesGameFile(join(home, 'game', file.path), file, signal);
  }
  return false;
}
