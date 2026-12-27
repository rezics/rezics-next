import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';
import type { FilterDocument, FilterRelease } from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { PublicFilterCost } from '../semantic/index.ts';
import type {
  PublicFilterConsumerContext,
  PublicFilterConsumerJob,
  PublicFilterConsumerOperations,
} from './public-filter-consumer-contract.ts';
import type { createFacetNativeOperations } from './facet-discovery-operations.ts';
import type { FacetScopeCursorBinding } from './facet-discovery-contract.ts';
import { bindSearchIdentityCursorRequest } from './canonical-keyset-admit.ts';
import { decodeSearchCursor, encodeSearchCursor, type SearchCursorBinding } from './cursor.ts';
import type { FacetDiscovery200Response, FacetDiscoveryValue } from './facet-discovery-contract.ts';
import type {
  FacetDiscoveryProvider,
  FacetNativePlan,
  FacetNativeRead,
  FacetNativeOpening,
  FacetNativeCapture,
} from './facet-discovery-native.ts';
import { codeFacet, typeFacetLabels, type Facet } from './facets.ts';
import { chooseTexts } from './hits.ts';
import type { TextNode } from './text.ts';
import type { CreditQualifierOperand } from './credit-search-query.ts';
import { boundedFacetPreparation, FACET_PREPARATION_STEPS } from './facet-discovery-native.ts';
import { scopedFacetIdentityKey, type ScopedFacetAdmission } from './scoped-facet-source.ts';

const operation = 'POST /v1/subjects:facets';
const ready = () => new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
const restart = () => new ProblemError('search_restart_required');
const compare = (left: string, right: string) => Buffer.compare(Buffer.from(left), Buffer.from(right));

/** Pin one physical generation. Only fresh or replacement statement captures may schedule enrollment. */
export function facetConsumerAdapter(
  generation: number,
  open: (
    context: PublicFilterConsumerContext,
  ) => Promise<
    Pick<PublicFilterConsumerOperations, 'capture' | 'query' | 'executeFacetPopulation' | 'closeObservation'>
  >,
  prepare?: (job: PublicFilterConsumerJob) => Promise<void>,
): Pick<Parameters<typeof createFacetNativeOperations>[0], 'capture' | 'query' | 'retireFacet' | 'prepare'> {
  return {
    ...(prepare && { prepare }),
    retireFacet: async (queried, context) => {
      const handle = await open(context);
      await handle.closeObservation(queried, context);
    },
    query: async (queried, context, property, support) => {
      const handle = await open(context);
      if (property === undefined) return handle.query(queried, context);
      if (!handle.executeFacetPopulation) throw ready();
      return handle.executeFacetPopulation(queried, property, context, support);
    },
    capture: async (plan, snapshot, context, facetObservation) => {
      const handle = await open(context);
      return handle.capture(
        {
          plan: { ...plan, generation },
          snapshot,
          ...(facetObservation && { facetObservation }),
          ...(prepare &&
            plan.facetPopulation &&
            (!facetObservation || facetObservation.kind === 'replacement') && { scheduleFacet: true as const }),
        },
        context,
      );
    },
  };
}

type Position = Readonly<{
  observation: string;
  build: string;
  generation: string;
  key: string;
  searchGeneration: number;
  source: string;
  consumer: string;
  release: string;
}>;

export type FacetDiscoveryInput = Readonly<{
  principal: 'anonymous' | `account:${string}`;
  identityEpoch: string;
  text: TextNode | undefined;
  textField?: 'credited_creator';
  creditQualifiers?: readonly CreditQualifierOperand[];
  filter: FilterDocument | undefined;
  originalFilter: FilterDocument | undefined;
  kinds?: readonly string[];
  release: FilterRelease;
  facets: readonly Facet[];
  languages: readonly string[] | undefined;
  now: number;
  context: PublicFilterConsumerContext;
  /** Internal request supplied by the Realm/Collection admission owner from the Access observation application. */
  scope?: ScopedFacetAdmission;
  scopeBinding?: FacetScopeCursorBinding;
}>;

