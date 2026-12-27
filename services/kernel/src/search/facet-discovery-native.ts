import type { FilterDocument } from '@rezics/filter';
import { isDeepStrictEqual } from 'node:util';
import { PUBLIC_FILTER_PREPARATION_INPUT_LIMIT } from './public-filter-budget.ts';
import type { PublicFilterCost, PublicFilterProjectionMeaning } from '../semantic/index.ts';
import type {
  PublicCanonicalCaptureInput,
  PublicFilterConsumerCapture,
  PublicFilterConsumerContext,
  PublicFilterConsumerOperations,
  PublicFilterConsumerUnavailable,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';
import type { FacetDiscoveryValue } from './facet-discovery-contract.ts';
import type { ScopedFacetAdmission } from './scoped-facet-source.ts';
import type { TextNode } from './text.ts';
import type { CreditQualifierOperand } from './credit-search-query.ts';

/** Durable value preparation and its Source-only descriptor share the same bounded lifetime. */
export const FACET_PREPARATION_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const FACET_PREPARATION_STEPS = 256;

export function boundedFacetPreparation(step: PublicFilterCost) {
  return (
    step.inputKeys <= PUBLIC_FILTER_PREPARATION_INPUT_LIMIT &&
    step.accessPoints + step.dependencyPoints <= 8 * step.inputKeys &&
    step.candidates <= PUBLIC_FILTER_PREPARATION_INPUT_LIMIT &&
    step.resultWrites <= 1000 &&
    step.frontierWrites <= 1 &&
    step.engineSearches <= 4
  );
}

export type BookFacetProperty = 'schema:genre' | 'schema:keywords';

export function bookFacetProperty(property?: string): BookFacetProperty | undefined {
  return property === 'schema:keywords' || property === 'schema:genre' ? property : undefined;
}

/** This public definition contains no viewer, arbitrary predicate, text or private scope. */
export function bookFacetPlan(property: BookFacetProperty, meaning: PublicFilterProjectionMeaning): FacetNativePlan {
  // A worker reads the active pointer with its head. Projection accepts the
  // same exact digest and release pair as the foreground request.
  const { digest, release } = meaning;
  return {
    filterDocument: { type: { in: ['schema:Book'] } },
    text: undefined,
    property,
    valueKind: 'item',
    meaning: { digest, release },
  };
}

export function preparedBookFacet(plan: FacetNativePlan) {
  const property = bookFacetProperty(plan.property);
  return property && isDeepStrictEqual(plan, bookFacetPlan(property, plan.meaning)) ? property : undefined;
}

/** Reconstruct just the fixed operand. Capture does not carry the visitor's plan or cursor. */
export function bookFacetOperand(capture: PublicCanonicalCaptureInput) {
  if (!('facetPopulation' in capture)) return;
  const property = bookFacetProperty(capture.facetPopulation);
  const generation = capture.generation;
  if (!property || !generation || generation < 1 || !Number.isSafeInteger(generation)) return;
  return isDeepStrictEqual(capture, {
    generation,
    filterDocument: { type: { in: ['schema:Book'] } },
    text: undefined,
    sort: 'name',
    size: 1,
    overflowProperties: [property],
    facetPopulation: property,
  })
    ? property
    : undefined;
}

/** Native facet plan after ordinary facet admission. A scoped request is supplied internally by its owner
 * through `createScopedFacetApplication`; its source identity, meaning, population observation and current
 * authorization are retained and rechecked. The facet wire remains unchanged.
 */
export type FacetNativePlan = Readonly<{
  filterDocument: FilterDocument | undefined;
  kinds?: readonly string[];
  text: TextNode | undefined;
  textField?: 'credited_creator';
  creditQualifiers?: readonly CreditQualifierOperand[];
  property: string;
  valueKind: 'item' | 'code' | 'type';
  meaning: PublicFilterProjectionMeaning;
  /** Internal admission from the Realm/Collection owner; never parsed as a facet DTO field. */
  scope?: ScopedFacetAdmission;
}>;

/** Only an admitted unscoped facet can bind a purpose to its prepared capture. */
export function facetCapturePurpose(
  plan: FacetNativePlan,
  snapshot: 'prepared' | 'pit',
): { typeFacet?: true; facetPopulation?: string } {
  if ((plan.property === 'type') !== (plan.valueKind === 'type')) throw new TypeError('Facet kind mismatch');
  if (snapshot !== 'prepared' || plan.scope !== undefined) return {};
  return plan.valueKind === 'type' ? { typeFacet: true } : { facetPopulation: plan.property };
}

export type FacetNativeRead = Readonly<{
  plan: FacetNativePlan;
  queried: PublicFilterQueriedObservation;
  textObservation?: PublicFilterQueriedObservation;
  size: number;
  after: string | null;
}>;

export type FacetNativeReadyFacet = Readonly<{
  property: string;
  values: readonly FacetDiscoveryValue[];
  /** Last consumed key, never the undisclosed eligible lookahead. */
  after: string | null;
  /** Native eligible lookahead, not a capped storage page or a bucket estimate. */
  hasMore: boolean;
}>;

export type FacetNativePageFinalization = Readonly<{
  status: 'current' | 'changed' | 'preparing';
  cost: PublicFilterCost;
  /** A first page may reserve one successor after a confirmed change. */
  preparation?: readonly PublicFilterCost[];
}>;

export type FacetNativePageResult =
  | Readonly<{
      status: 'ready';
      facets: readonly FacetNativeReadyFacet[];
      asOf: string;
      cost: PublicFilterCost;
      /** One use, bound to these exact sibling reads; called after Search projects values and cursors. */
      finalize(): Promise<FacetNativePageFinalization>;
    }>
  | Readonly<{ status: 'preparing'; cost: PublicFilterCost }>
  | (PublicFilterConsumerUnavailable & { preparation?: readonly PublicFilterCost[] });

export type FacetNativeCapture = PublicFilterConsumerCapture & {
  textObservation?: PublicFilterQueriedObservation;
  /** Actual finite preparation calls included in cost, priced independently from the value seek. */
  preparation?: readonly PublicFilterCost[];
};

/** One use within the original request. Each phase reports only its own incremental work. */
type FacetPhase<Status extends string, Next> = Readonly<{
  status: Status;
  cost: PublicFilterCost;
  preparation: readonly PublicFilterCost[];
  resume(): Promise<Next>;
}>;
export type FacetNativeStart = FacetNativeCapture | FacetPhase<'started', FacetNativeCapture>;
export type FacetNativeOpening = FacetNativeStart | FacetPhase<'reserved', FacetNativeStart>;

export interface FacetNativeOperations {
  captureFacet(
    request: Readonly<{
      plan: FacetNativePlan;
      facetObservation?: string;
      groupStatements?: true;
      allowAssetHandoff?: true;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<FacetNativeOpening>;
  /** One atomic common page, including shared native START/FINAL, current targets and all siblings. */
  pageFacets(
    request: Readonly<{ reads: readonly FacetNativeRead[] }>,
    context: PublicFilterConsumerContext,
  ): Promise<FacetNativePageResult>;
  repairStep: PublicFilterConsumerOperations['repairStep'];
}

/** Trusted composition, not HTTP input. The native owner supplies the registered Source definition,
 * pinned complete meaning and, for scoped reads, the admitted native population.
 */
export type FacetDiscoveryProvider = Readonly<{
  source: string;
  meaning: PublicFilterProjectionMeaning;
  generation: number;
  operations: FacetNativeOperations;
}>;
