import { assetFacetPlan, type AssetFacetProperty } from './asset-facet.ts';
import type { Access } from '../request/access.ts';
import type { KernelClock } from '../clock.ts';
import type { Pool } from 'pg';
import type {
  PublicFilterCost,
  PublicFilterProjectionMeaning,
  PublicFilterSource,
} from '../semantic/public-filter-source-contract.ts';
import { createFacetPopulationSource } from '../semantic/copy-work-application.ts';
import type {
  PublicFilterSourceBinding,
  PublicFilterSourceDefinition,
  PublicSourceBootstrapRecovery,
} from '../semantic/public-filter-source-binding.ts';
import type { PrivacyReductionStart } from '../semantic/public-filter-source-contract.ts';
import { subjectPartition, type SubjectSource } from './source.ts';
import { validateRequestSourceSnapshot } from './request-source-snapshot.ts';
import { compileFilter } from './filter.ts';
import { isDeepStrictEqual } from 'node:util';
import type {
  PublicFilterConsumerCapture,
  PublicFilterConsumerCaptureInput,
  PublicFilterConsumerContext,
  PublicFilterConsumerRepair,
  PublicFilterConsumerJob,
  PublicFacetPopulationExecution,
  PublicFacetPopulationSupport,
  FacetObservation,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';
import type { OpenSearch } from './opensearch.ts';
import {
  type FacetNativeOperations,
  type FacetNativeCapture,
  type FacetNativeStart,
  type BookFacetProperty,
  bookFacetPlan,
  bookFacetProperty,
  preparedBookFacet,
  facetCapturePurpose,
  boundedFacetPreparation,
  FACET_PREPARATION_STEPS,
  type FacetNativePlan,
  type FacetNativePageResult,
  type FacetNativeRead,
} from './facet-discovery-native.ts';
import { createFacetDiscoveryStorage, FacetDeadline } from './facet-discovery-storage.ts';
import {
  scopedFacetIdentityKey,
  type ScopedFacetAdmission,
  type ScopedFacetObservation,
} from './scoped-facet-source.ts';
import type { createScopedFacetSource } from './scoped-facet-source.ts';
import { sourceObservationIsDisclosable } from './query-privacy-observation.ts';

type Meter = { -readonly [K in keyof PublicFilterCost]: number };
const empty = (): Meter => ({
  inputKeys: 0,
  candidates: 0,
  accessPoints: 0,
  dependencyPoints: 0,
  engineSearches: 0,
  engineIteratorSteps: 0,
  outputSlots: 0,
  resultWrites: 0,
  frontierWrites: 0,
});
function add(meter: Meter, cost: PublicFilterCost) {
  for (const key of Object.keys(meter) as (keyof PublicFilterCost)[]) meter[key] += cost[key];
}

function overflowFor(plan: FacetNativePlan): string[] | undefined {
  const fromFilter = plan.filterDocument
    ? [
        ...new Set(
          compileFilter(plan.filterDocument, { prefix: 'f', relationOverflow: true }).leaves.flatMap((leaf) =>
            leaf.facet === 'statement' ? [leaf.property] : [],
          ),
        ),
      ]
    : [];
  const extra = plan.valueKind === 'type' || plan.property === 'type' ? [] : [plan.property];
  const all = [...new Set([...fromFilter, ...extra])];
  return all.length ? all : undefined;
}

function captureInput(plan: FacetNativePlan): PublicFilterConsumerCaptureInput {
  const overflowProperties = overflowFor(plan);
  return {
    filterDocument: plan.filterDocument,
    // Credited text is checked inside the retained PIT below; this shared consumer only compiles catalogue text.
    text: plan.textField === 'credited_creator' ? undefined : plan.text,
    sort: plan.valueKind === 'item' ? 'name' : 'id',
    size: 1,
    ...(overflowProperties === undefined ? {} : { overflowProperties }),
  };
}

function clean(
  observed: Awaited<ReturnType<PublicFilterSource['readPrivacyReductionHeads']>>,
): observed is Extract<Awaited<ReturnType<PublicFilterSource['readPrivacyReductionHeads']>>, { status: 'observed' }> {
  return sourceObservationIsDisclosable(observed);
}

type StoredRow = {
  value: string;
  labels: Record<string, string>;
  contributor_original: string;
  contributor_terminal: string;
  target_original: string | null;
  target_terminal: string | null;
};

export function createFacetNativeOperations(
  config: Readonly<{
    pool: Pool;
    routeKey: Uint8Array;
    access: Access;
    search: OpenSearch;
    clock: KernelClock;
    source: PublicFilterSource;
    binding: PublicFilterSourceBinding;
    subjects: SubjectSource;
    scopedFacets?: ReturnType<typeof createScopedFacetSource>;
    query: (
      queried: PublicFilterQueriedObservation,
      context: PublicFilterConsumerContext,
      property?: string,
      support?: PublicFacetPopulationSupport,
    ) => Promise<PublicFacetPopulationExecution>;
    capture: (
      plan: PublicFilterConsumerCaptureInput,
      snapshot: 'pit' | 'prepared',
      context: PublicFilterConsumerContext,
      facetObservation?: FacetObservation,
    ) => Promise<PublicFilterConsumerCapture>;
    prepare?: (job: PublicFilterConsumerJob) => Promise<void>;
    assetValues?: {
      generation: number;
      reserve(
        job: PublicFilterConsumerJob,
        property: AssetFacetProperty,
        queried: PublicFilterQueriedObservation,
        context: PublicFilterConsumerContext,
      ): Promise<void>;
    };
    retireFacet?: (queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext) => Promise<void>;
    repair: (job: PublicFilterConsumerJob, context: PublicFilterConsumerContext) => Promise<PublicFilterConsumerRepair>;
  }>,
): FacetNativeOperations & {
  prepareFacetValues(
    job: PublicFilterConsumerJob,
    property: BookFacetProperty | AssetFacetProperty,
    recovery: Extract<PublicSourceBootstrapRecovery, { status: 'adopted' }>,
    generation: number,
    meaning: PublicFilterProjectionMeaning,
    context: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerRepair | { status: 'retired' }>;
} {
  const storage = createFacetDiscoveryStorage({
    pool: config.pool,
    source: config.source,
    binding: config.binding,
    population: createFacetPopulationSource({
      pool: config.pool,
      routeKey: config.routeKey,
      access: config.access,
      clock: config.clock,
    }),
    ...(config.scopedFacets ? { scopedFacets: config.scopedFacets } : {}),
    subjects: config.subjects,
    search: config.search,
    clock: config.clock,
  });

  async function visible(id: string | null, meter: Meter, redirect: string | null = null) {
    if (!id) return null;
    meter.accessPoints++;
    meter.inputKeys++;
    const partition = subjectPartition(id);
    const snapshot = validateRequestSourceSnapshot(await config.subjects.read(partition, [id]), partition, [id]);
    const subject = snapshot.get(id);
    if (!subject || subject.visibility !== 'visible' || subject.redirect !== redirect) return null;
    return subject;
  }

  async function current(row: StoredRow, read: FacetNativeRead, context: PublicFilterConsumerContext, meter: Meter) {
    const contributor = await visible(row.contributor_original, meter);
    if (!contributor || contributor.id !== row.contributor_terminal) return null;
    if (read.plan.textField === 'credited_creator') {
      const proof = await storage.verifyCreditedCandidate(read, contributor.id, context);
      add(meter, proof.cost);
      if (proof.status === 'unready') return;
      if (proof.status !== 'match') return null;
    }
    if (read.plan.valueKind !== 'item') return { labels: {} as Record<string, string> };
    if (!row.target_original || row.target_terminal !== row.value) return null;
    if (
      row.target_original !== row.target_terminal &&
      !(await visible(row.target_original, meter, row.target_terminal))
    )
      return null;
    const target = await visible(row.target_terminal, meter);
    if (!target || target.id !== row.value) return null;
    return { labels: Object.fromEntries(target.labels.map(({ language, value }) => [language, value])) };
  }

  type RetainedExecution = Readonly<{ start: PrivacyReductionStart; execution: string }>;

  function cleanForExecution(
    observed: Awaited<ReturnType<PublicFilterSource['readPrivacyReductionHeads']>>,
    retained: RetainedExecution,
  ) {
    return clean(observed) && observed.start.observation === retained.start.observation;
  }

  async function observe(
    queried: PublicFilterQueriedObservation,
    retained: RetainedExecution,
    context: PublicFilterConsumerContext,
  ) {
    return config.source.readPrivacyReductionHeads({
      kind: 'population',
      queried,
      start: retained.start,
      execution: retained.execution,
      context,
    });
  }

  async function observeScope(admission: ScopedFacetAdmission, context: PublicFilterConsumerContext) {
    const current: ScopedFacetObservation = config.scopedFacets
      ? await config.scopedFacets.observe(admission, context)
      : { status: 'unready', cost: empty() };
    return current.status === 'observed' &&
      scopedFacetIdentityKey(current.identity) === scopedFacetIdentityKey(admission.identity)
      ? current
      : current.status === 'observed'
        ? { status: 'unready' as const, cost: current.cost }
        : current;
  }

  // The capture already owns the exact repair. An HTTP request can expire
  // before even the original enrollment completes. Let the installed worker
  // resume its durable frontier without relying on another visit.
  const redrive = (job: PublicFilterConsumerJob, context: PublicFilterConsumerContext) =>
    config.prepare ? config.prepare(job) : config.repair(job, context);
  // A sibling can miss the deadline after START. Never let its execution
  // escape into a later request that happens to reopen the same descriptor.
  const requests = new WeakMap<PublicFilterConsumerContext, Map<string, RetainedExecution>>();
  function requestExecutions(context: PublicFilterConsumerContext) {
    let executions = requests.get(context);
    if (!executions) {
      executions = new Map();
      requests.set(context, executions);
    }
    return executions;
  }

  // A foreground change carries its exact retired observation through
  // normal capture accounting. Only a fresh, fixed Book list can also
  // reserve a successor. No successor values belong to this response.
  async function retireStatement(
    plan: FacetNativePlan,
    queried: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    fresh: boolean,
  ) {
    if (plan.scope || plan.valueKind === 'type' || Date.now() >= context.deadline) return;
    const replace = fresh && config.prepare && preparedBookFacet(plan);
    const next = await config.capture({ ...captureInput(plan), facetPopulation: plan.property }, 'prepared', context, {
      kind: replace ? 'replacement' : 'retirement',
      observation: queried.snapshot.observation,
    });
    if (replace && next.status === 'preparing') await redrive(next.repair, context).catch(() => {});
    return next.cost;
  }

  return {
    async prepareFacetValues(job, property, { queried, bootstrap, cost: recovery }, generation, meaning, context) {
      // A delivery may reopen only its own adopted descriptor. In particular a
      // stale delivery cannot enroll the current catalogue under its old key.
      const book = bookFacetProperty(property);
      const capture = bootstrap.definition.capture;
      const plan = book
        ? bookFacetPlan(book, meaning)
        : 'facetPopulation' in capture && !('representation' in capture)
          ? assetFacetPlan(property, capture.filterDocument, meaning)
          : undefined;
      if (!plan) return { status: 'retired' };
      const expected = { ...captureInput(plan), facetPopulation: property, generation };
      if (
        job.job !== `0:bootstrap:${encodeURIComponent(bootstrap.id)}` ||
        bootstrap.coveragePublication !== undefined ||
        bootstrap.snapshot !== 'prepared' ||
        queried.snapshot.kind !== 'prepared' ||
        queried.snapshot.build !== bootstrap.id ||
        !isDeepStrictEqual(job.consumer, bootstrap.consumer) ||
        !isDeepStrictEqual(queried.consumer, job.consumer) ||
        job.consumer.meaningDigest !== meaning.digest ||
        bootstrap.definition.readDefinition !== job.consumer.readDefinition ||
        bootstrap.definition.meaning.digest !== meaning.digest ||
        !isDeepStrictEqual(bootstrap.definition.capture, expected)
      )
        return { status: 'retired' };
      const cost = empty();
      const record = (step: PublicFilterCost) => {
        if (
          !boundedFacetPreparation(step) ||
          (Object.keys(cost) as (keyof PublicFilterCost)[]).some((k) => !Number.isSafeInteger(step[k]) || step[k] < 0)
        )
          throw new Error('Facet preparation exceeded its native step budget');
        add(cost, step);
      };
      const pending = () => ({ status: 'unready' as const, reason: 'source_pending' as const, cost });
      record(recovery);
      const query = await config.query(queried, context, property);
      record(query.cost);
      if (query.status !== 'queried') return 'reason' in query ? { ...query, cost } : pending();
      if (
        !query.execution ||
        !query.start?.observation ||
        !query.preparedDefinition ||
        !isDeepStrictEqual(queried, query.queried) ||
        (!book && !isDeepStrictEqual(query.preparedDefinition, bootstrap.definition)) ||
        !isDeepStrictEqual(query.preparedDefinition.capture, expected)
      )
        return pending();
      const retained = { start: query.start, execution: query.execution };
      const start = await observe(queried, retained, context);
      record(start.cost);
      if (start.status !== 'observed' || !cleanForExecution(start, retained)) return pending();
      // The active revision owns this finite batch. Each step claims its own
      // lease and atomically commits its native generation and frontier.
      let longest = 0;
      for (let step = 0; step < FACET_PREPARATION_STEPS; step++) {
        const began = Date.now();
        if (began + 2 * longest >= context.deadline)
          return step > 0 ? { status: 'progress', job, cost } : { status: 'unready', reason: 'deadline', cost };
        const charged = empty();
        const published = await storage.prepareFacetStep(
          plan,
          queried,
          context,
          charged,
          undefined,
          retained,
          record,
          step === 0 ? query.preparedDefinition : undefined,
        );
        record(charged);
        if (published === 'changed') {
          await config.retireFacet?.(queried, context);
          return { status: 'retired' };
        }
        if (published) return { status: 'settled', job, cost };
        if (!charged.frontierWrites) return pending();
        longest = Math.max(longest, Date.now() - began);
      }
      return { status: 'progress', job, cost };
    },
    async captureFacet({ plan, facetObservation, groupStatements, allowAssetHandoff }, context) {
      const input = captureInput(plan);
      // A statement facet derives membership from every current Semantic
      // selection, including unindexed relations. A text probe still requires
      // a separate, immutable engine PIT with the same predicate and fields.
      const purpose = facetCapturePurpose(plan, 'prepared');
      const property = purpose.facetPopulation;
      const prepared = await config.capture(
        { ...input, ...purpose },
        'prepared',
        context,
        property && facetObservation ? { kind: 'continuation', observation: facetObservation } : undefined,
      );
      const preparation = property === undefined ? undefined : [prepared.cost];
      const breakdown = preparation ? { preparation } : {};
      if (prepared.status !== 'captured') {
        if (prepared.status === 'preparing') await redrive(prepared.repair, context).catch(() => {});
        return { ...prepared, ...breakdown };
      }
      const meter = empty();
      const record = (cost: PublicFilterCost) => {
        add(meter, cost);
        preparation?.push(cost);
      };
      add(meter, prepared.cost);
      const preparationJob = prepared.repair;
      if (prepared.queried.snapshot.kind !== 'prepared')
        return { status: 'preparing' as const, repair: preparationJob, ...breakdown, cost: meter };
      if (
        purpose.typeFacet &&
        facetObservation !== undefined &&
        facetObservation !== prepared.queried.snapshot.observation
      )
        return { status: 'unready' as const, reason: 'observation_lost' as const, cost: meter };
      const grouped =
        groupStatements &&
        property !== undefined &&
        facetObservation === undefined &&
        plan.text === undefined &&
        plan.textField === undefined &&
        plan.creditQualifiers === undefined;
      // Move the measured prefix to the common ledger before another sibling
      // runs. A suspended phase holds no connection, build lease or timer.
      function pause<S extends 'reserved' | 'started', T>(status: S, run: () => Promise<T>) {
        const cost = { ...meter };
        if (!preparation) throw new TypeError('Only statements can pause');
        const steps = preparation.splice(0);
        Object.assign(meter, empty());
        let resumed = false;
        return {
          status,
          cost,
          preparation: steps,
          resume() {
            if (resumed) throw new TypeError('Facet phase already consumed');
            resumed = true;
            return run();
          },
        };
      }
      const startCapture = async (): Promise<FacetNativeStart> => {
        let textObservation: PublicFilterQueriedObservation | undefined;
        let unavailableText: PublicFilterConsumerCapture | undefined;
        async function readTextObservation() {
          if (!textObservation && !unavailableText) {
            const pit = await config.capture(input, 'pit', context);
            add(meter, pit.cost);
            if (pit.status === 'captured' && pit.queried.snapshot.kind === 'pit') textObservation = pit.queried;
            else unavailableText = pit;
          }
          return textObservation;
        }
        async function finishTextFailure(pit: PublicFilterConsumerCapture): Promise<FacetNativeCapture> {
          if (pit.status === 'preparing') await redrive(pit.repair, context).catch(() => {});
          return pit.status === 'captured'
            ? { status: 'preparing', repair: preparationJob, ...breakdown, cost: meter }
            : { ...pit, ...breakdown, cost: meter };
        }
        // Completed ordinary facets recheck their prepared execution without opening a text PIT.
        // Credit disclosure needs that PIT even on ready pages. Scoped reads keep their existing capture order.
        if (plan.text && (plan.textField === 'credited_creator' || plan.scope)) {
          await readTextObservation();
          if (unavailableText) return finishTextFailure(unavailableText);
        }
        const executions = requestExecutions(context);
        const observation = prepared.queried.snapshot.observation;
        let retained = executions.get(observation);
        let preparedDefinition: PublicFilterSourceDefinition | undefined;
        if (!retained) {
          const query = await config.query(prepared.queried, context, property);
          record(query.cost);
          if (query.status !== 'queried') {
            if (query.status === 'preparing') await redrive(prepared.repair, context).catch(() => {});
            return query.status === 'preparing'
              ? { status: 'preparing' as const, repair: prepared.repair, ...breakdown, cost: meter }
              : { ...query, ...breakdown, cost: meter };
          }
          if (
            query.queried.snapshot.kind !== 'prepared' ||
            !isDeepStrictEqual(query.queried, prepared.queried) ||
            !query.execution ||
            !query.start?.observation
          )
            return { status: 'preparing' as const, repair: prepared.repair, ...breakdown, cost: meter };
          if (property) preparedDefinition = query.preparedDefinition;
          retained = { start: query.start, execution: query.execution };
          executions.set(observation, retained);
        }
        const start = await observe(prepared.queried, retained, context);
        record(start.cost);
        if (start.status !== 'observed' || !cleanForExecution(start, retained)) {
          executions.delete(observation);
          return { status: 'preparing' as const, repair: prepared.repair, ...breakdown, cost: meter };
        }
        // Only the original request knows whether the prepared capture left
        // out selected kinds or credited text. Never infer demand in a worker.
        const values = config.assetValues;
        const asset =
          values && allowAssetHandoff && !facetObservation && property
            ? assetFacetPlan(property, plan.filterDocument, plan.meaning)
            : undefined;
        let handoff = config.prepare && preparedBookFacet(plan) ? () => config.prepare!(prepared.repair) : undefined;
        if (values && asset && isDeepStrictEqual(plan, asset)) {
          const snapshot = prepared.queried.snapshot;
          if (
            snapshot.kind !== 'prepared' ||
            prepared.repair.job !== `0:bootstrap:${encodeURIComponent(snapshot.build)}` ||
            !isDeepStrictEqual(prepared.repair.consumer, prepared.queried.consumer) ||
            prepared.repair.consumer.meaningDigest !== plan.meaning.digest ||
            !preparedDefinition ||
            preparedDefinition.readDefinition !== prepared.repair.consumer.readDefinition ||
            preparedDefinition.meaning.digest !== plan.meaning.digest ||
            !isDeepStrictEqual(preparedDefinition.capture, { ...input, ...purpose, generation: values.generation })
          ) {
            executions.delete(observation);
            return { status: 'unready', reason: 'observation_lost', ...breakdown, cost: meter };
          }
          handoff = async () => {
            if (Date.now() >= context.deadline) return;
            // Reserve all nine inputs, the observation, registration, unique
            // locator and attempted insert even on conflict or a lost reply.
            record({ ...empty(), inputKeys: 9, dependencyPoints: 3, resultWrites: 1 });
            await values.reserve(prepared.repair, asset.property, prepared.queried, context).catch(() => {});
          };
        }
        const build = async (): Promise<FacetNativeCapture> => {
          try {
            for (let step = 0; step < FACET_PREPARATION_STEPS && Date.now() < context.deadline; step++) {
              const charged = empty();
              const published = await storage.prepareFacetStep(
                plan,
                prepared.queried,
                context,
                charged,
                plan.text ? readTextObservation : undefined,
                retained,
                preparation ? record : undefined,
                step === 0 ? preparedDefinition : undefined,
                handoff,
              );
              if (charged.frontierWrites) record(charged);
              else add(meter, charged);
              if (published === 'changed') {
                if (!property) break;
                executions.delete(observation);
                const renewal = await retireStatement(plan, prepared.queried, context, !facetObservation);
                if (renewal) record(renewal);
                return { status: 'unready' as const, reason: 'observation_lost' as const, ...breakdown, cost: meter };
              }
              if (unavailableText || (!published && !charged.frontierWrites)) break;
              if (published === true)
                return {
                  ...prepared,
                  ...(textObservation ? { textObservation } : {}),
                  ...breakdown,
                  cost: meter,
                };
            }
          } catch (error) {
            if (!(error instanceof FacetDeadline)) {
              executions.delete(observation);
              throw error;
            }
          }
          executions.delete(observation);
          // Once storage has released its build lease, redrive the original text capture at most once.
          if (unavailableText) return finishTextFailure(unavailableText);
          return { status: 'preparing' as const, repair: prepared.repair, ...breakdown, cost: meter };
        };
        return grouped && !handoff ? pause('started', build) : build();
      };
      return grouped ? pause('reserved', startCapture) : startCapture();
    },

    async pageFacets({ reads }, context) {
      const executions = requestExecutions(context);
      const retire = async (candidate: FacetNativeRead, cost: Meter) => {
        const invalidated = await storage.retireFacetCandidates(candidate, context);
        add(cost, invalidated.cost);
        const renewal = await retireStatement(
          candidate.plan,
          candidate.queried,
          context,
          reads.every((read) => read.after === null),
        );
        if (!renewal) return {};
        add(cost, renewal);
        return { preparation: [renewal] };
      };
      const pageObservations = new Set(reads.map(({ queried }) => queried.snapshot.observation));
      const pageExecutions = new Map<string, RetainedExecution>();
      const statements = new Map<
        string,
        (execution: RetainedExecution) => Promise<{
          status: 'current' | 'changed' | 'unready';
          cost: PublicFilterCost;
        }>
      >();
      try {
        const meter = empty();
        if (reads.length === 0) return { status: 'preparing' as const, cost: meter };
        const seen = new Set<string>();
        for (const read of reads) {
          if (seen.has(read.queried.snapshot.observation)) continue;
          seen.add(read.queried.snapshot.observation);
          const retained = executions.get(read.queried.snapshot.observation);
          if (!retained) return { status: 'preparing' as const, cost: meter };
          pageExecutions.set(read.queried.snapshot.observation, retained);
          if (storage.statementCut(read, context, retained)) continue;
          const start = await observe(read.queried, retained, context);
          add(meter, start.cost);
          if (start.status === 'unready' || start.status === 'unavailable' || !cleanForExecution(start, retained))
            return { status: 'preparing' as const, cost: meter };
        }
        seen.clear();
        for (const read of reads) {
          const admission = read.plan.scope;
          if (!admission) continue;
          const key = scopedFacetIdentityKey(admission.identity);
          if (seen.has(key)) continue;
          seen.add(key);
          const start = await observeScope(admission, context);
          add(meter, start.cost);
          if (start.status !== 'observed') return { status: 'preparing' as const, cost: meter };
        }
        const facets: Extract<FacetNativePageResult, { status: 'ready' }>['facets'][number][] = [];
        let asOf = '';
        for (const read of reads) {
          const eligible: { value: string; labels: Record<string, string> }[] = [];
          const found = await storage.readFacetCandidates(
            read,
            context,
            pageExecutions.get(read.queried.snapshot.observation),
          );
          add(meter, found.cost);
          if (found.status !== 'candidates' || found.rows.length > read.size + 1)
            return { status: 'preparing' as const, cost: meter };
          asOf = found.asOf;
          if (found.confirm) statements.set(read.queried.snapshot.observation, found.confirm);
          const support: { original: string; terminal: string }[] = [];
          for (const row of found.rows as StoredRow[]) {
            let disclosed: Awaited<ReturnType<typeof current>> | null;
            try {
              disclosed = await current(row, read, context, meter);
            } catch {
              // An owner outage cannot prove a change or retire another reader's capture.
              return { status: 'preparing' as const, cost: meter };
            }
            if (disclosed === undefined) return { status: 'preparing' as const, cost: meter };
            if (!disclosed) {
              const renewal = await retire(read, meter);
              if (!read.plan.scope && read.plan.valueKind !== 'type')
                return { status: 'unready' as const, reason: 'observation_lost' as const, cost: meter, ...renewal };
              return { status: 'preparing' as const, cost: meter };
            }
            support.push({ original: row.contributor_original, terminal: row.contributor_terminal });
            if (read.plan.valueKind === 'item') {
              if (!row.target_original) return { status: 'preparing' as const, cost: meter };
              support.push({ original: row.target_original, terminal: row.target_terminal ?? row.value });
            }
            eligible.push({ value: row.value, labels: disclosed.labels });
          }
          if (support.length && !read.plan.scope && read.plan.valueKind !== 'type') {
            const observation = read.queried.snapshot.observation;
            const original = pageExecutions.get(observation);
            if (!original) return { status: 'preparing' as const, cost: meter };
            const retained = await config.query(read.queried, context, read.plan.property, {
              execution: original.execution,
              rows: support,
            });
            add(meter, retained.cost);
            if (
              retained.status !== 'queried' ||
              !retained.execution ||
              !isDeepStrictEqual(retained.queried, read.queried) ||
              !isDeepStrictEqual(retained.start, original.start)
            )
              return { status: 'preparing' as const, cost: meter };
            pageExecutions.set(observation, { start: retained.start, execution: retained.execution });
          }
          if (read.after !== null && eligible.length === 0) return { status: 'preparing' as const, cost: meter };
          const values = eligible.slice(0, read.size);
          facets.push({
            property: read.plan.property,
            values,
            after: values.at(-1)?.value ?? null,
            hasMore: eligible.length > read.size,
          });
        }
        let finalized = false;
        return {
          status: 'ready' as const,
          facets,
          asOf,
          cost: meter,
          async finalize() {
            const finalCost = empty();
            const changed = async (candidate: FacetNativeRead) => ({
              status: 'changed' as const,
              cost: finalCost,
              ...(await retire(candidate, finalCost)),
            });
            if (finalized) throw new TypeError('Facet page finalization can only run once');
            finalized = true;
            const checked = new Set<string>();
            for (const read of reads) {
              const observation = read.queried.snapshot.observation;
              if (checked.has(observation)) continue;
              checked.add(observation);
              const retained = pageExecutions.get(observation);
              if (!retained) throw new Error('Facet page lost its retained native execution');
              const confirm = statements.get(observation);
              if (confirm) {
                // The terminal read performs FINAL on this exact retained
                // execution as well as checking the contributor generation.
                const final = await confirm(retained);
                add(finalCost, final.cost);
                if (final.status === 'changed') return changed(read);
                if (final.status !== 'current') return { status: 'preparing' as const, cost: finalCost };
                continue;
              }
              const final = await observe(read.queried, retained, context);
              add(finalCost, final.cost);
              if (final.status !== 'observed' || !cleanForExecution(final, retained)) {
                if (final.status === 'observed' && final.blocking.some((head) => head.phase === 'changed'))
                  return changed(read);
                return { status: 'preparing' as const, cost: finalCost };
              }
            }
            checked.clear();
            for (const read of reads) {
              const admission = read.plan.scope;
              if (!admission) continue;
              const key = scopedFacetIdentityKey(admission.identity);
              if (checked.has(key)) continue;
              checked.add(key);
              const final = await observeScope(admission, context);
              add(finalCost, final.cost);
              if (final.status !== 'observed') return changed(read);
            }
            return { status: 'current' as const, cost: finalCost };
          },
        };
      } finally {
        for (const observation of pageObservations) executions.delete(observation);
      }
    },

    repairStep: config.repair,
  };
}
