import type { LibraryImportGame } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { constants, type BigIntStats } from 'node:fs';
import { lstat, open, opendir, realpath, statfs } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { parseSteamManifest } from './library-import-steam.ts';

const windows = process.platform === 'win32';
const limits = { depth: 4, entries: 8192, folders: 512, candidates: 256, manifests: 24, bytes: 2 * 1024 * 1024 };
const unsafe = /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u;
const privateName =
  /(?:password|passwd|credential|secret|token|loginusers|ssfn|privatekey|id_rsa|id_ed25519|wallet|keychain|\.vault|\.ssh|\.gnupg)/i;
const ignoredFolder =
  /^(?:_?redist(?:ributables?)?|_commonredist|installer|installers|support|prereqs|directx|vcredist|userdata|config|cache|logs|node_modules|__macosx|saves?|launcher|crashreporter)$/i;
const helper =
  /(?:unins|setup|install|launch|crash|reporter|helper|bootstrap|updat|patcher|redist|vcredist|directx|prereq|diagnostic|anti.?cheat|battleye|feedback|benchmark|dedicatedserver|webview|unityplayer|cefsubprocess|repair|configur|configtool|steamservice|steamerror)/i;

export function libraryExecutableKey(path: string) {
  return windows ? resolve(path).toLowerCase() : resolve(path);
}

