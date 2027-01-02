import { isVisualNovelSaveRoot } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, open, readdir, readFile, writeFile, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { inspectLocalSaveBytes, LocalSaveGuard, readLocalSaveFile } from './local-cloud-save.ts';
import { validateManifest } from './save-bundles.ts';
import { isPortableSaveName } from './saved-worlds.ts';
import { portableSaveLimits } from './save-tree.ts';

const directory = 0xffffffff;
const maxHeader = 1024 ** 2;
const maxBytes = 2 * 1024 ** 3;
const invalid = 'The private backup is damaged or has a different save scope.';
type Scope = {
  profileId: string;
  kind: 'minecraft-world' | 'vn-save' | 'local-save';
  nativeScope?: string | null;
  worldId: string | null;
};

export function cloudWorldId(name: string) {
  return createHash('sha256').update(name.normalize('NFC')).digest('hex');
}

// Strip player labels, local pins and mod or pack names, even if a source manifest was hand-edited.
function portableManifest(value: unknown, scope: Scope) {
  const { format, version, snapshot, roots, nativeScope } = validateManifest(value);
  if (nativeScope !== (scope.nativeScope ?? undefined) || (nativeScope && scope.kind !== 'local-save'))
    throw new Error(invalid);
  const { minecraft, selection, files, bytes, createdAt } = snapshot;
  if (bytes > maxBytes || !/^[A-Za-z0-9_-]{1,128}$/u.test(scope.profileId)) throw new Error(invalid);
  if (scope.kind === 'minecraft-world') {
    if (
      !minecraft ||
      !selection ||
      cloudWorldId(selection.id) !== scope.worldId ||
      !isPortableSaveName(minecraft.version) ||
      (minecraft.loaderVersion !== undefined && !isPortableSaveName(minecraft.loaderVersion))
    )
      throw new Error(invalid);
  } else if (
    scope.worldId !== null ||
    minecraft ||
    selection ||
    (scope.kind === 'local-save'
      ? roots.length !== 1 || roots[0]?.id !== 'selected' || files === 0 || bytes === 0
      : scope.kind !== 'vn-save' || !roots.every((root) => isVisualNovelSaveRoot(root.id)))
  ) {
    throw new Error(invalid);
  }
  return {
    format,
    version,
    ...(nativeScope && { nativeScope }),
    roots,
    snapshot: {
      files,
      bytes,
      createdAt,
      ...(minecraft && { minecraft: { ...minecraft, mods: [] }, selection }),
    },
  };
}

// V1 frames a native portable backup without absolute paths, timestamps from staging or compression.
// A big-endian header length and JSON precede one tree per manifest root. Each record has a one-byte
// UTF-8 name length, name and uint32 file length (0xffffffff opens a directory). Zero name length ends a tree.
export async function encodeCloudSave(folder: string, scope: Scope, signal: AbortSignal) {
  const header = join(folder, 'backup.json');
  const info = await lstat(header);
  if (
    !(await lstat(folder)).isDirectory() ||
    !(await lstat(join(folder, 'data'))).isDirectory() ||
    !info.isFile() ||
    info.nlink !== 1 ||
    info.size > maxHeader
  )
    throw new Error(invalid);
  const manifest = portableManifest(JSON.parse(await readFile(header, 'utf8')), scope);
  // A VN can also have a "selected" root. Bind local saves explicitly without changing existing archive digests.
  const local = scope.kind === 'local-save';
  const kind = local ? scope.kind : undefined;
  const metadata = Buffer.from(
    JSON.stringify({
      version: 1,
      profileId: scope.profileId,
      kind,
      manifest,
    }),
  );
  const files: { name: string; bytes: number }[] = [];
  if (metadata.length > maxHeader) throw new Error(invalid);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(metadata.length);
  async function* tree(
    path: string,
    depth: number,
    guard: LocalSaveGuard | undefined,
    prefix = '',
  ): AsyncGenerator<Buffer> {
    signal.throwIfAborted();
    if (depth > portableSaveLimits.depth || !(await lstat(path)).isDirectory()) throw new Error(invalid);
    const names = new Set<string>();
    for (const name of (await readdir(path)).sort()) {
      signal.throwIfAborted();
      const key = name.normalize('NFC').toUpperCase();
      if (!isPortableSaveName(name) || names.has(key) || ++entries > portableSaveLimits.entries)
        throw new Error(invalid);
      names.add(key);
      const child = join(path, name);
      const stat = await lstat(child);
      if (!stat.isDirectory() && (!stat.isFile() || stat.size > maxBytes)) throw new Error(invalid);
      guard?.entry(name, stat.isDirectory(), depth, stat.size);
      const frame = Buffer.alloc(Buffer.byteLength(name) + 5);
      frame[0] = frame.write(name, 1);
      frame.writeUInt32BE(stat.isDirectory() ? directory : stat.size, frame.length - 4);
      yield frame;
      if (stat.isDirectory()) {
        const nested = prefix + name + '/';
        if (local) files.push({ name: nested, bytes: 0 });
        yield* tree(child, depth + 1, guard, nested);
      } else if (local) {
        files.push({ name: prefix + name, bytes: stat.size });
        yield* readLocalSaveFile(child, stat, signal);
      } else yield* createReadStream(child, { signal });
    }
    yield Buffer.from([0]);
  }
  let entries = 0;
  async function* content() {
    entries = 0;
    files.length = 0;
    yield length;
    yield metadata;
    const guard = local ? new LocalSaveGuard() : undefined;
    for (const { id } of manifest.roots) yield* tree(join(folder, 'data', id), 0, guard);
    guard?.finish();
  }
  return { roots: manifest.roots, files, content };
}

