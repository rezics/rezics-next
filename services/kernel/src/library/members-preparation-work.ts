import { memoizedValue } from '../memoized.ts';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { LifecycleDeniedError } from '../access/contract/errors.ts';
import { authoritativeTimeValue, commandTime } from '../command/command.ts';
import { enqueueIntent, runOperationalTransaction, type OperationalTransaction } from '../command/operational.ts';
import { withBoundedReadConnection, withConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { workStepDeadline } from './collection-command-work.ts';
import {
  preparationObservation,
  readPreparationStep,
  validPreparationLocator,
  type PreparationDefinition,
  type PreparationIntent,
  type PreparationLocator,
  type PreparationStepState,
  readPreparationScope,
  readPreparationSource,
} from './members-preparation.ts';
import type { CollectionSourceObservation } from './collection-source.ts';
import type { WorkReceipt } from './contract/work-dimensions.ts';
import type { IdentityScopeObservation } from '../semantic/identity-scope-closure.ts';
import type { MembersPreparationWorkContext, NativePreparationWork } from './adapters/preparation-work.ts';
import { requireLibraryDomain, requireLibraryMembersPreparation } from './domain-binding.ts';
import ownerLock from './members-preparation-owner-lock.sql';
import cleanup from './members-preparation-cleanup.sql';
import idle from './members-preparation-idle.sql';
import orderedIdle from './members-preparation-ordered-idle.sql';
import { expireOrderedPreparations } from './members-preparation-expiry.ts';
import drainHeader from './members-preparation-drain.sql';
import drainResults from './members-preparation-results-drain.sql';
import reset from './members-preparation-reset.sql';
import repair from './members-preparation-repair.sql';
import failure from './members-preparation-failure.sql';
import apply from './members-preparation-apply.sql';
import selected from './members-preparation-selected.sql';
import step from './members-preparation-step.sql';
import original from './members-preparation-original.sql';
import sourceMetadata from './members-preparation-source.sql';
import ownerFence from './owner-filter-native-binding-fence.sql';
import { MEMBERS_PREPARATION_STEP_CEILING, MEMBERS_PREPARATION_LOCAL_COST } from './members-preparation-cost.ts';
import { MEMBERS_PREPARATION_SOURCE_COST } from './members-preparation-source-declaration.ts';
import { NativeCollectionWork } from './collection-native-work.ts';
import { readMembershipRouteKey } from './access-port.ts';

import { isDeepStrictEqual } from 'node:util';

import {
  SelectedRuntimeUnavailable,
  type SelectedInvocation,
  type SelectedChildren,
} from '../work/selected-runtime.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import type { SelectedOutcome } from '../history/contract/index.ts';

type Dependencies = Pick<WorkContext, 'pool' | 'client' | 'clock'> & {
  source: NativePreparationWork;
  authorization?: () => Pick<ReturnType<WorkContext['getAuthorization']>, 'access'>;
  routeKey?: Buffer;
};
type Input = PreparationIntent['input'];

const nativeCost = (cost: Readonly<WorkDimensions>) => ({ ...cost, engineRequests: 0 });
/** Literal invocation-wide owned dispatch multiplicities. Native SQL performs no engine requests.
 * The complete Source child is declared before registration; the declaration permits dispatch but
 * never substitutes for same-client Source, Scope, owner and episode checks.
 */
export function MEMBERS_SELECTED_CHILDREN(): SelectedChildren {
  return memoizedValue(MEMBERS_SELECTED_CHILDREN, () => ({
    source: MEMBERS_PREPARATION_SOURCE_COST(),
    native: [
      { sql: step.sql, limit: 4, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.step) },
      { sql: sourceMetadata.sql, limit: 1, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.sourceMetadata) },
      { sql: ownerFence.sql, limit: 1, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.ownerFence) },
      { sql: original.sql, limit: 1, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.originalRead) },
      { sql: selected.sql, limit: 2, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.selectedAssociation) },
      { sql: apply.sql, limit: 1, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.apply) },
      { sql: drainResults.sql, limit: 1, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.resultDrain) },
      { sql: reset.sql, limit: 1, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.reset) },
      { sql: repair.sql, limit: 1, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.repair) },
      { sql: failure.sql, limit: 1, cost: nativeCost(MEMBERS_PREPARATION_LOCAL_COST.failure) },
    ],
  }));
}

const REPAIR_CHECKPOINT = '{"repair":true}';

