import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { lockNativeEconomyAdmission } from '../access/index.ts';
import { ConfigError } from '../commerce/config.ts';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import { createEconomyLedger, type EconomyDatabase } from '../economy/ledger.ts';
import type { FundingIntent, ProviderBinding } from '../economy/settlement/funding.ts';
import { createFundingLedgerBinder } from '../economy/storage/funding-ledger.ts';
import { createFundingStore, type FundingLedgerBinder } from '../economy/storage/funding-store.ts';
import {
  createConfirmedFundingTestRail,
  dueTestFundingLane,
  enrollTestFundingLane,
  runDeterministicFundingDispatch,
} from '../economy/storage/funding-test-rail.ts';
import type { EconomyTestFundingPort } from '../economy/test-funding-routes.ts';
import { ProblemError } from '../http/problem-error.ts';

type TestFundingConfig = Readonly<{ namespace: string; assetId: string; mode: 'test' }>;
export type EconomyTestFundingBinding = TestFundingConfig & Readonly<{ bookId: string; node: string }>;
const workBudget = 2_000;

export function readEconomyTestFundingConfig(env: NodeJS.ProcessEnv): TestFundingConfig | undefined {
  if (env.NODE_ENV !== 'development') return;
  const assetId = env.KERNEL_ECONOMY_TEST_FUNDING_ASSET_ID;
  const namespace = env.KERNEL_ECONOMY_TEST_FUNDING_NAMESPACE;
  const mode = env.KERNEL_ECONOMY_TEST_FUNDING_MODE;
  if (assetId === undefined && namespace === undefined && mode === undefined) return;
  if (mode !== 'test') throw new ConfigError('KERNEL_ECONOMY_TEST_FUNDING_MODE');
  if (assetId === undefined || !isEconomyBookId(assetId)) throw new ConfigError('KERNEL_ECONOMY_TEST_FUNDING_ASSET_ID');
  if (namespace === undefined || !isEconomyBookId(namespace))
    throw new ConfigError('KERNEL_ECONOMY_TEST_FUNDING_NAMESPACE');
  return { assetId, namespace, mode };
}

/** Bind the same explicitly configured port for the development host and its Auth action catalogue. */
export function bindEconomyTestFunding(
  pool: Pool,
  config: {
    economyTestFunding?: TestFundingConfig;
    economyBookId?: string;
    economyNode?: string;
  },
  environment: NodeJS.ProcessEnv['NODE_ENV'],
): EconomyTestFundingPort | undefined {
  const { economyTestFunding, economyBookId: bookId, economyNode: node } = config;
  if (environment !== 'development' || !economyTestFunding || !bookId || !node) return;
  return createNativeEconomyTestFunding(pool, { ...economyTestFunding, bookId, node }, environment).port;
}

function transaction<Value>(pool: Pool, deadline: number, work: (client: PoolClient) => Promise<Value>) {
  return withBoundedCommandConnection(pool, deadline, async (client) => {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  });
}

