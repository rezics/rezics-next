import { constants, type BigIntStats } from 'node:fs';
import { lstat, open, realpath, type FileHandle } from 'node:fs/promises';
import { extname, isAbsolute, resolve } from 'node:path';

export type OpenCollectionExportResult = 'opened' | 'cancelled' | 'invalid' | 'unavailable';

type CollectionExportHost = {
  selectFile: () => Promise<string | undefined>;
  openPath: (path: string) => Promise<string>;
};

const maximumExportBytes = 4 * 1024 * 1024;
const readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

export async function openCollectionExport({
  selectFile,
  openPath,
}: CollectionExportHost): Promise<OpenCollectionExportResult> {
  let path: string | undefined;
  try {
    path = await selectFile();
  } catch {
    return 'unavailable';
  }
  if (path === undefined) return 'cancelled';
  if (!isLocalExportPath(path)) return 'invalid';

  let file: FileHandle | undefined;
  try {
    if (!samePath(path, await realpath(path))) return 'invalid';
    const selected = await lstat(path, { bigint: true });
    if (!selected.isFile() || selected.size === 0n || selected.size > BigInt(maximumExportBytes)) return 'invalid';
    file = await open(path, readFlags);
    if (!sameFile(selected, await file.stat({ bigint: true }))) return 'invalid';

    const bytes = Buffer.alloc(Number(selected.size));
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (bytesRead === 0) return 'invalid';
      offset += bytesRead;
    }
    const content: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!isCollectionDocument(content)) return 'invalid';
    if (!samePath(path, await realpath(path)) || !sameFile(selected, await lstat(path, { bigint: true })))
      return 'invalid';

    // The system file handler resolves the selected path again at handoff.
    try {
      return (await openPath(path)) === '' ? 'opened' : 'unavailable';
    } catch {
      return 'unavailable';
    }
  } catch {
    return 'invalid';
  } finally {
    await file?.close().catch(() => undefined);
  }
}

function isLocalExportPath(path: string): boolean {
  if (!isAbsolute(path) || path.startsWith('//') || extname(path).toLowerCase() !== '.jsonld') return false;
  if (process.platform === 'win32' && (!/^[a-z]:[\\/]/i.test(path) || path.indexOf(':', 2) >= 0)) return false;
  return samePath(path, resolve(path));
}

function samePath(first: string, second: string): boolean {
  if (process.platform === 'win32') {
    return (
      first.slice(0, 2).toUpperCase() === second.slice(0, 2).toUpperCase() &&
      first.slice(2).replaceAll('/', '\\') === second.slice(2).replaceAll('/', '\\')
    );
  }
  return first === second;
}

function sameFile(selected: BigIntStats, current: BigIntStats): boolean {
  return (
    current.isFile() &&
    selected.dev === current.dev &&
    selected.ino === current.ino &&
    selected.size === current.size &&
    selected.mtimeNs === current.mtimeNs &&
    selected.ctimeNs === current.ctimeNs
  );
}

function isCollectionDocument(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    value['@context'] === 'https://schema.org' &&
    value['@type'] === 'ItemList' &&
    value.itemListOrder === 'https://schema.org/ItemListOrderAscending' &&
    Array.isArray(value.itemListElement) &&
    value.numberOfItems === value.itemListElement.length &&
    value.itemListElement.every(
      (item: unknown, index: number) =>
        isRecord(item) && item['@type'] === 'ListItem' && item.position === index + 1 && isWebAddress(item.url),
    )
  );
}

function isWebAddress(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const url = URL.parse(value);
  return !!url && (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
