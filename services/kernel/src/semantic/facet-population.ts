import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';
import {
  BoundedReadDeadlineError,
  withBoundedReadConnection,
  withBoundedReadOnlyTransaction,
} from '../database/pool.ts';
import { readCurrentFacetContributors, readFacetContributors } from './facet-contributors.ts';
import { readPartition } from '../partition/partition.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { createPublicFilterSourceBinding } from './public-filter-source-binding.ts';
import { readStatementSupportFinal } from './public-filter-coverage-population.ts';
import { createSubjectSourceKeyPages, type SubjectSourceKeyCursor } from './subject-source-key-pages.ts';
import type {
  FacetPopulationPage,
  FacetPopulationRequest,
  FacetPopulationSourceFactory,
} from './facet-population-contract.ts';
import type { PublicFilterCost, PublicFilterSourceFactory } from './public-filter-source-contract.ts';

const sql = (name: string) => readFileSync(new URL(`./facet-population-${name}.sql`, import.meta.url), 'utf8');
const loadSql = sql('read');
const appendSql = sql('append');
const replaySql = sql('replay');
const bridgeSql = sql('bridge');
const anchorSql = sql('anchor');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const lifetime = 24 * 60 * 60 * 1000;

type Subject = Readonly<{ partition: number; subject: string }>;
type State = {
  partition: number;
  phase: 'keys' | 'bridge' | 'anchor' | 'seal';
  after: SubjectSourceKeyCursor | null;
  epoch: number | null;
  base: string | null;
  through: string | null;
  position: string | null;
  sequence: number;
  eventCount: number | null;
  pending: string | null;
  selection?: { generation: string; after: { route: number; subject: string } | null };
};
type Retained = {
  frontier: string;
  observation: string;
  binding: string;
  capture: string;
  state: State;
  subjects: Subject[];
  complete: boolean;
  expires: string;
  replay_keys?: number;
};
const zero = (): PublicFilterCost => ({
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
function plus(left: PublicFilterCost, right: Partial<PublicFilterCost>): PublicFilterCost {
  return Object.fromEntries(
    Object.entries(left).map(([key, value]) => [key, value + (right[key as keyof PublicFilterCost] ?? 0)]),
  ) as PublicFilterCost;
}
// Fingerprints detect mutation of retained input. Only the native binding reader establishes authority.
function fingerprint(value: unknown): string {
  const stable = (input: unknown): unknown =>
    typeof input === 'bigint'
      ? ['bigint', String(input)]
      : Array.isArray(input)
        ? input.map(stable)
        : input && typeof input === 'object'
          ? Object.fromEntries(
              Object.entries(input)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([k, v]) => [k, stable(v)]),
            )
          : input;
  return createHash('sha256')
    .update(JSON.stringify(stable(value)))
    .digest('hex');
}
function validate(request: FacetPopulationRequest) {
  if (!Number.isInteger(request.inputLimit) || request.inputLimit < 1 || request.inputLimit > 1000)
    throw new RangeError('Population inputLimit must be an integer from 1 through 1000');
  if (
    request.subjectLimit !== undefined &&
    (!Number.isInteger(request.subjectLimit) || request.subjectLimit < 1 || request.subjectLimit > 256)
  )
    throw new RangeError('Population subjectLimit must be an integer from 1 through 256');
  if (typeof request.population !== 'string' || request.population.length < 1 || request.population.length > 1024)
    throw new TypeError('Population must name a registered native read definition');
  if (request.frontier !== null && !UUID.test(request.frontier)) throw new TypeError('Invalid population frontier');
  if (
    request.terminal !== undefined &&
    ((request.terminal !== 'settle' && request.terminal !== 'current') || request.frontier === null)
  )
    throw new TypeError('A terminal facet read requires an existing frontier');
  const capture = request.capture;
  if (
    capture.kind !== 'population' ||
    !Number.isFinite(capture.context.deadline) ||
    (capture.start === null ? capture.execution !== undefined : typeof capture.execution !== 'string')
  )
    throw new TypeError('Population requires the canonical observation capture');
}
const initial = (): State => ({
  partition: 0,
  phase: 'keys',
  after: null,
  epoch: null,
  base: null,
  through: null,
  position: null,
  sequence: 0,
  eventCount: null,
  pending: null,
});
function advanceHome(state: State): State {
  const partition = state.partition + 1;
  return { ...initial(), partition, phase: partition === PARTITIONS ? 'seal' : 'keys' };
}

/** Preparation only. No scheduler, public values, permission cache, consumer registry or ACK writer. */
export const createNativeFacetPopulationSource: FacetPopulationSourceFactory = (config) => {
  if (config.routeKey.byteLength < 32 || typeof config.clock !== 'function')
    throw new TypeError('Population requires native Source configuration');
  const binding = createPublicFilterSourceBinding(config.pool, config.routeKey, config.access);
  const keys = createSubjectSourceKeyPages(config.pool, config.routeKey, config.access);
  // This is the existing three-reader producer name/signature, not an invented fourth reader.
  // Its absence cannot make a provisional FAA adapter return a positive population.
  const sourcePath = new URL('./public-filter-source.ts', import.meta.url).pathname;
  let source: ReturnType<PublicFilterSourceFactory> | undefined;
  async function sourceReader() {
    if (source) return source;
    if (!(await Bun.file(sourcePath).exists())) return undefined;
    const module = (await import(sourcePath)) as { publicFilterSource: PublicFilterSourceFactory };
    source = module.publicFilterSource(config);
    return source;
  }
  return {
    async readFacetPopulationPage(request): Promise<FacetPopulationPage> {
      validate(request);
      let cost = zero();
      const fail = (status: 'changed' | 'unready' | 'unavailable'): FacetPopulationPage => ({ status, cost });
      try {
        const context = request.capture.context;
        if (Date.now() >= context.deadline) return fail('unavailable');
        const supported =
          request.terminal === 'current'
            ? await readStatementSupportFinal(config.pool, config.routeKey, request.capture)
            : undefined;
        const joined = supported
          ? undefined
          : await binding.join(
              {
                queried: request.capture.queried,
                ...(request.capture.start === null ? {} : { execution: request.capture.execution }),
              },
              context,
            );
        if (supported) cost = plus(cost, supported.observed.cost);
        if (joined) {
          cost = plus(cost, joined.cost);
          if (joined.status !== 'joined') return fail(joined.status);
          if (
            request.capture.start !== null &&
            joined.execution?.start.observation !== request.capture.start.observation
          )
            return fail('changed');
        }
        const registered = supported?.definition ?? joined?.definition;
        const queried = joined?.queried ?? request.capture.queried;
        if (!registered || registered.readDefinition !== request.population) return fail('changed');
        const definition = registered.capture;
        const property = 'facetPopulation' in definition ? definition.facetPopulation : undefined;
        if (property !== undefined && (queried.snapshot.kind !== 'prepared' || (!supported && !joined?.execution)))
          return fail('unready');
        const native = await sourceReader();
        if (!native) return fail('unavailable');
        const observed = supported?.observed ?? (await native.readPrivacyReductionHeads(request.capture));
        if (!supported) cost = plus(cost, observed.cost);
        if (observed.status !== 'observed') return fail(observed.status === 'home' ? 'unavailable' : observed.status);
        if (observed.changed.length || observed.blocking.some((entry) => entry.phase === 'changed'))
          return fail('changed');
        if (
          !observed.routingComplete ||
          observed.coverage !== 'all_native_homes' ||
          observed.unacknowledged.length ||
          observed.blocking.length ||
          (request.capture.start && observed.start.observation !== request.capture.start.observation)
        )
          return fail('unready');
        const signature = fingerprint({
          source: registered.source,
          definition: request.population,
          meaning: registered.meaning.digest,
        });
        const captured = fingerprint({
          // Native join validates PIT renewal. Its rotating transport ID is not immutable capture identity.
          queried: {
            consumer: queried.consumer,
            snapshot:
              queried.snapshot.kind === 'pit'
                ? { kind: 'pit', observation: queried.snapshot.observation }
                : queried.snapshot,
          },
          // A subsequent preparation step may own a new execution of this
          // exact immutable cut. Its current execution was joined above.
          ...(property === undefined
            ? { start: request.capture.start, execution: request.capture.execution }
            : { property }),
        });
        const owner = registered.source;
        const now = config.clock().getTime();
        async function currentHome<T>(client: PoolClient, work: (client: PoolClient) => Promise<T>): Promise<T | null> {
          const home = await readPartition(client, owner.partition);
          cost = plus(cost, { dependencyPoints: 1 });
          if (!home || home.epoch !== owner.epoch || home.writeState !== 'active') return null;
          return work(client);
        }
        const readOptions = { isUncertainSettledQueryError: () => true };
        const readStorage = <T>(work: (client: PoolClient) => Promise<T>): Promise<T | null> =>
          withBoundedReadConnection(config.pool, context.deadline, (client) => currentHome(client, work), readOptions);
        const appendStorage = <T>(work: (client: PoolClient) => Promise<T>): Promise<T | null> =>
          withBoundedReadConnection(config.pool, context.deadline, (client) => currentHome(client, work), readOptions);
        const load = async (client: PoolClient, frontier: string, successor: boolean) => {
          const rows = await client.query<Retained>(
            successor ? replaySql : loadSql,
            successor
              ? [owner.partition, frontier, Math.max(0, request.inputLimit - cost.inputKeys)]
              : [owner.partition, frontier],
          );
          return rows.rows[0];
        };
        const matches = (row: Retained) =>
          row.binding === signature &&
          row.capture === captured &&
          row.observation === queried.snapshot.observation &&
          Number(row.expires) > now;
        const frontier = request.frontier;
        if (request.terminal === 'current') {
          if (!property || !frontier || cost.inputKeys + 5 > request.inputLimit) return fail('unready');
          // Keep the owner check, exact retained frontier and current seal on
          // one bounded checkout. This branch never clears a dirty range.
          return (
            (await readStorage(async (client): Promise<FacetPopulationPage> => {
              const prior = await load(client, frontier, false);
              if (!prior || !matches(prior)) return fail('changed');
              const selection = prior.state.selection;
              if (!prior.complete || !selection || prior.state.phase !== 'seal') return fail('unready');
              cost = plus(cost, { inputKeys: 5, dependencyPoints: 5 });
              const current = await readCurrentFacetContributors(
                client,
                property,
                selection.after,
                selection.generation,
              );
              if (current !== 'current') return fail(current === 'changed' ? 'changed' : 'unready');
              return {
                status: 'complete',
                observation: prior.observation,
                subjects: [],
                frontier: prior.frontier,
                cost,
              };
            })) ?? fail('unready')
          );
        }
        const prior = frontier === null ? undefined : await readStorage((client) => load(client, frontier, false));
        if (prior === null) return fail('unready');
        if (frontier !== null && (!prior || !matches(prior))) return fail('changed');
        const deliver = (row: Retained): FacetPopulationPage => {
          if (!matches(row) || (property !== undefined && row.state.selection?.generation !== selected?.generation))
            return fail('changed');
          // A retry with a smaller allowance cannot read/replay an oversized retained page for free.
          if (
            (row.replay_keys ?? row.subjects.length) + cost.inputKeys > request.inputLimit ||
            row.subjects.length > (request.subjectLimit ?? 256)
          )
            return fail('unready');
          cost = plus(cost, { inputKeys: row.subjects.length, outputSlots: row.subjects.length });
          return {
            status: row.complete ? 'complete' : 'progress',
            observation: row.observation,
            subjects: row.subjects,
            frontier: row.frontier,
            cost,
          };
        };
        const state = structuredClone(prior?.state ?? initial());
        let selected: Awaited<ReturnType<typeof readFacetContributors>>;
        if (request.terminal && (!prior?.complete || !property || !state.selection || state.phase !== 'seal'))
          return fail('unready');
        if (property !== undefined) {
          // The complete active property heads are a superset. Hidden, redirected,
          // rejected and overflow rows stay in the candidate stream. The owner
          // reopens full projections before any value can be released.
          const settle = request.terminal === 'settle';
          // Reserve 64 conditional revision clears and the durable property
          // seal in addition to the complete membership seek.
          const inputs = settle ? 132 : 67;
          if (cost.inputKeys + inputs > request.inputLimit) return fail('unready');
          cost = plus(cost, { inputKeys: inputs, dependencyPoints: inputs, resultWrites: settle ? 65 : 0 });
          const page = await readStorage((client) =>
            readFacetContributors(client, property, state.selection?.after ?? null, 1, settle),
          );
          if (!page || !page.generation || page.subjects.length > 1 || page.complete !== (page.subjects.length === 0))
            return fail('unready');
          if (prior && (page.generation !== state.selection?.generation || (prior.complete && !page.complete)))
            return fail('changed');
          selected = page;
        }
        if (prior?.complete)
          return { status: 'complete', observation: prior.observation, subjects: [], frontier: prior.frontier, cost };
        if (prior) {
          const replay = await readStorage((client) => load(client, prior.frontier, true));
          if (replay) return deliver(replay);
        }
        let next = state;
        let subjects: Subject[] = [];
        const remaining = Math.min(request.subjectLimit ?? 256, request.inputLimit - cost.inputKeys);
        if ((!selected && remaining < 1) || Date.now() >= context.deadline) return fail('unavailable');
        if (selected) {
          const candidate = selected.subjects[0];
          const after = state.selection?.after;
          if (candidate) {
            if (
              routeOf(candidate.subject) !== candidate.route ||
              (after &&
                (after.route > candidate.route ||
                  (after.route === candidate.route && after.subject >= candidate.subject)))
            )
              return fail('changed');
            subjects = [{ partition: partitionOf(candidate.route), subject: candidate.subject }];
          }
          next = {
            ...state,
            phase: selected.complete ? 'seal' : 'keys',
            selection: { generation: selected.generation, after: candidate ?? after ?? null },
          };
        } else if (state.phase === 'keys') {
          const page = await keys.read(
            { partition: state.partition, after: state.after, inputLimit: remaining },
            context,
          );
          cost = plus(cost, page.cost);
          if (page.status !== 'eligible') return fail(page.status === 'identity_pending' ? 'unready' : 'unavailable');
          if (state.epoch !== null && state.epoch !== page.epoch) return fail('changed');
          if (state.base !== null && page.position < BigInt(state.base)) return fail('changed');
          next = { ...state, epoch: page.epoch, base: state.base ?? String(page.position), after: page.after };
          subjects = page.ids.map((subject) => ({ partition: state.partition, subject }));
          if (page.complete) {
            next.through = String(page.position);
            next.position = String(BigInt(next.base!) + 1n);
            next.phase = 'bridge';
            if (BigInt(next.position) > page.position) next = advanceHome(next);
          } else if (page.after === null || fingerprint(page.after) === fingerprint(state.after))
            return fail('unready');
        } else if (state.phase === 'bridge' || state.phase === 'anchor') {
          const bridge = await withBoundedReadOnlyTransaction(
            config.pool,
            context.deadline,
            async (client) => {
              const home = await readPartition(client, state.partition);
              cost = plus(cost, { dependencyPoints: 1 });
              if (!home || home.writeState !== 'active') return null;
              if (home.epoch !== state.epoch || home.position < BigInt(state.through!)) return 'changed';
              cost = plus(cost, { inputKeys: 1 });
              if (state.phase === 'anchor') {
                const route = routeOf(state.pending!);
                if (route === null || partitionOf(route) !== state.partition) return 'changed';
                const anchored = await client.query<{ id: string }>(anchorSql, [route, state.pending]);
                if (!anchored.rows.length) return 'unready';
                subjects = anchored.rows.map(({ id }) => ({ partition: state.partition, subject: id }));
                next = { ...state, phase: 'bridge', pending: null };
              } else {
                const result = await client.query<{
                  epoch: number;
                  event_count: number;
                  type: string;
                  subject: string | null;
                }>(bridgeSql, [state.partition, state.position, state.sequence]);
                const event = result.rows[0];
                if (
                  !event ||
                  event.epoch !== state.epoch ||
                  (state.eventCount !== null && state.eventCount !== event.event_count)
                )
                  return 'changed';
                const last = state.sequence + 1 === event.event_count;
                next = {
                  ...state,
                  position: last ? String(BigInt(state.position!) + 1n) : state.position,
                  sequence: last ? 0 : state.sequence + 1,
                  eventCount: last ? null : event.event_count,
                };
                // Reuse the ordinary subject-event convention consumed by search/indexer.ts.
                // Other product event subjects can name candidates, resources or foreign anchors.
                if (event.type.startsWith('com.rezics.subject.')) {
                  const route = event.subject === null ? null : routeOf(event.subject);
                  if (route === null || partitionOf(route) !== state.partition) return 'changed';
                  next = { ...next, phase: 'anchor', pending: event.subject };
                }
              }
              if (next.phase === 'bridge' && BigInt(next.position!) > BigInt(next.through!)) next = advanceHome(next);
              return 'ok';
            },
            readOptions,
          );
          if (bridge === null) return fail('unavailable');
          if (bridge === 'changed') return fail('changed');
          if (bridge === 'unready') return fail('unready');
        }
        if (Date.now() >= context.deadline) return fail('unavailable');
        // Empty native home pages and finite bridge exhaustion are required before reaching seal.
        // The native observation above revalidates the SAME immutable consumer, not its latest ACK.
        const row: Retained = {
          frontier: randomUUID(),
          observation: prior?.observation ?? queried.snapshot.observation,
          binding: signature,
          capture: captured,
          state: next,
          subjects,
          complete: selected ? selected.complete : state.phase === 'seal',
          expires: prior?.expires ?? String(now + lifetime),
        };
        const saved = await appendStorage(async (client) => {
          const result = await client.query<Retained>(appendSql, [
            owner.partition,
            row.frontier,
            prior?.frontier ?? null,
            row.observation,
            signature,
            captured,
            JSON.stringify(next),
            JSON.stringify(subjects),
            row.complete,
            row.expires,
            owner.epoch,
          ]);
          cost = plus(cost, { frontierWrites: 1 });
          return result.rows[0];
        });
        if (saved === null || Date.now() >= context.deadline) return fail('unavailable');
        if (!saved) {
          // The winning successor is durable; a loser never publishes its discarded subjects.
          const winner = prior ? await readStorage((client) => load(client, prior.frontier, true)) : undefined;
          return winner ? deliver(winner) : fail('changed');
        }
        cost = plus(cost, { outputSlots: subjects.length });
        return {
          status: row.complete ? 'complete' : 'progress',
          observation: row.observation,
          subjects,
          frontier: row.frontier,
          cost,
        };
      } catch (error) {
        if (error instanceof BoundedReadDeadlineError) return fail('unavailable');
        throw error;
      }
    },
  };
};

export { createFacetPopulationSource } from './copy-work-application.ts';
