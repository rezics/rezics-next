// Local host adapter only. Keep filesystem code out of the package's browser entry.
import { createHash, randomUUID } from 'node:crypto';
import { constants, type BigIntStats } from 'node:fs';
import { lstat, open, opendir, realpath, rename, link, unlink, type FileHandle } from 'node:fs/promises';
import { basename, dirname, join, parse, relative, resolve, sep } from 'node:path';
import {
  describeLibraryFile,
  emptyLibrary,
  libraryKind,
  libraryLimits,
  libraryName,
  libraryPath,
  readAssetLibrary,
  replaceSource,
  type AssetLibrary,
  type LibraryFile,
  type LibrarySource,
} from './library.ts';
import { draftAssetIntake, intakeLimits, type IntakeFile, type IntakeOptions } from './intake.ts';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const fileStamp = (stat: BigIntStats) =>
  hash([stat.dev, stat.ino, stat.size, stat.mtimeNs ?? stat.mtimeMs, stat.ctimeNs ?? stat.ctimeMs].join('/'));
export class LibraryScanInterrupted extends Error {
  constructor() {
    super('The source changed during inspection. Refresh the selected folder.');
  }
}
function noVault(path: string) {
  if (path.split(sep).some((part) => part.toLowerCase() === '.vault'))
    throw new Error('Choose a separate asset folder.');
}
async function directory(path: string) {
  const root = resolve(path);
  noVault(root);
  if (root === parse(root).root || (await realpath(root)) !== root)
    throw new Error('Choose a local folder without links.');
  const info = await lstat(root, { bigint: true });
  if (!info.isDirectory()) throw new Error('Choose a source folder.');
  return { root, anchor: hash(JSON.stringify([root, String(info.dev), String(info.ino)])) };
}
async function safeParent(path: string) {
  noVault(path);
  const parent = dirname(path);
  if ((await realpath(parent)) !== parent) throw new Error('Choose a destination without links.');
}
function outsideFolder(path: string, root: string) {
  const rel = relative(root, path);
  if (!(rel === '..' || rel.startsWith('..' + sep) || parse(rel).root))
    throw new Error('Keep the index and exports outside the asset folder.');
}
export function requireSeparatePath(path: string, root: string) {
  outsideFolder(resolve(path), resolve(root));
}

async function readExact(handle: FileHandle, bytes: Uint8Array, offset: number) {
  let done = 0;
  while (done < bytes.length) {
    const { bytesRead } = await handle.read(bytes, done, bytes.length - done, offset + done);
    if (!bytesRead) throw new LibraryScanInterrupted();
    done += bytesRead;
  }
}
async function readBytes(
  path: string,
  stamp: string,
  size: number,
  options: {
    buffer?: boolean;
    target?: FileHandle;
    signal?: AbortSignal;
  } = {},
) {
  if ((await realpath(path)) !== path) throw new LibraryScanInterrupted();
  const handle = await open(path, flags);
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile() || stat.nlink !== 1n || fileStamp(stat) !== stamp || stat.size !== BigInt(size))
      throw new LibraryScanInterrupted();
    const digest = createHash('sha256');
    const bytes = options.buffer ? new Uint8Array(size) : undefined;
    const chunkSize = 1024 ** 2;
    const scratch = bytes ?? new Uint8Array(Math.min(size, chunkSize));
    for (let offset = 0; offset < size; offset += chunkSize) {
      options.signal?.throwIfAborted();
      const block = bytes
        ? bytes.subarray(offset, offset + chunkSize)
        : scratch.subarray(0, Math.min(size - offset, chunkSize));
      await readExact(handle, block, offset);
      digest.update(block);
      if (options.target) {
        for (let written = 0; written < block.length;) {
          const { bytesWritten } = await options.target.write(block, written, block.length - written, offset + written);
          if (!bytesWritten) throw new Error('Incomplete staged copy.');
          written += bytesWritten;
        }
      }
    }
    if (
      fileStamp(await handle.stat({ bigint: true })) !== stamp ||
      fileStamp(await lstat(path, { bigint: true })) !== stamp
    )
      throw new LibraryScanInterrupted();
    return { bytes, sha256: digest.digest('hex') };
  } finally {
    await handle.close();
  }
}

/** A picker grants one file. Do not enumerate siblings to build a source for staging. */
export async function inspectLibraryFile(path: string, signal: AbortSignal) {
  const { root, anchor } = await directory(dirname(path));
  const item = libraryPath(basename(path));
  const file = join(root, item);
  const stat = await lstat(file, { bigint: true });
  if (
    !stat.isFile() ||
    stat.nlink !== 1n ||
    stat.size < 1n ||
    stat.size > BigInt(libraryLimits.file) ||
    !libraryKind(item)
  )
    throw new Error('Choose a supported, nonempty asset file up to 2 GiB without links.');
  const size = Number(stat.size);
  const stamp = fileStamp(stat);
  const { bytes, sha256 } = await readBytes(file, stamp, size, { buffer: size <= libraryLimits.inspect, signal });
  const pin: LibraryFile = { path: item, stamp, size, sha256, ...describeLibraryFile(item, bytes) };
  return { name: 'selection', anchor, files: [pin] } satisfies LibrarySource;
}

