import type { SponsorUsage } from '../../benchmarks/provider.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { GLOBAL_CONTEXT } from '../../semantic/contract/global-context.ts';
import { query } from '../benchmark-shared/model.ts';
import type { HeldPage, Resolution, Review, UsagePage } from './usage-schemas.ts';
import days from './sponsor-days.sql';
import held from './sponsor-held.sql';
import lock from './sponsor-lock.sql';
import settle from './sponsor-settle.sql';
import apply from './sponsor-apply.sql';

export async function readUsage(db: CommandTransaction, accountId: string | null, before?: string): Promise<UsagePage> {
  if (accountId?.toLowerCase() === GLOBAL_CONTEXT) throw new ProblemError('forbidden');
  const { rows } = await query<UsagePage['days'][number]>(db)(days, {
    scope: accountId ?? GLOBAL_CONTEXT,
    before: before ?? null,
  });
  return { days: rows.slice(0, 30), ...(rows.length > 30 ? { nextBefore: rows[29]!.day } : {}) };
}

type Held = Omit<HeldPage['items'][number], 'createdAt'> & { created_at: Date };
export async function listHeld(db: CommandTransaction, after?: string): Promise<HeldPage> {
  const { rows } = await query<Held>(db)(held, { after: after ?? null });
  return {
    items: rows.slice(0, 20).map(({ created_at, ...item }) => ({ ...item, createdAt: created_at.toISOString() })),
    ...(rows.length > 20 ? { nextAfter: rows[19]!.id } : {}),
  };
}

type Call = {
  account_id: string | null;
  day: string;
  state: 'held' | Resolution['state'];
  max_input: number | null;
  max_output: number | null;
  input_pico_usd: string | null;
  output_pico_usd: string | null;
  maximum_pico_usd: string;
  operator_id: string | null;
  evidence_id: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  reviewable: boolean;
};

// Use the original price even if admission has since been disabled or rates have changed.
function charge(call: Call, usage: SponsorUsage | null, overrun: boolean) {
  if (usage === null) return '0';
  const { inputTokens, outputTokens } = usage;
  if (call.max_input === null) {
    if (overrun || inputTokens !== null || outputTokens !== null) throw new ProblemError('invalid_request');
    return call.maximum_pico_usd;
  }
  if (
    inputTokens === null ||
    outputTokens === null ||
    !Number.isSafeInteger(inputTokens) ||
    inputTokens < 0 ||
    inputTokens > 2_147_483_647 ||
    !Number.isSafeInteger(outputTokens) ||
    outputTokens < 0 ||
    outputTokens > 2_147_483_647 ||
    (inputTokens > call.max_input || outputTokens > call.max_output!) !== overrun
  )
    throw new ProblemError('invalid_request');
  return (
    BigInt(inputTokens) * BigInt(call.input_pico_usd!) +
    BigInt(outputTokens) * BigInt(call.output_pico_usd!)
  ).toString();
}

export function resolveHeld(db: CommandTransaction, review: Review) {
  return settleCall(db, review.id, review.outcome.kind === 'failed' ? null : review.outcome, review);
}

export async function settleCall(
  db: CommandTransaction,
  id: string,
  usage: SponsorUsage | null,
  review?: Review,
): Promise<Resolution> {
  const call = (await query<Call>(db)(lock, { id })).rows[0];
  if (!call) throw new ProblemError('not_found');
  if (review && (!call.reviewable || call.state !== 'held')) throw new ProblemError('conflict');
  const state = usage === null ? 'released' : 'captured';
  const input = usage?.inputTokens ?? null;
  const output = usage?.outputTokens ?? null;
  const operator = review?.operatorId ?? null;
  const evidence = review?.evidenceId ?? null;
  // The staff-only overrun decision records an already incurred operator expense.
  // It cannot authorize another request or increase an admission ceiling.
  const cost = charge(call, usage, review?.outcome.kind === 'overrun');
  if (call.state !== 'held') {
    if (
      call.state !== state ||
      call.input_tokens !== input ||
      call.output_tokens !== output ||
      call.operator_id !== operator ||
      call.evidence_id !== evidence
    )
      throw new ProblemError('conflict');
    return { id, state, costPicoUsd: cost };
  }

  const write = query<Record<string, unknown>>(db);
  try {
    const updated = await write(settle, { id, state, input, output, cost, operator, evidence });
    if (updated.rowCount !== 1) throw new ProblemError('conflict');
  } catch (error) {
    if (
      error instanceof Error &&
      'constraint' in error &&
      error.constraint === 'benchmark_sponsor_call_evidence_id_key'
    )
      throw new ProblemError('conflict');
    throw error;
  }

  // Lock the operator first, then the author, just as at reservation. A removed
  // account has no private totals left and must never be recreated here.
  for (const scope of call.account_id ? [GLOBAL_CONTEXT, call.account_id] : [GLOBAL_CONTEXT]) {
    const updated = await write(apply, {
      scope,
      day: call.day,
      maximum: call.maximum_pico_usd,
      cost,
      released: usage === null ? 1 : 0,
      input: input ?? 0,
      output: output ?? 0,
    });
    if (updated.rowCount !== 1) throw new ProblemError('dependency_unavailable');
  }
  return { id, state, costPicoUsd: cost };
}