function locators(input: Input): { episodes: PreparationLocator[]; cleanup: PreparationLocator[] } {
  if (
    !input ||
    Object.keys(input).sort().join(',') !== 'accounts,cleanup,episodes,route' ||
    !Array.isArray(input.accounts) ||
    input.accounts.length !== 1 ||
    !Array.isArray(input.episodes) ||
    !Array.isArray(input.cleanup) ||
    !Number.isInteger(input.route) ||
    input.route < 0 ||
    input.route > 65535 ||
    input.episodes.length > 16 ||
    input.cleanup.length > 32 ||
    Buffer.byteLength(JSON.stringify(input)) > 4096
  )
    throw new TypeError('Invalid members preparation intent');
  const convert = (entries: Input['episodes']) =>
    entries.map((entry) => {
      if (!entry || Object.keys(entry).sort().join(',') !== 'collectionId,episodeId')
        throw new TypeError('Invalid members preparation locator');
      const locator = { ...entry, route: input.route, ownerAccountId: input.accounts[0] };
      if (!validPreparationLocator(locator)) throw new TypeError('Invalid members preparation locator');
      return locator;
    });
  const episodes = convert(input.episodes);
  const cleanup = convert(input.cleanup);
  for (const entries of [episodes, cleanup])
    for (let index = 1; index < entries.length; index++) {
      const before = entries[index - 1]!,
        current = entries[index]!;
      if (
        before.collectionId > current.collectionId ||
        (before.collectionId === current.collectionId && before.episodeId >= current.episodeId)
      )
        throw new TypeError('Unordered members preparation locators');
    }
  const keys = [...episodes, ...cleanup].map((entry) => `${entry.collectionId}:${entry.episodeId}`);
  if (new Set(keys).size !== keys.length) throw new TypeError('Duplicate members preparation locator');
  return { episodes, cleanup };
}

/** Library's storage delta from the installed Search adapter.
 * The ordered producer alone can supply canonical, fully evaluated rows and scoped exhaustion.
 */
type PreparationAdvance = Readonly<{
  status: 'advanced';
  checkpoint: string;
  source: CollectionSourceObservation;
  scope: IdentityScopeObservation;
  ownerFence: string | null;
  subjects: readonly string[];
  exhausted: boolean;
  work: WorkReceipt;
}>;
type PreparationRunnerInput = Readonly<{
  work: MembersPreparationWorkContext;
  budget: NativeCollectionWork;
  definition: PreparationDefinition;
  retained: PreparationStepState;
  order: PreparationDefinition['sort'];
  deadline: number;
}>;

/** Owned integration boundary. Ordinary Actor/LeafOptions execution cannot replace native work admission.
 * The installed sourcePrefix/ordinalPrefix/evaluate adapter owns execution and its native receipts.
 * No foreign checkout or ordinary reader Actor substitutes for this same-client work context.
 */
async function advancePreparation(
  deps: Dependencies,
  input: PreparationRunnerInput,
): Promise<PreparationAdvance | Readonly<{ status: 'unavailable' }> | Readonly<{ status: 'restart' }>> {
  const authorization = deps.authorization?.();
  if (!authorization || !deps.routeKey) return { status: 'unavailable' };
  const members = requireLibraryMembersPreparation();
  const service = members.createPreparation({
    pool: deps.pool,
    workClient: deps.client,
    access: authorization.access,
    clock: deps.clock,
  });
  const work = input.budget;
  const native = await deps.source.definition(input.work.tx, () =>
    service.readWorkDefinition(input.work.tx, input.work.locator),
  );
  const scope = await readPreparationScope(input.work.tx, input.work.locator);
  if (!native || !scope) return { status: 'unavailable' };
  const ownerFence = await members.readOwnerFence(input.work.tx, input.work.locator, input.definition);
  const prefix = await deps.source.prefix({
    work: input.work,
    budget: work,
    definition: input.definition,
    sourceIdentity: native.sourceIdentity,
    checkpoint: input.retained.checkpoint,
    access: authorization.access,
    routeKey: deps.routeKey,
    deadline: input.deadline,
  });
  if (!prefix) return { status: 'unavailable' };
  const { observation, checkpoint, subjects, exhausted } = prefix;
  const final = await deps.source.definition(input.work.tx, () =>
    service.readWorkDefinition(input.work.tx, input.work.locator),
  );
  const finalScope = await readPreparationScope(input.work.tx, input.work.locator);
  if (
    !isDeepStrictEqual(native, final) ||
    !isDeepStrictEqual(scope, finalScope) ||
    !isDeepStrictEqual(observation, native.observation) ||
    ownerFence !== (await members.readOwnerFence(input.work.tx, input.work.locator, input.definition))
  )
    return { status: 'restart' };
  return {
    status: 'advanced',
    checkpoint,
    subjects,
    exhausted,
    source: observation,
    scope,
    ownerFence,
    work: work.receipt(),
  };
}

