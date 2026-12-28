import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { authoritativeTimeValue, currentCommand, type CommandTransaction } from '../command/command.ts';
import { derivedId, routeOf } from '../route/route.ts';
import { LifecycleDeniedError } from './contract/errors.ts';
import insertContinuation from './committed-continuation-insert.sql';

export const COMMITTED_CONTINUATION_TTL_MS = 5 * 60 * 1000;
/** The protected native workflow port gives each resumed step ten seconds. */
export const COMMITTED_CONTINUATION_RESUME_BUDGET_MS = 10_000;
/** Route-bearing continuation ids. Independent of the lifecycle fence namespace. */
export const CONTINUATION_NAMESPACE = 'b7c3d1e2-4f50-4a61-8c70-0d1e2f304152';

const DIGEST = /^[0-9a-f]{64}$/;
const PREFIX = /^wf:[0-9a-f]{64}$/;

export function validContinuationDigest(value: string): boolean {
  return DIGEST.test(value);
}

export class ContinuationDeniedError extends Error {
  readonly status = 403;

  constructor() {
    super('Committed cleanup continuation denied');
    this.name = 'ContinuationDeniedError';
  }
}

export type ContinuationEntry = { step: string; target: string; key: string; digest: string };
export type ContinuationBinding = {
  operationKey: string;
  operationDigest: string;
  commandKeyPrefix: string;
  approvalExpiresAt?: string;
};
export type ContinuationSnapshot = {
  route: number;
  continuationId: string;
  accountId: string;
  operationKey: string;
  operationDigest: string;
  commandKeyPrefix: string;
  barrierReceiptId: string;
  barrierTransactionId: string;
  minimumAuthnEpoch: string;
  priorHandle: string | null;
  priorOperatorAccountId: string | null;
  priorReservationId: string | null;
  allowlist: ContinuationEntry[];
  createdAt: string;
  committedExpiresAt: string;
};

export const deny = () => new ContinuationDeniedError();

function one<T>(result: T | readonly T[] | null | undefined): T | null {
  if (Array.isArray(result)) return (result[0] as T | undefined) ?? null;
  if (result == null) return null;
  return result as T;
}
export async function oneRow<T>(work: () => Promise<T | readonly T[] | null>): Promise<T | null> {
  try {
    return one(await work());
  } catch (error) {
    if (error instanceof Error && error.message.includes('Expected exactly one row')) return null;
    throw error;
  }
}
export function canonicalInstant(value: unknown): string {
  const parsed = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : new Date(NaN);
  if (!Number.isFinite(parsed.getTime())) throw deny();
  return parsed.toISOString();
}

export function continuationEntryDigest(entry: Pick<ContinuationEntry, 'step' | 'target' | 'key'>): string {
  return createHash('sha256')
    .update(canonicalize({ step: entry.step, target: entry.target, key: entry.key })!)
    .digest('hex');
}
export function committedContinuationDigest(snapshot: ContinuationSnapshot): string {
  return createHash('sha256').update(canonicalize(snapshot)!).digest('hex');
}

export function deletionAllowlist(input: {
  accountId: string;
  commandKeyPrefix: string;
  handle: string | null;
  operatorAccountId: string | null;
  reservationId: string | null;
}): ContinuationEntry[] | null {
  if (!PREFIX.test(input.commandKeyPrefix) || routeOf(input.accountId) === null) return null;
  const operator = input.operatorAccountId;
  const reservation = input.reservationId;
  if ((operator === null) !== (reservation === null)) return null;
  if (operator !== null && reservation !== null && (routeOf(operator) === null || routeOf(reservation) === null))
    return null;
  if (input.handle !== null && !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(input.handle)) return null;
  const allowlist: ContinuationEntry[] = [];
  const push = (step: string, target: string) => {
    const key = `${input.commandKeyPrefix}:${step}`;
    if (key.length > 240 || target.length < 1 || target.length > 128) return false;
    allowlist.push({ step, target, key, digest: continuationEntryDigest({ step, target, key }) });
    return true;
  };
  if (!push('erase-auth-owner', input.accountId)) return null;
  if (operator && reservation) {
    if (!push('retire-operator', `${input.accountId}:${reservation}`)) return null;
    if (!push('release-operator', `${operator}:${reservation}`)) return null;
  }
  if (input.handle && !push('redirect-deleted-handle', input.handle)) return null;
  return allowlist.length >= 1 && allowlist.length <= 4 ? allowlist : null;
}
export function validateContinuationBinding(binding: ContinuationBinding): void {
  if (
    !binding ||
    typeof binding.operationKey !== 'string' ||
    binding.operationKey.length < 1 ||
    binding.operationKey.length > 128 ||
    !validContinuationDigest(binding.operationDigest) ||
    !PREFIX.test(binding.commandKeyPrefix)
  )
    throw new LifecycleDeniedError();
}
/** Approval lifetime is admission metadata, not part of the replayed business command. */
export function continuationCommandBinding(binding: ContinuationBinding | undefined) {
  return binding
    ? {
        operationKey: binding.operationKey,
        operationDigest: binding.operationDigest,
        commandKeyPrefix: binding.commandKeyPrefix,
      }
    : null;
}

