// Bound raw Markdown reads even for one giant paragraph. A page break must
// leave CRLF and both halves of a supplementary character together.
export const textSize = 32_768;

export function rawBoundary(text: string, offset: number) {
  if (offset >= text.length) return text.length;
  if (/[\uDC00-\uDFFF]/.test(text[offset]!) || (text[offset] === '\n' && text[offset - 1] === '\r')) return offset - 1;
  return offset;
}
