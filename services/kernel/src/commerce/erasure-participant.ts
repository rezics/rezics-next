import type { Pool } from 'pg';
import { acknowledgeErasure, resolveRetention, type RetentionException } from '../access/erasure.ts';
import { authoritativeTimeValue, noEffect, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { registerCommerceErasureService } from './erasure-worker.ts';
// Load the same permanent kind bindings even when Stripe is unconfigured.
import './erasure-history.ts';
import account from './erasure-account.sql';
import type { BuyerPaymentMethodsRail } from './buyer-payment-methods.ts';
import { eraseBuyerPaymentProfile } from './buyer-payment-profile-erasure.ts';
import obligation from './erasure-obligation.sql';
import proof from './erasure-proof.sql';
import paymentProfileCustody from './erasure-payment-profile-custody.sql';
import unsupportedProof from './erasure-unsupported-proof.sql';
import initialize from './erasure-progress.sql';
import read from './erasure-read.sql';
import pageEntitlements from './erasure-page.sql';
import pageAcquisitions from './erasure-acquisition-page.sql';
import purgeEntitlements from './erasure-purge.sql';
import purgeAcquisitions from './erasure-acquisition-purge.sql';
import deleteMoneyObservations from './erasure-money-observation-delete.sql';
import pageOrders from './erasure-order-page.sql';
import minimizeOrders from './erasure-order-minimize.sql';
import purgePrepaidSupport from './erasure-prepaid-author-support.sql';
import pageRetained from './erasure-retained-page.sql';
import purgeRetained from './erasure-retained-purge.sql';
import purgeSales from './erasure-creator-sales.sql';
import checkpoint from './erasure-checkpoint.sql';
import { readHistoryOwnerCoverage, verifyHistoryOwnerCoverage } from '../history/application/index.ts';
import { advanceCommerceRoles, verifyCommerceRoles } from './erasure-roles.ts';
import terminal from './erasure-role-acknowledge.sql';
import recorded from './erasure-role-recorded.sql';
import retentionState from './erasure-retention-state.sql';
import insertRetentionPolicy from './erasure-retention-policy-insert.sql';
import readRetentionPolicy from './erasure-retention-policy-read.sql';
import listRetentionPolicy from './erasure-retention-policy-list.sql';
import readRetentionOwner from './erasure-retention-owner.sql';

export const FINANCIAL_ERASURE_BLOCKER =
  'Financial field/purpose/jurisdiction/expiry schedule; receipt/outbox/write-basis and DBOS minimizers; ' +
  'delegation/operator historical locators; Stripe Session/PaymentIntent/Charge/Product/refund custody and backup expiry unresolved';

export const COMMERCE_CUSTODY_BLOCKER =
  'Commerce shared history and physical role coverage require current native evidence';

/** The only currently supported order-retention policy is a deterministic native-test fixture policy. */
export const NATIVE_TEST_ORDER_RETENTION_FIELDS = ['buyer_account_id', 'checkout_url', 'expires_at'] as const;
export const NATIVE_TEST_ORDER_RETENTION_PURPOSE =
  'Finite native test retention of the exact original Checkout capability.';
export const PAYMENT_PROFILE_ERASURE_BLOCKER =
  'Test payment profile provider custody awaits exact Customer erasure evidence';
export const ORDER_RETENTION_STORE = 'commerce.purchase_order_retained';
export const ORDER_RETENTION_BLOCKER =
  'Order retention policy is not configured uniformly for every buyer order before the account barrier';

const ZERO = '00000000-0000-0000-0000-000000000000';
type SqlTextList = (string | null)[] | null;
type Progress = {
  hadData: boolean;
  cursor: string;
  phase: string;
  blocker: string | null;
  retentionStore: string | null;
  retentionFields: SqlTextList;
  retentionPurpose: string | null;
  retentionExpiresAt: string | null;
};
class RetentionExpired extends Error {}
type Advance = 'none' | 'erased' | 'more' | 'pending' | 'retained' | 'resolve';
type PolicyRow = { fields: SqlTextList; purpose: string; expiresAt: string | null };
type OwnerRow = { buyerAccountId: string };
type AccountRow = { state: string };
type ObligationRow = { version: number; at: string };
type ProofRow = { hasData: boolean };
type UnsupportedRow = { unsupportedData: boolean };
type KeyRow = { id: string | null };
type OrderPageRow = {
  id: string;
  hasCheckoutUrl: boolean;
  minimized: boolean;
  hasPrepaidSupport: boolean;
  fields: SqlTextList;
  purpose: string | null;
  expiresAt: string | null;
};

// A cleanup checkpoint must never publish another copy of the deleted account.
function erasureEvent() {
  return { type: 'com.rezics.commerce.erasure-progressed.v1', data: {} };
}

function listed<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function row<T>(value: T | T[] | null | undefined): T | null {
  return listed(value)[0] ?? null;
}

function requiredId(value: string | null | undefined): string {
  if (value == null) throw new Error('Commerce erasure page key is missing');
  return value;
}

function fieldKey(value: SqlTextList): string {
  return (value ?? []).join('\0');
}

function textFields(value: SqlTextList): string[] | null {
  if (value == null) return null;
  for (const field of value) {
    if (field == null) throw new Error('Commerce retention field is missing');
  }
  return value as string[];
}

function instantMs(value: string | Date): number {
  return new Date(value).getTime();
}

function requiredInstant(value: string | null | undefined): string {
  if (value == null) throw new Error('Commerce retention expiry is missing');
  return value;
}

function routeForAccount(accountId: string): number {
  const route = routeOf(accountId);
  if (route === null) throw new Error('Invalid commerce erasure account');
  return route;
}

function checkpointInput(
  key: { route: number; account_id: string },
  progress: Progress,
  cursor: string,
  phase: string,
  blocker: string | null,
  retention?: Partial<Pick<Progress, 'retentionStore' | 'retentionFields' | 'retentionPurpose' | 'retentionExpiresAt'>>,
) {
  return {
    ...key,
    cursor,
    phase,
    blocker: blocker ?? '',
    retention_store: retention?.retentionStore ?? progress.retentionStore,
    retention_fields: textFields(retention?.retentionFields ?? progress.retentionFields),
    retention_purpose: retention?.retentionPurpose ?? progress.retentionPurpose,
    retention_expires_at: retention?.retentionExpiresAt ?? progress.retentionExpiresAt,
  };
}

async function changeProgress(pool: Pool, accountId: string, phase: string, blocker: string | null) {
  const route = routeForAccount(accountId);
  const key = { route, account_id: accountId };
  await runCommand(
    pool,
    {
      partition: partitionOf(route),
      maintenance: true,
    },
    async (tx) => {
      const current = row<AccountRow>(await account.run(tx, key));
      const barrier = row<ObligationRow>(await obligation.run(tx, key));
      if (current?.state !== 'deleted' || barrier?.version !== 1)
        throw new Error('Commerce erasure requires the committed native version 1 tombstone');
      const progress = row<Progress>(await read.run(tx, key));
      if (!progress) throw new Error('Commerce erasure progress unavailable');
      if (progress.phase === 'erased' || progress.phase === 'none') return noEffect(null);
      if (progress.phase === phase && progress.blocker === blocker) return noEffect(null);
      await checkpoint.run(tx, checkpointInput(key, progress, progress.cursor, phase, blocker));
      return {
        value: null,
        events: [erasureEvent()],
      };
    },
  );
}

/**
 * Trusted native fixture/composition seam. It attaches one explicit, finite policy to an already
 * created order; there is no HTTP input or production default for this test policy.
 */
export async function prepareCommerceOrderRetention(pool: Pool, input: { orderId: string; expiresAt: Date }) {
  const route = routeOf(input.orderId);
  if (route === null) throw new Error('Invalid native Commerce order locator');
  const ownerKey = { route, order_id: input.orderId };
  const fields = [...NATIVE_TEST_ORDER_RETENTION_FIELDS];
  const expiresAt = input.expiresAt.toISOString();
  return runCommand(
    pool,
    {
      partition: partitionOf(route),
      maintenance: true,
    },
    async (tx, { time }) => {
      if (instantMs(expiresAt) <= instantMs(authoritativeTimeValue(time)))
        throw new Error('Native Commerce retention expiry must be after configuration');
      const owner = row<OwnerRow>(await readRetentionOwner.run(tx, ownerKey));
      if (!owner) throw new Error('Order retention configuration requires a genuine active native order');
      const prior = row<PolicyRow>(await listRetentionPolicy.run(tx, { route, account_id: owner.buyerAccountId }));
      if (
        prior &&
        (prior.purpose !== NATIVE_TEST_ORDER_RETENTION_PURPOSE ||
          instantMs(requiredInstant(prior.expiresAt)) !== instantMs(expiresAt) ||
          fieldKey(prior.fields) !== fields.join('\0'))
      )
        throw new Error('A buyer account has one exact Commerce order-retention policy');
      const inserted = listed(
        await insertRetentionPolicy.run(tx, {
          route,
          order_id: input.orderId,
          fields,
          purpose: NATIVE_TEST_ORDER_RETENTION_PURPOSE,
          expires_at: expiresAt,
        }),
      );
      const retained = row<PolicyRow>(
        await readRetentionPolicy.run(tx, {
          route,
          order_id: input.orderId,
          account_id: owner.buyerAccountId,
        }),
      );
      if (
        !retained ||
        retained.purpose !== NATIVE_TEST_ORDER_RETENTION_PURPOSE ||
        instantMs(requiredInstant(retained.expiresAt)) !== instantMs(expiresAt) ||
        fieldKey(retained.fields) !== fields.join('\0')
      )
        throw new Error('Commerce order retention configuration did not commit exactly');
      const value = {
        orderId: input.orderId,
        store: ORDER_RETENTION_STORE,
        fields,
        purpose: retained.purpose,
        expiresAt,
      };
      return inserted.length
        ? {
            value,
            events: [erasureEvent()],
          }
        : noEffect(value);
    },
  );
}

function withoutPaymentProfileBlocker(blocker: string | null): string | null | undefined {
  if (blocker === PAYMENT_PROFILE_ERASURE_BLOCKER) return null;
  const suffix = `; ${PAYMENT_PROFILE_ERASURE_BLOCKER}`;
  return blocker?.endsWith(suffix) ? blocker.slice(0, -suffix.length) : undefined;
}

/** One bounded erasure page. Provider custody uses the tombstoned account's isolated test rail. */
export async function advanceCommerceErasure(
  pool: Pool,
  accountId: string,
  paymentProfiles?: BuyerPaymentMethodsRail,
): Promise<Advance> {
  const paymentErasure = paymentProfiles && (await eraseBuyerPaymentProfile(pool, accountId, paymentProfiles));
  const route = routeForAccount(accountId);
  const key = { route, account_id: accountId };
  const result = await runCommand<Advance>(
    pool,
    {
      partition: partitionOf(route),
      maintenance: true,
    },
    async (tx, { time }) => {
      const current = row<AccountRow>(await account.run(tx, key));
      const barrier = row<ObligationRow>(await obligation.run(tx, key));
      if (current?.state !== 'deleted' || barrier?.version !== 1)
        throw new Error('Commerce erasure requires the committed native version 1 tombstone');
      const found = row<ProofRow>(await proof.run(tx, key));
      if (!found) throw new Error('Commerce native ownership proof unavailable');
      const admitted = await initialize.run(tx, { ...key, had_data: found.hasData });
      const progress = row<Progress>(await read.run(tx, key));
      if (!progress) throw new Error('Commerce erasure progress unavailable');

      if (progress.phase === 'none' || progress.phase === 'erased') {
        if (!(await recorded.run(tx, { ...key, outcome: progress.phase })))
          throw new Error('Commerce terminal progress lost its Access acknowledgement');
        return noEffect(progress.phase);
      }
      const remainingBlocker = withoutPaymentProfileBlocker(progress.blocker);
      const providerCustodyCleared =
        remainingBlocker !== undefined && (await paymentProfileCustody.run(tx, key))?.hasProfile === false;
      const updatedBlocker = providerCustodyCleared ? (remainingBlocker ?? COMMERCE_CUSTODY_BLOCKER) : progress.blocker;
      const now = authoritativeTimeValue(time);
      const expired = (expiresAt: string | null) => expiresAt !== null && instantMs(expiresAt) <= instantMs(now);
      // A finite exception can expire while later order pages are still queued.
      // Drain committed copies first without changing the independent order cursor.
      if (progress.phase === 'orders' && expired(progress.retentionExpiresAt)) {
        const due = listed<KeyRow>(await pageRetained.run(tx, { ...key, after: ZERO, now }));
        if (due.length) {
          const removed = listed(
            await purgeRetained.run(tx, {
              ...key,
              ids: due.map((item) => requiredId(item.id)),
              now,
            }),
          );
          if (removed.length !== due.length) throw new Error('Commerce expired-order purge was incomplete');
          return { value: 'more' as const, events: [erasureEvent()] };
        }
      }
      // A retry can find a projection committed before the terminal barrier.
      const removedSales = listed<KeyRow>(await purgeSales.run(tx, key));
      if (removedSales.length) return { value: 'more' as const, events: [erasureEvent()] };

      if (progress.phase === 'pending') {
        // A late local copy may have committed while a foreign or provider
        // obligation was outstanding. Re-enter the bounded local sweep.
        if (
          found.hasData &&
          updatedBlocker?.startsWith(COMMERCE_CUSTODY_BLOCKER) &&
          withoutPaymentProfileBlocker(updatedBlocker) === undefined &&
          !progress.retentionStore
        ) {
          await checkpoint.run(tx, checkpointInput(key, progress, ZERO, 'entitlements', null));
          return { value: 'more' as const, events: [erasureEvent()] };
        }
        if (!providerCustodyCleared && !admitted?.changed) return noEffect('pending' as const);
        await checkpoint.run(tx, checkpointInput(key, progress, progress.cursor, 'pending', updatedBlocker));
        return { value: 'pending' as const, events: [erasureEvent()] };
      }
      if (progress.phase === 'retained') {
        if (expired(progress.retentionExpiresAt)) {
          const retained = listed<KeyRow>(
            await pageRetained.run(tx, {
              ...key,
              after: progress.cursor,
              now,
            }),
          );
          if (retained.length) {
            const removed = listed<KeyRow>(
              await purgeRetained.run(tx, {
                ...key,
                ids: retained.map((item) => requiredId(item.id)),
                now,
              }),
            );
            if (removed.length !== retained.length) throw new Error('Commerce retained-order purge was incomplete');
          }
          // A crash can leave a real retention page without its separate Access acknowledgement.
          // Purge it on time either way, and resolve only an exception actually recorded by Access.
          const disposition = await retentionState.run(tx, key);
          if (!disposition) throw new Error('Commerce retention disposition unavailable');
          if (retained.length < 100 && disposition.present)
            throw new Error('Commerce retained-order purge still has a physical obligation');
          const nextPhase = retained.length === 100 ? 'retained' : disposition.acknowledged ? 'resolve' : 'pending';
          await checkpoint.run(
            tx,
            checkpointInput(
              key,
              progress,
              retained.at(-1)?.id ?? progress.cursor,
              nextPhase,
              nextPhase === 'pending' && updatedBlocker === COMMERCE_CUSTODY_BLOCKER
                ? FINANCIAL_ERASURE_BLOCKER
                : updatedBlocker,
            ),
          );
          return {
            value: nextPhase === 'retained' ? ('more' as const) : nextPhase,
            events: [erasureEvent()],
          };
        }
        if (!providerCustodyCleared) return noEffect('retained' as const);
        await checkpoint.run(tx, checkpointInput(key, progress, progress.cursor, 'retained', updatedBlocker));
        return { value: 'retained' as const, events: [erasureEvent()] };
      }
      if (progress.phase === 'resolve') return noEffect('resolve' as const);

      if (progress.phase === 'entitlements') {
        const keys = listed<KeyRow>(await pageEntitlements.run(tx, { ...key, after: progress.cursor }));
        if (keys.length) {
          const removed = listed<KeyRow>(
            await purgeEntitlements.run(tx, { ...key, ids: keys.map((item) => requiredId(item.id)) }),
          );
          if (removed.length !== keys.length) throw new Error('Commerce entitlement purge was incomplete');
        }
        const full = keys.length === 100;
        await checkpoint.run(
          tx,
          checkpointInput(
            key,
            progress,
            full ? requiredId(keys.at(-1)!.id) : ZERO,
            full ? 'entitlements' : 'acquisitions',
            '',
          ),
        );
        return {
          value: 'more' as const,
          events: [erasureEvent()],
        };
      }

      if (progress.phase === 'acquisitions') {
        const keys = listed<KeyRow>(await pageAcquisitions.run(tx, { ...key, after: progress.cursor }));
        if (keys.length) {
          const removed = listed<KeyRow>(
            await purgeAcquisitions.run(tx, { ...key, ids: keys.map((item) => requiredId(item.id)) }),
          );
          if (removed.length !== keys.length) throw new Error('Commerce acquisition-slot purge was incomplete');
        }
        const full = keys.length === 100;
        await checkpoint.run(
          tx,
          checkpointInput(
            key,
            progress,
            full ? requiredId(keys.at(-1)!.id) : ZERO,
            full ? 'acquisitions' : 'money-observations',
            '',
          ),
        );
        return {
          value: 'more' as const,
          events: [erasureEvent()],
        };
      }

      if (progress.phase === 'money-observations') {
        const removed = listed(await deleteMoneyObservations.run(tx, { route, buyer: accountId }));
        const full = removed.length === 100;
        await checkpoint.run(tx, checkpointInput(key, progress, ZERO, full ? 'money-observations' : 'orders', ''));
        return {
          value: 'more' as const,
          events: [erasureEvent()],
        };
      }

      if (progress.phase === 'orders') {
        const unsupported = row<UnsupportedRow>(await unsupportedProof.run(tx, key));
        if (!unsupported) throw new Error('Commerce retained ownership proof unavailable');
        let blocker = unsupported.unsupportedData ? FINANCIAL_ERASURE_BLOCKER : progress.blocker;
        const paymentProfile = await paymentProfileCustody.run(tx, key);
        if (!paymentProfile) throw new Error('Commerce payment profile proof unavailable');
        const withPaymentProfileCustody = (financialBlocker: string | null) =>
          paymentProfile.hasProfile
            ? [financialBlocker, PAYMENT_PROFILE_ERASURE_BLOCKER].filter(Boolean).join('; ')
            : financialBlocker;
        const orders = listed<OrderPageRow>(await pageOrders.run(tx, { ...key, after: progress.cursor }));
        const supportOrderIds = orders.filter(({ hasPrepaidSupport }) => hasPrepaidSupport).map(({ id }) => id);
        if (supportOrderIds.length) {
          const removed = listed<KeyRow>(await purgePrepaidSupport.run(tx, { ...key, ids: supportOrderIds }));
          if (removed.length !== supportOrderIds.length)
            throw new Error('Commerce prepaid support purge was incomplete');
        }

        let retainedPolicy = {
          retentionStore: progress.retentionStore,
          retentionFields: progress.retentionFields,
          retentionPurpose: progress.retentionPurpose,
          retentionExpiresAt: progress.retentionExpiresAt,
        };
        const retainedOrderIds: string[] = [];
        for (const order of orders) {
          if (order.minimized) {
            if (!progress.retentionStore) blocker = FINANCIAL_ERASURE_BLOCKER;
            continue;
          }
          if (
            !order.hasCheckoutUrl ||
            order.fields === null ||
            order.purpose === null ||
            order.expiresAt === null ||
            fieldKey(order.fields) !== NATIVE_TEST_ORDER_RETENTION_FIELDS.join('\0') ||
            order.purpose !== NATIVE_TEST_ORDER_RETENTION_PURPOSE
          ) {
            blocker = ORDER_RETENTION_BLOCKER;
            continue;
          }
          const priorExpiry = retainedPolicy.retentionExpiresAt;
          if (
            (priorExpiry !== null && instantMs(priorExpiry) !== instantMs(order.expiresAt)) ||
            (retainedPolicy.retentionPurpose !== null && retainedPolicy.retentionPurpose !== order.purpose) ||
            (retainedPolicy.retentionFields !== null &&
              fieldKey(retainedPolicy.retentionFields) !== fieldKey(order.fields))
          ) {
            blocker = ORDER_RETENTION_BLOCKER;
            continue;
          }
          retainedPolicy = {
            retentionStore: ORDER_RETENTION_STORE,
            retentionFields: [...NATIVE_TEST_ORDER_RETENTION_FIELDS],
            retentionPurpose: order.purpose,
            retentionExpiresAt: order.expiresAt,
          };
          retainedOrderIds.push(order.id);
        }
        if (retainedOrderIds.length) {
          const minimized = listed<KeyRow>(
            await minimizeOrders.run(tx, {
              ...key,
              ids: retainedOrderIds,
              at: barrier.at,
            }),
          );
          if (minimized.length !== retainedOrderIds.length)
            throw new Error('Commerce exact-order retention minimization was incomplete');
          if (expired(retainedPolicy.retentionExpiresAt)) {
            // guard_order requires the original restricted copy to exist during
            // minimization. No expired capability may survive this transaction.
            const removed = listed(await purgeRetained.run(tx, { ...key, ids: retainedOrderIds, now }));
            if (removed.length !== retainedOrderIds.length)
              throw new Error('Commerce expired-order minimization was incomplete');
          }
        }
        const full = orders.length === 100;
        const expiredPolicy = expired(retainedPolicy.retentionExpiresAt);
        if (expiredPolicy && !full) {
          const state = await retentionState.run(tx, key);
          if (!state || state.present || state.acknowledged)
            throw new Error('Commerce expired-order disposition changed while minimizing');
          blocker ??= FINANCIAL_ERASURE_BLOCKER;
        }
        const finalBlocker = full ? blocker : (withPaymentProfileCustody(blocker) ?? COMMERCE_CUSTODY_BLOCKER);
        const nextPhase = full
          ? 'orders'
          : retainedPolicy.retentionStore === null || expiredPolicy
            ? 'pending'
            : 'retained';
        await checkpoint.run(
          tx,
          checkpointInput(key, progress, full ? orders.at(-1)!.id : ZERO, nextPhase, finalBlocker, retainedPolicy),
        );
        return {
          value: full ? ('more' as const) : nextPhase === 'retained' ? ('retained' as const) : ('pending' as const),
          events: [erasureEvent()],
        };
      }

      throw new Error(`Unknown Commerce erasure phase: ${progress.phase}`);
    },
  );

  if (paymentErasure === 'more' && (result.value === 'pending' || result.value === 'retained')) return 'more';
  if (result.value === 'retained') {
    const current = row<Progress>(await withConnection(pool, (client) => read.run(client, key)));
    if (!current) throw new Error('Commerce erasure progress unavailable');
    if (current.phase !== 'retained' || current.blocker !== COMMERCE_CUSTODY_BLOCKER) return 'retained';
    if (
      current.retentionStore !== ORDER_RETENTION_STORE ||
      fieldKey(current.retentionFields) !== NATIVE_TEST_ORDER_RETENTION_FIELDS.join('\0') ||
      current.retentionPurpose !== NATIVE_TEST_ORDER_RETENTION_PURPOSE ||
      !current.retentionExpiresAt
    )
      throw new Error('Commerce retained-order metadata is incomplete');
    const exception: RetentionException = {
      store: ORDER_RETENTION_STORE,
      fields: [...NATIVE_TEST_ORDER_RETENTION_FIELDS],
      purpose: NATIVE_TEST_ORDER_RETENTION_PURPOSE,
      expiresAt: new Date(current.retentionExpiresAt),
    };
    try {
      await acknowledgeErasure(
        {
          pool,
          async verify(tx) {
            const locked = row<Progress>(await read.run(tx, key));
            const state = await retentionState.run(tx, key);
            if (state?.expired) throw new RetentionExpired();
            if (
              locked?.phase !== 'retained' ||
              locked.blocker !== COMMERCE_CUSTODY_BLOCKER ||
              locked.retentionStore !== exception.store ||
              locked.retentionPurpose !== exception.purpose ||
              locked.retentionExpiresAt !== current.retentionExpiresAt ||
              fieldKey(locked.retentionFields) !== exception.fields.join('\0') ||
              (await paymentProfileCustody.run(tx, key))?.hasProfile !== false ||
              state?.present !== true
            )
              throw new Error('Commerce retained-order custody changed before acknowledgement');
          },
        },
        { accountId, participant: 'commerce', outcome: 'erased', retained: [exception] },
      );
    } catch (error) {
      if (error instanceof RetentionExpired) return 'more';
      throw error;
    }
    return 'retained';
  }

  if (result.value !== 'pending') return result.value;
  if (paymentErasure === 'provider_unavailable')
    throw new Error('Payment profile provider erasure temporarily unavailable');

  // Foreign financial custody and disposable private terms can coexist. Finish
  // the independent role sweep even when the account has its own payment hold.
  const roles = await advanceCommerceRoles(pool, key);
  if (roles === 'more') return 'more';
  const progress = row<Progress>(await withConnection(pool, (client) => read.run(client, key)));
  if (!progress) throw new Error('Commerce erasure progress unavailable');
  if (progress.phase !== 'pending') return 'more';
  if (
    !progress.blocker?.startsWith(COMMERCE_CUSTODY_BLOCKER) ||
    withoutPaymentProfileBlocker(progress.blocker) !== undefined
  )
    return 'pending';
  if (roles === 'restricted') {
    await changeProgress(pool, accountId, 'pending', FINANCIAL_ERASURE_BLOCKER);
    return 'pending';
  }
  const original = row<ObligationRow>(await withConnection(pool, (client) => obligation.run(client, key)));
  if (!original || original.version !== 1)
    throw new Error('Commerce erasure requires the committed native version 1 tombstone');
  const barrier = { accountId, accountRoute: route, version: original.version, at: original.at };
  const coverage = await readHistoryOwnerCoverage({ pool }, barrier, 'commerce', { deadline: Date.now() + 5_000 });
  if (coverage.state === 'pending' || roles !== 'complete') {
    const blocker =
      COMMERCE_CUSTODY_BLOCKER +
      (coverage.state === 'pending' ? `; commerce-history: ${coverage.gaps.join(',')}` : '') +
      (roles !== 'complete' ? '; physical role sweep awaiting sealed homes' : '');
    if (progress.blocker !== blocker) await changeProgress(pool, accountId, 'pending', blocker);
    return 'pending';
  }
  const applicable = progress.hadData || coverage.applicable;
  const outcome = applicable ? 'erased' : 'none';
  await acknowledgeErasure(
    {
      pool,
      async verify(tx) {
        const current = row<AccountRow>(await account.run(tx, key));
        const original = row<ObligationRow>(await obligation.run(tx, key));
        const locked = row<Progress>(await read.run(tx, key));
        if (locked?.phase === outcome && (await recorded.run(tx, { ...key, outcome }))) return;
        if (
          current?.state !== 'deleted' ||
          original?.version !== barrier.version ||
          original.at !== barrier.at ||
          locked?.phase !== 'pending' ||
          locked.hadData !== progress.hadData ||
          locked.blocker !== progress.blocker ||
          locked.retentionStore !== null ||
          !(await verifyHistoryOwnerCoverage(tx, barrier, 'commerce', coverage.coverage)) ||
          !(await verifyCommerceRoles(tx, key)) ||
          row<ProofRow>(await proof.run(tx, key))?.hasData !== false
        )
          throw new Error('Commerce custody changed before acknowledgement');
        const written = await terminal.run(tx, { ...key, outcome, applicable });
        if (!written?.applied) throw new Error('Commerce acknowledgement already has a different owner state');
      },
    },
    { accountId, participant: 'commerce', outcome },
  );
  return outcome;
}

export function registerCommerceErasure(context: WorkContext, paymentProfiles?: BuyerPaymentMethodsRail) {
  const blockers = { financial: FINANCIAL_ERASURE_BLOCKER, policy: ORDER_RETENTION_BLOCKER };
  registerCommerceErasureService(context, blockers, async (accountId) => {
    const state = await advanceCommerceErasure(context.pool, accountId, paymentProfiles);
    if (state === 'resolve') {
      await resolveRetention(
        { pool: context.pool },
        { accountId, participant: 'commerce', store: ORDER_RETENTION_STORE },
      );
      await changeProgress(context.pool, accountId, 'pending', FINANCIAL_ERASURE_BLOCKER);
    }
    // A finite buyer exception cannot postpone erasing the same person's
    // private beneficiary terms on another buyer's home until its expiry.
    const key = { route: routeForAccount(accountId), account_id: accountId };
    const roles = state === 'retained' ? await advanceCommerceRoles(context.pool, key) : undefined;
    const retryEvidence =
      roles === 'pending' ||
      (state === 'retained' &&
        paymentProfiles !== undefined &&
        (await paymentProfileCustody.run(context.pool, key))?.hasProfile === true);
    return { more: state === 'more' || roles === 'more', retryEvidence };
  });
}