/** The row commits in the tombstone transaction. Its sealed reference is derived
 * later from the immutable digest; renewal changes only the live expiry. */
export async function insertDeletionContinuation(
  tx: CommandTransaction,
  input: {
    accountId: string;
    handle: string | null;
    operatorAccountId: string | null;
    reservationId: string | null;
    binding: ContinuationBinding;
    barrierReceiptId: string;
    minimumAuthnEpoch: string;
    transactionId: string;
    allowlist?: ContinuationEntry[];
  },
): Promise<void> {
  validateContinuationBinding(input.binding);
  const route = routeOf(input.accountId);
  const allowlist =
    input.allowlist ??
    deletionAllowlist({
      accountId: input.accountId,
      commandKeyPrefix: input.binding.commandKeyPrefix,
      handle: input.handle,
      operatorAccountId: input.operatorAccountId,
      reservationId: input.reservationId,
    });
  if (route === null || !allowlist || routeOf(input.barrierReceiptId) === null) throw new LifecycleDeniedError();
  const createdAt = canonicalInstant(authoritativeTimeValue(currentCommand(tx).time));
  const expires = Math.min(
    Date.parse(createdAt) + COMMITTED_CONTINUATION_TTL_MS,
    input.binding.approvalExpiresAt === undefined
      ? Infinity
      : Date.parse(input.binding.approvalExpiresAt) - COMMITTED_CONTINUATION_RESUME_BUDGET_MS,
  );
  if (!Number.isFinite(expires) || expires <= Date.parse(createdAt)) throw new LifecycleDeniedError();
  const committedExpiresAt = new Date(expires).toISOString();
  const continuationId = derivedId(CONTINUATION_NAMESPACE, `${input.accountId}:${input.binding.operationKey}`, route);
  const snapshot: ContinuationSnapshot = {
    route,
    continuationId,
    accountId: input.accountId,
    operationKey: input.binding.operationKey,
    operationDigest: input.binding.operationDigest,
    commandKeyPrefix: input.binding.commandKeyPrefix,
    barrierReceiptId: input.barrierReceiptId,
    barrierTransactionId: input.transactionId,
    minimumAuthnEpoch: input.minimumAuthnEpoch,
    priorHandle: input.handle,
    priorOperatorAccountId: input.operatorAccountId,
    priorReservationId: input.reservationId,
    allowlist,
    createdAt,
    committedExpiresAt,
  };
  const inserted = await oneRow(() =>
    insertContinuation.run(tx, {
      route,
      continuation_id: continuationId,
      account_id: input.accountId,
      operation_key: input.binding.operationKey,
      operation_digest: input.binding.operationDigest,
      command_key_prefix: input.binding.commandKeyPrefix,
      barrier_receipt_id: input.barrierReceiptId,
      barrier_transaction_id: input.transactionId,
      minimum_authn_epoch: input.minimumAuthnEpoch,
      prior_handle: input.handle ?? '',
      prior_operator_account_id: input.operatorAccountId ?? '',
      prior_reservation_id: input.reservationId ?? '',
      allowlist,
      digest: committedContinuationDigest(snapshot),
      created_at: createdAt,
      committed_expires_at: committedExpiresAt,
      expires_at: committedExpiresAt,
    }),
  );
  if (!inserted) throw new LifecycleDeniedError();
}
