export type ArchiveFocus = { id: string; passage?: { start: number; length: number } };

export function archiveExcerpt(text: string, offset: number, length: number) {
  const start = Math.max(0, offset - 32);
  const end = offset + length;
  return {
    before: (start ? '…' : '') + text.slice(start, offset).replace(/^[\uDC00-\uDFFF]/u, ''),
    match: text.slice(offset, end),
    after: text.slice(end, end + 48).replace(/[\uD800-\uDBFF]$/u, '') + (end + 48 < text.length ? '…' : ''),
  };
}
