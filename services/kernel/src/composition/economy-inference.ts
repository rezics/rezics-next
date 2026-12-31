import type { Pool, PoolClient } from 'pg';
import { lockNativeEconomyAdmission } from '../access/index.ts';
import { receiptKeysFor } from '../command/receipt-key.ts';
import { ConfigError } from '../database/config-error.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import type { InferenceMeter, InferencePageRequest, InferencePolicy } from '../economy/inference.ts';
import { pageInference, quoteInference, reserveInference, settleInference } from '../economy/storage/inference.ts';
import { lostCommandReplyError, ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { createNativeEconomyDatabase } from './economy.ts';

type Query = Pick<PoolClient, 'query'>;
type Owner = Readonly<{ bookId: string; node: string }>;
const policyKey = 'KERNEL_ECONOMY_INFERENCE';

function amount(value: unknown): value is string {
  return typeof value === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

function within(value: unknown, maximum: number, minimum = 1): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum;
}

function requirePolicy(value: unknown): asserts value is InferencePolicy {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ConfigError(policyKey);
  const policy = value as Partial<InferencePolicy>;
  if (
    typeof policy.model !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9./_:-]{0,127}$/.test(policy.model) ||
    typeof policy.assetId !== 'string' ||
    !isEconomyBookId(policy.assetId) ||
    typeof policy.priceVersion !== 'string' ||
    !isEconomyBookId(policy.priceVersion) ||
    typeof policy.recipientId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(policy.recipientId) ||
    !amount(policy.inputPerMillion) ||
    !amount(policy.outputPerMillion) ||
    (policy.inputPerMillion === '0' && policy.outputPerMillion === '0') ||
    !amount(policy.dailyLimit) ||
    policy.dailyLimit === '0' ||
    !within(policy.maxInputTokens, 2147483647) ||
    !within(policy.maxOutputTokens, 2147483647) ||
    !within(policy.quoteSeconds, 86_400) ||
    !within(policy.reviewSeconds, 604_800, 60)
  )
    throw new ConfigError(policyKey);
}

export function readEconomyInferenceConfig(env: NodeJS.ProcessEnv): InferencePolicy | 'recovery' | undefined {
  const raw = env[policyKey];
  if (raw === undefined || raw === 'recovery') return raw;
  let policy: unknown;
  try {
    policy = JSON.parse(raw);
  } catch {
    throw new ConfigError(policyKey);
  }
  requirePolicy(policy);
  if (Object.keys(policy).length !== 11) throw new ConfigError(policyKey);
  return Object.freeze(policy);
}

async function withConflictMapping<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505' && 'constraint' in error) {
      if (error.constraint === 'inference_command') throw new ProblemError('idempotency_conflict');
      if (error.constraint === 'inference_evidence') throw new ProblemError('conflict');
    }
    throw error;
  }
}

function transactions(pool: Pool, { node, bookId }: Owner) {
  if (!isEconomyBookId(bookId) || !node.trim() || node.length > 255) throw new TypeError('Invalid inference owner');
  return async function run<I extends { accountId: string; deadline: number }, T>(
    caller: I,
    authority: 'history' | 'settlement' | { authnEpoch: number },
    work: (tx: Query, request: I) => Promise<T>,
  ): Promise<T> {
    const request = { ...caller };
    const { accountId, deadline } = request;
    if (routeOf(accountId) === null) throw new ProblemError('forbidden');
    const database = createNativeEconomyDatabase(pool, deadline);
    const result = await database.transaction<T>(async (tx) => {
      if (authority !== 'settlement') {
        const decision = await lockNativeEconomyAdmission(tx, {
          node,
          accountId,
          ...(authority !== 'history' && { platformAgent: authority }),
        });
        if (decision === 'unavailable') throw new ProblemError('dependency_unavailable');
        if (decision !== 'allowed') throw new ProblemError('platform_closed');
      }
      return { kind: 'ok', value: await withConflictMapping(() => work(tx, request)) };
    });
    if (result.kind !== 'ok') throw new ProblemError('dependency_unavailable');
    return result.value;
  };
}

export function createInferenceHistory(pool: Pool, owner: Owner): Pick<InferenceMeter, 'history'> {
  const { bookId } = owner;
  const run = transactions(pool, owner);
  return {
    history: (input) =>
      run(input, 'history', (tx, request) => pageInference(tx, { ...request, bookId, view: 'wallet' })),
  };
}

export function createNativeInferenceMeter(pool: Pool, policy: Owner & InferencePolicy): InferenceMeter {
  requirePolicy(policy);
  const config = Object.freeze({ ...policy });
  const run = transactions(pool, config);
  return {
    model: config.model,
    maxInputTokens: config.maxInputTokens,
    maxOutputTokens: config.maxOutputTokens,
    ...createInferenceHistory(pool, config),
    quote: (input) =>
      run(input, { authnEpoch: input.authnEpoch }, (tx, request) => quoteInference(tx, config, request)),
    async reserve(input) {
      // Once the reservation is ready for COMMIT a transport failure no longer
      // proves rollback. Keep the caller on the same quote and idempotency key.
      let prepared = false;
      const result = await run(input, { authnEpoch: input.authnEpoch }, async (tx, request) => {
        const decision = await reserveInference(tx, config, request, receiptKeysFor(pool));
        prepared = typeof decision !== 'string';
        return decision;
      }).catch((error: unknown) => {
        if (prepared) throw lostCommandReplyError();
        throw error;
      });
      if (result === 'declined_limit') throw new ProblemError('conflict', { detail: 'Daily spending limit reached.' });
      if (result === 'declined_balance')
        throw new ProblemError('conflict', { detail: 'Insufficient available balance.' });
      return result;
    },
    // A gate change must not strand a prior obligation. No HTTP route accepts a settlement from the spender.
    settle: ({ accountId, deadline, quoteId, outcome }) =>
      run({ accountId, deadline, quoteId, outcome: { ...outcome } }, 'settlement', (tx, request) =>
        settleInference(tx, { ...request, bookId: config.bookId }),
      ),
    canReturnAnswer: (input) => run(input, { authnEpoch: input.authnEpoch }, async () => true),
  };
}

export function listInferenceReviews(tx: Query, input: InferencePageRequest & { bookId: string }) {
  return pageInference(tx, { ...input, view: 'review' });
}

export function reconcileInference(
  tx: Query,
  input: Extract<Parameters<typeof settleInference>[1], { operatorId: string }>,
) {
  return withConflictMapping(() => settleInference(tx, input));
}
