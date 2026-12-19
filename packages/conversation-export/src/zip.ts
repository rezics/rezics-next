import { Inflate } from 'fflate';

export const MiB = 1024 * 1024;
export const utf8 = new TextDecoder('utf-8', { fatal: true });

export type Entry = {
  name: string;
  size: number;
  compressed: number;
  read: () => Promise<Uint8Array<ArrayBuffer>>;
};

export function safePath(path: string) {
  return (
    path.length <= 1024 &&
    !/[\\:\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(path) &&
    path.split('/').every((part) => part && part !== '.' && part !== '..')
  );
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]!;
  return ~crc >>> 0;
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new TypeError('Invalid ZIP data.');
}

// Never trust the directory's expanded size as a bound on decompression work.
// Limit input per push, then stop at the first unexpected byte.
function inflate(input: Uint8Array, size: number) {
  let written = 0;
  const output = new Uint8Array(size);
  const stream = new Inflate((chunk) => {
    check(written + chunk.length <= size);
    output.set(chunk, written);
    written += chunk.length;
  });
  for (let start = 0; start < input.length; start += 4096)
    stream.push(input.subarray(start, start + 4096), start + 4096 >= input.length);
  check(written === size);
  return output;
}

// Read only the directory and selected entries. ZIPs often contain gigabytes
// of unrelated uploads. No entry is ever unpacked to a filesystem.
export async function zipEntries(file: File, warn: (message: string) => void): Promise<Entry[]> {
  const tail = new DataView(await file.slice(-65557).arrayBuffer());
  let end = tail.byteLength - 22;
  while (
    end >= 0 &&
    (tail.getUint32(end, true) !== 0x06054b50 || end + 22 + tail.getUint16(end + 20, true) !== tail.byteLength)
  )
    end--;
  check(end >= 0 && tail.getUint32(end + 4, true) === 0);
  const count = tail.getUint16(end + 10, true);
  const length = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  check(count === tail.getUint16(end + 8, true) && count <= 20000 && length <= 8 * MiB);
  check(offset + length <= file.size - tail.byteLength + end);

  const directory = new DataView(await file.slice(offset, offset + length).arrayBuffer());
  const entries = new Map<string, Entry>();
  const ambiguous = new Set<string>();
  let pos = 0;
  for (let i = 0; i < count; i++) {
    const start = pos;
    check(directory.getUint32(start, true) === 0x02014b50);
    const nameLength = directory.getUint16(start + 28, true);
    pos += 46 + nameLength + directory.getUint16(start + 30, true) + directory.getUint16(start + 32, true);
    check(pos <= length);
    let name: string;
    try {
      name = utf8.decode(new Uint8Array(directory.buffer, start + 46, nameLength));
    } catch {
      warn('Skipped a non-UTF-8 ZIP path.');
      continue;
    }
    if (name.endsWith('/')) continue;
    if (!safePath(name) || ambiguous.has(name) || entries.has(name)) {
      warn('Skipped an unsafe or duplicate ZIP path.');
      entries.delete(name);
      ambiguous.add(name);
      continue;
    }
    const flags = directory.getUint16(start + 8, true);
    const method = directory.getUint16(start + 10, true);
    const crc = directory.getUint32(start + 16, true);
    const compressed = directory.getUint32(start + 20, true);
    const size = directory.getUint32(start + 24, true);
    const local = directory.getUint32(start + 42, true);
    entries.set(name, {
      name,
      size,
      compressed,
      async read() {
        check(!(flags & 1) && (method === 8 || method === 0) && local + 30 + nameLength <= offset);
        const header = new DataView(await file.slice(local, local + 30 + nameLength).arrayBuffer());
        check(
          header.getUint32(0, true) === 0x04034b50 &&
            header.getUint16(6, true) === flags &&
            header.getUint16(8, true) === method,
        );
        check(header.getUint16(26, true) === nameLength && utf8.decode(new Uint8Array(header.buffer, 30)) === name);
        const data = local + 30 + nameLength + header.getUint16(28, true);
        check(data + compressed <= offset);
        const bytes = new Uint8Array(await file.slice(data, data + compressed).arrayBuffer());
        const output = method === 8 ? inflate(bytes, size) : bytes;
        check(output.length === size && crc32(output) === crc);
        return output;
      },
    });
  }
  return [...entries.values()];
}