function exactKey(locator: PreparationLocator) {
  return {
    route: locator.route,
    owner_account_id: locator.ownerAccountId,
    collection_id: locator.collectionId,
    episode_id: locator.episodeId,
  };
}
function nativeTime(tx: OperationalTransaction): string {
  const time = commandTime(tx);
  if (!time) throw new TypeError('Missing preparation native time');
  return authoritativeTimeValue(time);
}
async function continueEpisode(
  tx: OperationalTransaction,
  locator: PreparationLocator,
  suffix: string,
  cleaning = false,
) {
  const entry = { collectionId: locator.collectionId, episodeId: locator.episodeId };
  const workflowId = `library:members-preparation:${locator.route}:${locator.ownerAccountId}:${locator.episodeId}:${suffix}`;
  await enqueueIntent(tx, {
    queue: 'workflows',
    workflowName: 'library.membersPreparation',
    workflowId,
    input: {
      accounts: [locator.ownerAccountId],
      route: locator.route,
      episodes: cleaning ? [] : [entry],
      cleanup: cleaning ? [entry] : [],
    },
  });
  return workflowId;
}

/** Drain at most 100 children. Every partial repair has a new version and deterministic continuation. */
async function restartPreparation(
  tx: OperationalTransaction,
  locator: PreparationLocator,
  state: PreparationStepState,
): Promise<SelectedOutcome> {
  const key = exactKey(locator);
  const removed = await drainResults.run(tx, key);
  const cleared = await reset.run(tx, { ...key, version: state.version });
  const next = cleared ?? (await repair.run(tx, { ...key, version: state.version }));
  if (!next || (!cleared && !removed.length)) throw new Error('Preparation repair made no progress');
  const continuation = await continueEpisode(tx, locator, `step:${next.version}`);
  return { kind: 'continue', version: next.version, continuation };
}

type SourceAdvance = Readonly<{
  state: PreparationStepState;
  definition: PreparationDefinition | null;
  advance: Awaited<ReturnType<typeof advancePreparation>>;
}>;

/** A complete Source child must be installed/priced before SelectedInvocation.source dispatches this body.
 * The selected transaction is already released. Search receives a NEW genuine native Source transaction,
 * under the selected invocation's unchanged absolute deadline, never a closed transaction or request token.
 */
async function readReleasedPreparationSource(
  deps: Dependencies,
  locator: PreparationLocator,
  deadline: number,
): Promise<SourceAdvance> {
  return runOperationalTransaction(
    deps.pool,
    {
      mode: 'work-step',
      partition: partitionOf(locator.route),
      kind: 'library.membersPreparation.source',
      accounts: [locator.ownerAccountId],
      workClient: deps.client,
      clock: deps.clock,
      deadline,
    },
    async (tx) => {
      const state = await readPreparationStep(tx, locator);
      if (!state) throw new ProblemError('dependency_unavailable', { detail: 'Members Source episode is obsolete' });
      if (
        state.checkpoint === REPAIR_CHECKPOINT ||
        (state.preparedIncarnation !== null &&
          (state.preparedIncarnation !== state.incarnation || state.preparedGeneration !== state.generation))
      )
        return { state, definition: null, advance: { status: 'restart' } };
      const authorization = deps.authorization?.();
      if (!authorization) throw new ProblemError('dependency_unavailable');
      const service = requireLibraryMembersPreparation().createPreparation({
        pool: deps.pool,
        workClient: deps.client,
        access: authorization.access,
        clock: deps.clock,
      });
      const budget = new NativeCollectionWork(
        { reservationId: `${locator.episodeId}:${state.version}`, remaining: MEMBERS_PREPARATION_STEP_CEILING },
        deadline,
      );
      return deps.source.withBudget(budget, async () => {
        // Immutable release and exact expanded basis are re-read on the actual Source client.
        const native = await deps.source.definition(tx, () => service.readWorkDefinition(tx, locator));
        if (!native)
          throw new ProblemError('dependency_unavailable', { detail: 'Members Source definition is unavailable' });
        const advance = await advancePreparation(deps, {
          work: { kind: 'members-preparation', tx, locator },
          budget,
          definition: native.definition,
          retained: state,
          order: native.definition.sort,
          deadline,
        });
        return { state, definition: native.definition, advance };
      });
    },
  );
}

