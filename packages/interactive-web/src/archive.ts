import { Inflate, zipSync } from 'fflate';
import {
  encoder,
  InteractiveWebError,
  MAX_INTERACTIVE_EXPANDED_BYTES,
  MAX_INTERACTIVE_FILES,
  MAX_INTERACTIVE_PATH_BYTES,
  MAX_INTERACTIVE_SOURCE_BYTES,
  type InteractiveWebFile,
} from './contract.ts';

export type SourceFile = { path: string; bytes: Uint8Array<ArrayBuffer> };

function checkZip(ok: unknown): asserts ok {
  if (!ok)
    throw new InteractiveWebError('invalid_archive', 'source.zip', 'Use a valid, unencrypted ZIP with regular files.');
}

function budget(fileCount: number, expanded: number) {
  if (fileCount > MAX_INTERACTIVE_FILES || expanded > MAX_INTERACTIVE_EXPANDED_BYTES) {
    throw new InteractiveWebError(
      'limit_exceeded',
      'source.zip',
      'Use at most 128 files and 16 MiB of expanded source.',
    );
  }
}

// A source path must identify the same file after saving, unpacking and editing on another device.
function validPath(path: string) {
  if (
    !path ||
    path.length > MAX_INTERACTIVE_PATH_BYTES ||
    encoder.encode(path).length > MAX_INTERACTIVE_PATH_BYTES ||
    path.normalize('NFC') !== path ||
    /[\\:%?#*"<>|\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069\ufeff]/u.test(path)
  )
    return false;
  const parts = path.split('/');
  return (
    parts.length <= 16 &&
    parts.every(
      (part) =>
        part && part === part.trim() && !part.endsWith('.') && !/^(?:aux|con|prn|nul|lpt\d|com\d)(?:\.|$)/i.test(part),
    )
  );
}

class PathSet {
  private readonly paths = new Map<string, { path: string; directory: boolean; explicit: boolean }>();
  add(path: string, directory = false) {
    if (!validPath(path)) {
      throw new InteractiveWebError(
        'invalid_path',
        path.slice(0, MAX_INTERACTIVE_PATH_BYTES),
        'Use a portable relative UTF-8 file name.',
      );
    }
    let prefix = '';
    for (const part of path.split('/')) {
      prefix += (prefix ? '/' : '') + part;
      const key = prefix.toLowerCase();
      const previous = this.paths.get(key);
      const explicit = path === prefix;
      const isDirectory = directory || !explicit;
      if (
        previous &&
        (previous.path !== prefix || previous.directory !== isDirectory || (previous.explicit && explicit))
      ) {
        throw new InteractiveWebError('invalid_path', path, 'Choose one unambiguous file or folder name.');
      }
      if (!previous || explicit) this.paths.set(key, { path: prefix, directory: isDirectory, explicit });
    }
  }
}

/** Keep a sole enclosing folder from becoming part of the application entry path. */
function rootFiles(files: SourceFile[]) {
  if (!files.some(({ path }) => path === 'index.html')) {
    const first = files[0]?.path.split('/')[0];
    if (first && files.every(({ path }) => path.startsWith(first + '/'))) {
      for (const file of files) file.path = file.path.slice(first.length + 1);
    }
  }
  if (!files.some(({ path }) => path === 'index.html')) {
    throw new InteractiveWebError('invalid_entry', 'index.html', 'Include index.html at the root of the project.');
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export function collectFiles(files: readonly InteractiveWebFile[]) {
  budget(files.length, 0);
  let expanded = 0;
  const names = new PathSet();
  return rootFiles(
    files.map(({ path, bytes }) => {
      names.add(path);
      expanded += bytes.byteLength;
      budget(files.length, expanded);
      return { path, bytes: new Uint8Array(bytes) };
    }),
  );
}

// ZIP uses local calendar fields. A fixed local midnight gives the same bytes in every time zone.
export function archive(files: readonly SourceFile[]) {
  const entries: Record<string, Uint8Array<ArrayBuffer>> = Object.create(null);
  for (const file of files) entries[file.path] = file.bytes;
  return zipSync(entries, { level: 0, mtime: new Date(2000, 0, 1) });
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

function checksum(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]!;
  return ~crc >>> 0;
}

type Entry = {
  path: string;
  directory: boolean;
  local: number;
  start: number;
  end: number;
  size: number;
  crc: number;
  deflate: boolean;
  descriptor: boolean;
};

function inflate(input: Uint8Array, size: number) {
  // Never accept a prefix truncated to a falsified directory length. A small compressed
  // input window limits temporary expansion until the next callback can reject the entry.
  const data = new Uint8Array(size);
  let length = 0;
  let finished = false;
  const stream = new Inflate((chunk, final) => {
    checkZip(length + chunk.length <= size);
    data.set(chunk, length);
    length += chunk.length;
    finished = final;
  });
  for (let i = 0; i < input.length; i += 2048) stream.push(input.subarray(i, i + 2048), i + 2048 >= input.length);
  checkZip(finished && size === length);
  return data;
}

function unpack(bytes: Uint8Array): SourceFile[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (at: number) => view.getUint16(at, true);
  const dword = (at: number) => view.getUint32(at, true);
  let end = bytes.byteLength - 22;
  const floor = Math.max(0, end - 0xffff);
  while (end >= floor && (dword(end) !== 0x06054b50 || end + 22 + word(end + 20) !== bytes.length)) end--;
  checkZip(end >= floor && dword(end + 4) === 0);
  const count = word(end + 10);
  const central = dword(end + 16);
  checkZip(count === word(end + 8) && central + dword(end + 12) === end);
  if (count > 2 * MAX_INTERACTIVE_FILES)
    throw new InteractiveWebError('limit_exceeded', 'source.zip', 'Too many ZIP records.');

  const names = new PathSet();
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const entries: Entry[] = [];
  let expanded = 0,
    files = 0,
    position = central;
  for (let i = 0; i < count; i++) {
    const header = position;
    checkZip(header + 46 <= end && dword(header) === 0x02014b50 && word(header + 34) === 0);
    const flags = word(header + 8);
    const method = word(header + 10);
    const crc = dword(header + 16),
      compressed = dword(header + 20),
      size = dword(header + 24);
    const nameLength = word(header + 28);
    const local = dword(header + 42);
    position += 46 + nameLength + word(header + 30) + word(header + 32);
    checkZip(position <= end && nameLength <= MAX_INTERACTIVE_PATH_BYTES + 1);
    const name = decoder.decode(bytes.subarray(header + 46, header + 46 + nameLength));
    const directory = name.endsWith('/');
    const path = directory ? name.slice(0, -1) : name;
    names.add(path, directory);
    const attributes = dword(header + 38);
    const mode = (attributes >>> 16) & 0xf000;
    checkZip((flags & ~0x80e) === 0 && (method === 0 || method === 8));
    checkZip(mode === 0 || mode === (directory ? 0x4000 : 0x8000));
    checkZip(!(attributes & 0x10) || directory);
    checkZip(!directory || size === 0);
    checkZip(method === 8 ? compressed > 0 : compressed === size);
    if (!directory) files++;
    expanded += size;
    budget(files, expanded);

    checkZip(local + 30 + nameLength <= central && dword(local) === 0x04034b50);
    checkZip(word(local + 6) === flags && word(local + 8) === method && word(local + 26) === nameLength);
    checkZip(decoder.decode(bytes.subarray(local + 30, local + 30 + nameLength)) === name);
    const descriptor = Boolean(flags & 8);
    for (const [offset, value] of [
      [14, crc],
      [18, compressed],
      [22, size],
    ] as const) {
      const field = dword(local + offset);
      checkZip(field === value || (descriptor && field === 0));
    }
    const start = local + 30 + nameLength + word(local + 28);
    checkZip(start + compressed <= central);
    entries.push({
      path,
      directory,
      local,
      start,
      end: start + compressed,
      size,
      crc,
      deflate: method === 8,
      descriptor,
    });
  }
  checkZip(position === end);
  // Establish disjoint ranges before inflating. An entry may have a signed or unsigned data descriptor.
  entries.sort((a, b) => a.local - b.local);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const next = entries[i + 1]?.local ?? central;
    if (i === 0) checkZip(entry.local === 0);
    if (entry.descriptor) {
      checkZip(next - entry.end === 12 || (next - entry.end === 16 && dword(entry.end) === 0x08074b50));
      checkZip(
        dword(next - 12) === entry.crc && dword(next - 8) === entry.end - entry.start && dword(next - 4) === entry.size,
      );
    } else checkZip(entry.end === next);
  }
  const result: SourceFile[] = [];
  for (const entry of entries) {
    const source = bytes.subarray(entry.start, entry.end);
    const data = entry.deflate ? inflate(source, entry.size) : new Uint8Array(source);
    checkZip(checksum(data) === entry.crc);
    if (!entry.directory) result.push({ path: entry.path, bytes: data });
  }
  return rootFiles(result);
}

export function unpackInteractiveWeb(zip: Uint8Array): SourceFile[] {
  if (zip.byteLength > MAX_INTERACTIVE_SOURCE_BYTES) {
    throw new InteractiveWebError('limit_exceeded', 'source.zip', 'The source archive exceeds its size limit.');
  }
  try {
    return unpack(zip);
  } catch (error) {
    if (error instanceof InteractiveWebError) throw error;
    throw new InteractiveWebError('invalid_archive', 'source.zip', 'The source archive could not be read.');
  }
}
