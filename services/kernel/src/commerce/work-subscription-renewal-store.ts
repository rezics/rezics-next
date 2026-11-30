import {
  authoritativeTimeValue,
  currentCommand,
  currentCommandReceipt,
  hasLiveCommandTransaction,
  type CommandTransaction,
} from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  prepareScheduledSubscriptionRenewal,
  recoverScheduledSubscriptionRenewal,
  type ScheduledSubscriptionRenewal,
  type SubscriptionIntent,
  type SubscriptionRenewalReservation,
  type SubscriptionState,
} from './work-subscription.ts';

export const workSubscriptionRenewalCommands = {
  reserve: 'commerce.test.work-subscription.reserve-renewal',
  cancel: 'commerce.test.work-subscription.cancel-renewal',
} as const;

type RetainedState = {
  terms: SubscriptionIntent;
  consentTransactionId: string;
  latestPaymentTransactionId: string;
  latestMovementId: string;
  latestStartsAt: string;
  latestEndsAt: string;
  latestKind: 'initial' | 'renewal';
  latestUsable: boolean;
  hasPending: boolean;
  cancelledTransactionId: string | null;
  cancelledAt: string | null;
};

type RetainedAttempt = {
  endsAt: string;
  providerKey: string;
  transactionId: string;
  previousPaymentTransactionId: string;
};

type RenewalReceipt = SubscriptionRenewalReservation &
  Readonly<{
    kind: 'reserved' | 'reconcile';
    transactionId: string;
    consentTransactionId: string;
    previousPaymentTransactionId: string;
  }>;

/** Only the owning private command may call this after current admission and the buyer fence. */
function writeContext(
  tx: CommandTransaction,
  subscriptionId: string,
  operation: keyof typeof workSubscriptionRenewalCommands,
) {
  if (!hasLiveCommandTransaction(tx)) throw new TypeError('A live Work subscription command is required');
  const command = currentCommand(tx);
  const receipt = currentCommandReceipt(tx);
  const action = workSubscriptionRenewalCommands[operation];
  const buyerAccountId = command.basis?.actorAccountId;
  const route = buyerAccountId ? routeOf(buyerAccountId) : null;
  if (
    !buyerAccountId ||
    route === null ||
    routeOf(subscriptionId) !== route ||
    command.partition !== partitionOf(route) ||
    command.authorization?.mode !== 'execute' ||
    command.authorization.action !== action ||
    command.authorization.resource.id !== buyerAccountId ||
    command.authorization.resource.route !== route ||
    receipt.kind !== action ||
    receipt.principal.kind !== 'account' ||
    receipt.principal.id !== buyerAccountId
  )
    throw new TypeError('Invalid Work subscription command binding');
  return {
    key: [route, subscriptionId, buyerAccountId] as const,
    transactionId: command.transactionId,
    time: new Date(authoritativeTimeValue(command.time)).toISOString(),
  };
}

async function lockState(tx: CommandTransaction, key: ReturnType<typeof writeContext>['key']) {
  const { rows } = await tx.query<RetainedState>(
    `SELECT terms, consent_transaction_id AS "consentTransactionId",
            latest_payment_transaction_id AS "latestPaymentTransactionId", latest_movement_id AS "latestMovementId",
            latest_starts_at::text AS "latestStartsAt", latest_ends_at::text AS "latestEndsAt",
            latest_kind AS "latestKind", latest_usable AS "latestUsable", pending_starts_at IS NOT NULL AS "hasPending",
            cancelled_transaction_id AS "cancelledTransactionId", cancelled_at::text AS "cancelledAt"
       FROM commerce.work_subscription_renewal_state
      WHERE route=$1 AND subscription_id=$2 AND buyer_account_id=$3
      FOR UPDATE`,
    [...key],
  );
  return rows[0] ?? null;
}