/** These are authentic SDK coordinates used only as point locators. History's selected native association
 * and same-transaction held-owner checks independently establish authority; neither scalar is a capability.
 */
async function associateSelectedPreparation(tx: OperationalTransaction, locator: PreparationLocator) {
  const workflow = DBOS.workflowID,
    functionId = DBOS.stepID;
  if (workflow === undefined || functionId === undefined)
    throw new ProblemError('dependency_unavailable', {
      detail: 'Members selected execution coordinates are unavailable',
    });
  const associated = await selected.run(tx, { ...exactKey(locator), workflow_id: workflow, function_id: functionId });
  if (!associated)
    throw new ProblemError('dependency_unavailable', {
      detail: 'Members native selected association differs from the current invocation',
    });
}

/** Conditional native apply uses fresh Source/Scope/order and owner evidence after the Source client releases. */
async function applyPreparationAdvance(
  tx: OperationalTransaction,
  locator: PreparationLocator,
  source: SourceAdvance,
): Promise<SelectedOutcome> {
  const state = await readPreparationStep(tx, locator);
  if (!state) return { kind: 'obsolete', version: source.state.version };
  if (!isDeepStrictEqual(state, source.state))
    throw new ProblemError('dependency_unavailable', {
      detail: 'Members version or source generation changed during the released Source phase',
    });
  await associateSelectedPreparation(tx, locator);
  const result = source.advance;
  if (result.status === 'unavailable')
    throw new ProblemError('dependency_unavailable', {
      detail: 'Search scope source execution for members-preparation is unavailable',
    });
  if (result.status === 'restart') return restartPreparation(tx, locator, state);
  if (!source.definition) throw new Error('Missing immutable Members definition');
  const current = await readPreparationSource(tx, locator);
  if (
    !current ||
    !isDeepStrictEqual(current.source, result.source) ||
    !isDeepStrictEqual(current.scope, result.scope) ||
    result.ownerFence !== (await requireLibraryMembersPreparation().readOwnerFence(tx, locator, source.definition))
  )
    return restartPreparation(tx, locator, state);
  const observation = preparationObservation(result.source, result.scope, result.ownerFence);
  if (state.observation !== null && state.observation !== observation) return restartPreparation(tx, locator, state);
  if (state.complete) return { kind: 'complete', version: state.version };
  if (
    Buffer.byteLength(result.checkpoint) > 4096 ||
    result.subjects.length > 100 ||
    result.subjects.some((id) => routeOf(id) === null) ||
    result.work.used.candidateKeys > 100 ||
    (!result.exhausted && result.subjects.length === 0 && result.checkpoint === state.checkpoint)
  )
    throw new Error('Invalid ordered preparation advance');
  const applied = await apply.run(tx, {
    ...exactKey(locator),
    version: state.version,
    at: nativeTime(tx),
    incarnation: state.incarnation,
    source_generation: state.generation,
    checkpoint: result.checkpoint,
    observation,
    subjects: [...result.subjects],
    exhausted: result.exhausted,
    complete: result.exhausted,
    failure: null,
  });
  if (!applied) throw new ProblemError('dependency_unavailable', { detail: 'Members native apply raced' });
  // The final native Source/Scope/owner checks above precede this atomic completed result.
  if (result.exhausted) return { kind: 'complete', version: applied.version };
  const continuation = await continueEpisode(tx, locator, `step:${applied.version}`);
  return { kind: 'continue', version: applied.version, continuation };
}

/** One authentic selected invocation: committed replay is data, never a renewed admission. */
export async function runMembersPreparationStep(
  deps: Dependencies,
  invocation: SelectedInvocation,
  locator: PreparationLocator,
): Promise<SelectedOutcome> {
  if (!validPreparationLocator(locator)) throw new TypeError('Invalid members preparation locator');
  const episode = await invocation.select(locator);
  if (episode.result) return episode.result;
  try {
    const source = await invocation.source((deadline) => readReleasedPreparationSource(deps, locator, deadline));
    return await invocation.apply(episode, (tx) => applyPreparationAdvance(tx, locator, source));
  } catch (error) {
    if (error instanceof LifecycleDeniedError) throw error;
    // This is the producer's separately held reached-failure phase on the SAME deadline.
    // Unknown Source SQL refuses before dispatch and can still record an honest native failure.
    return invocation.failure(episode, async (tx) => {
      const state = await readPreparationStep(tx, locator);
      if (!state) throw error;
      await associateSelectedPreparation(tx, locator);
      await failure.run(tx, {
        ...exactKey(locator),
        version: state.version,
        at: nativeTime(tx),
        failure:
          error instanceof SelectedRuntimeUnavailable ||
          (error instanceof ProblemError && error.code === 'dependency_unavailable')
            ? 'dependency_unavailable'
            : 'failed',
      });
      return { kind: 'failure', version: state.version };
    });
  }
}

