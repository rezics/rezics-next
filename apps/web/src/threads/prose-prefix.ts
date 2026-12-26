export const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Keep display limits in UTF-16 units without splitting a grapheme. */
export function graphemePrefix(text: string, limit: number) {
  if (text.length <= limit) return text;
  let end = 0;
  for (const { index, segment } of graphemes.segment(text)) {
    if (index + segment.length > limit) break;
    end = index + segment.length;
  }
  return text.slice(0, end);
}

/** Keep a short word together when the local line break would cut through it. */
export function readingBoundary(text: string, limit: number) {
  if (!/[\p{Script=Latin}\p{Number}]/u.test(text[limit] ?? '')) return limit;
  const start = /[\p{Script=Latin}\p{Number}\p{Mark}]+$/u.exec(text.slice(0, limit))?.index;
  return start && limit - start <= 12 ? start : limit;
}
