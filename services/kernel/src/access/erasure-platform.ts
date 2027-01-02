import type { PoolClient } from 'pg';
import { nativeErasureTable } from './erasure-native-stores.ts';

// The immutable phase numbers are shared with Main, including transferred
// jobs. Platform has its own agent_identity_recovery and application_data.
// Neither belongs to this list.
const mainOnly = [
  'agent_identity_reversal_settlement',
  'footprint_entry',
  'footprint_provider_total',
  'launcher_report',
  'launcher_studio_member',
  'launcher_submission',
  'launcher_publisher',
  'opening_intent',
  'opening_retained_intent',
  'opening_seat',
  'opening_activation',
  'opening_venue',
  'opening_standing',
  'opening_notice',
  'trash_item',
  'trash_recovery',
];
const live = ['live_copy_inventory', 'live_copy_business_inventory'];

export function platformExcludedGroup(store: string) {
  return mainOnly.includes(store) || live.includes(store);
}

/** A missing relation alone is never a store certificate. Recheck the exact
 * standalone installation, absent producer relations, the independent write
 * fences, and the transferred inventory before acknowledging local Access. */
export async function platformNativeInventory(
  tx: Pick<PoolClient, 'query'>,
  route: number,
  accountId: string,
): Promise<boolean> {
  const result = await tx.query(
    `SELECT 1 FROM platform_control.installation i
       WHERE i.singleton
         AND NOT EXISTS (SELECT FROM unnest($1::text[]) t(name) WHERE to_regclass(t.name) IS NOT NULL)
         AND NOT EXISTS (SELECT FROM access.erasure_progress
           WHERE route=$2 AND account_id=$3 AND store=ANY($4::text[]) AND (state<>'discovered' OR result IS NOT NULL))
         AND (SELECT count(*) FROM pg_trigger
           WHERE tgrelid IN ('access.live_copy_business_inventory'::regclass,'access.live_copy_inventory'::regclass,
              'access.live_copy_gate'::regclass,'access.live_copy_hold'::regclass,
              'access.live_copy_role_gate'::regclass,'access.live_copy_transition'::regclass)
             AND tgenabled='A' AND tgname='platform_live_copy_fence'
             AND tgfoid=to_regprocedure('platform_control.reject_main_live_copy()'))=6
         AND NOT EXISTS (SELECT FROM access.live_copy_business_inventory)
         AND NOT EXISTS (SELECT FROM access.live_copy_inventory)
         AND NOT EXISTS (SELECT FROM access.live_copy_gate)
         AND NOT EXISTS (SELECT FROM access.live_copy_hold)
         AND NOT EXISTS (SELECT FROM access.live_copy_role_gate)
         AND NOT EXISTS (SELECT FROM access.live_copy_transition)
       FOR SHARE OF i`,
    [
      [...mainOnly.map(nativeErasureTable), 'library.collection', 'commerce.creator_sale_receipt'],
      route,
      accountId,
      [...mainOnly, ...live],
    ],
  );
  return result.rowCount === 1;
}
