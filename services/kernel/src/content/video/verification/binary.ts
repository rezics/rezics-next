export class VideoVerificationError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'VideoVerificationError';
  }
}

export function requireMedia(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new VideoVerificationError(reason);
}

export function safeInteger(value: number) {
  requireMedia(Number.isSafeInteger(value), 'Media integer exceeds supported precision');
  return value;
}

// Every cursor is confined to its parent. Only the fixed paths in init and fragment
// are traversed. A single budget covers all siblings, including empty boxes.
export class Reader {
  private readonly view: DataView;
  offset = 0;

  constructor(
    readonly bytes: Uint8Array,
    private readonly budget = { boxes: 512 },
  ) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get left() {
    return this.bytes.length - this.offset;
  }

  done() {
    requireMedia(this.left === 0, 'Unexpected trailing media data');
  }

  skip(length: number) {
    requireMedia(length >= 0 && length <= this.left, 'Truncated media field');
    const start = this.offset;
    this.offset += length;
    return start;
  }

  take(length: number) {
    const start = this.skip(length);
    return new Reader(this.bytes.subarray(start, this.offset), this.budget);
  }

  u8() {
    return this.view.getUint8(this.skip(1));
  }

  u16() {
    return this.view.getUint16(this.skip(2));
  }

  u32() {
    return this.view.getUint32(this.skip(4));
  }

  i32() {
    return this.view.getInt32(this.skip(4));
  }

  u64() {
    return safeInteger(Number(this.view.getBigUint64(this.skip(8))));
  }

  type() {
    return String.fromCharCode(this.u8(), this.u8(), this.u8(), this.u8());
  }

  full(maxVersion = 0, allowedFlags = 0) {
    const version = this.u8();
    const flags = (this.u8() << 16) | this.u16();
    requireMedia(version <= maxVersion && !(flags & ~allowedFlags), 'Unsupported MP4 box version or flags');
    return { version, flags };
  }

  // A prefix read can stop inside moof or mdat. Only these callers supply a
  // larger bound and they check the returned extent before reading any body.
  header(end = this.bytes.length) {
    requireMedia(--this.budget.boxes >= 0, 'Too many MP4 boxes');
    const start = this.offset;
    const short = this.u32();
    const type = this.type();
    const size = short === 1 ? this.u64() : short;
    requireMedia(size >= this.offset - start && size <= end - start, 'Invalid MP4 box size');
    return { start, type, end: start + size, length: start + size - this.offset };
  }

  box(type: string) {
    const header = this.header();
    requireMedia(header.type === type, `Expected MP4 ${type} box`);
    return this.take(header.length);
  }

  boxes(allowed: readonly string[], repeated: readonly string[] = []) {
    const items = new Map<string, Reader[]>();
    while (this.left) {
      const { type, length } = this.header();
      requireMedia(allowed.includes(type), 'Unsupported MP4 box');
      const entries = items.get(type) ?? [];
      requireMedia(!entries.length || repeated.includes(type), 'Duplicate MP4 box');
      entries.push(this.take(length));
      items.set(type, entries);
    }
    return {
      all: (type: string) => items.get(type) ?? [],
      optional: (type: string) => items.get(type)?.[0],
      one(type: string) {
        const entry = items.get(type)?.[0];
        requireMedia(entry, `Missing MP4 ${type} box`);
        return entry;
      },
    };
  }
}
