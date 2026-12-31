import { countDocumentText } from '@rezics/document';

export function writingWordCount(text: string, locale: string) {
  const counts = countDocumentText(text);
  if (!counts.needsSegmentation || typeof Intl.Segmenter !== 'function') return counts.runs;
  let words = 0;
  for (const item of new Intl.Segmenter(locale, { granularity: 'word' }).segment(text)) {
    if (item.isWordLike) words++;
  }
  return words;
}
