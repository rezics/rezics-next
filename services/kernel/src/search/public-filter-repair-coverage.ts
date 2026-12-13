import type { DiscoveryFilterDocument } from '@rezics/filter';
import type { PublicFilterProjectionRecord } from '../semantic/public-filter-source-contract.ts';
import type { PublicCanonicalCaptureInput } from './public-filter-consumer-contract.ts';
import { catalogueBookProperties } from './public-filter-capture-dependencies.ts';
import { bookFilterPredicate } from './book-filter-predicate.ts';

export type RepairCoverageScope = Readonly<{
  capture: PublicCanonicalCaptureInput;
  subjectPublication: boolean;
  mixedPreparation: boolean;
}>;

function usesOnlyTypes(filter: DiscoveryFilterDocument): boolean {
  if ('and' in filter) return filter.and.every(usesOnlyTypes);
  if ('or' in filter) return filter.or.every(usesOnlyTypes);
  if ('not' in filter) return usesOnlyTypes(filter.not);
  return 'kind' in filter || 'type' in filter;
}

const bookInputs = new Set([
  'schema:keywords',
  'schema:wordCount',
  'schema:name',
  'schema:alternateName',
  'schema:inLanguage',
]);

/** Dispatch the keyed writer only after the complete Source stream covers this capture's inputs. */
export function hasDispatchableRepairCoverage(
  records: readonly (Pick<PublicFilterProjectionRecord, 'indexed'> & {
    statement?: { property: { id: string } };
  })[],
  { capture, subjectPublication, mixedPreparation }: RepairCoverageScope,
): boolean {
  if (!records.some((row) => row.indexed === null)) return true;
  // These records remain not_proven for matcher coverage in either polarity.
  if ('representation' in capture) {
    const filter = capture.filterDocument;
    return (
      mixedPreparation &&
      capture.representation === 'discovery-v1' &&
      capture.comparator === 'mixed-public-v1' &&
      capture.textField === undefined &&
      capture.creditQualifiers === undefined &&
      capture.after === undefined &&
      (filter === undefined ||
        usesOnlyTypes(filter) ||
        (bookFilterPredicate(filter) &&
          (capture.overflowProperties ?? []).every((property) => bookInputs.has(property)) &&
          records.every(
            ({ indexed, statement }) =>
              indexed !== null ||
              (typeof statement?.property?.id === 'string' &&
                !!statement.property.id &&
                !bookInputs.has(statement.property.id)),
          )))
    );
  }
  return (
    subjectPublication &&
    'sort' in capture &&
    capture.sort === 'id' &&
    capture.filterDocument === undefined &&
    capture.text === undefined &&
    capture.filter === undefined &&
    capture.query === undefined &&
    capture.boost === undefined &&
    capture.after === undefined &&
    (!capture.catalogueBookProperties ||
      records.every(
        ({ indexed, statement }) =>
          indexed !== null ||
          (typeof statement?.property?.id === 'string' &&
            !!statement.property.id &&
            catalogueBookProperties.every((property) => property !== statement.property.id)),
      ))
  );
}
