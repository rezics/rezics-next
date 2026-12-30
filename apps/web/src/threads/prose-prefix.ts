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