export function safeLibrarySegment(name: string, ancestor = false) {
  return (
    name.length > 0 &&
    name.length <= 255 &&
    !unsafe.test(name) &&
    !privateName.test(name) &&
    (ancestor || !name.startsWith('.')) &&
    !/^ |[. ]$|[\\/:*?"<>|]/u.test(name) &&
    !/^(?:nul|prn|con|aux|com\d|lpt\d)(?:\.|$)/i.test(name)
  );
}

export function validLibraryName(name: string) {
  return name.length <= 120 && !!name.trim() && !unsafe.test(name);
}

export function libraryGameBinary(name: string) {
  return !/editor/i.test(basename(name, extname(name))) && localDesktopBinary(name);
}

export function localDesktopBinary(name: string) {
  const extension = extname(name).toLowerCase();
  const stem = basename(name, extname(name));
  if (
    !safeLibrarySegment(name) ||
    helper.test(stem) ||
    /^(steam|steamcmd|start|launch|cmd|powershell|rundll32|msiexec|regedit|wscript|cscript|javaw?|python\d*|node)$/i.test(
      stem,
    )
  )
    return false;
  return windows ? extension === '.exe' : ['', '.appimage', '.x86_64', '.x86', '.aarch64'].includes(extension);
}

type Boundary = { root: string; device: bigint; dataDir: string };

function inside(folder: string, file: string) {
  const path = relative(folder, file);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

function unavailable(): never {
  throw new Error('Choose a local game folder without links, outside Library storage.');
}

// Check each component before descending, including ancestors of the picker selection.
async function directory(path: string, boundary?: Boundary) {
  const stats = await lstat(path, { bigint: true });
  if (
    !stats.isDirectory() ||
    (boundary && stats.dev !== boundary.device) ||
    libraryExecutableKey(await realpath(path)) !== libraryExecutableKey(path)
  )
    unavailable();
  return stats;
}

export async function boundaryFor(root: string, dataDir: string): Promise<Boundary> {
  if (
    !isAbsolute(root) ||
    root.length > 1024 ||
    /^[\\/]{2}/.test(root) ||
    (windows && !/^[a-z]:[\\/]/i.test(root)) ||
    root.split(/[\\/]/).includes('..')
  )
    unavailable();
  const absolute = resolve(root);
  const drive = parse(absolute).root;
  if (drive === absolute || inside(dataDir, absolute)) unavailable();
  const parts = absolute.slice(drive.length).split(sep);
  if (parts.length > 64 || !parts.every((part) => safeLibrarySegment(part, true))) unavailable();
  let current = drive;
  let info = await directory(drive);
  for (const part of parts) {
    current = join(current, part);
    info = await directory(current);
  }
  // Restrict Linux scans to common local filesystems. FUSE may be backed by a remote share.
  if (process.platform === 'linux') {
    const local = [
      0xef53,
      0x9123683e,
      0x58465342,
      0xf2f52010, // ext, Btrfs, XFS, F2FS
      0x5346544e,
      0x7366746e,
      0x4d44,
      0x2011bab0, // NTFS, NTFS3, FAT, exFAT
      0x2fc12fc1,
      0x01021994,
      0x794c7630, // ZFS, tmpfs, overlayfs
    ];
    if (!local.includes((await statfs(absolute)).type >>> 0)) unavailable();
  }
  return { root: absolute, dataDir, device: info.dev };
}

export async function checkedFolder(boundary: Boundary, path: string) {
  if (!inside(boundary.root, path) || inside(boundary.dataDir, path)) unavailable();
  let current = boundary.root;
  await directory(current, boundary);
  for (const part of relative(current, path).split(sep)) {
    if (!part) continue;
    if (!safeLibrarySegment(part)) unavailable();
    current = join(current, part);
    await directory(current, boundary);
  }
}

export function fingerprint(stats: BigIntStats) {
  return [stats.dev, stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].join(':');
}

export async function regularFile(boundary: Boundary, path: string) {
  const info = await lstat(path, { bigint: true });
  if (
    !info.isFile() ||
    info.nlink !== 1n ||
    info.dev !== boundary.device ||
    info.size < 1n ||
    libraryExecutableKey(await realpath(path)) !== libraryExecutableKey(path)
  )
    unavailable();
  return info;
}

type SteamManifest = { file: string; digest: string };
export type CandidateRevision = { executable: string; manifest?: SteamManifest };

function manifestDigest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function recheckExecutable(boundary: Boundary, path: string, revision: CandidateRevision) {
  const fresh = await boundaryFor(boundary.root, boundary.dataDir);
  if (fresh.device !== boundary.device || !libraryGameBinary(basename(path))) unavailable();
  if (revision.manifest) {
    const bytes = await readLibraryFile(fresh, revision.manifest.file, 65536, () => true);
    if (manifestDigest(bytes) !== revision.manifest.digest) unavailable();
  }
  await checkedFolder(fresh, parse(path).dir);
  if (fingerprint(await regularFile(fresh, path)) !== revision.executable) unavailable();
}

export async function readLibraryFile(
  boundary: Boundary,
  file: string,
  max: number,
  reserve: (size: number) => boolean,
) {
  const info = await regularFile(boundary, file);
  const size = Number(info.size);
  if (size > max || !reserve(size)) throw new Error('File size limit.');
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    if (fingerprint(await handle.stat({ bigint: true })) !== fingerprint(info)) unavailable();
    const buffer = Buffer.alloc(size);
    const { bytesRead } = await handle.read(buffer, 0, size, 0);
    if (bytesRead !== size || fingerprint(await handle.stat({ bigint: true })) !== fingerprint(info)) unavailable();
    return buffer;
  } finally {
    await handle.close();
  }
}

// One open directory per picker. Buffer the unacknowledged names so cancelling a
// continuation never skips a manifest or rereads previous batches.
export async function steamIndex(root: string, dataDir: string, lifetime: AbortSignal) {
  lifetime.throwIfAborted();
  if (basename(root).toLowerCase() !== 'steamapps')
    throw new Error('Choose the steamapps folder that contains appmanifest files.');
  const boundary = await boundaryFor(root, dataDir).catch(unavailable);
  const identity = await directory(boundary.root, boundary);
  const handle = await opendir(boundary.root);
  let ended = false;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    lifetime.removeEventListener('abort', close);
    void handle.close().catch(() => {});
  };
  lifetime.addEventListener('abort', close, { once: true });
  if (lifetime.aborted) close();
  const pending: { name: string; id: string }[] = [];
  return {
    close,
    async read(signal: AbortSignal) {
      signal.throwIfAborted();
      const current = await directory(boundary.root, boundary);
      if (identity.ino !== current.ino || identity.mtimeNs !== current.mtimeNs)
        throw new Error('The Steam library changed. Choose the folder again.');
      let entries = 0;
      while (!ended && pending.length <= limits.manifests && entries++ < limits.entries) {
        signal.throwIfAborted();
        const entry = await handle.read();
        if (!entry) {
          ended = true;
          close();
          break;
        }
        const match = /^appmanifest_([1-9]\d{0,9})\.acf$/i.exec(entry.name);
        if (entry.isFile() && match) pending.push({ name: entry.name, id: match[1]! });
      }
      signal.throwIfAborted();
      return {
        manifests: pending.slice(0, limits.manifests),
        more: !ended || pending.length > limits.manifests,
        accept: () => pending.splice(0, limits.manifests),
      };
    },
  };
}

