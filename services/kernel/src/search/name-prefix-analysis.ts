/** Standard tokenization splits Hiragana into letters and groups Katakana into words.
 * Fold equivalent syllables before either the index or the query establishes token boundaries.
 */
const hiraganaToKatakana = [
  ...Array.from({ length: 0x3096 - 0x3041 + 1 }, (_, index) => 0x3041 + index),
  0x309d,
  0x309e,
].map((hiragana) => String.fromCodePoint(hiragana) + ' => ' + String.fromCodePoint(hiragana + 0x60));

type NamePrefixSettings = {
  settings: {
    analysis: {
      char_filter: Record<string, unknown>;
      analyzer: { name_prefix: { char_filter: string[] } };
    };
  };
};

export function withNamePrefixAnalysis<T extends NamePrefixSettings>(definition: T) {
  const { settings } = definition;
  const { analysis } = settings;
  const prefix = analysis.analyzer.name_prefix;
  return {
    ...definition,
    settings: {
      ...settings,
      analysis: {
        ...analysis,
        char_filter: {
          ...analysis.char_filter,
          kana_prefix_fold: { type: 'mapping', mappings: hiraganaToKatakana },
        },
        analyzer: {
          ...analysis.analyzer,
          name_prefix: { ...prefix, char_filter: [...prefix.char_filter, 'kana_prefix_fold'] },
        },
      },
    },
  };
}