function invalid(index: number): never {
  throw new ProblemError('invalid_request', {
    errors: [{ pointer: `/facets/${index}/cursor`, code: 'invalid_format' }],
  });
}

/** Syntax and whole-page reservation happen before any Source, engine or native capture I/O. */
export function admitFacetPage(facets: readonly Facet[]) {
  const slots = facets.reduce((sum, facet) => sum + facet.size, 0);
  if (slots > 128)
    throw new ProblemError('unsupported_query', { errors: [{ pointer: '/facets', code: 'unsupported' }] });
  const candidates = facets.reduce((sum, facet) => sum + 2 * facet.size + 2, 0);
  return {
    slots,
    candidates,
    points: 16 * facets.length + 8 * candidates,
    rows: 64 * facets.length + 16 * candidates,
    // Capture plus each of the 256 bounded preparation steps (index anchor, text membership,
    // and credited witness confirmation) and current page/lookahead witnesses share one ledger.
    engineReads:
      4 * facets.length +
      3 * FACET_PREPARATION_STEPS * facets.length +
      facets.reduce((sum, facet) => sum + facet.size + 1, 0),
    statements: 8 + 4 * facets.length,
  };
}

export type FacetCursorInput = Pick<
  FacetDiscoveryInput,
  | 'principal'
  | 'identityEpoch'
  | 'text'
  | 'textField'
  | 'creditQualifiers'
  | 'originalFilter'
  | 'kinds'
  | 'languages'
  | 'facets'
  | 'now'
  | 'scopeBinding'
>;
export function facetCursorReleaseBinding(release: FilterRelease, scopeBinding?: FacetScopeCursorBinding): string {
  const canonical = canonicalize(scopeBinding ? { release, admission: scopeBinding.admission } : release);
  if (canonical === undefined) throw ready();
  return createHash('sha256').update(canonical).digest('hex');
}

export function facetCursorBinding(input: FacetCursorInput, facet: Facet): SearchCursorBinding {
  return {
    operation,
    principal: input.principal,
    request: bindSearchIdentityCursorRequest(
      {
        text: input.text ?? null,
        textField: input.textField ?? null,
        creditQualifiers: input.textField ? (input.creditQualifiers ?? []) : null,
        filter: input.originalFilter ?? null,
        kinds: input.kinds ?? null,
        property: facet.property,
        languages: input.languages ?? null,
        size: facet.size,
        ...(input.scopeBinding ? { scope: input.scopeBinding.request } : {}),
      },
      input.identityEpoch,
    ),
  };
}

async function position(
  ring: KeyRing,
  input: FacetCursorInput,
  facet: Facet,
  index: number,
): Promise<Position | undefined> {
  if (facet.cursor === undefined) return undefined;
  const decoded = await decodeSearchCursor(ring, facetCursorBinding(input, facet), facet.cursor, input.now);
  if (!decoded.ok) {
    if (decoded.reason === 'expired') throw restart();
    invalid(index);
  }
  const [version, observation, build, generation, key, source, consumer, release] = decoded.after;
  if (
    decoded.after.length !== 8 ||
    version !== 'facet-v3' ||
    typeof observation !== 'string' ||
    !observation ||
    typeof build !== 'string' ||
    !build ||
    typeof generation !== 'string' ||
    !/^[1-9][0-9]*$/.test(generation) ||
    typeof key !== 'string' ||
    !key ||
    !key.isWellFormed() ||
    typeof source !== 'string' ||
    !source ||
    typeof consumer !== 'string' ||
    !/^[0-9a-f]{64}$/.test(consumer) ||
    typeof release !== 'string' ||
    !/^[0-9a-f]{64}$/.test(release)
  )
    invalid(index);
  return {
    observation,
    build,
    generation,
    key,
    source,
    consumer,
    release,
    searchGeneration: decoded.generation,
  };
}