export async function scanLibrary(
  root: string,
  dataDir: string,
  signal: AbortSignal,
  manifests?: { name: string; id: string }[],
) {
  signal.throwIfAborted();
  const boundary = await boundaryFor(root, dataDir).catch(unavailable);
  const games: LibraryImportGame[] = [];
  const revisions = new Map<number, CandidateRevision>();
  const steamManifests = new Map<LibraryImportGame, SteamManifest>();
  const warnings = new Set<string>();
  const folders: { path: string; depth: number; game?: LibraryImportGame }[] = [];
  let entries = 0;
  let bytes = 0;
  let limited = false;
  const visited = new Set<string>();

  function enqueue(path: string, depth: number, game?: LibraryImportGame) {
    if (depth > limits.depth || folders.length >= limits.folders || path.length > 1536) {
      limited = true;
      return;
    }
    folders.push({ path, depth, ...(game && { game }) });
  }

  async function steam(name: string, id: string) {
    signal.throwIfAborted();
    try {
      const file = join(boundary.root, name);
      const buffer = await readLibraryFile(boundary, file, 65536, (size) => {
        if (bytes + size > limits.bytes) {
          limited = true;
          return false;
        }
        bytes += size;
        return true;
      });
      const app = parseSteamManifest(new TextDecoder('utf-8', { fatal: true }).decode(buffer), id);
      if (!app.installed) return;
      if (!safeLibrarySegment(app.directory) || ignoredFolder.test(app.directory) || !validLibraryName(app.name))
        unavailable();
      const directory = join(boundary.root, 'common', app.directory);
      const key = libraryExecutableKey(directory);
      if (visited.has(key)) return;
      visited.add(key);
      const game = { directory, name: app.name, steamAppId: id, candidates: [] };
      steamManifests.set(game, { file, digest: manifestDigest(buffer) });
      games.push(game);
      enqueue(directory, 0, game);
    } catch {
      warnings.add('Some Steam manifests were unreadable, unsafe or too large. Check the installation in Steam.');
    }
  }

  if (manifests) {
    for (const { name, id } of manifests) await steam(name, id);
  } else enqueue(boundary.root, 0);
  for (const { path, depth, game } of folders) {
    signal.throwIfAborted();
    const row: LibraryImportGame = game ?? { directory: path, name: basename(path).slice(0, 120), candidates: [] };
    try {
      await checkedFolder(boundary, path);
      const directory = await opendir(path);
      for await (const entry of directory) {
        signal.throwIfAborted();
        if (++entries > limits.entries || revisions.size >= limits.candidates) {
          limited = true;
          break;
        }
        const { name } = entry;
        if (entry.isSymbolicLink() || !safeLibrarySegment(name)) continue;
        const file = join(path, name);
        if (entry.isDirectory() && !ignoredFolder.test(name)) enqueue(file, depth + 1, game);
        if (!entry.isFile() || !libraryGameBinary(name)) continue;
        try {
          const info = await regularFile(boundary, file);
          if (!windows && (info.mode & 0o111n) === 0n) continue;
          const id = revisions.size + 1;
          const manifest = steamManifests.get(row);
          revisions.set(id, { executable: fingerprint(info), ...(manifest && { manifest }) });
          row.candidates.push({ id, executable: file });
        } catch {
          warnings.add('Skipped inaccessible or linked files.');
        }
      }
    } catch {
      signal.throwIfAborted();
      if (path === boundary.root) unavailable();
      warnings.add('Some game folders are missing, inaccessible or linked.');
    }
    if (!game && row.candidates.length) games.push(row);
    if (entries > limits.entries || revisions.size >= limits.candidates) {
      limited = true;
      break;
    }
  }
  signal.throwIfAborted();
  if (limited) warnings.add('Scan limit reached. Choose a smaller game folder to check the rest.');
  for (const game of games) game.candidates.sort((a, b) => a.executable.localeCompare(b.executable));
  games.sort((a, b) => a.name.localeCompare(b.name));
  return { boundary, games, revisions, warnings: [...warnings] };
}
