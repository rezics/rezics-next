import {
  minecraftContentKind,
  minecraftLoaderVersion,
  type MinecraftContentFile,
  type MinecraftContentKind,
  type MinecraftContentListing,
  type MinecraftContentPreview,
  type MinecraftSelection,
  type ModrinthPackPreview,
} from '@rezics/launcher-contract';
import { createHash, randomUUID } from 'node:crypto';
import { fstat, read, type BigIntStats } from 'node:fs';
import { link, lstat, mkdir, mkdtemp, open, opendir, realpath, rmdir, unlink, type FileHandle } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { crc32 } from 'node:zlib';
import type { ZipFile } from 'yauzl';
import { hashArtifactFile } from '../artifact.ts';
import { pathOverlaps } from '../instances.ts';
import { isPortableSaveName } from '../saved-worlds.ts';
import { isMissing, pathnameId } from '../storage.ts';
import { readZipEntry, withZipFile } from '../zip-read.ts';
import type { ModrinthRequests } from '../modrinth-requests.ts';
import { MinecraftContentCatalog } from './minecraft-content-catalog.ts';
import { PackPaths, pathKey, requireClientPath, maxPackDownload as maxZip } from './modrinth-pack-format.ts';

type ReadPack = () => Promise<ModrinthPackPreview | null>;
type Access = <T>(
  id: string,
  work: (game: string, readPack: ReadPack, selection: MinecraftSelection) => Promise<T>,
) => Promise<T>;
type Target = {
  id: string;
  game: string;
  kind: MinecraftContentKind;
  readPack: ReadPack;
  selection: MinecraftSelection;
};
type Review = { preview: MinecraftContentPreview; revision: string };

const maxEntries = 16_384;
const maxFolder = 2_048;
const maxFiles = 512;
const invalid = 'Choose an ordinary ZIP with safe paths and no linked, encrypted or executable files.';
const changed = 'The pack or its destination changed. Refresh and review it again.';
const unsafe = 'Choose local files and folders without links, mounted subfolders or special files.';
const collision = 'This pack name is already in use or reserved by the installed modpack.';
const readChunk = promisify(read);
const disabled = /\.disabled$/iu;
const zipName = /\.zip(?:\.disabled)?$/iu;
const unsafeText = /[\u202a-\u202e\u2066-\u2069\ufffd]/u;