/** Authenticate original static query/principal before reading changing meaning or runtime availability. */
export async function authenticateFacetCursors(ring: KeyRing, input: FacetCursorInput) {
  const positions: (Position | undefined)[] = [];
  for (const [index, facet] of input.facets.entries()) positions.push(await position(ring, input, facet, index));
  return positions;
}
export function validateFacetCursorRelease(
  positions: readonly (Position | undefined)[],
  release: FilterRelease,
  scopeBinding?: FacetScopeCursorBinding,
) {
  if (positions.some((previous) => previous && previous.release !== facetCursorReleaseBinding(release, scopeBinding)))
    throw restart();
}

// Native registration includes physical incarnation, complete meaning and the registered read definition.
// Keep that context confidential and fixed-size under the existing Search cursor profile.
function consumerBinding(read: FacetNativeRead): string {
  const canonical = canonicalize({
    consumer: read.queried.consumer,
    meaning: read.plan.meaning.digest,
    kinds: read.plan.kinds ?? null,
    text: read.plan.text ?? null,
    textField: read.plan.textField ?? null,
    creditQualifiers: read.plan.creditQualifiers ?? null,
    ...(read.plan.scope ? { scope: scopedFacetIdentityKey(read.plan.scope.identity) } : {}),
  });
  if (canonical === undefined) throw ready();
  return createHash('sha256').update(canonical).digest('hex');
}

/** Inclusive diagnostic admission: no retry or sibling gets a fresh copy of the common ledger.
 * The native producer still enforces actual SQL/bytes/connection ceilings; these counters cannot certify it.
 */
function ledger(facets: readonly Facet[]) {
  const budget = admitFacetPage(facets);
  const totals: { -readonly [K in keyof PublicFilterCost]: number } = {
    inputKeys: 0,
    candidates: 0,
    accessPoints: 0,
    dependencyPoints: 0,
    engineSearches: 0,
    engineIteratorSteps: 0,
    outputSlots: 0,
    resultWrites: 0,
    frontierWrites: 0,
  };
  const units = Object.keys(totals) as (keyof PublicFilterCost)[];
  return (cost: PublicFilterCost, preparation?: readonly PublicFilterCost[], priorSteps = 0) => {
    const serving = { ...cost };
    if (units.some((key) => !Number.isSafeInteger(cost[key]) || cost[key] < 0)) throw ready();
    // The native capture reports inclusive cost. Each bounded preparation
    // step has its own input ceiling. Only that exact work can be deducted
    // from the common page. Sibling checks and final disclosure stay shared.
    if (preparation) {
      if (priorSteps + preparation.length > 3 + 2 * FACET_PREPARATION_STEPS) throw ready();
      for (const step of preparation) {
        if (!boundedFacetPreparation(step)) throw ready();
        for (const key of units) {
          if (!Number.isSafeInteger(step[key]) || step[key] < 0 || step[key] > serving[key]) throw ready();
          serving[key] -= step[key];
        }
      }
    }
    for (const key of units) {
      if (!Number.isSafeInteger(serving[key]) || serving[key] < 0) throw ready();
      totals[key] += serving[key];
      if (!Number.isSafeInteger(totals[key])) throw ready();
    }
    if (
      totals.candidates > budget.candidates ||
      totals.accessPoints + totals.dependencyPoints > budget.points ||
      totals.engineSearches > budget.engineReads ||
      totals.outputSlots > budget.slots
    )
      throw ready();
  };
}

function values(
  entries: readonly FacetDiscoveryValue[],
  read: FacetNativeRead,
  release: FilterRelease,
  languages: readonly string[] | undefined,
): FacetDiscoveryValue[] {
  let previous = read.after;
  return entries.map((entry) => {
    if (
      typeof entry.value !== 'string' ||
      !entry.value ||
      !entry.value.isWellFormed() ||
      (previous !== null && compare(previous, entry.value) >= 0)
    )
      throw ready();
    if (
      read.plan.valueKind === 'item' &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(entry.value)
    )
      throw ready();
    previous = entry.value;
    const available = read.plan.valueKind === 'type' ? typeFacetLabels(release, entry.value) : entry.labels;
    if (!available || Object.values(available).some((label) => typeof label !== 'string')) throw ready();
    // Only native current eligible labels reach this boundary. Language choice adds no permission.
    const labels =
      read.plan.valueKind === 'code'
        ? {}
        : chooseTexts(
            Object.entries(available).map(([language, value]) => ({ language, value })),
            languages,
            undefined,
          );
    return { value: entry.value, labels };
  });
}