async function cleanupEpisode(
  deps: Dependencies,
  locator: PreparationLocator,
  scope: { mode: 'queued' } | { mode: 'ordered'; epoch: number; deadline: number },
): Promise<void> {
  if (!validPreparationLocator(locator)) throw new TypeError('Invalid members preparation locator');
  try {
    await runOperationalTransaction(
      deps.pool,
      {
        mode: 'work-step',
        partition: partitionOf(locator.route),
        kind: scope.mode === 'queued' ? 'library.membersPreparation.cleanup' : 'library.ordered.cleanup',
        accounts: [locator.ownerAccountId],
        workClient: deps.client,
        clock: deps.clock,
        deadline: scope.mode === 'queued' ? workStepDeadline() : scope.deadline,
      },
      async (tx) => {
        const key = { route: locator.route, owner_account_id: locator.ownerAccountId };
        if (!(await ownerLock.run(tx, key))) return;
        const exact = exactKey(locator);
        const retired = await cleanup.run(tx, {
          ...exact,
          mode: scope.mode,
          epoch: scope.mode === 'ordered' ? scope.epoch : null,
          at: nativeTime(tx),
        });
        if (!retired?.retired) return;
        const removed = await drainResults.run(tx, exact);
        const drained = await drainHeader.run(tx, { ...exact, mode: scope.mode });
        if (!drained) {
          if (!removed.length) throw new Error('Retired preparation cleanup made no progress');
          // Ordered residuals remain indexed as retired for the next maintenance tick.
          if (scope.mode === 'queued') await continueEpisode(tx, locator, `cleanup:${removed.at(-1)!.subjectId}`, true);
        }
      },
    );
  } catch (error) {
    // Terminal disposal belongs to the existing Library A5 participant, never an impersonated active step.
    if (!(error instanceof LifecycleDeniedError)) throw error;
  }
}

function nativePreparationWork(context: WorkContext): NativePreparationWork {
  const factory = requireLibraryDomain().preparationWork;
  if (!factory)
    throw new ProblemError('dependency_unavailable', { detail: 'Native preparation producer is not composed' });
  return factory(context);
}

type IdleRow = PreparationLocator & { lastReadAt: string };
type IdleScope = number | 'due';
type IdleSweep = { root: string; segment: number; partition: IdleScope; cutoff: string; after: IdleRow | null };
type IdlePage = IdleRow[] | { due: IdleRow[] };

export async function runMembersPreparationIdleSegment(
  input: IdleSweep,
  page: (scope: IdleScope, cutoff: string, after: IdleRow | null) => Promise<IdlePage>,
  drain: (locator: PreparationLocator) => Promise<void>,
  resume: (input: IdleSweep) => Promise<void>,
): Promise<void> {
  let { partition, after } = input;
  for (let pages = 0; pages < 8 && (partition === 'due' || partition < 4096); pages++) {
    const result = await page(partition, input.cutoff, after);
    if (Array.isArray(result)) {
      // DBOS may replay a completed partition-local page. Keep its original step order and continuation input.
      if (partition === 'due') throw new Error('Unexpected partition-local page for a global idle sweep');
      for (const locator of result) await drain(locator);
      if (result.length < 8) {
        partition++;
        after = null;
      } else {
        after = result.at(-1)!;
      }
      continue;
    }
    const rows = result.due.slice(0, 8);
    for (const locator of rows) await drain(locator);
    if (result.due.length <= 8) return;
    partition = 'due';
    after = rows[rows.length - 1]!;
  }
  if (partition === 'due' || partition < 4096) await resume({ ...input, partition, after, segment: input.segment + 1 });
}

