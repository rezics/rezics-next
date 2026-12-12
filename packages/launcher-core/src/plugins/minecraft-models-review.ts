import type { MinecraftModelProvider } from '@rezics/launcher-contract';
import { type BigIntStats, constants } from 'node:fs';
import { lstat, open, realpath, type FileHandle } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { relative } from 'node:path';
import { crc32 } from 'node:zlib';
import { isMissing } from '../storage.ts';
import { withZipFile } from '../zip-read.ts';
import { PackPaths } from './modrinth-pack-format.ts';

export const changed = 'The resource, mod or instance changed. Refresh and review it again.';
export const unsafe = 'Use a local resource without links, mounted folders or unsafe paths.';
export const maxModelBytes = 256 * 1024 ** 2;
const invalid =
  'Choose a data ZIP with safe paths, valid checksums and no links, encrypted entries or executable files.';
const missing = 'Choose a model ZIP with ysm.json and its player assets, or main.json, arm.json and a PNG at the root.';

export async function infoAt(path: string) {
  return lstat(path, { bigint: true }).catch((error: unknown) => {
    if (!isMissing(error)) throw error;
    return undefined;
  });
}

export function identity(info: BigIntStats) {
  return [info.dev, info.ino].join('/');
}

export function stamp(info: BigIntStats) {
  return [identity(info), info.size, info.mtimeNs, info.ctimeNs, info.nlink].join('/');
}

export function regular(info?: BigIntStats): info is BigIntStats {
  return !!info?.isFile() && info.ino !== 0n && info.nlink === 1n;
}

export async function regularSource(path: string) {
  const info = await infoAt(path);
  if (!regular(info) || relative(path, await realpath(path))) throw new Error(unsafe);
  if (info.size < 1n || info.size > BigInt(maxModelBytes)) throw new Error('Choose a nonempty file up to 256 MiB.');
  return info;
}

function display(value: unknown) {
  if (typeof value !== 'string' || value.length > 120 || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value))
    return;
  return value.trim() || undefined;
}

function descriptor(data: Buffer | undefined, files: Set<string>) {
  if (!data) {
    if (files.has('main.json') && files.has('arm.json') && [...files].some((name) => /^[^/]+\.png$/iu.test(name)))
      return {};
    throw new Error(missing);
  }
  let parsed;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
  } catch {
    throw new Error(missing);
  }
  // Check auxiliary references as well as the required assets. Never resolve them on the host.
  const pending: unknown[] = [parsed?.files];
  while (pending.length) {
    const item = pending.pop();
    if (typeof item === 'string' && /^(?:[a-z]:|[\\/])|(?:^|[\\/])\.\.(?:[\\/]|$)/iu.test(item))
      throw new Error(missing);
    if (item && typeof item === 'object') {
      for (const child of Object.values(item)) pending.push(child);
    }
  }
  const player = parsed?.files?.player;
  const textures: unknown = player?.texture;
  const models = [player?.model?.main, player?.model?.arm];
  if (
    !models.every((path) => typeof path === 'string' && path.endsWith('.json') && files.has(path)) ||
    !Array.isArray(textures) ||
    !textures.length ||
    !textures.every((item) => {
      const path = typeof item === 'string' ? item : item?.uv;
      return typeof path === 'string' && path.endsWith('.png') && files.has(path);
    })
  )
    throw new Error(missing);
  const title = display(parsed.metadata?.name);
  const authors: string[] = [];
  if (Array.isArray(parsed.metadata?.authors)) {
    for (const author of parsed.metadata.authors.slice(0, 8)) {
      const name = display(author?.name);
      if (name) authors.push(name);
    }
  }
  return { ...(title && { title }), ...(authors.length && { authors }) };
}

