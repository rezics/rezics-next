import { isDeepStrictEqual } from 'node:util';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { LifecycleDeniedError } from '../access/contract/errors.ts';
import { runOperationalTransaction, type OperationalTransaction } from '../command/operational.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedCommandConnection, withConnection } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { retireWorkSchedule, startPageService, type WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { enqueueCanonicalSource } from './canonical-source-queue.ts';
import claim from './owner-index-claim.sql';
import everything from './owner-index-everything.sql';
import finish from './owner-index-finish.sql';
import lock from './owner-index-lock.sql';
import retry from './owner-index-retry.sql';
import wake from './owner-index-wake.sql';
import { workStepDeadline } from './collection-command-work.ts';
import { readOwnerIndexWorkFrontier, stepOwnerIndex, type OwnerIndexWorkFrontier } from './owner-index.ts';
import {
  applyOwnerPinMeaning,
  loadOwnerPinMeaning,
  nextOwnerPin,
  type OwnerPinMeaning,
} from './owner-index-metadata.ts';

export const OWNER_INDEX_WORKFLOW = 'library.ownerIndex';
export const OWNER_INDEX_SWEEP = 'library.ownerIndexSweep';
export const OWNER_INDEX_SCHEDULE = 'library.ownerIndex.every-10-minutes';
export type OwnerPinCapture = Readonly<{ workflowId: string; accountId: string; meaning: OwnerPinMeaning }>;
const pinCaptures = new WeakMap<WorkContext['pool'], (capture: OwnerPinCapture) => Promise<void>>();
/** Private executor observation: the owner checkout and immutable release checkout have both ended. */
export function observeOwnerPinCapture(pool: WorkContext['pool'], capture: (value: OwnerPinCapture) => Promise<void>) {
  if (pinCaptures.has(pool)) throw new Error('Owner pin capture observer already installed');
  pinCaptures.set(pool, capture);
  return () => pinCaptures.delete(pool);
}
type Locator = { accounts: [string]; frontier: OwnerIndexWorkFrontier | null; metadata: boolean };
type OwnerContext = Pick<WorkContext, 'pool' | 'client' | 'clock'>;

function owner(input: Locator): string {
  if (
    !input ||
    Object.keys(input).sort().join(',') !== 'accounts,frontier,metadata' ||
    !Array.isArray(input.accounts) ||
    input.accounts.length !== 1 ||
    typeof input.metadata !== 'boolean'
  )
    throw new TypeError('Invalid owner index locator');
  const account = input.accounts[0];
  if (routeOf(account) === null) throw new TypeError('Invalid owner index account');
  if (
    input.frontier &&
    (!['entry', 'session', 'copy', 'label', 'personal', 'label-repair', 'continue', 'ready'].includes(
      input.frontier.phase,
    ) ||
      (input.frontier.subject !== null && routeOf(input.frontier.subject) === null) ||
      (input.frontier.fact !== null && routeOf(input.frontier.fact) === null))
  )
    throw new TypeError('Invalid frontier');
  return account;
}
function transaction<T>(context: OwnerContext, accountId: string, body: (tx: OperationalTransaction) => Promise<T>) {
  return runOperationalTransaction(
    context.pool,
    {
      mode: 'work-step',
      partition: partitionOf(routeOf(accountId)!),
      kind: OWNER_INDEX_WORKFLOW,
      accounts: [accountId],
      workClient: context.client,
      deadline: workStepDeadline(),
      ...(context.clock === undefined ? {} : { clock: context.clock }),
    },
    body,
  );
}

function key(accountId: string) {
  return { route: routeOf(accountId)!, account_id: accountId };
}

/** Hand the nonempty logical Source to its native queue under the same owner lock. */
async function prepareLogicalEverything(tx: OperationalTransaction, accountId: string) {
  const source = await nativeSourceQuery(tx, everything, key(accountId), 'compiled');
  if (!source) return;
  if (!source.collection_id) throw new Error('Missing logical owner source');
  await enqueueCanonicalSource(tx, accountId, source.collection_id);
}

async function advanceFacts(tx: OperationalTransaction, accountId: string, current: OwnerIndexWorkFrontier | null) {
  const next = await stepOwnerIndex(tx, accountId);
  const changed = !isDeepStrictEqual(next, current);
  if (changed && next.phase === 'ready') await prepareLogicalEverything(tx, accountId);
  return changed;
}

/** A claim never authorizes application. Check the live account, partition and exact
 * attempt again after releasing the owner connection to read immutable Definitions. */