// Only decode a verified download in a new private folder. Native import checks all root hashes
// and receiving-game rules again before publishing the snapshot to local history.
export async function decodeCloudSave(
  file: FileHandle,
  folder: string,
  scope: Scope & { savedAt?: string; gameVersion?: string | null },
  generation: number,
  signal: AbortSignal,
) {
  const info = await file.stat();
  const { size } = info;
  if (!info.isFile() || info.nlink !== 1 || size > maxBytes || !(await lstat(folder)).isDirectory())
    throw new Error(invalid);
  let offset = 0;
  const buffer = Buffer.alloc(maxHeader);
  async function take(count: number) {
    signal.throwIfAborted();
    if (offset + count > size || count > buffer.length) throw new Error(invalid);
    let received = 0;
    while (received < count) {
      const { bytesRead } = await file.read(buffer, received, count - received, offset);
      if (!bytesRead) throw new Error(invalid);
      received += bytesRead;
      offset += bytesRead;
    }
    return buffer.subarray(0, count);
  }
  const headerLength = (await take(4)).readUInt32BE();
  const header = JSON.parse((await take(headerLength)).toString('utf8'));
  const local = scope.kind === 'local-save';
  if (header?.version !== 1 || header.profileId !== scope.profileId || header.kind !== (local ? scope.kind : undefined))
    throw new Error(invalid);
  const manifest = portableManifest(header.manifest, scope);
  if (
    (scope.savedAt !== undefined && scope.savedAt !== manifest.snapshot.createdAt) ||
    (scope.gameVersion !== undefined &&
      manifest.snapshot.minecraft &&
      scope.gameVersion !== manifest.snapshot.minecraft.version)
  )
    throw new Error(invalid);
  const guard = local ? new LocalSaveGuard() : undefined;
  const decoder = new TextDecoder('utf8', { fatal: true, ignoreBOM: true });
  let entries = 0;
  async function tree(path: string, depth: number) {
    if (depth > portableSaveLimits.depth) throw new Error(invalid);
    await mkdir(path, { mode: 0o700 });
    const names = new Set<string>();
    for (;;) {
      const length = (await take(1)).readUInt8();
      if (length === 0) return;
      const name = decoder.decode(await take(length));
      const key = name.normalize('NFC').toUpperCase();
      if (!isPortableSaveName(name) || names.has(key) || ++entries > portableSaveLimits.entries)
        throw new Error(invalid);
      names.add(key);
      const child = join(path, name);
      let remaining = (await take(4)).readUInt32BE();
      guard?.entry(name, remaining === directory, depth, remaining);
      if (remaining === directory) await tree(child, depth + 1);
      else {
        const inspect = local ? inspectLocalSaveBytes() : undefined;
        const output = await open(child, 'wx', 0o600);
        try {
          while (remaining) {
            const chunk = await take(Math.min(remaining, buffer.length));
            inspect?.(chunk);
            await output.writeFile(chunk);
            remaining -= chunk.length;
          }
        } finally {
          await output.close();
        }
      }
    }
  }
  await mkdir(join(folder, 'data'), { mode: 0o700 });
  for (const root of manifest.roots) await tree(join(folder, 'data', root.id), 0);
  guard?.finish();
  if (offset !== size) throw new Error(invalid);
  const snapshot = { ...manifest.snapshot, label: 'REZICS backup #' + generation };
  await writeFile(join(folder, 'backup.json'), JSON.stringify({ ...manifest, snapshot }), { flag: 'wx', mode: 0o600 });
}