async function inspectZip(path: string, ysm: boolean, signal: AbortSignal) {
  try {
    return await withZipFile(path, async (zip) => {
      const central = Number(zip.readEntryCursor);
      if (
        !zip.entryCount ||
        zip.entryCount > 8192 ||
        zip.fileSize > maxModelBytes ||
        !Number.isSafeInteger(central) ||
        central <= 0 ||
        central >= zip.fileSize
      )
        throw new Error(invalid);
      const names = new PackPaths();
      const files = new Set<string>();
      const ranges: [number, number][] = [];
      let total = 0;
      let entries = 0;
      let metadata: Buffer | undefined;
      for await (const entry of zip.eachEntry()) {
        signal.throwIfAborted();
        const name = entry.fileName;
        const folder = name.endsWith('/');
        const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
        total += entry.uncompressedSize;
        if (
          (mode && mode !== (folder ? 0x4000 : 0x8000)) ||
          entry.externalFileAttributes & 0x400 ||
          (!folder && entry.externalFileAttributes & 0x10) ||
          (folder && entry.uncompressedSize) ||
          entry.generalPurposeBitFlag & 0x41 ||
          ![0, 8].includes(entry.compressionMethod) ||
          !entry.fileNameRaw.equals(Buffer.from(name)) ||
          !Number.isSafeInteger(entry.compressedSize) ||
          !Number.isSafeInteger(entry.relativeOffsetOfLocalHeader) ||
          !Number.isSafeInteger(entry.uncompressedSize) ||
          total > 512 * 1024 ** 2 ||
          /[\u202a-\u202e\u2066-\u2069\ufffd]/u.test(name) ||
          /(?:^|\/)(?:auth|cache|export|builtin|private)(?:\/|$)/iu.test(name) ||
          /\.(?:jar|class|exe|dll|bat|cmd|ps1|sh|msi|com|lnk|url|so|dylib|js|vbs|scr|zip|ysm|rar|7z|mrpack)$/iu.test(
            name,
          )
        ) {
          throw new Error(invalid);
        }
        names.add(folder ? name.slice(0, -1) : name, folder);
        const local = await zip.readLocalFileHeaderPromise(entry);
        if (
          !local.fileName.equals(entry.fileNameRaw) ||
          local.generalPurposeBitFlag !== entry.generalPurposeBitFlag ||
          local.compressionMethod !== entry.compressionMethod ||
          local.fileDataStart + entry.compressedSize > central ||
          (!(local.generalPurposeBitFlag & 8) &&
            (local.crc32 !== entry.crc32 ||
              local.compressedSize !== entry.compressedSize ||
              local.uncompressedSize !== entry.uncompressedSize))
        )
          throw new Error(invalid);
        ranges.push([entry.relativeOffsetOfLocalHeader, local.fileDataStart + entry.compressedSize]);
        if (folder) continue;
        entries++;
        const readManifest = ysm && name === 'ysm.json';
        if (readManifest && entry.uncompressedSize > 512 * 1024) throw new Error(missing);
        let size = 0;
        let checksum = 0;
        const chunks: Buffer[] = [];
        for await (const chunk of await zip.openReadStreamPromise(entry)) {
          signal.throwIfAborted();
          size += chunk.length;
          if (size > entry.uncompressedSize) throw new Error(invalid);
          checksum = crc32(chunk, checksum);
          if (readManifest) chunks.push(chunk);
        }
        if (size !== entry.uncompressedSize || checksum !== entry.crc32) throw new Error(invalid);
        if (readManifest) metadata = Buffer.concat(chunks);
        if (size) files.add(name);
      }
      let end = 0;
      for (const [start, next] of ranges.sort(([a], [b]) => a - b)) {
        if (start < end) throw new Error(invalid);
        end = next;
      }
      if (!files.size) throw new Error(invalid);
      return { entries, ...(ysm && descriptor(metadata, files)) };
    });
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof Error && error.message === missing) throw error;
    throw new Error(invalid);
  }
}

// Never decode a proprietary .ysm package, extract archive contents or execute any resource.
export async function inspectResource(
  path: string,
  provider: MinecraftModelProvider,
  format: 'ysm' | 'zip',
  signal: AbortSignal,
  output?: FileHandle,
  disabling = false,
) {
  signal.throwIfAborted();
  const original = await regularSource(path);
  const details = format === 'zip' && !disabling ? await inspectZip(path, provider.format === 'ysm', signal) : {};
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  const digest = createHash('sha256');
  let bytes = 0;
  try {
    if (stamp(await handle.stat({ bigint: true })) !== stamp(original)) throw new Error(changed);
    const chunk = Buffer.allocUnsafe(256 * 1024);
    while (bytes < Number(original.size)) {
      signal.throwIfAborted();
      const { bytesRead } = await handle.read(chunk, 0, Math.min(chunk.length, Number(original.size) - bytes), bytes);
      if (!bytesRead) throw new Error(changed);
      digest.update(chunk.subarray(0, bytesRead));
      if (output) {
        let offset = 0;
        while (offset < bytesRead) {
          const { bytesWritten } = await output.write(chunk, offset, bytesRead - offset, bytes + offset);
          if (!bytesWritten) throw new Error(changed);
          offset += bytesWritten;
        }
      }
      bytes += bytesRead;
    }
    if (
      stamp(await handle.stat({ bigint: true })) !== stamp(original) ||
      stamp(await regularSource(path)) !== stamp(original)
    ) {
      throw new Error(changed);
    }
    return { original, details: { ...details, bytes, sha256: digest.digest('hex') } };
  } finally {
    await handle.close();
  }
}