export async function advanceOwnerIndex(context: OwnerContext): Promise<boolean> {
  const job = await withBoundedCommandConnection(context.pool, workStepDeadline(), (client) => claim.run(client, {}));
  if (!job) return false;
  const accountId = job.account_id;
  if (!job.attempt || routeOf(accountId) !== job.route) throw new Error('Invalid owner index claim');
  const address = { ...key(accountId), attempt: job.attempt };
  try {
    const capture = await transaction(context, accountId, async (tx) => {
      const head = await nativeSourceQuery(tx, lock, address, 'compiled');
      if (!head) return;
      const current = await readOwnerIndexWorkFrontier(tx, accountId);
      if (current?.phase === 'ready' && head.chronologyReady) {
        const pin = await nextOwnerPin(tx, accountId);
        if (pin !== undefined) return { pin };
      }
      const changed = await advanceFacts(tx, accountId, current);
      await nativeSourceQuery(tx, finish, { ...address, stalled: !changed && current?.phase !== 'ready' }, 'compiled');
    });
    if (capture) {
      const meaning = await loadOwnerPinMeaning(context.pool, accountId, capture.pin);
      await transaction(context, accountId, async (tx) => {
        if (!(await nativeSourceQuery(tx, lock, address, 'compiled'))) return;
        if (await applyOwnerPinMeaning(tx, accountId, meaning)) await prepareLogicalEverything(tx, accountId);
        await nativeSourceQuery(tx, finish, { ...address, stalled: false }, 'compiled');
      });
    }
  } catch (error) {
    const policy = COMMAND_STEP_RETRIES;
    const failures = job.failures + 1;
    const again = policy.shouldRetry(error) && failures < policy.maxAttempts;
    // A suspension can end. Terminal cleanup deletes the head, including the lease.
    await withBoundedCommandConnection(context.pool, workStepDeadline(), (client) =>
      retry.run(client, {
        ...address,
        failures: again ? failures : 0,
        delay_seconds: again ? policy.intervalSeconds * policy.backoffRate ** (failures - 1) : 0,
      }),
    );
    if (!(error instanceof LifecycleDeniedError)) throw error;
  }
  return true;
}

/** Explicit maintenance still admits one exact frontier. A successor only wakes the native head. */
async function page(context: WorkContext, input: Locator) {
  const accountId = owner(input);
  if (input.metadata) {
    const pin = await withConnection(context.pool, (client) => nextOwnerPin(client, accountId));
    if (pin === undefined) return;
    const meaning = await loadOwnerPinMeaning(context.pool, accountId, pin);
    await pinCaptures.get(context.pool)?.({ workflowId: DBOS.workflowID!, accountId, meaning });
    await transaction(context, accountId, async (tx) => {
      if (!(await applyOwnerPinMeaning(tx, accountId, meaning))) return;
      const frontier = await readOwnerIndexWorkFrontier(tx, accountId);
      if (frontier?.phase === 'continue') await nativeSourceQuery(tx, wake, key(accountId), 'compiled');
      await prepareLogicalEverything(tx, accountId);
    });
    return;
  }
  await transaction(context, accountId, async (tx) => {
    const current = await readOwnerIndexWorkFrontier(tx, accountId);
    if (!isDeepStrictEqual(current, input.frontier)) return;
    if (await advanceFacts(tx, accountId, current)) await nativeSourceQuery(tx, wake, key(accountId), 'compiled');
  });
}

export async function registerOwnerIndexWork(context: WorkContext) {
  async function apply(input: Locator) {
    try {
      await page(context, input);
    } catch (error) {
      if (!(error instanceof LifecycleDeniedError)) throw error;
    }
  }
  const step = DBOS.registerStep(apply, { name: 'library.ownerIndexPage', ...COMMAND_STEP_RETRIES });
  DBOS.registerWorkflow((input: Locator) => step(input), { name: OWNER_INDEX_WORKFLOW });
  await retireWorkSchedule(context, {
    scheduleName: OWNER_INDEX_SCHEDULE,
    workflowName: OWNER_INDEX_SWEEP,
    schedule: '*/10 * * * *',
    queueName: 'maintenance',
  });
  if (context.drainOriginals || context.client.preserveSchedules) return;
  context.addService(() =>
    startPageService(context.pool, { consumer: 'library_owner_index', activeMs: 0, idleMs: 1000 }, () =>
      advanceOwnerIndex(context),
    ),
  );
}