function hash(...parts: unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

function key(name: string) {
  return pathKey(name.replace(disabled, ''));
}

function portable(name: string) {
  return (
    !name.startsWith('.') &&
    !unsafeText.test(name) &&
    isPortableSaveName(name) &&
    isPortableSaveName(name.replace(disabled, '') + '.disabled')
  );
}

function identity(info: BigIntStats) {
  return [info.dev, info.ino].join('/');
}

function stamp(info: BigIntStats) {
  return [identity(info), info.size, info.mtimeNs, info.ctimeNs, info.nlink].join('/');
}

async function infoAt(path: string) {
  return lstat(path, { bigint: true }).catch((error: unknown) => {
    if (!isMissing(error)) throw error;
    return undefined;
  });
}

function regular(info: BigIntStats | undefined): info is BigIntStats {
  return !!info?.isFile() && !!info.ino && info.nlink === 1n;
}

async function directory(path: string, device?: bigint) {
  const info = await infoAt(path);
  if (
    info &&
    (!info.isDirectory() ||
      !info.ino ||
      (device !== undefined && info.dev !== device) ||
      relative(path, await realpath(path)))
  )
    throw new Error(unsafe);
  return info;
}

async function names(path: string) {
  const names: string[] = [];
  for await (const entry of await opendir(path)) {
    if (names.length >= maxFolder) throw new Error('This folder exceeds the 2,048 entry limit.');
    names.push(entry.name);
  }
  return names;
}

function reservedByPack(pack: ModrinthPackPreview | null, kind: MinecraftContentKind) {
  const reserved = new Set<string>();
  if (pack) {
    for (const { path } of [...pack.files.filter((file) => file.client === 'required'), ...pack.overrides]) {
      const [folder, first] = path.split('/');
      if (folder === kind && first) reserved.add(key(first));
    }
  }
  return reserved;
}

// The instance lock covers recovery, ownership checks and publication. A new instance can have no game folder yet.
async function snapshot({ id, game, kind, readPack }: Target) {
  const home = dirname(game);
  const parent = await directory(dirname(home));
  const instance = await directory(home, parent?.dev);
  const record = await infoAt(join(home, 'instance.json'));
  if (!parent || !instance || !regular(record)) throw new Error(unsafe);
  const folder = join(game, kind);
  await directory(game, instance.dev);
  await directory(folder, instance.dev);
  const pack = await readPack();
  const reserved = reservedByPack(pack, kind);
  const gameInfo = await directory(game, instance.dev);
  if (gameInfo && (await names(game)).some((name) => pathKey(name) === pathKey(kind) && name !== kind)) {
    throw new Error('A differently named folder conflicts with this pack folder.');
  }
  const dir = await directory(folder, instance.dev);
  const entries = dir ? await names(folder) : [];
  const counts = new Map<string, number>();
  for (const name of entries) counts.set(key(name), (counts.get(key(name)) ?? 0) + 1);
  const base = hash(
    id,
    kind,
    identity(instance),
    stamp(record),
    gameInfo && identity(gameInfo),
    dir && identity(dir),
    pack?.versionId,
    [...reserved].sort(),
  );
  return { base, folder, dir, gameInfo, instance, reserved, entries, counts };
}

type Snapshot = Awaited<ReturnType<typeof snapshot>>;

function vacant(tree: Snapshot, name: string) {
  if (tree.reserved.has(key(name)) || tree.counts.has(key(name))) throw new Error(collision);
  if (tree.entries.length >= maxFolder || tree.entries.filter((item) => zipName.test(item)).length >= maxFiles)
    throw new Error('This folder is full. Keep at most 512 ZIP packs and 2,048 entries.');
}

async function list(tree: Snapshot): Promise<MinecraftContentListing> {
  const files: MinecraftContentFile[] = [];
  for (const name of tree.entries.sort()) {
    if (!zipName.test(name)) continue;
    if (files.length >= maxFiles) throw new Error('This folder exceeds the 512 ZIP pack limit.');
    const info = await infoAt(join(tree.folder, name));
    const file = { name, enabled: !disabled.test(name), bytes: Number(info?.size ?? 0) };
    if (tree.reserved.has(key(name))) {
      files.push({ ...file, owner: 'pack' });
    } else if (!regular(info) || info.dev !== tree.dir?.dev || !portable(name)) {
      files.push({ ...file, owner: 'blocked', reason: 'Linked, special or unsupported file' });
    } else if (tree.counts.get(key(name)) !== 1) {
      files.push({ ...file, owner: 'blocked', reason: 'Conflicting file names' });
    } else {
      files.push({ ...file, owner: 'local', revision: hash(tree.base, name, stamp(info)) });
    }
  }
  return { exists: !!tree.dir, files };
}

function formatNumber(value: unknown) {
  const parts = Array.isArray(value) ? value : [value];
  if (!parts.length || parts.length > 2 || parts.some((n) => !Number.isSafeInteger(n) || n < 0)) return;
  return parts.join('.');
}

function resourceFormat(data: Buffer) {
  const { pack } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
  const low = formatNumber(pack?.min_format);
  const high = formatNumber(pack?.max_format);
  if (low && high) return low === high ? low : low + '–' + high;
  return formatNumber(pack?.pack_format);
}

async function inspectZip(zip: ZipFile, kind: MinecraftContentKind, signal: AbortSignal) {
  if (!zip.entryCount || zip.entryCount > maxEntries || zip.fileSize > maxZip) throw new Error(invalid);
  const paths = new PackPaths();
  const ranges: [number, number][] = [];
  // Before the first entry, yauzl's cursor is the start of the central directory.
  const central = Number(zip.readEntryCursor);
  if (!Number.isSafeInteger(central) || central <= 0 || central >= zip.fileSize) throw new Error(invalid);
  let total = 0;
  let files = 0;
  let format: string | undefined;
  let shaders = false;
  let assets = false;
  for await (const entry of zip.eachEntry()) {
    signal.throwIfAborted();
    const file = entry.fileName;
    const folder = file.endsWith('/');
    const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
    total += entry.uncompressedSize;
    if (
      (mode && mode !== (folder ? 0x4000 : 0x8000)) ||
      entry.externalFileAttributes & 0x400 ||
      (!folder && entry.externalFileAttributes & 0x10) ||
      (folder && entry.uncompressedSize) ||
      entry.generalPurposeBitFlag & 0x41 ||
      ![0, 8].includes(entry.compressionMethod) ||
      !entry.fileNameRaw.equals(Buffer.from(file)) ||
      unsafeText.test(file) ||
      /\.(?:exe|dll|jar|class|msi|scr|bat|cmd|ps1|sh|so|dylib|lnk|url)$/iu.test(file) ||
      file === 'modrinth.index.json' ||
      !Number.isSafeInteger(entry.compressedSize) ||
      !Number.isSafeInteger(entry.uncompressedSize) ||
      !Number.isSafeInteger(entry.relativeOffsetOfLocalHeader) ||
      total > 2 * 1024 ** 3
    )
      throw new Error(invalid);
    paths.add(folder ? file.slice(0, -1) : file, folder);
    const local = await zip.readLocalFileHeaderPromise(entry);
    if (
      !local.fileName.equals(entry.fileNameRaw) ||
      local.generalPurposeBitFlag !== entry.generalPurposeBitFlag ||
      local.compressionMethod !== entry.compressionMethod ||
      local.fileDataStart + entry.compressedSize > central ||
      (!(local.generalPurposeBitFlag & 8) &&
        (local.crc32 !== entry.crc32 ||
          (local.compressedSize !== 0xffffffff && local.compressedSize !== entry.compressedSize) ||
          (local.uncompressedSize !== 0xffffffff && local.uncompressedSize !== entry.uncompressedSize)))
    )
      throw new Error(invalid);
    ranges.push([entry.relativeOffsetOfLocalHeader, local.fileDataStart + entry.compressedSize]);
    if (folder) continue;
    files++;
    if (file.startsWith('assets/')) assets = true;
    if (/^shaders\/.+\.(?:vsh|fsh|gsh|csh|tcs|tes)$/u.test(file) && entry.uncompressedSize) shaders = true;
    if (kind === 'resourcepacks' && file === 'pack.mcmeta') {
      if (entry.compressedSize > 512 * 1024) throw new Error(invalid);
      const data = await readZipEntry(zip, entry, 256 * 1024, signal);
      if (crc32(data) !== entry.crc32) throw new Error(invalid);
      format = resourceFormat(data);
    }
  }
  let end = 0;
  for (const [start, next] of ranges.sort(([a], [b]) => a - b)) {
    if (start < end) throw new Error(invalid);
    end = next;
  }
  return { files, format, shaders, assets };
}

async function sourceFile(path: string) {
  const file = await infoAt(path);
  if (!regular(file) || relative(path, await realpath(path))) throw new Error(unsafe);
  if (file.size <= 0n || file.size > BigInt(maxZip)) throw new Error('Choose a nonempty ZIP up to 512 MiB.');
  return file;
}

function descriptorStats(descriptor: number) {
  return new Promise<BigIntStats>((resolve, reject) => {
    fstat(descriptor, { bigint: true }, (error, stats) => (error ? reject(error) : resolve(stats)));
  });
}

// Review and copy the same opened bytes. Only the small pack metadata is decoded in memory.
async function reviewZip(
  path: string,
  kind: MinecraftContentKind,
  signal: AbortSignal,
  output?: FileHandle,
  expectedSha512?: string,
) {
  signal.throwIfAborted();
  const source = await sourceFile(path);
  const bytes = Number(source.size);
  const result = await withZipFile(path, async (zip, descriptor) => {
    if (stamp(source) !== stamp(await descriptorStats(descriptor))) throw new Error(changed);
    const archive = await inspectZip(zip, kind, signal);
    const digest = createHash('sha256');
    const published = expectedSha512 && createHash('sha512');
    const chunk = Buffer.allocUnsafe(256 * 1024);
    let offset = 0;
    while (offset < bytes) {
      signal.throwIfAborted();
      const { bytesRead } = await readChunk(descriptor, chunk, 0, Math.min(chunk.length, bytes - offset), offset);
      if (!bytesRead) throw new Error(changed);
      digest.update(chunk.subarray(0, bytesRead));
      if (published) published.update(chunk.subarray(0, bytesRead));
      if (output) {
        let written = 0;
        while (written < bytesRead) {
          const { bytesWritten } = await output.write(chunk, written, bytesRead - written, offset + written);
          if (!bytesWritten) throw new Error(changed);
          written += bytesWritten;
        }
      }
      offset += bytesRead;
    }
    if (stamp(source) !== stamp(await descriptorStats(descriptor)) || stamp(source) !== stamp(await sourceFile(path)))
      throw new Error(changed);
    if (published && published.digest('hex') !== expectedSha512) throw new Error(changed);
    return { ...archive, sha256: digest.digest('hex') };
  }).catch((error: unknown) => {
    signal.throwIfAborted();
    if (error instanceof Error && error.message === changed) throw error;
    if (error && typeof error === 'object' && 'path' in error)
      throw new Error('Could not read or stage this ZIP. Check file access and free space.');
    throw new Error(invalid);
  });
  if (kind === 'resourcepacks' && (!result.assets || !result.format))
    throw new Error('Choose a resource pack ZIP with pack.mcmeta and assets at its root.');
  if (kind === 'shaderpacks' && !result.shaders)
    throw new Error('Choose a shader pack ZIP with shader programs in a shaders folder at its root.');
  signal.throwIfAborted();
  return { source, result };
}

async function review(
  tree: Snapshot,
  kind: MinecraftContentKind,
  source: string,
  signal: AbortSignal,
  output?: FileHandle,
): Promise<Review> {
  const name = basename(source).replace(/\.zip$/iu, '.zip');
  if (!portable(name) || !name.endsWith('.zip')) throw new Error('Choose a ZIP with a portable file name.');
  vacant(tree, name);
  const checked = await reviewZip(source, kind, signal, output);
  const { files, sha256, format } = checked.result;
  const preview = { kind, name, bytes: Number(checked.source.size), files, sha256, ...(format && { format }) };
  return { preview, revision: hash(tree.base, source, stamp(checked.source), preview) };
}

async function ensureFolder(tree: Snapshot) {
  const game = dirname(tree.folder);
  if (!tree.gameInfo) await mkdir(game);
  const current = await directory(game, tree.instance.dev);
  if (!current || (tree.gameInfo && identity(tree.gameInfo) !== identity(current))) throw new Error(changed);
  if (!tree.dir) await mkdir(tree.folder);
  const dir = await directory(tree.folder, tree.instance.dev);
  if (!dir || (tree.dir && identity(tree.dir) !== identity(dir))) throw new Error(changed);
  return dir;
}

async function sameFile(path: string, original: BigIntStats, links: bigint) {
  const info = await infoAt(path);
  return (
    info?.isFile() &&
    identity(info) === identity(original) &&
    info.nlink === links &&
    info.size === original.size &&
    info.mtimeNs === original.mtimeNs
  );
}

// Link before unlinking so a name claimed after the review cannot be overwritten.
async function publish(source: string, original: BigIntStats, target: string, folder: BigIntStats) {
  const matchesFolder = async () => {
    const current = await directory(dirname(target), folder.dev);
    return current && identity(current) === identity(folder);
  };
  if (!(await matchesFolder())) throw new Error(changed);
  const before = await infoAt(source);
  if (!regular(before) || stamp(before) !== stamp(original)) throw new Error(changed);
  await link(source, target).catch((error: NodeJS.ErrnoException) => {
    throw new Error(
      error.code === 'EEXIST' ? collision : 'Could not publish the ZIP. Check write access and hard link support.',
    );
  });
  try {
    if (!(await matchesFolder()) || !(await sameFile(target, original, 2n)) || !(await sameFile(source, original, 2n)))
      throw new Error(changed);
    await unlink(source);
  } catch (error) {
    if ((await matchesFolder()) && (await sameFile(target, original, 2n))) await unlink(target);
    throw error;
  }
}

async function commit(
  target: Target,
  tree: Snapshot,
  name: string,
  stage: string,
  staged: BigIntStats,
  signal: AbortSignal,
) {
  const current = await snapshot(target);
  if (tree.base !== current.base) throw new Error(changed);
  vacant(current, name);
  signal.throwIfAborted();
  const dir = await ensureFolder(current);
  signal.throwIfAborted();
  await publish(stage, staged, join(tree.folder, name), dir);
}

function scope({ id, kind, selection }: Target) {
  const loaderVersion = minecraftLoaderVersion(selection);
  return {
    instanceId: id,
    kind,
    gameVersion: selection.version,
    loader: selection.loader,
    ...(loaderVersion && { loaderVersion }),
  };
}

export class MinecraftContent {
  private readonly catalog: MinecraftContentCatalog;

  constructor(
    private readonly root: string,
    private readonly access: Access,
    requests: ModrinthRequests,
  ) {
    this.catalog = new MinecraftContentCatalog(requests);
  }

  private async run<T>(id: string, kind: MinecraftContentKind, work: (target: Target) => Promise<T>) {
    minecraftContentKind(kind);
    return this.access(pathnameId(id), async (game, readPack, selection) => {
      if (game !== join(this.root, 'instances', id, 'game') || !(await directory(this.root))) throw new Error(unsafe);
      return work({ id, kind, game, readPack, selection });
    });
  }

  private external(path: string) {
    if (
      !isAbsolute(path) ||
      resolve(path) !== path ||
      pathOverlaps(this.root, path) ||
      (process.platform === 'win32' && !/^[a-z]:\\/iu.test(path))
    ) {
      throw new Error('Choose a local ZIP outside the Launcher data folder.');
    }
  }

  read(id: string, kind: MinecraftContentKind) {
    return this.run(id, kind, async (target) => list(await snapshot(target)));
  }

  inspect(id: string, kind: MinecraftContentKind, source: string, signal: AbortSignal) {
    return this.run(id, kind, async (target) => {
      this.external(source);
      return review(await snapshot(target), kind, source, signal);
    });
  }

  install(id: string, kind: MinecraftContentKind, source: string, revision: string, signal: AbortSignal) {
    return this.run(id, kind, async (target) => {
      this.external(source);
      signal.throwIfAborted();
      const tree = await snapshot(target);
      const stage = join(dirname(target.game), '.content-' + randomUUID() + '.tmp');
      const handle = await open(stage, 'wx', 0o600);
      let created: BigIntStats | undefined;
      try {
        created = await handle.stat({ bigint: true });
        const checked = await review(tree, kind, source, signal, handle);
        if (checked.revision !== revision) throw new Error(changed);
        await handle.sync();
        const staged = await handle.stat({ bigint: true });
        if (!regular(staged) || staged.size !== BigInt(checked.preview.bytes)) throw new Error(changed);
        await handle.close();
        if ((await hashArtifactFile(stage, checked.preview.bytes, 'sha256', signal)) !== checked.preview.sha256)
          throw new Error(changed);
        await commit(target, tree, checked.preview.name, stage, staged, signal);
      } finally {
        await handle.close();
        const leftover = await infoAt(stage);
        if (created && regular(leftover) && identity(created) === identity(leftover)) await unlink(stage);
      }
    });
  }

  private selection(id: string, kind: MinecraftContentKind, signal: AbortSignal) {
    return this.run(id, kind, async (target) => {
      signal.throwIfAborted();
      return scope(target);
    });
  }

  async search(id: string, kind: MinecraftContentKind, query: string, cursor: string | undefined, signal: AbortSignal) {
    return this.catalog.search(await this.selection(id, kind, signal), query, cursor, signal);
  }

  async versions(
    id: string,
    kind: MinecraftContentKind,
    projectId: string,
    cursor: string | undefined,
    signal: AbortSignal,
  ) {
    return this.catalog.versions(await this.selection(id, kind, signal), projectId, cursor, signal);
  }

  private async onlineReview(
    id: string,
    kind: MinecraftContentKind,
    projectId: string,
    versionId: string,
    signal: AbortSignal,
  ) {
    const selected = await this.selection(id, kind, signal);
    const { preview, artifact } = await this.catalog.exact(selected, projectId, versionId, signal);
    const { name } = preview.release;
    if (!portable(name)) throw new Error('This release uses an unsafe ZIP file name.');
    requireClientPath(kind + '/' + name, 'download');
    return this.run(id, kind, async (target) => {
      signal.throwIfAborted();
      if (hash(scope(target)) !== hash(selected)) throw new Error(changed);
      const tree = await snapshot(target);
      vacant(tree, name);
      signal.throwIfAborted();
      return { preview, artifact, revision: hash(tree.base, preview, artifact) };
    });
  }

  async inspectOnline(
    id: string,
    kind: MinecraftContentKind,
    projectId: string,
    versionId: string,
    signal: AbortSignal,
  ) {
    const { preview, revision } = await this.onlineReview(id, kind, projectId, versionId, signal);
    return { preview, revision };
  }

  async installOnline(
    id: string,
    kind: MinecraftContentKind,
    projectId: string,
    versionId: string,
    revision: string,
    signal: AbortSignal,
  ) {
    // Network waits stay outside the game lock. Check the locked destination again after downloading.
    const checked = await this.onlineReview(id, kind, projectId, versionId, signal);
    if (checked.revision !== revision)
      throw new Error('The release or destination changed. Review the Modrinth release again.');
    const { preview, artifact } = checked;
    const { name } = preview.release;
    signal.throwIfAborted();
    const parent = await directory(this.root);
    if (!parent) throw new Error(unsafe);
    const folder = await mkdtemp(join(this.root, '.content-download-'));
    const created = await directory(folder, parent.dev);
    if (!created) throw new Error(unsafe);
    const stage = join(folder, randomUUID() + '.tmp');
    const ownsFolder = async () => {
      const current = await directory(folder, parent.dev);
      return current && identity(created) === identity(current);
    };
    let source: BigIntStats | undefined;
    let occupied = false;
    try {
      await this.catalog.download(artifact, stage, signal);
      signal.throwIfAborted();
      if (!(await ownsFolder())) throw new Error(changed);
      source = await sourceFile(stage);
      if (source.size !== BigInt(artifact.size)) throw new Error(changed);
      const reviewed = await reviewZip(stage, kind, signal, undefined, preview.sha512);
      if (stamp(reviewed.source) !== stamp(source)) throw new Error(changed);
      await this.run(id, kind, async (target) => {
        signal.throwIfAborted();
        const tree = await snapshot(target);
        if (
          hash(tree.base, preview, artifact) !== revision ||
          target.selection.version !== preview.gameVersion ||
          target.selection.loader !== preview.loader ||
          minecraftLoaderVersion(target.selection) !== preview.loaderVersion ||
          !(await ownsFolder())
        )
          throw new Error(changed);
        await commit(target, tree, name, stage, reviewed.source, signal);
      });
    } catch (error) {
      occupied = error instanceof Error && 'code' in error && error.code === 'EEXIST';
      signal.throwIfAborted();
      if (error instanceof Error && 'path' in error)
        throw new Error('Could not stage this download. Check free space and folder access.');
      throw error;
    } finally {
      if (await ownsFolder()) {
        const leftover = await infoAt(stage);
        if (!occupied && regular(leftover) && (!source || stamp(source) === stamp(leftover))) await unlink(stage);
        await rmdir(folder).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOTEMPTY') throw error;
        });
      }
    }
  }

  setEnabled(id: string, kind: MinecraftContentKind, name: string, enabled: boolean, revision: string) {
    return this.run(id, kind, async (target) => {
      if (typeof enabled !== 'boolean' || !zipName.test(name) || !portable(name) || disabled.test(name) !== enabled)
        throw new Error('Choose an available or disabled ZIP from this folder.');
      const tree = await snapshot(target);
      if (tree.reserved.has(key(name))) throw new Error('Use Packs to manage files supplied by a modpack.');
      const source = join(tree.folder, name);
      const file = await infoAt(source);
      if (
        !tree.dir ||
        !tree.entries.includes(name) ||
        tree.counts.get(key(name)) !== 1 ||
        !regular(file) ||
        file.dev !== tree.dir.dev ||
        hash(tree.base, name, stamp(file)) !== revision
      )
        throw new Error(changed);
      if (enabled) await reviewZip(source, kind, new AbortController().signal);
      const current = await snapshot(target);
      const original = await infoAt(source);
      if (
        current.base !== tree.base ||
        current.counts.get(key(name)) !== 1 ||
        !regular(original) ||
        stamp(file) !== stamp(original)
      )
        throw new Error(changed);
      const next = enabled ? name.replace(disabled, '') : name + '.disabled';
      await publish(source, original, join(tree.folder, next), tree.dir);
    });
  }

  openFolder(id: string, kind: MinecraftContentKind, openPath: (path: string) => Promise<string>) {
    return this.run(id, kind, async (target) => {
      const tree = await snapshot(target);
      const current = await directory(tree.folder, tree.instance.dev);
      if (!tree.dir || !current || identity(current) !== identity(tree.dir)) throw new Error(changed);
      if (await openPath(tree.folder)) throw new Error('Could not open the pack folder.');
    });
  }
}
