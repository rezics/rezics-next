import type { Pool } from 'pg';
import { noEffect, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { paymentProfileScope, type BuyerPaymentMethodsRail } from './buyer-payment-methods.ts';
import initialize from './erasure-progress.sql';
import removeMethods from './erasure-payment-methods.sql';
import removeProfile from './erasure-payment-profile-delete.sql';
import readProfile from './erasure-payment-profile-read.sql';
import recordProviderErased from './erasure-payment-profile-record.sql';
import removeSetups from './erasure-payment-setups.sql';

async function deleteProviderCustomer(
  rail: BuyerPaymentMethodsRail,
  scope: ReturnType<typeof paymentProfileScope>,
  knownCustomerId: string | null,
): Promise<'deleted' | 'pending' | 'provider_unavailable'> {
  try {
    const customerId = knownCustomerId ?? (await rail.provider.findPaymentProfileCustomer(scope))?.customerId;
    // An armed operation may have reached Stripe. Search absence and a request still in flight
    // are indistinguishable, so erasure needs positive evidence for the exact Customer.
    if (!customerId) return 'pending';
    await rail.provider.deletePaymentProfileCustomer({ ...scope, customerId });
    return 'deleted';
  } catch {
    return 'provider_unavailable';
  }
}

/** One bounded page under the committed Account erasure barrier. */
export async function eraseBuyerPaymentProfile(
  pool: Pool,
  accountId: string,
  rail: BuyerPaymentMethodsRail,
): Promise<'more' | 'done' | 'pending' | 'provider_unavailable'> {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid payment profile erasure account');
  const key = { route, buyer_account_id: accountId, provider_namespace: rail.providerNamespace };
  const profile = await withConnection(pool, (client) => readProfile.run(client, key));
  if (!profile) return 'done';

  if (!profile.providerErased && profile.firstAttemptAt !== null) {
    const scope = paymentProfileScope(key, profile);
    const deleted = await deleteProviderCustomer(rail, scope, profile.customerId);
    if (deleted !== 'deleted') return deleted;
  }

  const result = await runCommand<'more' | 'done' | 'pending'>(
    pool,
    {
      partition: partitionOf(route),
      maintenance: true,
    },
    async (tx) => {
      const current = await readProfile.run(tx, key);
      if (!current) return noEffect('done');
      if (
        current.profileRevision !== profile.profileRevision ||
        current.firstAttemptAt !== profile.firstAttemptAt ||
        (!current.providerErased && current.customerId !== profile.customerId)
      )
        return noEffect('pending');
      // Record applicability before removing the last row, including a one-page profile.
      await initialize.run(tx, { route, account_id: accountId, had_data: true });
      if (!current.providerErased)
        await recordProviderErased.run(tx, { ...key, profile_revision: current.profileRevision });

      const changed = (value: 'more' | 'done') => ({
        value,
        events: [{ type: 'com.rezics.commerce.erasure-progressed.v1', data: {} }],
      });
      if ((await removeMethods.run(tx, key)).length === 100) return changed('more');
      if ((await removeSetups.run(tx, key)).length === 100) return changed('more');
      await removeProfile.run(tx, { ...key, profile_revision: current.profileRevision });
      return changed('done');
    },
  );
  return result.value;
}
