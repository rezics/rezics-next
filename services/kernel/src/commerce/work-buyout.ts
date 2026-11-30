import { routeOf } from '../route/contract.ts';

export type WorkBuyoutScope = Readonly<{ workId: string; programmeId: string }>;

export type WorkBuyoutTerms = Readonly<{
  kind: 'work-buyout-v1';
  workId: string;
  programmeId: string;
  phase: 'complete' | 'early-access';
  delivery: 'current-and-future-eligible-releases';
}>;

/** Exact evidence operands, not an authorization capability. Content still owns the protected read. */
export type WorkReleaseBinding = Readonly<{
  workId: string;
  programmeId: string;
  catalogueId: string;
  publicationRevisionId: string;
  occurrenceId: string;
  targetPostId: string;
  targetRevisionId: string;
  targetSha256: string;
}>;

const sha256 = /^[a-f0-9]{64}$/;

function nativeId(value: unknown): value is string {
  return typeof value === 'string' && routeOf(value) !== null;
}

function nativeScope(value: Readonly<{ workId: unknown; programmeId: unknown }>): boolean {
  return nativeId(value.workId) && nativeId(value.programmeId) && routeOf(value.workId) === routeOf(value.programmeId);
}

/** Captures terms for explicit checkout consent. A catalogue link or locale never selects a sale programme. */
export function decodeWorkBuyoutTerms(value: unknown): WorkBuyoutTerms {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    throw new TypeError('Invalid Work buyout terms');
  const terms = value as Record<string, unknown>;
  if (
    Object.keys(terms).length !== 5 ||
    !['kind', 'workId', 'programmeId', 'phase', 'delivery'].every((key) => Object.hasOwn(terms, key)) ||
    terms.kind !== 'work-buyout-v1' ||
    !nativeId(terms.workId) ||
    !nativeId(terms.programmeId) ||
    !nativeScope({ workId: terms.workId, programmeId: terms.programmeId }) ||
    (terms.phase !== 'complete' && terms.phase !== 'early-access') ||
    terms.delivery !== 'current-and-future-eligible-releases'
  )
    throw new TypeError('Invalid Work buyout terms');
  return Object.freeze({
    kind: terms.kind,
    workId: terms.workId,
    programmeId: terms.programmeId,
    phase: terms.phase,
    delivery: terms.delivery,
  });
}

/** Early access graduates to completion without creating a second opportunity to charge the same buyer. */
export function workBuyoutAcquisitionKey(scope: WorkBuyoutScope): string {
  if (!nativeScope(scope)) throw new TypeError('Invalid Work buyout scope');
  return JSON.stringify(['work-buyout-v1', scope.workId, scope.programmeId]);
}

export function sameWorkBuyoutTerms(left: WorkBuyoutTerms, right: WorkBuyoutTerms): boolean {
  return left.phase === right.phase && workBuyoutAcquisitionKey(left) === workBuyoutAcquisitionKey(right);
}

/** Bind native membership evidence to the exact chosen chapter body, never a historical catalogue association.
 * Callers still must check live entitlement, programme membership, native release eligibility and final disclosure.
 */
export function sameWorkBuyoutRelease(
  scope: WorkBuyoutScope,
  expected: WorkReleaseBinding,
  observed: WorkReleaseBinding,
): boolean {
  const fields = ['catalogueId', 'publicationRevisionId', 'occurrenceId', 'targetPostId', 'targetRevisionId'] as const;
  return (
    nativeScope(scope) &&
    scope.workId === expected.workId &&
    scope.workId === observed.workId &&
    scope.programmeId === expected.programmeId &&
    scope.programmeId === observed.programmeId &&
    fields.every((key) => nativeId(expected[key]) && expected[key] === observed[key]) &&
    routeOf(expected.catalogueId) === routeOf(expected.publicationRevisionId) &&
    routeOf(expected.catalogueId) === routeOf(expected.occurrenceId) &&
    routeOf(expected.targetPostId) === routeOf(expected.targetRevisionId) &&
    typeof expected.targetSha256 === 'string' &&
    sha256.test(expected.targetSha256) &&
    expected.targetSha256 === observed.targetSha256
  );
}
