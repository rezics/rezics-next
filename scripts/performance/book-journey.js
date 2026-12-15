import { hasCurrentSubjectEvidence, matchesPublicSearchOrder } from './search-evidence.js';

const bookKind = 'schema:Book';
const tagProperty = 'schema:keywords';
const countProperty = 'schema:wordCount';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha256Hex = /^[0-9a-f]{64}$/;

export function validateBookJourneyCases(fixture) {
  if (!Array.isArray(fixture?.cases) || fixture.cases.length === 0) throw new Error('Book journey requires cases');
  for (const row of fixture.cases) {
    const { tag, minimumWordCount, text, first, second, detailEnglishTitle } = row ?? {};
    if (typeof tag !== 'string' || !uuid.test(tag) || !Number.isSafeInteger(minimumWordCount) || minimumWordCount < 0)
      throw new Error('Book journey cases require a tag and a minimum word count');
    if (
      typeof text !== 'string' ||
      !text.trim() ||
      !Array.isArray(first) ||
      !Array.isArray(second) ||
      first.length < 1 ||
      first.length > 10 ||
      second.length < 1 ||
      second.length > first.length
    )
      throw new Error('Book journey cases require title text and two nonempty pages');
    const ids = [...first, ...second];
    if (ids.some((id) => typeof id !== 'string' || !uuid.test(id)) || new Set(ids).size !== ids.length)
      throw new Error('Book journey pages require distinct expected Book IDs');
    if (detailEnglishTitle !== undefined && (typeof detailEnglishTitle !== 'string' || !detailEnglishTitle.trim()))
      throw new Error('Expected English Detail title must be nonempty');
  }
  return fixture.cases;
}

export function validateBookJourneyDetailIds(ids) {
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.some((id) => typeof id !== 'string' || !uuid.test(id)) ||
    new Set(ids).size !== ids.length
  )
    throw new Error('Book journey standalone Details require distinct Book IDs');
}

export function validateBookJourneyFixture(fixture) {
  for (const { first, second, detailSha256, evidenceSha256 } of validateBookJourneyCases(fixture)) {
    if (typeof detailSha256 !== 'string' || !sha256Hex.test(detailSha256))
      throw new Error('Book journey requires a full Detail digest');
    const ids = [...first, ...second];
    if (
      !evidenceSha256 ||
      Object.keys(evidenceSha256).length !== ids.length ||
      ids.some((id) => typeof evidenceSha256[id] !== 'string' || !sha256Hex.test(evidenceSha256[id]))
    )
      throw new Error('Book journey requires an exact match-evidence digest per expected Book');
  }
  if (fixture.details !== undefined) {
    const { details } = fixture;
    validateBookJourneyDetailIds(Array.isArray(details) ? details.map((row) => row?.id) : undefined);
    if (details.some(({ detailSha256 }) => typeof detailSha256 !== 'string' || !sha256Hex.test(detailSha256)))
      throw new Error('Book journey standalone Details require full body digests');
  }
  return fixture;
}

/** Match the ordinary anonymous Web search with the two Book refinements. */
export function bookJourneySearchBody(fixture, text, limit, cursor) {
  return {
    representation: 'discovery-v1',
    text,
    languages: ['zh-Hant', 'en'],
    descriptions: true,
    limit,
    filter: {
      and: [
        { type: { in: [bookKind] } },
        { statement: { property: tagProperty, in: [fixture.tag] } },
        { statement: { property: countProperty, range: { gte: fixture.minimumWordCount, unit: '1' } } },
      ],
    },
    emptyRecoveryActions: [
      { kind: 'edit-query' },
      { kind: 'remove-type' },
      { kind: 'remove-facet', property: tagProperty, value: fixture.tag },
      { kind: 'remove-range', property: countProperty },
    ],
    kindPage: { limit: 8 },
    ...(cursor && { cursor }),
  };
}

export function bookJourneyCreateStatements(fixture) {
  const statement = (id, content) => ({ property: { id }, value: { type: 'value', content } });
  return {
    [tagProperty]: [statement(tagProperty, fixture.tag)],
    [countProperty]: [statement(countProperty, { amount: `+${fixture.minimumWordCount}`, unit: '1' })],
  };
}

// A timely ID and title alone cannot establish that the filter inputs
// survived creation. Check the exact two single-valued statements.
export function matchesBookJourneyStatements(statements, fixture) {
  const tags = statements?.[tagProperty];
  const counts = statements?.[countProperty];
  if (!Array.isArray(tags) || tags.length !== 1 || !Array.isArray(counts) || counts.length !== 1) return false;
  const count = counts[0]?.value?.content;
  return (
    Object.keys(statements).length === 2 &&
    tags[0]?.value?.content === fixture.tag &&
    count?.amount === `+${fixture.minimumWordCount}` &&
    count.unit === '1'
  );
}

export function matchesBookJourneyPage(page, ids, terminal) {
  return (
    page?.bookDisclosureChecked === true &&
    (terminal ? page.next === null : typeof page.next === 'string' && page.next.length > 0) &&
    matchesPublicSearchOrder(
      page.hits,
      ids.map((id) => ['semantic', bookKind, id]),
    ) &&
    page.hits.every((hit, index) => hasCurrentSubjectEvidence(hit, ids[index]))
  );
}

/** A fresh publication probe can reopen an opaque rank restart before its deadline. */
export function isBookPublicationRestart(status, body) {
  return (
    status === 409 &&
    body?.code === 'search_restart_required' &&
    !Object.hasOwn(body, 'hits') &&
    !Object.hasOwn(body, 'next') &&
    !Object.hasOwn(body, 'cursor')
  );
}

export function bookJourneyEvidenceText(hit) {
  return JSON.stringify(
    hit.matchEvidence.reasons.map(({ field, language, text, spans }) => [
      field,
      language,
      text,
      spans.map(({ start, end }) => [start, end]),
    ]),
  );
}
