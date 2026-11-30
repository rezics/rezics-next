import {
  readAdaptationContinuation,
  type AdaptationContinuationSelection,
  type DocumentedAdaptationCoverage,
} from './continuation.ts';

/** Local sourced case for the first film and the 2007 Kodansha Bunko paper edition. */
const firstFilmCoverage: DocumentedAdaptationCoverage = {
  adaptation: 'bangumi:233',
  source: 'bangumi:2815',
  property: 'rezics:crossMediaCounterpart',
  edition: {
    isbn: '9784062758925',
    language: 'ja',
    platform: 'print',
    publicationRegion: 'JP',
  },
  parts: [
    { key: 'chapter-1', label: '俯瞰風景' },
    { key: 'chapter-2', label: '殺人考察（前）' },
    { key: 'chapter-3', label: '痛覚残留' },
  ],
  firstCovered: 'chapter-1',
  lastCovered: 'chapter-1',
  references: [
    'https://www.karanokyoukai.com/archive/index.html',
    'https://www.karanokyoukai.com/archive/nenpyo/index.html',
    'https://www.kodansha.co.jp/book/products/0000204606',
    'https://ndlsearch.ndl.go.jp/books/R100000002-I000009183074',
  ],
};

export function readKaraNoKyoukaiContinuation(selection: AdaptationContinuationSelection) {
  return readAdaptationContinuation(selection, firstFilmCoverage);
}