/** Persist the named due period before dispatch. A recovered period permits reconciliation of the original only. */
export async function reserveWorkSubscriptionRenewal(
  tx: CommandTransaction,
  input: ScheduledSubscriptionRenewal & Readonly<{ consentTransactionId: string }>,
): Promise<RenewalReceipt | null> {
  const ctx = writeContext(tx, input.terms.subscriptionId, 'reserve');
  const [route, subscriptionId, buyerAccountId] = ctx.key;
  const start = Date.parse(input.startsAt);
  if (
    input.terms.buyerAccountId !== buyerAccountId ||
    !Number.isFinite(start) ||
    new Date(start).toISOString() !== input.startsAt
  )
    return null;
  const row = await lockState(tx, ctx.key);
  if (!row || row.consentTransactionId !== input.consentTransactionId) return null;

  const retained = (
    await tx.query<RetainedAttempt>(
      `SELECT ends_at::text AS "endsAt", provider_key AS "providerKey", transaction_id AS "transactionId",
              previous_payment_transaction_id AS "previousPaymentTransactionId"
         FROM commerce.work_subscription_renewal_attempt
        WHERE route=$1 AND subscription_id=$2 AND starts_at=$3`,
      [route, subscriptionId, input.startsAt],
    )
  ).rows[0];
  if (retained) {
    const recovered = recoverScheduledSubscriptionRenewal(input, {
      providerKey: retained.providerKey,
      attempt: {
        terms: row.terms,
        kind: 'renewal',
        period: { startsAt: input.startsAt, endsAt: new Date(retained.endsAt).toISOString() },
      },
    });
    if (!recovered) return null;
    return {
      ...recovered,
      transactionId: retained.transactionId,
      consentTransactionId: row.consentTransactionId,
      previousPaymentTransactionId: retained.previousPaymentTransactionId,
    };
  }
  if (row.cancelledTransactionId !== null || row.hasPending) return null;
  const state: SubscriptionState = {
    terms: row.terms,
    renewalConsent: row.terms.consentRevision,
    pending: null,
    latest: {
      startsAt: new Date(row.latestStartsAt).toISOString(),
      endsAt: new Date(row.latestEndsAt).toISOString(),
      kind: row.latestKind,
      movementId: row.latestMovementId,
      usable: row.latestUsable,
    },
  };
  const prepared = prepareScheduledSubscriptionRenewal(state, input, ctx.time);
  if (!prepared) return null;
  const { reservation } = prepared;
  await tx.query(
    `INSERT INTO commerce.work_subscription_renewal_attempt
       (route, subscription_id, starts_at, ends_at, provider_key, transaction_id, previous_payment_transaction_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      route,
      subscriptionId,
      reservation.attempt.period.startsAt,
      reservation.attempt.period.endsAt,
      reservation.providerKey,
      ctx.transactionId,
      row.latestPaymentTransactionId,
    ],
  );
  // Mutating the locked row also fences transactions whose serializable snapshot predates this reservation.
  await tx.query(
    `UPDATE commerce.work_subscription_renewal_state SET pending_starts_at=$4
      WHERE route=$1 AND subscription_id=$2 AND buyer_account_id=$3`,
    [...ctx.key, reservation.attempt.period.startsAt],
  );
  return {
    kind: 'reserved',
    ...reservation,
    transactionId: ctx.transactionId,
    consentTransactionId: row.consentTransactionId,
    previousPaymentTransactionId: row.latestPaymentTransactionId,
  };
}

/** Clear future permission under the same lock as reservation, while preserving admitted attempts. */
export async function cancelWorkSubscriptionRenewal(tx: CommandTransaction, subscriptionId: string) {
  const ctx = writeContext(tx, subscriptionId, 'cancel');
  const row = await lockState(tx, ctx.key);
  if (!row) return null;
  if (row.cancelledTransactionId && row.cancelledAt) {
    return {
      kind: 'already-cancelled' as const,
      transactionId: row.cancelledTransactionId,
      cancelledAt: new Date(row.cancelledAt).toISOString(),
    };
  }
  await tx.query(
    `UPDATE commerce.work_subscription_renewal_state
        SET cancelled_transaction_id=$4, cancelled_at=$5
      WHERE route=$1 AND subscription_id=$2 AND buyer_account_id=$3`,
    [...ctx.key, ctx.transactionId, ctx.time],
  );
  return { kind: 'cancelled' as const, transactionId: ctx.transactionId, cancelledAt: ctx.time };
}
