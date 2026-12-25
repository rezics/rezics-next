import type { Collection, CollectionMember } from '../../library/contract/collection.ts';
import type { SubjectLinksPage } from '../links.ts';

type EditionPublication = Readonly<{
  sourceKey: string;
  isbn: string;
  language: string;
  platform: string;
  publicationRegion: string;
}>;

type DocumentedPart = Readonly<{
  key: string;
  label: string;
}>;

export type DocumentedAdaptationCoverage = Readonly<{
  adaptation: string;
  source: string;
  property: 'wdt:P144' | 'rezics:crossMediaCounterpart';
  relationCitations: readonly [string, ...string[]];
  edition: EditionPublication;
  /** Ordered parts of this edition, with an inclusive correspondence to the selected adaptation. */
  parts: readonly DocumentedPart[];
  firstCovered: string;
  lastCovered: string;
  references: readonly [string, ...string[]];
}>;

type AdmittedReadingMember = Readonly<Pick<CollectionMember, 'id' | 'subjectId'>> & {
  /** An exact part locator already resolved by the reading-entry owner for this occurrence. */
  part?: Readonly<{ editionId: string; key: string }>;
};

type CurrentReadingOrder = Readonly<{
  collection: Pick<Collection, 'id' | 'revision' | 'orderEpoch'> & { membershipKind: 'curated' };
  filtered: boolean;
  adaptationOccurrence: string;
  /** The order owner established this exact successor in the current native order. */
  successorOccurrence: string | null;
  members: readonly AdmittedReadingMember[];
}>;

type SubjectLink = SubjectLinksPage['links'][number];
type AdmittedLink = Readonly<Pick<SubjectLink, 'subject' | 'property' | 'statement' | 'assertion'>> & {
  summary?: Readonly<Pick<NonNullable<SubjectLink['summary']>, 'id'>> | null;
};

export type AdaptationContinuationSelection = Readonly<{
  adaptation: Readonly<{ id: string; sourceKey: string }>;
  source: Readonly<{ id: string; sourceKey: string }>;
  /** The selected source's current, admitted inverse relation window. */
  links: Readonly<{
    sourceId: string;
    links: readonly AdmittedLink[];
    freshness: Pick<SubjectLinksPage['freshness'], 'caught_up'>;
  }>;
  /** The existing edition and work/series reads supply this exact binding. */
  edition: (Partial<EditionPublication> & Readonly<{ id: string; sourceId: string }>) | null;
  order?: CurrentReadingOrder;
}>;

type CollectionDestination = Readonly<{
  collectionId: string;
  collectionRevision: number;
  orderEpoch: number;
  occurrenceId: string;
  subjectId: string;
}>;

export type AdaptationContinuation =
  | { state: 'unknown'; reason: 'relation' | 'edition' | 'coverage' }
  | {
      state: 'documented';
      edition: EditionPublication & Readonly<{ id: string }>;
      relationStatementId: string;
      relationCitations: readonly string[];
      /** Chapter correspondence establishes neither scene-by-scene coverage nor a complete adaptation. */
      overlap: readonly DocumentedPart[];
      extent: 'documented-parts-only';
      outsideOverlap: 'unknown';
      references: readonly string[];
      next: { part: DocumentedPart; collection: CollectionDestination | null } | null;
    };

function collectionDestination(
  order: CurrentReadingOrder | undefined,
  adaptationId: string,
  editionId: string,
  part: DocumentedPart,
): CollectionDestination | null {
  if (!order || order.filtered) return null;

  const index = order.members.findIndex(({ id }) => id === order.adaptationOccurrence);
  if (index < 0 || order.members[index]?.subjectId !== adaptationId) return null;
  const member = order.members[index + 1];
  if (
    !member ||
    member.id !== order.successorOccurrence ||
    member.subjectId === null ||
    member.part?.editionId !== editionId ||
    member.part.key !== part.key
  )
    return null;
  return {
    collectionId: order.collection.id,
    collectionRevision: order.collection.revision,
    orderEpoch: order.collection.orderEpoch,
    occurrenceId: member.id,
    subjectId: member.subjectId,
  };
}

/** Project one reviewed handoff from the caller's current, admitted reads.
 * The relation and edition must share that reader's disclosure. A Collection member's part locator
 * comes from the owner of the reading order. This resolver supplies no identity or access evidence.
 */
export function readAdaptationContinuation(
  selection: AdaptationContinuationSelection,
  coverage: DocumentedAdaptationCoverage,
): AdaptationContinuation {
  const { adaptation, source, links, edition } = selection;
  if (
    adaptation.sourceKey !== coverage.adaptation ||
    source.sourceKey !== coverage.source ||
    links.sourceId !== source.id ||
    !links.freshness.caught_up
  )
    return { state: 'unknown', reason: 'relation' };

  const relations = links.links.filter(
    ({ subject, property, statement, assertion, summary }) =>
      subject === adaptation.id &&
      summary?.id === adaptation.id &&
      property === coverage.property &&
      assertion?.id === statement &&
      assertion.property.id === property &&
      assertion.property.data_type === 'wikibase-item' &&
      assertion.rank !== 'deprecated' &&
      assertion.value.type === 'value' &&
      assertion.value.content === source.id,
  );
  const [relation] = relations;
  if (relations.length !== 1 || !relation?.assertion) return { state: 'unknown', reason: 'relation' };
  const disclosedCitations = new Set(
    relation.assertion.references.flatMap(({ parts }) =>
      parts.flatMap(({ property, value }) =>
        property.id === 'schema:url' &&
        property.data_type === 'url' &&
        value.type === 'value' &&
        typeof value.content === 'string'
          ? [value.content]
          : [],
      ),
    ),
  );
  const relationCitations = coverage.relationCitations.filter((citation) => disclosedCitations.has(citation));
  if (!relationCitations.length) return { state: 'unknown', reason: 'relation' };

  if (
    !edition ||
    edition.sourceId !== source.id ||
    edition.sourceKey !== coverage.edition.sourceKey ||
    edition.isbn?.replaceAll('-', '') !== coverage.edition.isbn ||
    edition.language !== coverage.edition.language ||
    edition.platform !== coverage.edition.platform ||
    edition.publicationRegion !== coverage.edition.publicationRegion
  )
    return { state: 'unknown', reason: 'edition' };

  const keys = coverage.parts.map(({ key }) => key);
  const first = keys.indexOf(coverage.firstCovered);
  const last = keys.indexOf(coverage.lastCovered);
  if (first < 0 || last < first || new Set(keys).size !== keys.length) return { state: 'unknown', reason: 'coverage' };

  const next = coverage.parts[last + 1];
  return {
    state: 'documented',
    edition: { ...coverage.edition, id: edition.id },
    relationStatementId: relation.statement,
    relationCitations,
    overlap: coverage.parts.slice(first, last + 1),
    extent: 'documented-parts-only',
    outsideOverlap: 'unknown',
    references: coverage.references,
    next: next
      ? { part: next, collection: collectionDestination(selection.order, adaptation.id, edition.id, next) }
      : null,
  };
}
