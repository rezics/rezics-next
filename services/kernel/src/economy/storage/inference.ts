import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { encodeReceiptKey, receiptKeyCandidates } from '../../command/receipt-key.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { EconomyResult } from '../contract.ts';
import type {
  InferenceMeter,
  InferenceOutcome,
  InferencePage,
  InferencePageRequest,
  InferencePolicy,
  InferencePrice,
  InferencePurpose,
  InferenceQuote,
  InferenceReceipt,
} from '../inference.ts';
import { createEconomyLedger } from '../ledger.ts';
import budget from './inference/budget.sql';
import commandLock from './inference/command-lock.sql';
import priorCommand from './inference/command.sql';
import decline from './inference/decline.sql';
import history from './inference/history.sql';
import lock from './inference/lock.sql';
import price from './inference/price.sql';
import quote from './inference/quote.sql';
import refund from './inference/refund.sql';
import reserve from './inference/reserve.sql';
import review from './inference/review.sql';
import settle from './inference/settle.sql';
import uncertain from './inference/uncertain.sql';

type Query = Pick<PoolClient, 'query'>;
type Binding = InferencePolicy & { bookId: string };
type Request<T extends keyof InferenceMeter> = InferenceMeter[T] extends (input: infer I) => unknown ? I : never;
type Declined = 'declined_balance' | 'declined_limit';
type Entry = {
  quote_id: string;
  purpose: InferencePurpose;
  price_version: string;
  model: string;
  asset_id: string;
  scale: number;
  input_per_million: string;
  output_per_million: string;
  max_input_tokens: number;
  max_output_tokens: number;
  maximum: string;
  expires_at: Date;
  reserved_at: Date | null;
  status: 'quoted' | Declined | InferenceReceipt['status'];
  due: boolean | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cost: string | null;
};
type Locked = Entry & {
  account_id: string;
  recipient_id: string;
  request_hash: string;
  command_hash: string | null;
};
type StaffDecision = {
  bookId: string;
  quoteId: string;
  operatorId: string;
  evidenceId: string;
  outcome: Exclude<InferenceOutcome, { kind: 'uncertain' }>;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const digest = /^[0-9a-f]{64}$/;

// One rounding step after combining both categories, always in native minor units.
export function inferenceCost(terms: InferencePrice, input: number, output: number): bigint {
  const numerator = BigInt(input) * BigInt(terms.inputPerMillion) + BigInt(output) * BigInt(terms.outputPerMillion);
  return (numerator + 999_999n) / 1_000_000n;
}

function receipt(row: Entry): InferenceReceipt {
  if (
    !row.reserved_at ||
    row.status === 'quoted' ||
    row.status === 'declined_balance' ||
    row.status === 'declined_limit'
  )
    throw new ProblemError('conflict');
  return {
    quoteId: row.quote_id,
    purpose: row.purpose,
    model: row.model,
    priceVersion: row.price_version,
    assetId: row.asset_id,
    scale: row.scale,
    inputPerMillion: row.input_per_million,
    outputPerMillion: row.output_per_million,
    maxInputTokens: row.max_input_tokens,
    maxOutputTokens: row.max_output_tokens,
    maximum: row.maximum,
    expiresAt: row.expires_at.toISOString(),
    reservedAt: row.reserved_at.toISOString(),
    status: row.status === 'reserved' && row.due ? 'uncertain' : row.status,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    cost: row.cost,
  };
}

function ledgerOn(tx: Query, bookId: string) {
  return createEconomyLedger({ transaction: (work) => work(tx), read: (work) => work(tx) }, bookId);
}

function posted(result: EconomyResult<unknown>) {
  if (result.kind === 'ok') return;
  throw new ProblemError('dependency_unavailable');
}

function allocation(row: Locked) {
  return {
    accountId: row.account_id,
    assetId: row.asset_id,
    holdId: 'inference:' + row.quote_id,
    purpose: 'inference' as const,
    reference: row.quote_id,
  };
}

async function locked(tx: Query, book: string, quoteId: string, account: string | null) {
  if (typeof quoteId !== 'string' || !uuid.test(quoteId)) throw new ProblemError('invalid_request');
  const { rows } = await tx.query<Locked>(lock.sql, nativeQueryValues(lock, { book, quote: quoteId, account }));
  if (!rows[0]) throw new ProblemError('not_found');
  return rows[0];
}

export async function quoteInference(tx: Query, config: Binding, task: Request<'quote'>): Promise<InferenceQuote> {
  const { bookId, model, assetId, priceVersion, recipientId, inputPerMillion, outputPerMillion } = config;
  const { accountId, requestHash, purpose, maxInputTokens, maxOutputTokens } = task;
  if (
    typeof requestHash !== 'string' ||
    !digest.test(requestHash) ||
    task.model !== model ||
    !['book_plan', 'book_shortlist', 'book_preview', 'feed_tuning', 'list_order'].includes(purpose) ||
    !Number.isInteger(maxInputTokens) ||
    maxInputTokens < 1 ||
    maxInputTokens > config.maxInputTokens ||
    !Number.isInteger(maxOutputTokens) ||
    maxOutputTokens < 1 ||
    maxOutputTokens > config.maxOutputTokens
  )
    throw new ProblemError('invalid_request');
  const maximum = inferenceCost(config, maxInputTokens, maxOutputTokens);
  if (maximum > BigInt(config.dailyLimit))
    throw new ProblemError('conflict', { detail: 'Quote exceeds the daily limit.' });
  const terms = {
    book: bookId,
    version: priceVersion,
    asset: assetId,
    model,
    recipient: recipientId,
    input: inputPerMillion,
    output: outputPerMillion,
  };
  // A concurrent first use can install the same version. The next statement must see matching terms.
  await tx.query(price.sql, nativeQueryValues(price, terms));
  const quoteId = randomUUID();
  const {
    rows: [row],
  } = await tx.query<{ scale: number; expires_at: Date }>(
    quote.sql,
    nativeQueryValues(quote, {
      ...terms,
      quote: quoteId,
      account: accountId,
      purpose,
      request_hash: requestHash,
      max_input: maxInputTokens,
      max_output: maxOutputTokens,
      maximum: maximum.toString(),
      ttl: config.quoteSeconds,
    }),
  );
  if (!row) throw new ProblemError('dependency_unavailable');
  return {
    quoteId,
    purpose,
    model,
    assetId,
    scale: row.scale,
    priceVersion,
    inputPerMillion,
    outputPerMillion,
    maxInputTokens,
    maxOutputTokens,
    maximum: maximum.toString(),
    expiresAt: row.expires_at.toISOString(),
  };
}

export async function reserveInference(
  tx: Query,
  config: Binding,
  input: Request<'reserve'>,
  keys: KeyRing,
): Promise<Declined | Awaited<ReturnType<InferenceMeter['reserve']>>> {
  const { bookId, dailyLimit } = config;
  const { quoteId, accountId, requestHash, authorizedMaximum, idempotencyKey } = input;
  if (
    typeof requestHash !== 'string' ||
    !digest.test(requestHash) ||
    typeof idempotencyKey !== 'string' ||
    !/^[ -~]{1,255}$/.test(idempotencyKey)
  )
    throw new ProblemError('invalid_request');
  const principal = { kind: 'account' as const, id: accountId };
  const kind = 'economy.inference.reserve';
  const command = encodeReceiptKey(keys, kind, principal, idempotencyKey);
  // This owner has never stored raw keys. Ignore the executor's transitional raw candidate.
  const commands = receiptKeyCandidates(keys, kind, principal, idempotencyKey).filter(
    (token) => token !== idempotencyKey,
  );
  const owner = { book: bookId, account: accountId };
  // Serialize the retained-version lookup and current-version write across key rotation.
  await tx.query(commandLock.sql, nativeQueryValues(commandLock, owner));
  const row = await locked(tx, bookId, quoteId, accountId);
  if (
    requestHash !== row.request_hash ||
    authorizedMaximum !== row.maximum ||
    (row.command_hash !== null && !commands.includes(row.command_hash))
  )
    throw new ProblemError('idempotency_conflict');
  if (row.status === 'declined_balance' || row.status === 'declined_limit') return row.status;
  if (row.status !== 'quoted') return { dispatch: false, receipt: receipt(row) };

  if (
    row.asset_id !== config.assetId ||
    row.model !== config.model ||
    row.recipient_id !== config.recipientId ||
    row.max_input_tokens > config.maxInputTokens ||
    row.max_output_tokens > config.maxOutputTokens
  )
    throw new ProblemError('conflict');
  const prior = await tx.query(priorCommand.sql, nativeQueryValues(priorCommand, { ...owner, commands }));
  if (prior.rowCount) throw new ProblemError('idempotency_conflict');

  // Keep the quote lock and durable refusal while reverting all provisional budget and wallet changes.
  const decision = { ...owner, quote: quoteId, command_hash: command };
  await tx.query('SAVEPOINT inference_budget');
  async function refuse(status: Declined) {
    await tx.query('ROLLBACK TO SAVEPOINT inference_budget');
    const result = await tx.query(decline.sql, nativeQueryValues(decline, { ...decision, status }));
    if (result.rowCount !== 1) throw new ProblemError('dependency_unavailable');
    return status;
  }
  const {
    rows: [stamp],
  } = await tx.query<{ reserved_at: Date; review_at: Date }>(
    reserve.sql,
    nativeQueryValues(reserve, {
      ...decision,
      seconds: config.reviewSeconds,
    }),
  );
  if (!stamp) throw new ProblemError('conflict', { detail: 'Quote expired.' });
  if (BigInt(row.maximum) > BigInt(dailyLimit)) return refuse('declined_limit');
  const charged = await tx.query(
    budget.sql,
    nativeQueryValues(budget, {
      book: bookId,
      account: accountId,
      asset: row.asset_id,
      day: stamp.reserved_at.toISOString().slice(0, 10),
      maximum: row.maximum,
      cap: dailyLimit,
    }),
  );
  if (charged.rowCount !== 1) return refuse('declined_limit');

  const ledger = ledgerOn(tx, bookId);
  const key = allocation(row);
  const held = await ledger.reserve({
    ...key,
    amount: row.maximum,
    operationId: key.holdId + ':reserve',
    expiresAt: stamp.review_at.toISOString(),
  });
  if (held.kind === 'insufficient_funds') return refuse('declined_balance');
  posted(held);
  posted(await ledger.allocate({ ...key, amount: row.maximum, operationId: key.holdId + ':protect' }));
  return { dispatch: true, receipt: receipt({ ...row, status: 'reserved', reserved_at: stamp.reserved_at }) };
}

function matches(previous: InferenceReceipt, outcome: InferenceOutcome) {
  if (outcome.kind === 'failed') return previous.status === 'released';
  return (
    outcome.kind === 'verified' &&
    previous.status === 'captured' &&
    previous.inputTokens === outcome.inputTokens &&
    previous.outputTokens === outcome.outputTokens
  );
}

/** Keep the daily counter and ledger in the reservation lock order. Staff only resolve due work. */
export async function settleInference(
  tx: Query,
  input: StaffDecision | (Request<'settle'> & { bookId: string }),
): Promise<InferenceReceipt> {
  const { bookId, quoteId, outcome } = input;
  const staff = 'operatorId' in input ? input : undefined;
  const row = await locked(tx, bookId, quoteId, 'accountId' in input ? input.accountId : null);
  const current = receipt(row);
  if (staff && current.status !== 'uncertain') throw new ProblemError('conflict');
  if (current.status === 'captured' || current.status === 'released') {
    if (!matches(current, outcome)) throw new ProblemError('conflict');
    return current;
  }

  const measured =
    outcome.kind === 'verified' &&
    [outcome.inputTokens, outcome.outputTokens].every((n) => Number.isInteger(n) && n >= 0 && n <= 2_147_483_647);
  if (
    outcome.kind !== 'failed' &&
    (!measured ||
      (!staff && (outcome.inputTokens > current.maxInputTokens || outcome.outputTokens > current.maxOutputTokens)))
  ) {
    if (staff) throw new ProblemError('invalid_request');
    await tx.query(uncertain.sql, nativeQueryValues(uncertain, { book: bookId, quote: quoteId }));
    return { ...current, status: 'uncertain' };
  }

  const inputTokens = outcome.kind === 'verified' ? outcome.inputTokens : null;
  const outputTokens = outcome.kind === 'verified' ? outcome.outputTokens : null;
  const calculated = inferenceCost(current, inputTokens ?? 0, outputTokens ?? 0);
  const maximum = BigInt(row.maximum);
  // A verified provider overrun requires staff review and can never raise the authorization.
  const cost = calculated > maximum ? maximum : calculated;
  const status = outcome.kind === 'verified' ? 'captured' : 'released';
  const adjusted = await tx.query(
    refund.sql,
    nativeQueryValues(refund, {
      book: bookId,
      account: row.account_id,
      asset: row.asset_id,
      day: current.reservedAt.slice(0, 10),
      remainder: (maximum - cost).toString(),
    }),
  );
  if (adjusted.rowCount !== 1) throw new ProblemError('dependency_unavailable');
  const ledger = ledgerOn(tx, bookId);
  const key = { ...allocation(row), operationId: 'inference:' + quoteId + ':settle' };
  posted(
    cost === 0n
      ? await ledger.releaseAllocation(key)
      : await ledger.captureAllocation({ ...key, recipientId: row.recipient_id, amount: cost.toString() }),
  );
  const resolved = await tx.query(
    settle.sql,
    nativeQueryValues(settle, {
      book: bookId,
      quote: quoteId,
      status,
      input: inputTokens,
      output: outputTokens,
      cost: cost.toString(),
      operator: staff?.operatorId ?? null,
      evidence: staff?.evidenceId ?? null,
    }),
  );
  if (resolved.rowCount !== 1) throw new ProblemError('dependency_unavailable');
  return { ...current, status, inputTokens, outputTokens, cost: cost.toString() };
}

function cursor({ limit, after }: InferencePageRequest, staff: boolean) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new ProblemError('invalid_request');
  if (after === undefined)
    return { at: staff ? '-infinity' : 'infinity', quote: '00000000-0000-0000-0000-000000000000' };
  if (typeof after !== 'string' || after.length !== 61) throw new ProblemError('invalid_request');
  const at = after.slice(0, 24);
  const quote = after.slice(25);
  if (
    after[24] !== '/' ||
    !uuid.test(quote) ||
    !Number.isFinite(Date.parse(at)) ||
    new Date(at).toISOString() !== at ||
    at.startsWith('0000-')
  )
    throw new ProblemError('invalid_request');
  return { at, quote };
}

export async function pageInference(
  tx: Query,
  input: InferencePageRequest & { bookId: string } & ({ view: 'wallet'; accountId: string } | { view: 'review' }),
): Promise<InferencePage> {
  const { bookId, limit } = input;
  const params = { book: bookId, take: limit + 1, ...cursor(input, input.view === 'review') };
  const { rows } =
    input.view === 'review'
      ? await tx.query<Entry & { review_at: Date }>(review.sql, nativeQueryValues(review, params))
      : await tx.query<Entry>(history.sql, nativeQueryValues(history, { ...params, account: input.accountId }));
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  const entries = rows.slice(0, limit).map(receipt);
  if (!last) return { entries, next: null };
  const time = 'review_at' in last && last.review_at instanceof Date ? last.review_at : last.reserved_at!;
  return { entries, next: time.toISOString() + '/' + last.quote_id };
}
