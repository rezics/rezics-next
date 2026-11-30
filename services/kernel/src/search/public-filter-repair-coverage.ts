import type { DiscoveryFilterDocument } from '@rezics/filter';
import type { PublicFilterProjectionRecord } from '../semantic/public-filter-source-contract.ts';
import type { PublicCanonicalCaptureInput } from './public-filter-consumer-contract.ts';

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

export function permitsIncompleteMixedRepair(
  capture: Extract<PublicCanonicalCaptureInput, { representation: string }>,
): boolean {
  return (
    capture.representation === 'discovery-v1' &&
    capture.comparator === 'mixed-public-v1' &&
    capture.textField === undefined &&
    capture.creditQualifiers === undefined &&
    capture.after === undefined &&
    (capture.filterDocument === undefined || usesOnlyTypes(capture.filterDocument))
  );
}

/** A complete Source projection can dispatch keyed repair when its capture needs no scalar statement match. */
export function hasDispatchableRepairCoverage(
  records: readonly Pick<PublicFilterProjectionRecord, 'indexed'>[],
  { capture, subjectPublication, mixedPreparation }: RepairCoverageScope,
): boolean {
  if (!records.some((row) => row.indexed === null)) return true;
  // These records remain not_proven for matcher coverage in either polarity.
  if ('representation' in capture) {
    return mixedPreparation && permitsIncompleteMixedRepair(capture);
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
    capture.after === undefined
  );
}
