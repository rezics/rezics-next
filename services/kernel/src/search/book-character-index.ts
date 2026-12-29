import { BOOK_CHARACTER_BANDS, bookCharacterRange, type BookCharacterBand } from '@rezics/filter';
import { holdsCurrentStatements } from './current-leaf.ts';
import type { IndexedSubject } from './source.ts';

// Internal keyword postings share the coverage field. Property IDs cannot start with @.
export const BOOK_CHARACTER_PREFIX = '@book-characters:v1:';

function bookCharacterPosting(band: BookCharacterBand) {
  return BOOK_CHARACTER_PREFIX + band;
}

/** Keep uncertain points in every candidate set. Only current disclosure can certify a match. */
export function bookCharacterPostings(subject: Pick<IndexedSubject, 'type' | 'statements'>): string[] {
  if (subject.type !== 'schema:Book') return [];
  const property = 'rezics:characterCount';
  const counts = subject.statements.filter((statement) => statement.property === property);
  if (!counts.length) return [];
  return BOOK_CHARACTER_BANDS.filter(
    (band) =>
      holdsCurrentStatements(counts, { facet: 'statement', property, range: bookCharacterRange(band) }) !== false,
  ).map(bookCharacterPosting);
}

const inBand = '@book-characters:in';
const outside = '@book-characters:out';

/** Ordinary queries intersect postings before the window. The scored worker needs both sides
 * of its keyed batch to verify the complete receipt, even when every Book is out of band. */
export function bookCharacterNomination(bands: readonly BookCharacterBand[], scoreEvidence: boolean) {
  const terms = { relation_facet_overflow: bands.map(bookCharacterPosting) };
  if (!scoreEvidence) return { terms };
  return {
    bool: {
      should: [{ terms: { ...terms, _name: inBand } }, { bool: { must_not: [{ terms }], _name: outside } }],
      minimum_should_match: 1,
    },
  };
}

/** Consume the internal proof before retaining any hit. The caller reconciles every scored ID first. */
export function scoredBookCharacterMatch(matched: readonly string[]) {
  const proof = matched.filter((name) => name === inBand || name === outside);
  if (proof.length !== 1) return;
  return { eligible: proof[0] === inBand, matched: matched.filter((name) => name !== proof[0]) };
}