export type ScanOptions = {
  name: string;
  root: string;
  full?: boolean;
  particles?: IntakeOptions['particles'];
  signal?: AbortSignal;
};

/** Scan a single explicitly nominated root. An interrupted or over-budget traversal never returns a partial replacement. */
export async function syncLibrarySource(library: AssetLibrary, options: ScanOptions) {
  const name = libraryName(options.name);
  const { root, anchor } = await directory(options.root);
  const previous = library.sources.find((row) => row.name === name);
  if (previous && previous.anchor !== anchor) throw new Error('Choose the original source folder or a fresh alias.');
  const prior = new Map<string, LibraryFile>(previous?.files.map((file) => [file.path, file]));
  const files: LibraryFile[] = [];
  const skipped = { hidden: 0, links: 0, other: 0, empty: 0 };
  let entries = 0,
    bytes = 0,
    reused = 0;
  const otherCount = library.sources.reduce((sum, source) => sum + (source.name === name ? 0 : source.files.length), 0);

  async function visit(folder: string, depth: number) {
    options.signal?.throwIfAborted();
    const path = join(root, folder);
    const before = await lstat(path, { bigint: true });
    if (!before.isDirectory() || (await realpath(path)) !== path) throw new LibraryScanInterrupted();
    const children = await opendir(path);
    for await (const entry of children) {
      options.signal?.throwIfAborted();
      if (++entries > libraryLimits.entries) throw new Error('Too many entries. Choose a smaller source.');
      if (entry.name.startsWith('.') || entry.name.toLowerCase() === 'node_modules') {
        skipped.hidden++;
        continue;
      }
      if (entry.isSymbolicLink()) {
        skipped.links++;
        continue;
      }
      if (!entry.isDirectory() && (!entry.isFile() || !libraryKind(entry.name))) {
        skipped.other++;
        continue;
      }
      const item = libraryPath(folder ? folder + '/' + entry.name : entry.name);
      if (entry.isDirectory()) {
        if (depth === libraryLimits.depth) throw new Error('Choose a shallower folder.');
        await visit(item, depth + 1);
        continue;
      }
      const absolute = join(root, item);
      const stat = await lstat(absolute, { bigint: true });
      if (!stat.isFile()) throw new LibraryScanInterrupted();
      if (stat.nlink !== 1n) {
        skipped.links++;
        continue;
      }
      const size = Number(stat.size);
      if (!size) {
        skipped.empty++;
        continue;
      }
      if (
        size > libraryLimits.file ||
        (bytes += size) > libraryLimits.source ||
        files.length + otherCount >= libraryLimits.files
      )
        throw new Error('Source exceeds library limits. Choose a smaller folder.');
      const old = prior.get(item);
      const stamp = fileStamp(stat);
      if (!options.full && old?.stamp === stamp && old.size === size) {
        reused++;
        files.push(old);
        continue;
      }
      const file = await readBytes(absolute, stamp, size, {
        buffer: size <= libraryLimits.inspect,
        signal: options.signal,
      });
      const info = describeLibraryFile(item, file.bytes, options.particles);
      files.push({ path: item, sha256: file.sha256, size, stamp, ...info });
    }
    if (fileStamp(await lstat(path, { bigint: true })) !== fileStamp(before)) throw new LibraryScanInterrupted();
  }
  await visit('', 0);
  if ((await directory(root)).anchor !== anchor) throw new LibraryScanInterrupted();
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return {
    ...replaceSource(library, { name, anchor, files }),
    scan: { source: name, files: files.length, bytes, reused, hashed: files.length - reused, skipped },
  };
}

async function originalFolder(source: LibrarySource, folder: string) {
  const { root, anchor } = await directory(folder);
  if (anchor !== source.anchor) throw new Error('Choose the original folder for this source.');
  return root;
}
function selected(source: LibrarySource, paths: readonly string[]) {
  const wanted = new Set(paths.map(libraryPath));
  const matches = new Map<string, LibraryFile>();
  for (const file of source.files) {
    if (wanted.has(file.path)) matches.set(file.path, file);
    if (matches.size === wanted.size) break;
  }
  if (matches.size !== wanted.size) throw new Error('File missing from this source. Refresh and review again.');
  return paths.map((path) => matches.get(path)!);
}

export async function verifyLibrarySelection(source: LibrarySource, folder: string, paths: readonly string[]) {
  if (!paths.length || paths.length > 2048 || new Set(paths).size !== paths.length)
    throw new Error('Choose 1 to 2048 distinct local files.');
  const root = await originalFolder(source, folder);
  const files = [];
  for (const pin of selected(source, paths)) {
    const { path } = pin;
    const { sha256 } = await readBytes(join(root, path), pin.stamp, pin.size);
    if (sha256 !== pin.sha256) throw new LibraryScanInterrupted();
    files.push({ path, sha256, size: pin.size });
  }
  return { files };
}