function scopedId(parts: readonly string[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

function requireResult<Value>(outcome: { kind: 'ok'; value: Value } | { kind: string }): Value {
  if (outcome.kind === 'ok' && 'value' in outcome) return outcome.value;
  if (outcome.kind === 'asset_missing') throw new ProblemError('not_found');
  throw new ProblemError('dependency_unavailable');
}

/** Synthetic test deposits and withdrawals. The request path queues work and keeps actor locks until commit. */
export function createNativeEconomyTestFunding(
  pool: Pool,
  config: EconomyTestFundingBinding,
  environment = process.env.NODE_ENV,
) {
  const { assetId, bookId, namespace, node } = config;
  if (
    (environment !== 'development' && environment !== 'test') ||
    config.mode !== 'test' ||
    ![assetId, bookId, namespace].every(isEconomyBookId) ||
    !node.trim() ||
    node.length > 255
  )
    throw new TypeError('Invalid Economy test funding bindings');

  function provider(walletId: string): ProviderBinding {
    return {
      namespace,
      mode: 'test',
      destinationRef: scopedId(['test-funding-destination', bookId, namespace, walletId]),
    };
  }

  function admits(intent: FundingIntent): boolean {
    return (
      intent.bookId === bookId &&
      intent.assetId === assetId &&
      intent.provider.mode === 'test' &&
      intent.provider.namespace === namespace &&
      intent.provider.destinationRef === provider(intent.walletId).destinationRef
    );
  }

  const binder = createFundingLedgerBinder(bookId);
  const requestBinder: FundingLedgerBinder = {
    ...binder,
    async reserve(client, reservation) {
      const ledger = createEconomyLedger({ transaction: (work) => work(client), read: (work) => work(client) }, bookId);
      const available = requireResult(
        await ledger.lockRecoverableFundingWallet({
          assetId: reservation.assetId,
          accountId: reservation.walletId,
          provider: provider(reservation.walletId),
        }),
      );
      if (BigInt(available) < BigInt(reservation.units)) throw new ProblemError('conflict');
      return binder.reserve(client, reservation);
    },
  };
  const ownerStore = createFundingStore(
    {
      transaction: (work) => transaction(pool, Date.now() + workBudget, work),
      read: (work) => withBoundedReadConnection(pool, Date.now() + workBudget, work),
    },
    bookId,
    binder,
  );
  const rail = { ...createConfirmedFundingTestRail(namespace), admits };
  const testLane = { bookId, lane: scopedId(['test-funding-lane', bookId, assetId, namespace]) };

  function request<Value>(
    input: Readonly<{ accountId: string; deadline: number }>,
    work: (store: ReturnType<typeof createFundingStore>, accountId: string, client: PoolClient) => Promise<Value>,
  ) {
    const accountId = input.accountId.toLowerCase();
    return transaction(pool, input.deadline, async (client) => {
      const admission = await lockNativeEconomyAdmission(client, { node, accountId });
      if (admission === 'source_denied') throw new ProblemError('platform_closed');
      if (admission !== 'allowed') throw new ProblemError('dependency_unavailable');
      const database: EconomyDatabase = { transaction: (run) => run(client), read: (run) => run(client) };
      return work(createFundingStore(database, bookId, requestBinder), accountId, client);
    });
  }

  const port: EconomyTestFundingPort = {
    readAsset: (input) =>
      request(input, async (_store, accountId, client) => {
        const ledger = createEconomyLedger(
          { transaction: (work) => work(client), read: (work) => work(client) },
          bookId,
        );
        const { asset } = requireResult(await ledger.readBalance({ accountId, assetId }));
        return { id: asset.id, scale: asset.scale };
      }),
    begin: (input) =>
      request(input, async (store, accountId, client) => {
        if (input.assetId !== undefined && input.assetId !== assetId) throw new ProblemError('conflict');
        const intentId = scopedId(['test-funding-intent', bookId, accountId, input.operationId]);
        const outcome = requireResult(
          await store.begin({
            intentId,
            bookId,
            assetId,
            walletId: accountId,
            direction: input.direction,
            units: input.amount,
            provider: provider(accountId),
          }),
        );
        if (outcome.kind === 'invalid') throw new ProblemError('invalid_request');
        if (outcome.kind === 'not_found') throw new ProblemError('not_found');
        if (outcome.kind === 'conflict') throw new ProblemError('idempotency_conflict');
        const dispatch = requireResult(await store.prepare(intentId));
        if (dispatch.kind !== 'queued' && dispatch.kind !== 'complete')
          throw new ProblemError('dependency_unavailable');
        if (dispatch.kind === 'queued' && !(await enrollTestFundingLane(client, testLane, intentId)))
          throw new ProblemError('dependency_unavailable');
        return { intentId };
      }),
    read: (input) =>
      request(input, async (store, accountId, client) => {
        const state = requireResult(await store.read(input.intentId));
        if (!state || state.intent.walletId !== accountId || !admits(state.intent)) throw new ProblemError('not_found');
        const { intentId, direction, units } = state.intent;
        let transactionId: string | null = null;
        if (state.confirmedMovementId !== null) {
          const {
            rows: [posting],
          } = await client.query<{ transactionId: string }>(
            `SELECT transaction_id AS "transactionId"
             FROM economy.funding_posting
             WHERE provider_namespace = $1 AND provider_mode = 'test' AND source_kind = 'movement'
               AND source_id = $2 AND book_id = $3 AND asset_id = $4`,
            [namespace, state.confirmedMovementId, bookId, assetId],
          );
          if (!posting) throw new ProblemError('dependency_unavailable');
          transactionId = posting.transactionId;
        }
        return {
          intentId,
          assetId,
          direction,
          amount: units,
          phase: state.phase,
          reversedAmount: state.reversedUnits,
          transactionId,
        };
      }),
  };

  /** An internal owner run, never an HTTP action. The runner proves the exact synthetic binding before claiming. */
  const dispatch = (intentId: string) =>
    runDeterministicFundingDispatch(ownerStore, rail, intentId, crypto.randomUUID());
  async function sweep() {
    const due = await withBoundedReadConnection(pool, Date.now() + workBudget, (client) =>
      dueTestFundingLane(client, testLane),
    );
    let acknowledged = 0;
    for (const intentId of due) {
      try {
        const outcome = await dispatch(intentId);
        if (outcome.kind === 'ok' && outcome.value.kind === 'acknowledged') acknowledged++;
      } catch {
        // The native lease or due row retains failed work for a subsequent pass.
      }
    }
    return { kind: 'advanced' as const, attempted: due.length, acknowledged };
  }
  return { port, dispatch, sweep };
}
