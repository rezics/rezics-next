import { AsyncLocalStorage } from 'node:async_hooks';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { deadlineFor } from '../request/deadline.ts';
import { SUBJECT_ADOPTED, SUBJECT_REVISED } from '../semantic/events.ts';
import { accountDiscoverySemantic } from './adapters/bind.ts';
import type { Pool } from 'pg';
import type { CloudEvent } from '../events/log.ts';
import { type CommandTransaction, noEffect, runCommand } from '../command/command.ts';
import { withBoundedReadConnection, withConnection } from '../database/pool.ts';
import { bindCommandHistoryEvidence, declareEventHistory } from '../history/application/index.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { handleRoute } from './handle-route.ts';
import { lifecycleRoles, LIFECYCLE_SERVICE_ID } from './lifecycle-history.ts';
import { classifyUnavailability } from './unavailable.ts';

const serviceIdentity = {
  principal: { kind: 'account', id: LIFECYCLE_SERVICE_ID },
  basis: { clientId: 'internal-access', requestedBy: null },
} as const;
type Intent = { route: number; accountId: string; revision: string };

/** The exact native account or intent is locked by this command. The internal
 * service has no human principal, and these events have no receipt. */
async function recordDiscoverySubject(tx: CommandTransaction, accountId: string) {
  const accounts = lifecycleRoles({ subject: accountId });
  bindCommandHistoryEvidence(tx, accounts);
  await declareEventHistory(tx, [{ artifactType: 'outbox-event/v1', accounts }]);
}

function validate(input: Intent) {
  const route = routeOf(input.accountId);
  if (
    route === null ||
    !Number.isInteger(input.route) ||
    input.route < 0 ||
    input.route > 65535 ||
    !/^[1-9][0-9]{0,18}$/.test(input.revision) ||
    BigInt(input.revision) > 9223372036854775807n
  )
    throw new TypeError('Account discovery intent requires exact native keys and revision');
  return route;
}

/** Actual Account-anchor command, independent of the foreign claim transaction.
 * The persisted source intent is probed before obtaining Account command custody.
 * Per-claim-partition high water survives receipt/history expiry and makes replay
 * harmless. Every cursor write and source revision advance commits together.
 */
export async function consumeAccountDiscoveryClaim(deps: { pool: Pool; clock?: () => Date }, input: Intent) {
  const route = validate(input);
  const claimPartition = partitionOf(input.route);
  const source = await withConnection(deps.pool, (client) =>
    client.query(
      `SELECT 1 FROM access.account_discovery_claim_intent
     WHERE route=$1 AND account_id=$2 AND revision >= $3::bigint`,
      [input.route, input.accountId, input.revision],
    ),
  );
  if (!source.rowCount) return false;
  const command = await runCommand(
    deps.pool,
    { partition: partitionOf(route), clock: deps.clock, ...serviceIdentity },
    async (tx) => {
      const account = await tx.query<{ state: string }>(
        'SELECT state FROM access.account WHERE route=$1 AND account_id=$2 FOR UPDATE',
        [route, input.accountId],
      );
      if (!account.rows[0] || account.rows[0].state === 'deleted') return noEffect(true);
      const consumed = await tx.query(
        `INSERT INTO access.account_discovery_claim_cursor(route,account_id,claim_partition,revision)
       VALUES ($1,$2,$3,$4::bigint) ON CONFLICT (route,account_id,claim_partition)
       DO UPDATE SET revision=EXCLUDED.revision
       WHERE access.account_discovery_claim_cursor.revision < EXCLUDED.revision RETURNING revision`,
        [route, input.accountId, claimPartition, input.revision],
      );
      if (!consumed.rowCount) return noEffect(true);
      await recordDiscoverySubject(tx, input.accountId);
      // The native hook assigns the revision and queues the source notification.
      await tx.query(
        'UPDATE access.account SET discovery_revision=discovery_revision WHERE route=$1 AND account_id=$2',
        [route, input.accountId],
      );
      return {
        value: true,
        events: [
          {
            type: 'com.rezics.access.account-updated.v1',
            subject: input.accountId,
            data: { accountId: input.accountId },
          },
        ],
      };
    },
  );
  return command.value;
}

/** Delete an exact producer obligation only by atomically replacing it with an
 * ordinary durable source event. This is delivery, never a Search repair ACK.
 */