/** Consume actual native capture/page operations. There is no preview, sampler or returned-row safety fallback.
 * Capture deduplicates durable builds; only immutable prepared observations may reach pageFacets.
 * Native pageFacets is the single shared START/final protocol, not one separately budgeted call per property.
 */
export async function readFacetDiscovery(
  ring: KeyRing,
  provider: FacetDiscoveryProvider,
  input: FacetDiscoveryInput,
  positions: readonly (Position | undefined)[],
): Promise<FacetDiscovery200Response> {
  const charge = ledger(input.facets);
  // HTTP carries a live scope reader even on unscoped requests. The native
  // population copies this context. Authority belongs to the admitted plan.
  const context = { deadline: input.context.deadline };
  const checkDeadline = () => {
    if (Date.now() >= context.deadline) throw new ProblemError('deadline_exceeded');
  };
  checkDeadline();
  const scopeIdentity = input.scope ? scopedFacetIdentityKey(input.scope.identity) : undefined;
  if (input.scope !== undefined && input.scopeBinding?.admission !== scopeIdentity) throw ready();
  if (input.scope === undefined && input.scopeBinding !== undefined) throw ready();
  validateFacetCursorRelease(positions, input.release, input.scopeBinding);
  if (!Number.isSafeInteger(provider.generation) || provider.generation < 1 || !provider.source) throw ready();
  if (positions.some((previous) => previous && previous.source !== provider.source)) throw restart();
  if (canonicalize(provider.meaning.release) !== canonicalize(input.release)) {
    if (positions.some(Boolean)) throw restart();
    throw ready();
  }
  const reads: FacetNativeRead[] = [];
  let preparing = false;
  function accept(index: number, plan: FacetNativePlan, captured: FacetNativeCapture) {
    const facet = input.facets[index]!;
    const previous = positions[index];
    if (captured.status !== 'captured') {
      if (
        captured.status === 'unready' &&
        ['incarnation_changed', 'observation_lost'].includes(captured.reason) &&
        positions[index]
      )
        throw restart();
      preparing = true;
      return;
    }
    const snapshot = captured.queried.snapshot;
    // Direct admission is deliberately closed until its independent native proof exists.
    if (snapshot.kind !== 'prepared') throw ready();
    if (
      previous &&
      (previous.searchGeneration !== provider.generation ||
        previous.observation !== snapshot.observation ||
        previous.build !== snapshot.build ||
        previous.generation !== snapshot.generation.toString())
    )
      throw restart();
    const read = {
      plan,
      queried: captured.queried,
      ...(captured.textObservation ? { textObservation: captured.textObservation } : {}),
      size: facet.size,
      after: previous?.key ?? null,
    };
    if (previous && previous.consumer !== consumerBinding(read)) throw restart();
    reads[index] = read;
  }

  // Fresh statement siblings can reserve their individual descriptors before
  // any one value generation consumes the request. Cursors keep their original
  // stop-on-mismatch order. Never delay a scoped or text/PIT operation.
  const freshStatements =
    !input.scope &&
    input.text === undefined &&
    input.textField === undefined &&
    input.creditQualifiers === undefined &&
    !positions.some(Boolean) &&
    input.facets.every((facet) => facet.property !== 'type' && facet.cursor === undefined);
  const pending: { index: number; plan: FacetNativePlan; phase: FacetNativeOpening; steps: number }[] = [];
  for (const [index, facet] of input.facets.entries()) {
    checkDeadline();
    const plan: FacetNativePlan = {
      filterDocument: input.filter,
      text: input.text,
      ...(input.textField === undefined ? {} : { textField: input.textField }),
      ...(input.creditQualifiers === undefined ? {} : { creditQualifiers: input.creditQualifiers }),
      property: facet.property,
      valueKind: facet.property === 'type' ? 'type' : codeFacet(input.release, facet.property) ? 'code' : 'item',
      meaning: provider.meaning,
      ...(input.kinds ? { kinds: input.kinds } : {}),
      ...(input.scope ? { scope: input.scope } : {}),
    };
    // A continuation may only reopen its own prepared population. Keep the
    // authenticated position separate from the canonical registration.
    const previous = positions[index];
    const captured = await provider.operations.captureFacet(
      {
        plan,
        ...(previous && { facetObservation: previous.observation }),
        ...(freshStatements && input.facets.length > 1 && { groupStatements: true as const }),
        ...(freshStatements && !input.kinds && { allowAssetHandoff: true as const }),
      },
      context,
    );
    charge(captured.cost, captured.preparation);
    if (captured.status === 'reserved' || captured.status === 'started') {
      if (!freshStatements || input.facets.length < 2) throw ready();
      pending.push({ index, plan, phase: captured, steps: captured.preparation.length });
    } else accept(index, plan, captured);
  }
  // Resolve pending query handoffs before building values. Resume only the
  // original one-use closures, serially, under the same deadline and ledger.
  for (const stage of ['reserved', 'started'] as const) {
    for (const entry of pending) {
      if (entry.phase.status !== stage) continue;
      checkDeadline();
      const next = await entry.phase.resume();
      charge(next.cost, next.preparation, entry.steps);
      entry.phase = next;
      entry.steps += next.preparation?.length ?? 0;
      if (next.status !== 'started') accept(entry.index, entry.plan, next);
    }
  }
  if (preparing || reads.length !== input.facets.length) throw ready();
  checkDeadline();
  const page = await provider.operations.pageFacets({ reads }, context);
  charge(page.cost, page.status === 'unready' ? page.preparation : undefined);
  if (page.status !== 'ready') {
    if (
      page.status === 'unready' &&
      ['incarnation_changed', 'observation_lost'].includes(page.reason) &&
      positions.some(Boolean)
    )
      throw restart();
    throw ready();
  }
  if (page.facets.length !== reads.length || !Number.isFinite(Date.parse(page.asOf))) throw ready();
  // Validate every sibling before producing any confidential token. Nothing is published on a failed sibling.
  const result = page.facets.map((facet, index) => {
    const read = reads[index]!;
    if (
      facet.property !== read.plan.property ||
      facet.values.length > read.size ||
      (facet.hasMore && facet.values.length !== read.size) ||
      (read.after !== null && facet.values.length === 0)
    )
      throw ready();
    const selected = values(facet.values, read, input.release, input.languages);
    const last = selected.at(-1)?.value ?? null;
    if (facet.after !== last) throw ready();
    return { property: facet.property, values: selected, next: null as string | null };
  });
  for (const [index, facet] of page.facets.entries()) {
    if (!facet.hasMore) continue;
    const snapshot = reads[index]!.queried.snapshot;
    if (snapshot.kind !== 'prepared' || facet.after === null) throw ready();
    result[index]!.next = await encodeSearchCursor(
      ring,
      facetCursorBinding(input, input.facets[index]!),
      {
        generation: provider.generation,
        after: [
          'facet-v3',
          snapshot.observation,
          snapshot.build,
          snapshot.generation.toString(),
          facet.after,
          provider.source,
          consumerBinding(reads[index]!),
          facetCursorReleaseBinding(input.release, input.scopeBinding),
        ],
      },
      input.now,
    );
  }
  checkDeadline();
  const final = await page.finalize();
  charge(final.cost, final.status === 'changed' ? final.preparation : undefined);
  if (final.status !== 'current') {
    if (final.status === 'changed' && positions.some(Boolean)) throw restart();
    throw ready();
  }
  return { facets: result, as_of: page.asOf };
}
