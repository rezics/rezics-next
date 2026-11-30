import type { Collection, CollectionMember } from '../../library/contract/collection.ts';
import type { SubjectLinksPage } from '../links.ts';

type EditionPublication = Readonly<{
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
  members: readonly AdmittedReadingMember[];
}>;

export type AdaptationContinuationSelection = Readonly<{
  adaptation: Readonly<{ id: string; sourceKey: string }>;
  source: Readonly<{ id: string; sourceKey: string }>;
  /** The selected source's current, admitted inverse relation window. */
  links: Pick<SubjectLinksPage, 'links' | 'freshness'>;
  /** The existing edition and work/series reads supply this exact binding. */
  edition: Partial<EditionPublication> & Readonly<{ id: string; sourceId: string }>;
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
      edition: EditionPublication;
      relationStatementId: string;
      /** Chapter correspondence establishes neither scene-by-scene coverage nor a complete adaptation. */
      overlap: readonly DocumentedPart[];
      extent: 'documented-parts-only';
      references: readonly string[];
      next: { part: DocumentedPart; collection: CollectionDestination | null } | null;
    };

function collectionDestination(
  selection: AdaptationContinuationSelection,
  part: DocumentedPart,
): CollectionDestination | null {
  const { order, adaptation, edition } = selection;
  if (!order || order.filtered) return null;

  const index = order.members.findIndex(({ id }) => id === order.adaptationOccurrence);
  if (index < 0 || order.members[index]?.subjectId !== adaptation.id) return null;
  const member = order.members[index + 1];
  if (member?.part?.editionId !== edition.id || member.part.key !== part.key) return null;
  return {
    collectionId: order.collection.id,
    collectionRevision: order.collection.revision,
    orderEpoch: order.collection.orderEpoch,
    occurrenceId: member.id,
    subjectId: member.subjectId,
  };
}

/** Project one documented handoff from already admitted reads without scanning other pages or resolving new IDs. */
export function readAdaptationContinuation(
  selection: AdaptationContinuationSelection,
  coverage: DocumentedAdaptationCoverage,
): AdaptationContinuation {
  const { adaptation, source, links, edition } = selection;
  if (
    adaptation.sourceKey !== coverage.adaptation ||
    source.sourceKey !== coverage.source ||
    !links.freshness.caught_up
  )
    return { state: 'unknown', reason: 'relation' };

  const relation = links.links.find(
    ({ subject, property, statement, assertion, summary }) =>
      subject === adaptation.id &&
      summary?.id === adaptation.id &&
      property === coverage.property &&
      assertion?.id === statement &&
      assertion.property.id === property &&
      assertion.property.data_type === 'wikibase-item' &&
      assertion.rank !== 'deprecated' &&
      assertion.value.type === 'value' &&
      assertion.value.content === source.id &&
      assertion.references.some(({ parts }) =>
        parts.some(
          ({ property, value }) =>
            property.id === 'schema:url' && value.type === 'value' && typeof value.content === 'string' && !!value.content,
        ),
      ),
  );
  if (!relation) return { state: 'unknown', reason: 'relation' };

  if (
    edition.sourceId !== source.id ||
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
    edition: coverage.edition,
    relationStatementId: relation.statement,
    overlap: coverage.parts.slice(first, last + 1),
    extent: 'documented-parts-only',
    references: coverage.references,
    next: next ? { part: next, collection: collectionDestination(selection, next) } : null,
  };
}