export async function deliverAccountDiscoveryIntent(
  deps: { pool: Pool; clock?: () => Date },
  input: Intent,
  source: 'account' | 'claim',
) {
  validate(input);
  return runCommand(
    deps.pool,
    { partition: partitionOf(input.route), clock: deps.clock, ...serviceIdentity },
    async (tx) => {
      const table = source === 'account' ? 'account_discovery_intent' : 'account_discovery_claim_intent';
      const removed = await tx.query(
        `DELETE FROM access.${table} WHERE route=$1 AND account_id=$2 AND revision=$3::bigint RETURNING revision`,
        [input.route, input.accountId, input.revision],
      );
      if (!removed.rowCount) return noEffect(false);
      await recordDiscoverySubject(tx, input.accountId);
      return {
        value: true,
        events: [
          {
            type: 'com.rezics.access.account-discovery-changed.v1',
            subject: input.accountId,
            data: { ...input, source },
          },
        ],
      };
    },
  );
}

/** One indexed finite native page, with released custody between anchors. A
 * caller may repeat the partition; coalescing and consumed high water are durable.
 */
export async function redriveAccountDiscovery(
  deps: { pool: Pool; clock?: () => Date },
  partition: number,
  limit = 100,
) {
  if (
    !Number.isInteger(partition) ||
    partition < 0 ||
    partition > 4095 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new RangeError('Account discovery redrive requires a native partition and limit 1..100');
  const semantic = accountDiscoverySemantic();
  const read = (table: 'account_discovery_intent' | 'account_discovery_claim_intent') =>
    withConnection(
      deps.pool,
      async (client) =>
        (
          await client.query<Intent>(
            `SELECT route, account_id::text AS "accountId", revision::text FROM access.${table}
       WHERE route >= $1 AND route < $2 ORDER BY route,account_id LIMIT $3`,
            [partition * 16, (partition + 1) * 16, limit],
          )
        ).rows,
    );
  const foreign = await read('account_discovery_claim_intent');
  let delivered = 0;
  for (const input of foreign) {
    if (await consumeAccountDiscoveryClaim(deps, input))
      delivered += (await deliverAccountDiscoveryIntent(deps, input, 'claim')).value ? 1 : 0;
  }
  const local = await read('account_discovery_intent');
  for (const input of local) delivered += (await deliverAccountDiscoveryIntent(deps, input, 'account')).value ? 1 : 0;
  // Delivery remains independent of native registration apply. Only the Source
  // maintainer adopts committed receiver receipts and retires its own barriers.
  const coverage = await semantic.maintainPublicFilterCoverageHome(deps.pool, partition, {
    deadline: deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
  });
  return { delivered, more: foreign.length === limit || local.length === limit || coverage.more };
}

/** A missed wakeup is recovered within this interval plus one bounded pass. */
export const ACCOUNT_DISCOVERY_IDLE_MS = 15 * 60_000;
export const ACCOUNT_DISCOVERY_START_DELAY_MS = 1_000;
export const ACCOUNT_DISCOVERY_STEP_MS = 10;
export const ACCOUNT_DISCOVERY_RETRY_MS = 1_000;
export const ACCOUNT_DISCOVERY_MAX_RETRY_MS = 60_000;
async function nextRedriveHome(pool: Pool, from: number): Promise<number | null> {
  const deadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
  const access = await withBoundedReadConnection(pool, deadline, async (client) => {
    const result = await client.query<{ partition_no: number | null }>(
      `SELECT min(route)/16 AS partition_no FROM (
        (SELECT route FROM access.account_discovery_intent WHERE route>=$1 ORDER BY route,account_id LIMIT 1)
        UNION ALL
        (SELECT route FROM access.account_discovery_claim_intent WHERE route>=$1 ORDER BY route,account_id LIMIT 1)
      ) pending`,
      [from * 16],
    );
    return result.rows[0]?.partition_no ?? null;
  });
  const source = await accountDiscoverySemantic().nextPublicFilterCoverageHome(pool, from, deadline);
  if (access === null) return source;
  if (source === null) return access;
  return Math.min(access, source);
}

/** Timer port keeps scheduling tests independent of wall time and global timers. */
export type AccountDiscoveryTimers = {
  now(): number;
  schedule(run: () => Promise<void>, delay: number): () => void;
};
const timers: AccountDiscoveryTimers = {
  now: Date.now,
  schedule(run, delay) {
    const timer = setTimeout(() => void run(), delay);
    return () => clearTimeout(timer);
  },
};

/** Recovery shares one serial worker with source-event wakeups, so it holds at
 * most one pool connection, leaving the rest for boot and foreground requests.
 * It starts after SDK launch with a one-second grace. Ordinary recovery yields
 * to pool pressure. Admitted subject and statement changes can queue their bounded Source step.
 * A pass seeks the next home with a native intent or live Source interval.
 * Empty passes use two bounded statements then enter the 15-minute idle interval.
 * Events wake only their home without restarting that pass. Durable intents make
 * coalesced in-memory wakeups disposable.
 */
export function registerAccountDiscoveryWork(context: WorkContext, time: AccountDiscoveryTimers = timers): void {
  const wakeups = new Set<number>();
  const withdrawals = new Set<number>();
  const statements = new Set<number>();
  let wake = () => {};
  const wakeHome = (event: CloudEvent) => {
    const data = event.data as { accountId?: string; id?: string; visibility?: string };
    if (data.visibility === 'visible') return;
    const withdrawal = event.type === 'com.rezics.subject.visibility_changed.v1';
    const id = withdrawal ? data.id : data.accountId;
    const route = id ? routeOf(id) : null;
    if (route !== null) {
      (withdrawal ? withdrawals : wakeups).add(partitionOf(route));
      wake();
    }
  };
  // Relay admission wakes the serial service. The committed native work
  // survives a lost wakeup and is still found by the ordinary sweep.
  context.addNativeEffects?.([
    {
      name: 'account_discovery_registration',
      delivery: 'native',
      types: [
        'com.rezics.access.actor-pending.v1',
        'com.rezics.access.actor-activated.v1',
        'com.rezics.access.handle-reserved.v1',
        'com.rezics.access.handle-claimed.v1',
        'com.rezics.access.registration-handle-released.v1',
      ],
      async admit(_client, event) {
        const data = event.data as { accountId: string; handle?: string };
        if (data.handle === undefined) {
          wakeHome(event);
          return;
        }
        wakeups.add(partitionOf(handleRoute(data.handle)));
        wake();
      },
    },
    {
      name: 'public_filter_statement_redrive',
      delivery: 'native',
      types: [
        SUBJECT_REVISED,
        SUBJECT_ADOPTED,
        'com.rezics.subject.statement_visibility_changed.v1',
        'com.rezics.statement.retracted.v1',
      ],
      async admit(_client, event) {
        // A Global selection can be replaced by an ordinary adoption or a direct
        // assertion. Both commit the property barrier before the event is relayed.
        const data = event.data as { kind?: string; id?: string; visibility?: string };
        if (event.type === SUBJECT_REVISED && data.kind !== 'adopt') return;
        const id = data.id ?? event.subject;
        if (data.visibility === 'visible' || !id || (event.subject && event.subject !== id)) return;
        const route = routeOf(id);
        if (route === null) return;
        statements.add(partitionOf(route));
        wake();
      },
    },
  ]);
  context.addEffects([
    {
      name: 'account_discovery_redrive',
      types: [
        'com.rezics.access.account-updated.v1',
        'com.rezics.access.account-tombstoned.v1',
        'com.rezics.subject.visibility_changed.v1',
      ],
      async admit(_client, event) {
        // The moderation command already committed its Source barrier. Wake its
        // home before generic effect delivery queues behind publication work.
        if (event.type === 'com.rezics.subject.visibility_changed.v1') wakeHome(event);
      },
      async run(event) {
        wakeHome(event);
      },
    },
  ]);
  context.addService(() => {
    let stopped = false;
    let running = false;
    let partition = 0;
    let coverageFrom = 0;
    let passWorked = false;
    let passHadWork = false;
    let preferSweep = false;
    let preferSource = true;
    let sweepAt = time.now() + ACCOUNT_DISCOVERY_START_DELAY_MS;
    let availableAt = sweepAt;
    let retry = ACCOUNT_DISCOVERY_RETRY_MS;
    type Turn = {
      home: number;
      kind: 'seek' | 'seek-coverage' | 'coverage' | 'sweep' | 'wake' | 'withdrawal' | 'statement';
    };
    const queueFor = (kind: Turn['kind']) => {
      if (kind === 'withdrawal') return withdrawals;
      if (kind === 'statement') return statements;
      if (kind === 'wake') return wakeups;
    };
    let failed: Turn | undefined;
    let cancel: (() => void) | undefined;
    let pending: Promise<void> = Promise.resolve();

    const schedule = () => {
      if (stopped || running) return;
      cancel?.();
      const next = failed || withdrawals.size || statements.size || wakeups.size ? time.now() : sweepAt;
      cancel = time.schedule(serviceTick, Math.max(0, Math.max(availableAt, next) - time.now()));
    };
    const step = async () => {
      const pool = context.pool;
      const pressure = pool.waitingCount > 0 || pool.totalCount - pool.idleCount >= (pool.options.max ?? 10) - 1;
      const withdrawal = withdrawals.values().next().value;
      const sourceHome = withdrawal ?? statements.values().next().value;
      // Earlier failures keep their owner and backoff. An admitted Source
      // change can queue for one checkout under pressure.
      if (
        pressure &&
        sourceHome === undefined &&
        failed &&
        failed.kind !== 'coverage' &&
        failed.kind !== 'seek-coverage'
      ) {
        availableAt = time.now() + ACCOUNT_DISCOVERY_RETRY_MS;
        return;
      }
      const accountHome = wakeups.values().next().value;
      const sweepDue =
        time.now() >= sweepAt && (preferSweep || (accountHome === undefined && sourceHome === undefined));
      let turn: Turn;
      if (failed) turn = failed;
      else if (pressure && sourceHome === undefined) turn = { home: coverageFrom, kind: 'seek-coverage' };
      else if (!pressure && sweepDue) turn = { home: partition, kind: 'seek' };
      else if (sourceHome !== undefined && (pressure || preferSource || accountHome === undefined))
        turn = { home: sourceHome, kind: withdrawal === undefined ? 'statement' : 'withdrawal' };
      else turn = { home: accountHome!, kind: 'wake' };
      try {
        if (turn.kind === 'seek-coverage') {
          const home = await accountDiscoverySemantic().nextPublicFilterCoverageHome(
            pool,
            turn.home,
            deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
          );
          if (home === null) {
            coverageFrom = 0;
            failed = undefined;
            retry = ACCOUNT_DISCOVERY_RETRY_MS;
            availableAt = time.now() + ACCOUNT_DISCOVERY_RETRY_MS;
            return;
          }
          turn = { home, kind: 'coverage' };
        }
        if (turn.kind === 'seek') {
          const home = await nextRedriveHome(pool, turn.home);
          if (home === null) {
            const now = time.now();
            const rest = passHadWork ? ACCOUNT_DISCOVERY_RETRY_MS : ACCOUNT_DISCOVERY_IDLE_MS;
            sweepAt = now + (passWorked ? ACCOUNT_DISCOVERY_STEP_MS : rest);
            availableAt = now;
            failed = undefined;
            retry = ACCOUNT_DISCOVERY_RETRY_MS;
            partition = 0;
            passWorked = false;
            passHadWork = false;
            preferSweep = false;
            return;
          }
          turn = { home, kind: 'sweep' };
        }
        const { home, kind } = turn;
        const sweep = kind === 'sweep';
        const queue = queueFor(kind);
        queue?.delete(home);
        // Only a whole-Subject withdrawal owns the exact Subject scope. A
        // selection change must seek the live input key at the same home.
        const result =
          kind === 'withdrawal' || kind === 'statement'
            ? await accountDiscoverySemantic().maintainPublicFilterCoverageHome(pool, home, {
                deadline: deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
                subjectWithdrawal: kind === 'withdrawal',
              })
            : await redriveAccountDiscovery({ pool, clock: context.clock }, home);
        failed = undefined;
        retry = ACCOUNT_DISCOVERY_RETRY_MS;
        availableAt = time.now() + ACCOUNT_DISCOVERY_STEP_MS;
        if (kind === 'coverage') {
          coverageFrom = result.more ? home : home + 1;
          return;
        }
        preferSweep = !sweep;
        if (!sweep) {
          preferSource = kind === 'wake';
          if (result.more) queue?.add(home);
          return;
        }
        passHadWork = true;
        passWorked ||= result.more || ('delivered' in result && result.delivered > 0);
        partition = result.more ? home : home + 1;
      } catch (error) {
        queueFor(turn.kind)?.add(turn.home);
        failed = turn;
        // A failed step never completes its frontier. Retry from durable state,
        // including after an unexpected database defect, with fresh command custody.
        // Keep diagnostics finite and free of query text, Account data and stacks.
        console.error('Account discovery redrive failed', {
          home: turn.home,
          source: turn.kind,
          reason: classifyUnavailability(error) ?? 'unexpected',
          retryInMs: retry,
        });
        // Wakeups never bypass backoff or replace the exact failed home.
        availableAt = time.now() + retry;
        retry = Math.min(retry * 2, ACCOUNT_DISCOVERY_MAX_RETRY_MS);
      }
    };
    const tick = async () => {
      if (stopped) return;
      cancel = undefined;
      running = true;
      pending = step();
      try {
        await pending;
      } finally {
        running = false;
        schedule();
      }
    };
    // Admission may hold the relay checkout. Every timer runs in the service's
    // own context so redrive can acquire its independent connection.
    const serviceTick = AsyncLocalStorage.bind(tick);
    wake = schedule;
    schedule();
    return {
      async stop() {
        stopped = true;
        wake = () => {};
        cancel?.();
        await pending;
      },
    };
  });
}
