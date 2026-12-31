import { effectiveRelationTargets, typeExtends, type Release } from '@rezics/definitions/contract';
import { validCoverCrop } from '../../media/cover-crop';
import type { SubjectRead, WorkReleaseCard, WorkReleaseCardField, WorkReleaseCards } from '@rezics/client';
import { encodedBytes } from './release-fidelity/encoding';

export const editionProperty = 'schema:exampleOfWork';
export const gameReleaseType = 'wd:Q20631656';

/** Only a holder's own range can admit a game release for a work. Other editions share this property. */
export function gameReleaseTarget(definitions: Pick<Release, 'types' | 'properties'>, type: string): boolean {
  const targets = definitions.properties[editionProperty]?.targets ?? [];
  return effectiveRelationTargets(gameReleaseType, editionProperty, targets).some((base) =>
    typeExtends(definitions, type, base),
  );
}

const releaseCardLimit = 20;
const statementId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Statement = SubjectRead['subject']['statements'][string][number];

// Bind the installed HTTP union here, rather than making the renderer repair external facts.
// These are the native copy-work-reader-port limits; the client exports their types, not runtime constants.
export const comparisonProperties = {
  'wdt:P437': true,
  'schema:gamePlatform': true,
  'schema:inLanguage': true,
  'schema:datePublished': true,
  'schema:creativeWorkStatus': true,
  'wdt:P5804': true,
  'rezics:releaseStatus': true,
  'schema:contentRating': true,
  'schema:publisher': true,
  'schema:producer': true,
  'wdt:P178': true,
  'wdt:P162': true,
  'wdt:P2899': true,
} satisfies Record<keyof WorkReleaseCard['fields'] | 'wdt:P437', true>;
export type ReleaseCardFields = Record<keyof typeof comparisonProperties, WorkReleaseCardField>;
const comparisonDataTypes = {
  document: true,
  'external-id': true,
  media: true,
  monolingualtext: true,
  quantity: true,
  string: true,
  time: true,
  url: true,
  'wikibase-item': true,
} satisfies Record<Statement['property']['data_type'], true>;
const comparisonEmptyStates = {
  unsupported: true,
  withheld: true,
  missing: true,
  unavailable: true,
} satisfies Record<Exclude<WorkReleaseCardField['state'], 'available'>, true>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function comparisonSummary(value: unknown, id: string): value is WorkReleaseCard['summary'] {
  if (
    !record(value) ||
    value.id !== id ||
    typeof value.type !== 'string' ||
    !stringArray(value.types) ||
    typeof value.creativeWork !== 'boolean' ||
    (value.label !== null &&
      (!record(value.label) || typeof value.label.language !== 'string' || typeof value.label.value !== 'string')) ||
    (value.description !== undefined &&
      (!record(value.description) ||
        typeof value.description.language !== 'string' ||
        typeof value.description.value !== 'string'))
  )
    return false;
  const cover = value.cover;
  if (cover === null) return true;
  return (
    record(cover) &&
    validCoverCrop(cover) &&
    typeof cover.media === 'string' &&
    Number.isInteger(cover.width) &&
    Number.isInteger(cover.height) &&
    record(cover.placeholder) &&
    typeof cover.placeholder.thumbhash === 'string' &&
    typeof cover.placeholder.color === 'string' &&
    Array.isArray(cover.variants) &&
    cover.variants.every(
      (variant) =>
        record(variant) && (variant.format === 'avif' || variant.format === 'webp') && Number.isInteger(variant.width),
    ) &&
    (cover.focalPoint === null ||
      (record(cover.focalPoint) && Number.isFinite(cover.focalPoint.x) && Number.isFinite(cover.focalPoint.y))) &&
    record(cover.credit) &&
    typeof cover.credit.rightsHolder === 'string' &&
    record(cover.credit.via) &&
    typeof cover.credit.via.name === 'string' &&
    typeof cover.credit.via.url === 'string' &&
    typeof cover.credit.license === 'string' &&
    stringArray(cover.credit.obligations)
  );
}

function comparisonRelated(value: unknown): value is WorkReleaseCard['related'] {
  return record(value) && Object.entries(value).every(([id, summary]) => comparisonSummary(summary, id));
}

