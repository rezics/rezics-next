import { expect, test } from 'bun:test';
import {
  readAdaptationContinuation,
  type AdaptationContinuationSelection,
  type DocumentedAdaptationCoverage,
} from '../../src/semantic/edition-coverage/continuation.ts';
import type { Statement } from '../../src/semantic/item.ts';

const relationCitation = 'https://bgm.tv/subject/233';
const coverage = {
  adaptation: 'bangumi:233',
  source: 'bangumi:2815',
  property: 'rezics:crossMediaCounterpart',
  relationCitations: [relationCitation, 'https://bgm.tv/subject/2815'],
  edition: {
    sourceKey: 'bangumi:5328',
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
  // The film archive identifies the adaptation and the chapter sequence. The publisher and
  // National Diet Library identify the amended chapters and exact 2007 Japanese paper edition.
  references: [
    'https://www.karanokyoukai.com/archive/index.html',
    'https://www.karanokyoukai.com/archive/nenpyo/index.html',
    'https://www.kodansha.co.jp/book/products/0000204606',
    'https://ndlsearch.ndl.go.jp/books/R100000002-I000009183074',
  ],
} as const satisfies DocumentedAdaptationCoverage;

const adaptationId = '01900000-0000-7000-8000-123400000001';
const sourceId = '01900000-0000-7000-8000-123400000002';
const editionId = '01900000-0000-7000-8000-123400000003';
const nextSubjectId = '01900000-0000-7000-8000-123400000004';
const collectionId = '01900000-0000-7000-8000-123400000005';
const adaptationOccurrence = '01900000-0000-7000-8000-123400000006';
const nextOccurrence = '01900000-0000-7000-8000-123400000007';
const statementId = '01900000-0000-7000-8000-123400000008';
const assertion: Statement = {
  id: statementId,
  rank: 'normal',
  property: { id: coverage.property, data_type: 'wikibase-item' },
  value: { type: 'value', content: sourceId },
  qualifiers: [],
  references: [
    {
      hash: 'reference',
      parts: [
        { property: { id: 'schema:url', data_type: 'url' }, value: { type: 'value', content: relationCitation } },
      ],
    },
  ],
  rezics: { release: 'a'.repeat(64), revision: 1 },
};
const edition = { ...coverage.edition, id: editionId, sourceId, isbn: '978-4-06-275892-5' };
const collection = { id: collectionId, membershipKind: 'curated', revision: 4, orderEpoch: 2 } as const;
const film = { id: adaptationOccurrence, subjectId: adaptationId };
const next = { id: nextOccurrence, subjectId: nextSubjectId, part: { editionId, key: 'chapter-2' } };
const order = {
  collection,
  filtered: false,
  adaptationOccurrence,
  successorOccurrence: nextOccurrence,
  members: [film, next],
};
const link = {
  subject: adaptationId,
  property: coverage.property,
  statement: statementId,
  summary: { id: adaptationId },
  assertion,
};
const selection: AdaptationContinuationSelection = {
  adaptation: { id: adaptationId, sourceKey: coverage.adaptation },
  source: { id: sourceId, sourceKey: coverage.source },
  links: { sourceId, links: [link], freshness: { caught_up: true } },
  edition,
  order,
};

test('resolves the cited first-film overlap and exact next occurrence for the 2007 paper edition', () => {
  expect(readAdaptationContinuation(selection, coverage)).toEqual({
    state: 'documented',
    edition: { ...coverage.edition, id: editionId },
    relationStatementId: statementId,
    relationCitations: [relationCitation],
    overlap: [coverage.parts[0]],
    extent: 'documented-parts-only',
    outsideOverlap: 'unknown',
    references: coverage.references,
    next: {
      part: coverage.parts[1],
      collection: {
        collectionId,
        collectionRevision: 4,
        orderEpoch: 2,
        occurrenceId: nextOccurrence,
        subjectId: nextSubjectId,
      },
    },
  });
});

test('keeps a missing, stale, concealed or differently cited relation unknown', () => {
  for (const links of [
    { ...selection.links, sourceId: editionId },
    { ...selection.links, freshness: { caught_up: false } },
    { ...selection.links, links: [] },
    { ...selection.links, links: [{ ...link, summary: null }] },
    { ...selection.links, links: [{ ...link, assertion: { ...assertion, rank: 'deprecated' as const } }] },
    {
      ...selection.links,
      links: [
        {
          ...link,
          assertion: {
            ...assertion,
            references: [
              {
                hash: 'unrelated-reference',
                parts: [
                  {
                    property: { id: 'schema:url', data_type: 'url' as const },
                    value: { type: 'value' as const, content: 'https://bgm.tv/subject/5329' },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
  ]) {
    expect(readAdaptationContinuation({ ...selection, links }, coverage)).toEqual({
      state: 'unknown',
      reason: 'relation',
    });
  }
});

test('compares ISBN, language, platform and publication region on the selected edition', () => {
  for (const candidate of [
    null,
    // Kodansha Novels 2004 has the same work, language, region and print medium, but a different ISBN.
    { ...edition, sourceKey: 'bangumi:5329', isbn: '9784061823617' },
    { ...edition, isbn: '9784061823617' },
    { ...edition, sourceKey: 'bangumi:5329' },
    { ...edition, language: 'en' },
    { ...edition, platform: 'ebook' },
    { ...edition, publicationRegion: 'US' },
    { ...edition, sourceId: adaptationId },
  ]) {
    expect(readAdaptationContinuation({ ...selection, edition: candidate }, coverage)).toEqual({
      state: 'unknown',
      reason: 'edition',
    });
  }
});

test('retains the documented part while omitting a filtered or unproved Collection destination', () => {
  for (const candidate of [
    { ...order, filtered: true },
    { ...order, members: [next, film] },
    { ...order, successorOccurrence: null },
    { ...order, members: [film, { ...next, part: { editionId: sourceId, key: 'chapter-2' } }] },
  ]) {
    expect(readAdaptationContinuation({ ...selection, order: candidate }, coverage)).toMatchObject({
      state: 'documented',
      next: { part: coverage.parts[1], collection: null },
    });
  }
  expect(readAdaptationContinuation(selection, { ...coverage, parts: [coverage.parts[0]] })).toMatchObject({
    state: 'documented',
    outsideOverlap: 'unknown',
    next: null,
  });
});

test('does not derive coverage from a reversed or ambiguous reviewed part sequence', () => {
  expect(readAdaptationContinuation(selection, { ...coverage, firstCovered: 'chapter-2' })).toEqual({
    state: 'unknown',
    reason: 'coverage',
  });
  expect(readAdaptationContinuation(selection, { ...coverage, parts: [coverage.parts[0], coverage.parts[0]] })).toEqual(
    { state: 'unknown', reason: 'coverage' },
  );
});
