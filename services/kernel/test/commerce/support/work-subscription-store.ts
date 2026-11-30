import {
  authoritativeTimeValue,
  currentCommand,
  currentCommandReceipt,
  hasLiveCommandTransaction,
  type CommandTransaction,
} from '../../../src/command/command.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import {
  prepareInitialSubscription,
  type SubscriptionIntent,
  type SubscriptionPeriod,
} from '../../../src/commerce/work-subscription.ts';

export const testWorkSubscriptionNamespace = 'rezics-work-subscription-test';
export const testWorkSubscriptionCommands = {
  reserve: 'commerce.test.work-subscription.reserve',
  cancel: 'commerce.test.work-subscription.cancel',
} as const;

/** Only the original, authorized buyer-home test command may write this fixture-only store.
 * Its authorization must fence the current buyer before receipt lookup.
 */
function admission(
  tx: CommandTransaction,
  subscriptionId: string,
  operation: keyof typeof testWorkSubscriptionCommands,
) {
  if (process.env.NODE_ENV !== 'test' || !hasLiveCommandTransaction(tx))
    throw new TypeError('A live test subscription command is required');
  const command = currentCommand(tx);
  const receipt = currentCommandReceipt(tx);
  const action = testWorkSubscriptionCommands[operation];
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
    throw new TypeError('Invalid test subscription command binding');
  return { route, buyerAccountId, command };
}

/** Captures a pending initial attempt only. The transaction and original receipt commit together. */
export async function reserveInitialTestWorkSubscription(
  tx: CommandTransaction,
  terms: SubscriptionIntent,
  period: SubscriptionPeriod,
  consent: Readonly<{ revision: string; allowRenewal: boolean }>,
) {
  const { route, buyerAccountId, command } = admission(tx, terms.subscriptionId, 'reserve');
  if (
    terms.buyerAccountId !== buyerAccountId ||
    routeOf(terms.creatorAccountId) === null ||
    terms.providerNamespace !== testWorkSubscriptionNamespace ||
    terms.livemode !== false
  )
    throw new TypeError('Invalid test subscription terms');
  const prepared = prepareInitialSubscription(
    terms,
    period,
    consent,
    new Date(authoritativeTimeValue(command.time)).toISOString(),
  );
  if (!prepared) throw new TypeError('Invalid initial test period or consent');
  const { attempt, state } = prepared;
  // Persist exact financial/consent terms only. The byte cap is enforced again by PostgreSQL.
  const exact = {
    subscriptionId: attempt.terms.subscriptionId,
    buyerAccountId,
    creatorAccountId: attempt.terms.creatorAccountId,
    scope: { workId: attempt.terms.scope.workId, programmeId: attempt.terms.scope.programmeId },
    offerRevision: attempt.terms.offerRevision,
    consentRevision: attempt.terms.consentRevision,
    providerNamespace: testWorkSubscriptionNamespace,
    livemode: false,
    currency: attempt.terms.currency,
    unitVersion: attempt.terms.unitVersion,
    amountMinor: attempt.terms.amountMinor,
    cadence: attempt.terms.cadence,
  };
  const serialized = JSON.stringify(exact);
  if (Buffer.byteLength(serialized) > 1536) throw new TypeError('Test subscription terms exceed the native limit');
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO public.work_subscription_test_attempt
       (route, subscription_id, buyer_account_id, starts_at, ends_at, terms, initially_renewing, transaction_id)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
     ON CONFLICT (route, subscription_id) DO NOTHING
     RETURNING subscription_id AS id`,
    [
      route,
      exact.subscriptionId,
      buyerAccountId,
      attempt.period.startsAt,
      attempt.period.endsAt,
      serialized,
      state.renewalConsent !== null,
      command.transactionId,
    ],
  );
  return rows[0]?.id === exact.subscriptionId;
}

/** Leaves the captured attempt untouched. It only removes permission for future renewals. */
export async function cancelTestWorkSubscriptionRenewal(tx: CommandTransaction, subscriptionId: string) {
  const { route, buyerAccountId } = admission(tx, subscriptionId, 'cancel');
  const { rows } = await tx.query<{ id: string }>(
    `UPDATE public.work_subscription_test_attempt
     SET renewal_cancelled = true
     WHERE route = $1 AND subscription_id = $2 AND buyer_account_id = $3
       AND initially_renewing AND NOT renewal_cancelled
     RETURNING subscription_id AS id`,
    [route, subscriptionId, buyerAccountId],
  );
  return rows[0]?.id === subscriptionId;
}
