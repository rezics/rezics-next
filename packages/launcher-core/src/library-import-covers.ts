import type { SteamCoverPreview } from '@rezics/launcher-contract';
import { opendir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { boundaryFor, checkedFolder, readLibraryFile } from './library-import-scan.ts';

const names = [
  'library_600x900_2x.jpg',
  'library_600x900.jpg',
  'library_capsule.jpg',
  'library_600x900_2x.png',
  'library_600x900.png',
  'library_capsule.png',
];
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

// Reject oversized frames before a renderer decoder sees any compressed data.
function portrait(width: number, height: number) {
  return width > 0 && height > width && height <= 2048 && width * 2 >= height;
}

function imageType(data: Buffer) {
  if (data.length < 32) return;
  if (data.subarray(0, 16).equals(png) && data.toString('ascii', data.length - 8, data.length - 4) === 'IEND') {
    if (portrait(data.readUInt32BE(16), data.readUInt32BE(20))) return 'image/png';
    return;
  }
  if (data.readUInt16BE(0) !== 0xffd8 || data.readUInt16BE(data.length - 2) !== 0xffd9) return;
  let i = 2;
  while (i + 9 < data.length && i < 65536) {
    if (data[i] !== 0xff) return;
    const tag = data[i + 1];
    const length = data.readUInt16BE(i + 2);
    if (length < 2 || i + length + 2 > data.length) return;
    if (tag === 0xc0 || tag === 0xc1 || tag === 0xc2) {
      if (length >= 11 && portrait(data.readUInt16BE(i + 7), data.readUInt16BE(i + 5))) return 'image/jpeg';
      return;
    }
    if (tag === 0xda || tag === 0xd9) return;
    i += 2 + length;
  }
}

export async function readSteamCovers(
  cache: string,
  dataDir: string,
  selected: { id: number; app: string }[],
  signal: AbortSignal,
): Promise<SteamCoverPreview> {
  signal.throwIfAborted();
  if (
    basename(cache).toLowerCase() !== 'librarycache' ||
    basename(dirname(cache)).toLowerCase() !== 'appcache' ||
    !selected.length ||
    selected.length > 128 ||
    selected.some(({ app }) => !/^[1-9]\d{0,9}$/.test(app))
  ) {
    throw new Error('Choose the librarycache folder in Steam’s appcache folder.');
  }
  const boundary = await boundaryFor(cache, dataDir);
  const result: SteamCoverPreview = { covers: [], limited: false };
  let bytes = 0;
  let entries = 0;
  let folders = 0;
  const maxBytes = 12 * 1024 ** 2;
  const reserve = (size: number) => {
    if (bytes + size > maxBytes) {
      result.limited = true;
      return false;
    }
    bytes += size;
    return true;
  };

  async function inspect(id: number, folder: string, prefix = '') {
    if (++folders > 512) {
      result.limited = true;
      return false;
    }
    await checkedFolder(boundary, folder);
    for (const name of names) {
      signal.throwIfAborted();
      const file = join(folder, prefix + name);
      const data = await readLibraryFile(boundary, file, 2 * 1024 ** 2, reserve).catch(() => null);
      if (!data) continue;
      const mime = imageType(data);
      if (mime) {
        result.covers.push({ id, mime, base64: data.toString('base64') });
        return true;
      }
    }
    return false;
  }

  async function find(id: number, app: string) {
    const folder = join(boundary.root, app);
    if (await inspect(id, folder)) return true;
    const contents = await opendir(folder);
    let count = 0;
    for await (const entry of contents) {
      signal.throwIfAborted();
      if (++count > 64 || ++entries > 2048 || folders >= 512) {
        result.limited = true;
        break;
      }
      if (!entry.isDirectory() || !/^[a-f0-9]{40}$/i.test(entry.name)) continue;
      if (await inspect(id, join(folder, entry.name)).catch(() => false)) return true;
    }
    return false;
  }

  // Never enumerate the cache root. Access only reviewed app IDs and exact portrait filenames.
  for (const { id, app } of selected) {
    signal.throwIfAborted();
    if (bytes >= maxBytes || folders >= 512) {
      result.limited = true;
      break;
    }
    if (await find(id, app).catch(() => false)) continue;
    await inspect(id, boundary.root, app + '_').catch(() => false);
  }
  signal.throwIfAborted();
  return result;
}