export async function draftLibrarySelection(
  source: LibrarySource,
  folder: string,
  paths: readonly string[],
  options: IntakeOptions,
) {
  if (!paths.length || paths.length > intakeLimits.files || new Set(paths).size !== paths.length)
    throw new Error('Choose 1 to 64 distinct local files.');
  const root = await originalFolder(source, folder);
  const files: IntakeFile[] = [];
  let total = 0;
  for (const pin of selected(source, paths)) {
    const { path } = pin;
    if (pin.size > intakeLimits.perFile || (total += pin.size) > intakeLimits.total)
      throw new Error('Selection exceeds intake limits.');
    const { bytes, sha256 } = await readBytes(join(root, path), pin.stamp, pin.size, { buffer: true });
    if (sha256 !== pin.sha256 || !bytes) throw new LibraryScanInterrupted();
    files.push({ path, bytes });
  }
  return draftAssetIntake(files, options);
}

/** Copy an explicitly selected pin outside the source. Never install or follow a destination from metadata. */
export async function stageLibraryFile(
  source: LibrarySource,
  folder: string,
  path: string,
  sha256: string,
  output: string,
  signal?: AbortSignal,
) {
  const root = await originalFolder(source, folder);
  const file = selected(source, [path])[0]!;
  if (file.sha256 !== sha256) throw new Error('Review the current digest before copying.');
  const target = resolve(output);
  outsideFolder(target, root);
  await safeParent(target);
  const staging = target + '.' + randomUUID() + '.part';
  const handle = await open(staging, 'wx', 0o600);
  try {
    const result = await readBytes(join(root, path), file.stamp, file.size, {
      target: handle,
      ...(signal && { signal }),
    });
    if (result.sha256 !== sha256 || (await handle.stat()).size !== file.size) throw new LibraryScanInterrupted();
    await handle.sync();
    signal?.throwIfAborted();
    await link(staging, target);
    return { sha256, size: file.size };
  } finally {
    await handle.close();
    await unlink(staging);
  }
}

export type StoredLibrary = { library: AssetLibrary; revision: string | null };
function serialize(library: AssetLibrary) {
  const revision = hash(JSON.stringify(library));
  const document = JSON.stringify({ format: 'rezics.asset-library.v1', revision, library }) + '\n';
  if (Buffer.byteLength(document) > libraryLimits.document)
    throw new Error('Library exceeds 64 MiB. Split the selection.');
  return { document, revision };
}

/** Explicitly opt in to creating a missing index. Other operations fail if the file goes away. */
export async function loadAssetLibrary(path: string, allowMissing = false): Promise<StoredLibrary> {
  const file = resolve(path);
  await safeParent(file);
  let handle: FileHandle;
  try {
    handle = await open(file, flags);
  } catch (error) {
    if (allowMissing && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      if (
        await lstat(file).then(
          () => true,
          (err) => {
            if (err.code !== 'ENOENT') throw err;
            return false;
          },
        )
      )
        throw new Error('Choose an original index file.');
      return { library: emptyLibrary(), revision: null };
    }
    throw error;
  }
  try {
    const info = await handle.stat({ bigint: true });
    if (!info.isFile() || info.nlink !== 1n || info.size < 1n || info.size > BigInt(libraryLimits.document))
      throw new Error('Choose a regular library file up to 64 MiB.');
    const bytes = new Uint8Array(Number(info.size));
    await readExact(handle, bytes, 0);
    if (fileStamp(info) !== fileStamp(await handle.stat({ bigint: true })))
      throw new Error('Index changed while reading.');
    const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (input?.format !== 'rezics.asset-library.v1') throw new Error('Expected a local REZICS asset library.');
    const library = readAssetLibrary(input.library);
    const { revision } = serialize(library);
    if (revision !== input.revision) throw new Error('Library checksum mismatch.');
    return { library, revision };
  } finally {
    await handle.close();
  }
}

export async function saveAssetLibrary(path: string, library: AssetLibrary, expected: string | null) {
  const file = resolve(path);
  const { revision, document } = serialize(readAssetLibrary(library));
  await safeParent(file);
  if (revision === expected) {
    if ((await loadAssetLibrary(file)).revision !== expected)
      throw new Error('Library changed. Refresh and review again.');
    return revision;
  }
  const lock = file + '.lock';
  const handle = await open(lock, 'wx', 0o600);
  let published = false;
  try {
    const current = await loadAssetLibrary(file, true);
    if (current.revision !== expected) throw new Error('Library changed. Refresh and review again.');

    await handle.writeFile(document, 'utf8');
    await handle.sync();
    await handle.close();
    if (expected === null) await link(lock, file);
    else {
      await rename(lock, file);
      published = true;
    }
    return revision;
  } finally {
    await handle.close();
    if (!published) await unlink(lock);
  }
}
