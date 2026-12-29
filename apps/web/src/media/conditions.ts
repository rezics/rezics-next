function matchesValidator(header: string | null, etag: string): boolean {
  // Entity tags are quoted strings; commas inside a tag do not separate validators.
  return (header?.match(/(?:W\/)?"[^"\r\n]*"|\*/g) ?? []).some(
    (tag) => tag === '*' || tag.replace(/^W\//, '') === etag,
  );
}

type EntityTag = { weak: boolean; opaqueTag: string };

function skipOws(value: string, offset: number): number {
  while (value[offset] === ' ' || value[offset] === '\t') offset++;
  return offset;
}

function trimOws(value: string): string {
  const start = skipOws(value, 0);
  let end = value.length;
  while (end > start && (value[end - 1] === ' ' || value[end - 1] === '\t')) end--;
  return value.slice(start, end);
}

function parseEntityTag(value: string): EntityTag | null {
  const weak = value.startsWith('W/');
  const quote = weak ? 2 : 0;
  if (value.length < quote + 2 || value[quote] !== '"' || value.at(-1) !== '"') return null;
  for (let index = quote + 1; index < value.length - 1; index++) {
    const code = value.charCodeAt(index);
    if (!(code === 0x21 || (code >= 0x23 && code <= 0x7e) || (code >= 0x80 && code <= 0xff))) return null;
  }
  return { weak, opaqueTag: value.slice(quote + 1, -1) };
}

function parseEntityTagList(header: string | null): '*' | EntityTag[] | null {
  if (header === null) return null;
  let offset = skipOws(header, 0);
  if (header[offset] === '*') return skipOws(header, offset + 1) === header.length ? '*' : null;

  const tags: EntityTag[] = [];
  while (offset < header.length) {
    offset = skipOws(header, offset);
    if (offset === header.length) break;
    if (header[offset] === ',') {
      offset++;
      continue;
    }

    const weak = header.startsWith('W/', offset);
    if (weak) offset += 2;
    if (header[offset] !== '"') return null;
    const quote = offset++;
    while (offset < header.length && header[offset] !== '"') {
      const code = header.charCodeAt(offset);
      if (!(code === 0x21 || (code >= 0x23 && code <= 0x7e) || (code >= 0x80 && code <= 0xff))) return null;
      offset++;
    }
    if (offset === header.length) return null;
    tags.push({ weak, opaqueTag: header.slice(quote + 1, offset) });
    offset = skipOws(header, offset + 1);
    if (offset < header.length && header[offset] !== ',') return null;
    if (header[offset] === ',') offset++;
  }
  return tags.length > 0 ? tags : null;
}

export function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  const validators = parseEntityTagList(header);
  if (validators === '*') return true;
  if (validators === null) return false;
  // The full list was validated above, so fragment matches cannot rescue a malformed value.
  return matchesValidator(header, etag);
}

export function matchesIfRange(header: string, etag: string): boolean {
  const candidate = parseEntityTag(trimOws(header));
  const current = parseEntityTag(etag);
  return (
    candidate !== null &&
    current !== null &&
    !candidate.weak &&
    !current.weak &&
    candidate.opaqueTag === current.opaqueTag
  );
}

export function matchesIfMatch(header: string, etag: string): boolean {
  const tags = parseEntityTagList(header);
  return tags === '*' || (tags?.some((tag) => !tag.weak && tag.opaqueTag === etag.slice(1, -1)) ?? false);
}

type Range = { offset: number; length: number };
export function byteRange(header: string | null, size: number): Range | 'unsatisfiable' | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return undefined;
  // BigInt handles arbitrarily large client-supplied offsets without rounding.
  const total = BigInt(size);
  if (!match[1]) {
    const suffix = BigInt(match[2]!);
    if (suffix === 0n || total === 0n) return 'unsatisfiable';
    const length = suffix < total ? suffix : total;
    return { offset: Number(total - length), length: Number(length) };
  }
  const start = BigInt(match[1]);
  const end = match[2] ? BigInt(match[2]) : total - 1n;
  if (match[2] && end < start) return undefined;
  if (start >= total) return 'unsatisfiable';
  return { offset: Number(start), length: Number((end < total ? end : total - 1n) - start + 1n) };
}