export async function readMembersPreparationIdlePage(
  connection: Parameters<typeof idle.run>[0],
  scope: IdleScope,
  cutoff: string,
  cursor: IdleRow | null,
): Promise<{ due: IdleRow[] }> {
  // An unrecorded legacy step starts one global pass. Its old partition cursor has a different order.
  const after = scope === 'due' ? cursor : null;
  const nil = '00000000-0000-0000-0000-000000000000';
  const due = await idle.run(connection, {
    cutoff,
    after_at: after?.lastReadAt ?? '-infinity',
    after_route: after?.route ?? -1,
    after_owner: after?.ownerAccountId ?? nil,
    after_collection: after?.collectionId ?? nil,
    after_episode: after?.episodeId ?? nil,
  });
  return { due };
}

export async function registerMembersPreparationWork(context: WorkContext): Promise<void> {
  const deps: Dependencies = {
    pool: context.pool,
    client: context.client,
    clock: context.clock,
    source: nativePreparationWork(context),
    authorization: () => context.getAuthorization(),
    routeKey: readMembershipRouteKey(context.env),
  };
  const runtime = context.getSelectedRuntime?.();
  if (!runtime) throw new ProblemError('dependency_unavailable', { detail: 'Members selected runtime is unavailable' });
  const prepare = runtime.registerMembersStep(
    (invocation, locator) => runMembersPreparationStep(deps, invocation, locator),
    MEMBERS_SELECTED_CHILDREN(),
  );
  const drain = DBOS.registerStep((locator: PreparationLocator) => cleanupEpisode(deps, locator, { mode: 'queued' }), {
    name: 'library.membersPreparation.cleanup',
    ...COMMAND_STEP_RETRIES,
  });
  DBOS.registerWorkflow(
    async (input: Input) => {
      const work = locators(input);
      for (const locator of work.cleanup) await drain(locator);
      const outcomes: SelectedOutcome[] = [];
      for (const locator of work.episodes) outcomes.push(await prepare(locator));
      // SDK workflow completion is not Members readiness. Preserve actual per-episode outcomes as data.
      return { episodes: outcomes };
    },
    { name: 'library.membersPreparation' },
  );

  const sweepPage = DBOS.registerStep(
    (scope: IdleScope, cutoff: string, after: IdleRow | null) =>
      withConnection(deps.pool, (connection) => readMembersPreparationIdlePage(connection, scope, cutoff, after)),
    { name: 'library.membersPreparation.idlePage', ...COMMAND_STEP_RETRIES },
  );
  const resume = DBOS.registerStep(
    async (input: IdleSweep) => {
      await deps.client.enqueue(
        {
          workflowName: 'library.membersPreparation.idleSegment',
          queueName: 'maintenance',
          workflowID: `${input.root}:${input.segment}`,
          workflowIDReusePolicy: 'return-existing',
        },
        input,
      );
    },
    { name: 'library.membersPreparation.idleContinue', ...COMMAND_STEP_RETRIES },
  );
  const segment = (input: IdleSweep) => runMembersPreparationIdleSegment(input, sweepPage, drain, resume);
  DBOS.registerWorkflow(segment, { name: 'library.membersPreparation.idleSegment' });
  const captureCutoff = DBOS.registerStep(async () => deps.clock().toISOString(), {
    name: 'library.membersPreparation.idleCutoff',
  });
  const expireOrdered = DBOS.registerStep(
    async (cutoff: string) => {
      const deadline = workStepDeadline();
      await expireOrderedPreparations(
        cutoff,
        deadline,
        (input) => withBoundedReadConnection(deps.pool, deadline, (connection) => orderedIdle.run(connection, input)),
        (row, until) => cleanupEpisode(deps, row, { mode: 'ordered', epoch: row.epoch, deadline: until }),
      );
    },
    { name: 'library.membersPreparation.orderedExpiry', ...COMMAND_STEP_RETRIES },
  );
  DBOS.registerWorkflow(
    async () => {
      const cutoff = await captureCutoff();
      // Append after the existing sequence so recorded queued pages keep their step identities.
      try {
        await segment({ root: DBOS.workflowID!, segment: 0, partition: 0, after: null, cutoff });
      } finally {
        await expireOrdered(cutoff);
      }
    },
    { name: 'library.membersPreparation.idle' },
  );
  await deps.client.applySchedules([
    {
      scheduleName: 'library.membersPreparation.every-10-minutes',
      workflowName: 'library.membersPreparation.idle',
      schedule: '*/10 * * * *',
      cronTimezone: 'UTC',
      automaticBackfill: false,
      queueName: 'maintenance',
    },
  ]);
}
