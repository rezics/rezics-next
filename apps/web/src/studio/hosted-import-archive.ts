export class HostedImportError extends Error {
  constructor(readonly code: 'unsupported' | 'limit' | 'invalid') {
    super(code);
    this.name = 'HostedImportError';
  }
}

export const hostedImportLimits = Object.freeze({
  archiveBytes: 32 * 1024 * 1024,
  archiveEntries: 2048,
  chapters: 64,
  sourceBytes: 1024 * 1024,
  documentBytes: 2 * 1024 * 1024,
  expandedBytes: 16 * 1024 * 1024,
  documentNodes: 20_000,
  documentDepth: 64,
});

export const readUtf8 = (bytes: Uint8Array<ArrayBuffer>) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);

type Entry = { method: number; checksum: number; size: number; length: number; offset: number };
const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let index = 0; index < 8; index++) byte = (byte >>> 1) ^ (byte & 1 ? 0xedb88320 : 0);
  return byte;
});

function checksum(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff]!;
  return (crc ^ 0xffffffff) >>> 0;
}

async function inflate(
  input: Uint8Array<ArrayBuffer>,
  expected: number,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  // Chunk both sides. Reject actual output in excess of its declared size before copying it.
  let offset = 0;
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      signal?.throwIfAborted();
      if (offset === input.length) controller.close();
      else {
        controller.enqueue(input.subarray(offset, offset + 4096));
        offset = Math.min(input.length, offset + 4096);
      }
    },
  }).pipeThrough(new DecompressionStream('deflate-raw'), signal ? { signal } : undefined);
  const reader = stream.getReader();
  const output = new Uint8Array(expected);
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      if (size + next.value.length > expected) throw new HostedImportError('invalid');
      output.set(next.value, size);
      size += next.value.length;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (size !== expected) throw new HostedImportError('invalid');
  return output;
}

export function openHostedEpubArchive(buffer: ArrayBuffer) {
  return openArchive(buffer, hostedImportLimits.archiveEntries);
}

// 1,024 Memos need 2,049 names before any attachments. Only the directory budget differs.
export const memoArchiveEntries = 4096;
export function openMemoArchive(buffer: ArrayBuffer) {
  return openArchive(buffer, memoArchiveEntries);
}

/** Index the ZIP directory, then inflate only the requested records. */
function openArchive(buffer: ArrayBuffer, entryLimit: number) {
  if (buffer.byteLength > hostedImportLimits.archiveBytes) throw new HostedImportError('limit');
  const bytes = new Uint8Array(buffer);
  const data = new DataView(buffer);
  const u16 = (offset: number) => data.getUint16(offset, true);
  const u32 = (offset: number) => data.getUint32(offset, true);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65_557)) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
    end--;
  }
  if (end < Math.max(0, bytes.length - 65_557)) throw new HostedImportError('invalid');
  const count = u16(end + 10);
  const start = u32(end + 16);
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count || count === 0xffff)
    throw new HostedImportError('unsupported');
  if (count > entryLimit) throw new HostedImportError('limit');
  if (start + u32(end + 12) !== end) throw new HostedImportError('invalid');

  const entries = new Map<string, Entry>();
  const ranges: { start: number; end: number }[] = [];
  let position = start;
  for (let index = 0; index < count; index++) {
    if (position + 46 > end || u32(position) !== 0x02014b50) throw new HostedImportError('invalid');
    const header = position;
    const nameEnd = header + 46 + u16(header + 28);
    position = nameEnd + u16(header + 30) + u16(header + 32);
    if (position > end || u16(header + 34)) throw new HostedImportError('invalid');
    const name = readUtf8(bytes.subarray(header + 46, nameEnd));
    const path = name.endsWith('/') ? name.slice(0, -1) : name;
    if (
      name.length > 512 ||
      path.split('/').some((part) => !part || part === '.' || part === '..') ||
      /[\\\u0000-\u001f\u007f]/u.test(name) ||
      entries.has(name)
    )
      throw new HostedImportError('invalid');
    const method = u16(header + 10);
    const flags = u16(header + 8);
    if ((method !== 0 && method !== 8) || (flags & ~0x080e) !== 0) throw new HostedImportError('unsupported');
    const entry: Entry = {
      method,
      checksum: u32(header + 16),
      length: u32(header + 20),
      size: u32(header + 24),
      offset: u32(header + 42),
    };
    if (entry.offset + 30 > start || (method === 0 && entry.length !== entry.size))
      throw new HostedImportError('invalid');
    if (u32(entry.offset) !== 0x04034b50 || u16(entry.offset + 6) !== flags || u16(entry.offset + 8) !== method)
      throw new HostedImportError('invalid');
    const localNameEnd = entry.offset + 30 + u16(entry.offset + 26);
    const extra = u16(entry.offset + 28);
    const localStart = localNameEnd + extra;
    if (
      localStart + entry.length > start ||
      readUtf8(bytes.subarray(entry.offset + 30, localNameEnd)) !== name ||
      (name === 'mimetype' && (entry.offset || method || extra))
    )
      throw new HostedImportError('invalid');
    if (
      !(flags & 8) &&
      (u32(entry.offset + 14) !== entry.checksum ||
        u32(entry.offset + 18) !== entry.length ||
        u32(entry.offset + 22) !== entry.size)
    )
      throw new HostedImportError('invalid');
    ranges.push({ start: entry.offset, end: localStart + entry.length });
    entries.set(name, { ...entry, offset: localStart });
  }
  if (position !== end) throw new HostedImportError('invalid');
  ranges.sort((left, right) => left.start - right.start);
  for (let index = 1; index < ranges.length; index++) {
    if (ranges[index]!.start < ranges[index - 1]!.end) throw new HostedImportError('invalid');
  }

  let expanded = 0;
  return {
    names: () => entries.keys(),
    has: (name: string) => entries.has(name),
    async read(name: string, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
      signal?.throwIfAborted();
      const entry = entries.get(name);
      if (!entry) throw new HostedImportError('invalid');
      expanded += entry.size;
      if (entry.size > hostedImportLimits.sourceBytes || expanded > hostedImportLimits.expandedBytes)
        throw new HostedImportError('limit');
      const payload = bytes.subarray(entry.offset, entry.offset + entry.length);
      const result = entry.method === 0 ? payload : await inflate(payload, entry.size, signal);
      signal?.throwIfAborted();
      if (checksum(result) !== entry.checksum) throw new HostedImportError('invalid');
      return result;
    },
  };
}