function comparisonSnak(value: unknown): boolean {
  if (
    !record(value) ||
    !record(value.property) ||
    typeof value.property.id !== 'string' ||
    typeof value.property.data_type !== 'string' ||
    !Object.hasOwn(comparisonDataTypes, value.property.data_type) ||
    !record(value.value)
  )
    return false;
  // Native content is unknown. Keep dates, quantities, documents and source text as supplied.
  return (
    (value.value.type === 'value' && Object.hasOwn(value.value, 'content')) ||
    value.value.type === 'somevalue' ||
    value.value.type === 'novalue'
  );
}

function comparisonStatement(value: unknown, fieldFact = true): value is Statement {
  return (
    record(value) &&
    (!fieldFact || encodedBytes(value) <= 64 * 1024) &&
    typeof value.id === 'string' &&
    statementId.test(value.id) &&
    (value.rank === 'normal' || value.rank === 'preferred' || value.rank === 'deprecated') &&
    comparisonSnak(value) &&
    Array.isArray(value.qualifiers) &&
    (!fieldFact || value.qualifiers.length <= 64) &&
    value.qualifiers.every(comparisonSnak) &&
    Array.isArray(value.references) &&
    (!fieldFact || value.references.length <= 32) &&
    value.references.every(
      (reference: unknown) =>
        record(reference) &&
        typeof reference.hash === 'string' &&
        Array.isArray(reference.parts) &&
        (!fieldFact || reference.parts.length <= 64) &&
        reference.parts.every(comparisonSnak),
    ) &&
    record(value.rezics) &&
    typeof value.rezics.release === 'string' &&
    typeof value.rezics.revision === 'number' &&
    Number.isFinite(value.rezics.revision)
  );
}

function comparisonField(value: unknown, property: string): value is WorkReleaseCardField {
  if (!record(value) || typeof value.state !== 'string') return false;
  if (value.state !== 'available') return Object.hasOwn(comparisonEmptyStates, value.state);
  return (
    Array.isArray(value.statements) &&
    value.statements.length <= 32 &&
    value.statements.every((statement) => comparisonStatement(statement) && statement.property.id === property) &&
    comparisonRelated(value.related)
  );
}

/** A malformed optional HTTP comparison cannot retire an independently admitted membership window. */
export function admitWorkReleaseCards(value: unknown, rows: readonly unknown[], work: string): WorkReleaseCards {
  const unavailable: WorkReleaseCards = { state: 'unavailable' };
  if (!record(value) || encodedBytes(value) > 2 * 1024 * 1024) return unavailable;
  if (value.state === 'unavailable') return value as WorkReleaseCards;
  if (value.state !== 'available' || !Array.isArray(value.cards) || value.cards.length > releaseCardLimit)
    return unavailable;
  if (rows.length > releaseCardLimit) return unavailable;
  const membership = new Map<string, { index: number; type: string }>();
  for (const [index, row] of rows.entries()) {
    if (!record(row) || !row.summary || !row.assertion) continue;
    if (
      typeof row.subject !== 'string' ||
      typeof row.statement !== 'string' ||
      row.property !== editionProperty ||
      !record(row.summary) ||
      row.summary.id !== row.subject ||
      typeof row.summary.type !== 'string' ||
      !record(row.assertion) ||
      row.assertion.id !== row.statement ||
      !record(row.assertion.property) ||
      row.assertion.property.id !== editionProperty ||
      !record(row.assertion.value) ||
      row.assertion.value.type !== 'value' ||
      row.assertion.value.content !== work
    )
      return unavailable;
    const key = `${row.subject}:${row.statement}`;
    if (membership.has(key)) return unavailable;
    membership.set(key, { index, type: row.summary.type });
  }
  let previous = -1;
  for (const card of value.cards) {
    if (
      !record(card) ||
      typeof card.subject !== 'string' ||
      typeof card.type !== 'string' ||
      !comparisonStatement(card.membership, false)
    )
      return unavailable;
    const admitted = membership.get(`${card.subject}:${card.membership.id}`);
    const fields = card.fields;
    if (
      !admitted ||
      admitted.index <= previous ||
      card.type !== admitted.type ||
      !comparisonSummary(card.summary, card.subject) ||
      card.summary.type !== card.type ||
      card.membership.property.id !== editionProperty ||
      card.membership.value.type !== 'value' ||
      card.membership.value.content !== work ||
      !comparisonRelated(card.related) ||
      !record(fields) ||
      !Object.keys(comparisonProperties).every((property) => comparisonField(fields[property], property))
    )
      return unavailable;
    previous = admitted.index;
  }
  return value as WorkReleaseCards;
}
