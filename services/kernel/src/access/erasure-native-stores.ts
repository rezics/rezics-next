import type { PoolClient } from 'pg';
import { partitionOf } from '../route/route.ts';
import type { ErasureDiscoveryPage } from './erasure-progress.ts';

/** Append only: these positions are durable scheduling identities. */
export const TERMINAL_NATIVE_ERASURE_GROUPS = [
  ['lifecycle_registration_expiry', 'account_id'],
  ['membership_inverse', 'account_id'],
  ['membership_inverse', 'group_id'],
  ['operator_relation_slot', 'subject_account_id'],
  ['operator_relation_slot', 'operator_account_id'],
  ['lifecycle_coordination', 'account_id'],
  ['lifecycle_coordination', 'related_account_id'],
  ['lifecycle_membership_slot', 'organization_id'],
  ['lifecycle_membership_slot', 'member_account_id'],
  ['membership_inverse_terminal', 'account_id'],
  ['membership_inverse_terminal', 'group_id'],
  ['workflow_approval', 'actor_id'],
  ['workflow_approval', 'erasure_subject_id'],
  ['workflow_approval', 'erasure_operator_id'],
  ['workflow_approval', 'erasure_member_id'],
  ['workflow_approval', 'erasure_previous_operator_id'],
  ['workflow_approval', 'erasure_previous_subject_id'],
  ['workflow_approval', 'erasure_principal_id'],
  ['operator_opening_receipt', 'operator_account_id'],
  ['operator_opening_receipt', 'subject_account_id'],
  ['operator_opening_receipt', 'acting_human_id'],
  ['operator_opening_receipt', 'erasure_principal_id'],
  ['credential_floor_receipt', 'account_id'],
  ['erasure_continuation_role', 'account_id'],
  ['lifecycle_fence_receipt', 'account_id'],
  ['lifecycle_fence_receipt', 'prior_operator_account_id'],
  ['lifecycle_fence_receipt', 'operator_account_id'],
  ['account', 'operator_account_id'],
  ['account', 'controller_id'],
  // The identity skeleton is always last, including retries of blocked phases.
  ['account', 'account_id'],
] as const;

/** These append to the original phase numbers. Never reorder persisted phases. */
export const ADDITIONAL_NATIVE_ERASURE_GROUPS = [
  ['principal_assignment', 'principal_id'],
  ['principal_assignment', 'creator_principal_id'],
  ['principal_assignment', 'assigned_actor_id'],
  ['governance_reach', 'resource_id'],
  ['governance_reach', 'actor_account_id'],
  ['resource_initialization', 'resource_id'],
  ['resource_initialization', 'creator_id'],
  ['governance_bootstrap', 'account_id'],
  ['rating_counter_controller', 'account_id'],
  ['rating_counter_controller', 'controller_id'],
  ['organization_member', 'organization_id'],
  ['organization_member', 'member_account_id'],
  ['organization_close', 'organization_id'],
  ['agent_verification_request', 'account_id'],
  ['agent_verification_request', 'requested_by'],
  ['agent_verification_request', 'decided_by'],
  ['write_rate_chunk', 'account_id'],
  ['write_rate_counter', 'account_id'],
  ['committed_continuation', 'account_id'],
  ['committed_continuation', 'prior_operator_account_id'],
  ['agent_page', 'account_id'],
  ...TERMINAL_NATIVE_ERASURE_GROUPS,
  // New source stores append after the original scheduling identities. The
  // terminal account page waits for this forward pass and all blocked pages.
  ['account_discovery_intent', 'account_id'],
  ['account_discovery_claim_intent', 'account_id'],
  ['account_discovery_claim_cursor', 'account_id'],
  ['agent_identity_intent', 'account_id'],
  ['agent_identity_intent', 'requested_by'],
  ['agent_identity_intent', 'decided_by'],
  ['agent_identity_recovery', 'account_id'],
  ['agent_identity_recovery', 'requested_by'],
  ['agent_identity_recovery', 'decided_by'],
  ['realm_erasure_succession', 'account_id'],
  ['realm_erasure_succession', 'best_account_id'],
  ['realm_erasure_succession', 'cursor_subject_id'],
  ['agent_identity_technical_source', 'account_id'],
  ['agent_identity_technical_role', 'account_id'],
  ['agent_identity_technical_role', 'role_account_id'],
  ['agent_identity_reversal_settlement', 'account_id'],
  ['live_copy_inventory', 'account_id'],
  ['live_copy_business_inventory', 'account_id'],
  ['footprint_entry', 'account_id'],
  ['footprint_provider_total', 'account_id'],
  ['private_file_chunk', 'account_id'],
  ['private_file', 'account_id'],
  ['private_file_identity', 'account_id'],
  ['launcher_report', 'reporter'],
  ['launcher_submission', 'account_id'],
  ['launcher_publisher', 'account_id'],
  ['opening_intent', 'account_id'],
  ['opening_intent', 'host_id'],
  ['opening_seat', 'account_id'],
  ['opening_seat', 'host_id'],
  ['opening_activation', 'host_id'],
  ['opening_venue', 'owner_id'],
  ['opening_standing', 'account_id'],
  ['opening_notice', 'account_id'],
  ['opening_notice', 'host_id'],
  ['agent_claim', 'account_id'],
  ['external_identity', 'account_id'],
  ['application_record', 'account_id'],
  ['opening_retained_intent', 'account_id'],
  ['opening_retained_intent', 'host_id'],
  ['trash_item', 'owner_id'],
  ['trash_recovery', 'owner_id'],
  ['trash_recovery', 'actor_id'],
] as const;

export function nativeErasureTable(store: string): string {
  if (store === 'trash_item') return 'core.trash_item';
  if (store === 'trash_recovery') return 'core.trash_recovery';
  if (store === 'application_record') return 'application_data.record';
  if (store === 'footprint_entry') return 'footprint.entry';
  if (store === 'footprint_provider_total') return 'footprint.provider_total';
  if (store === 'launcher_report') return 'launcher.report';
  if (store === 'launcher_submission') return 'launcher.submission';
  if (store === 'launcher_publisher') return 'launcher.publisher';
  if (store === 'opening_intent') return 'openings.intent';
  if (store === 'opening_retained_intent') return 'openings.retained_intent';
  if (store === 'opening_seat') return 'openings.seat';
  if (store === 'opening_activation') return 'openings.activation';
  if (store === 'opening_venue') return 'openings.venue';
  if (store === 'opening_standing') return 'openings.standing';
  if (store === 'opening_notice') return 'openings.notice';
  return 'access.' + store;
}

export type NativeStoreBlocker =
  | 'membership-terminal-consumer'
  | 'organization-close-consumer'
  | 'verification-decision-consumer'
  | 'verification-reversal-consumer'
  | 'controller-transition-consumer'
  | 'rating-controller-projection-custody'
  | 'native-terminal-consumer'
  | 'approval-consumer-proof-unavailable'
  | 'opening-consumer-proof-unavailable'
  | 'credential-consumer-proof-unavailable'
  | 'continuation-child-consumer'
  | 'continuation-barrier-consumer'
  | 'auth-fence-release-witness-unavailable'
  | 'operator-page-consumer'
  | 'account-discovery-consumer'
  | 'verification-source-custody'
  | 'realm-succession-source-custody'
  | 'terminal-inventory';

/** Validate even a durable replay before its raw keys reach a proof consumer. */
export function nativeErasurePageValid(page: ErasureDiscoveryPage, keyLength: number, expectedPage: number): boolean {
  return (
    page.page === expectedPage &&
    Number.isSafeInteger(page.page) &&
    page.page >= 0 &&
    Number.isInteger(page.partition) &&
    page.partition >= 0 &&
    page.partition < 4096 &&
    typeof page.done === 'boolean' &&
    Array.isArray(page.keys) &&
    page.keys.length <= 100 &&
    Buffer.byteLength(JSON.stringify(page)) <= 65536 &&
    page.keys.every(
      (key) =>
        Array.isArray(key) &&
        key.length === keyLength &&
        key.every((part) => typeof part === 'string') &&
        /^(0|[1-9][0-9]{0,4})$/.test(key[0]!) &&
        Number(key[0]) <= 65535 &&
        partitionOf(Number(key[0])) === page.partition &&
        Buffer.byteLength(JSON.stringify(key)) <= 1024,
    )
  );
}

/** A fixed, typed decision: pending and approving requests still have a real
 * decision consumer. TTL and a deleted reviewer do not make it terminal. */
export function verificationErasureReady(state: string): boolean {
  return ['approved', 'rejected', 'withdrawn', 'failed'].includes(state);
}

/** Only point probes in the selected store's partition. This is not discovery;
 * the keys have already come from discoverErasurePage's committed raw page.
 * A blocked page is retained whole, so none of its rows can be mistaken for a
 * committed purge. Other independent phases can proceed in the meantime.
 */
export async function nativeStoreBlocker(
  tx: PoolClient,
  store: string,
  key: readonly string[],
  accountId: string,
  role?: string,
): Promise<NativeStoreBlocker | null> {
  if (store === 'account_discovery_intent' || store === 'account_discovery_claim_intent') {
    // Source notifications must commit their actual outbox delivery. Deleting an
    // intent alone would suppress Search's tombstone/revision invalidation.
    const row = await tx.query(`SELECT 1 FROM access.${store} WHERE route=$1 AND account_id=$2`, [...key]);
    if (row.rowCount) return 'account-discovery-consumer';
  }
  if (store === 'agent_identity_reversal_settlement') {
    // A settlement transfers native inputs; it does not authorize deleting its
    // retained Account subject or replace independent source/copy/root custody.
    const row = await tx.query(
      `SELECT 1 FROM access.agent_identity_reversal_settlement
      WHERE route=$1 AND account_id=$2 AND reversal_receipt_id=$3`,
      [...key],
    );
    return row.rowCount ? 'verification-source-custody' : null;
  }
  if (store === 'agent_identity_technical_source' || store === 'agent_identity_technical_role') {
    // Saved pages can still name role rows physically removed by the privacy migration.
    // Only a remaining genuine technical locator is a pending custody obligation.
    const row = await tx.query(
      `SELECT 1 FROM access.${store} WHERE route=$1 AND account_id=$2 AND direction=$3 AND receipt_id=$4${
        store === 'agent_identity_technical_role' ? ' AND role_account_id=$5' : ''
      }`,
      [...key],
    );
    return row.rowCount ? 'verification-source-custody' : null;
  }
  if (store === 'agent_identity_intent' && ['account_id', 'requested_by', 'decided_by'].includes(role ?? '')) {
    const row = await tx.query(
      `SELECT 1 FROM access.agent_identity_intent WHERE route=$1 AND account_id=$2 AND direction=$3 AND receipt_id=$4
       AND ${role}=$5 ${role === 'account_id' ? 'AND NOT minimized' : ''}`,
      [...key, accountId],
    );
    return row.rowCount ? 'verification-source-custody' : null;
  }
  if (store === 'agent_identity_intent' || store === 'agent_identity_recovery') {
    const row = await tx.query(
      `SELECT 1 FROM access.${store} WHERE route=$1 AND account_id=$2 AND direction=$3 AND receipt_id=$4`,
      [...key],
    );
    if (row.rowCount) return 'verification-source-custody';
  }
  if (store === 'realm_erasure_succession') {
    const row = await tx.query(
      'SELECT 1 FROM access.realm_erasure_succession WHERE route=$1 AND resource_id=$2 AND account_id=$3',
      [...key],
    );
    if (row.rowCount) return 'realm-succession-source-custody';
  }
  if (store === 'organization_member') {
    const row = await tx.query<{
      live: boolean;
      held: boolean;
      closing: boolean;
    }>(
      `SELECT (upper_inf(m.valid) OR m.valid @> statement_timestamp()) AS live,
         EXISTS (SELECT 1 FROM access.lifecycle_membership_slot s
           WHERE s.route=m.route AND s.organization_id=m.organization_id AND s.member_account_id=m.member_account_id
             AND NOT s.terminal) AS held,
         EXISTS (SELECT 1 FROM access.organization_close c
           WHERE c.route=m.route AND c.organization_id=m.organization_id AND NOT c.complete) AS closing
       FROM access.organization_member m
       WHERE m.route=$1 AND m.organization_id=$2 AND m.member_account_id=$3 AND m.valid=$4::tstzrange
       FOR UPDATE OF m`,
      [...key],
    );
    if (row.rows[0]?.closing) return 'organization-close-consumer';
    if (row.rows[0]?.live || row.rows[0]?.held) return 'membership-terminal-consumer';
  }
  if (store === 'organization_close') {
    const row = await tx.query<{ complete: boolean }>(
      'SELECT complete FROM access.organization_close WHERE route=$1 AND organization_id=$2 FOR UPDATE',
      [...key],
    );
    if (row.rows[0] && !row.rows[0].complete) return 'organization-close-consumer';
  }
  if (store === 'agent_verification_request') {
    const row = await tx.query<{ state: string }>(
      'SELECT state FROM access.agent_verification_request WHERE route=$1 AND request_id=$2 FOR UPDATE',
      [...key],
    );
    if (row.rows[0] && !verificationErasureReady(row.rows[0].state)) return 'verification-decision-consumer';
  }
  if (store === 'rating_counter_controller') return ratingCounterBlocker(tx, key, accountId, role);
  return null;
}

/** Platform owns the account trigger even when it has never hosted a
 * Rating worker. The installation and receiver locks prevent a transfer or
 * first enrollment racing the negative observation. Auth uses auth_dbos.
 * The separate Kernel client can initialize an empty dbos schema. Check
 * its actual root coverage and any unresolved Rating deliveries. */
async function platformRatingReleased(tx: PoolClient, route: string, accountId: string) {
  const result = await tx.query<{ epoch: number; at: string }>(
    `SELECT root.epoch, e.at::text AS at FROM platform_control.installation i
     JOIN core.partition root ON root.partition_no=0 AND root.write_state='active' AND root.moved_to IS NULL
     JOIN access.main_erasure_receiving r ON r.partition_no=0
     JOIN access.erasure e ON e.route=$1 AND e.account_id=$2 AND e.version=1
     JOIN access.account a ON (a.route,a.account_id)=(e.route,e.account_id)
     WHERE i.singleton AND a.authn_fenced AND a.state='deleted' AND a.operator_account_id IS NULL
       AND NOT EXISTS (SELECT FROM dbos.workflow_status WHERE status<>'SUCCESS' AND (
         left(name,7) IN ('rating.','rating_','rating-') OR name='rating' OR
         (name='effect' AND (
           workflow_uuid !~ '^fx:[0-9]+:[0-9]+:[0-9]+:[0-9]+:[a-z][a-z0-9_]*$' OR
           left(split_part(workflow_uuid,':',6),7)='rating_' OR split_part(workflow_uuid,':',6)='rating'
         ))
       ))
       AND NOT EXISTS (SELECT FROM pg_class c WHERE c.relnamespace=to_regnamespace('rating')
         AND c.relkind IN ('r','p','m','f','v'))
       AND NOT EXISTS (SELECT FROM core.history_event_consumer
         WHERE state IN ('open','transferred') AND (consumer='rating' OR left(consumer,7)='rating_'))
       AND NOT EXISTS (SELECT FROM core.history_work
         WHERE state<>'retired' AND (owner IS NULL OR owner='rating' OR left(owner,7) IN ('rating.','rating_','rating-')))
       AND CASE WHEN r.singleton THEN EXISTS (
         SELECT FROM access.main_erasure_evidence d
         JOIN access.auth_erasure_obligation o USING(route,account_id,version,at,receipt_id,minimum_authn_epoch)
         WHERE (d.route,d.account_id,d.version,d.at)=(e.route,e.account_id,e.version,e.at)
           AND NOT d.late_items AND d.outcomes ? 'community'
         FOR SHARE OF d,o
       ) ELSE i.transferred_at IS NULL AND NOT EXISTS (
         SELECT FROM access.main_erasure_evidence d WHERE d.route=e.route AND d.account_id=e.account_id
       ) END
     FOR SHARE OF i,r,e,a,root`,
    [route, accountId],
  );
  const root = result.rows[0];
  if (!root) return false;
  const { lockHistorySdkCoverage } = await import('../work/adapters/history-coverage.ts');
  const evidence = await lockHistorySdkCoverage(
    tx,
    {
      accountRoute: Number(route),
      accountId,
      version: 1,
      at: root.at,
    },
    0,
    root.epoch,
  );
  return evidence.state === 'covered' && Buffer.byteLength(evidence.cut) > 0 && Buffer.byteLength(evidence.cut) <= 256;
}

async function ratingCounterBlocker(
  tx: PoolClient,
  key: readonly string[],
  accountId: string,
  role?: string,
): Promise<NativeStoreBlocker | null> {
  const selected = await tx.query<{ subject: string; controller: string }>(
    `SELECT account_id AS subject, controller_id AS controller
       FROM access.rating_counter_controller
      WHERE route=$1 AND account_id=$2 AND effective_at=$3::timestamptz FOR UPDATE`,
    [...key],
  );
  const row = selected.rows[0];
  if (!row || (role === 'controller_id' && row.controller !== accountId)) return null;
  if (row.subject !== accountId && row.controller !== accountId) return 'rating-controller-projection-custody';
  // The Rating controller is the operator at T. access.account.controller_id
  // is separate private attribution and cannot prove an operator transition.
  const account = await tx.query<{
    deleted: boolean;
    detached: boolean;
    transferred: boolean;
    platform: boolean;
    installed: boolean;
  }>(
    `SELECT a.state='deleted' AND a.authn_fenced AS deleted,
            a.operator_account_id IS NULL AS detached,
            COALESCE(a.operator_account_id,a.account_id)<>$4 AND (
              SELECT h.controller_id=COALESCE(a.operator_account_id,a.account_id)
              FROM access.rating_counter_controller h
              WHERE h.route=a.route AND h.account_id=a.account_id AND h.effective_at>$3::timestamptz
              ORDER BY h.effective_at DESC LIMIT 1
            ) IS TRUE AS transferred,
            to_regclass('platform_control.installation') IS NOT NULL AS platform,
            CASE WHEN to_regclass('platform_control.installation') IS NOT NULL THEN
              to_regclass('dbos.workflow_status') IS NOT NULL
              AND to_regclass('access.main_erasure_receiving') IS NOT NULL
              AND to_regclass('access.main_erasure_evidence') IS NOT NULL
            ELSE to_regclass('rating.erasure_page') IS NOT NULL END AS installed
     FROM access.account a WHERE a.route=$1 AND a.account_id=$2 FOR SHARE OF a`,
    [...key, accountId],
  );
  const subject = account.rows[0];
  if (!subject) return 'rating-controller-projection-custody';
  if (!subject.deleted) {
    if (row.subject !== accountId && !subject.transferred) return 'controller-transition-consumer';
    // A living subject still has delayed rekeys and votes at historical T.
    // Transfer alone is not a consumption witness.
    return 'rating-controller-projection-custody';
  }
  if (!subject.detached) return 'controller-transition-consumer';
  if (!subject.installed) return 'rating-controller-projection-custody';
  // Only this subject's irreversible withdrawal supersedes every old event.
  // This verification does not wait for the Access or Community ACK.
  if (subject.platform)
    return (await platformRatingReleased(tx, key[0]!, row.subject)) ? null : 'rating-controller-projection-custody';
  const { verifyRatingErasureDone } = await import('../rating/erasure-status.ts');
  return (await verifyRatingErasureDone(tx, row.subject, 'native-access')).done
    ? null
    : 'rating-controller-projection-custody';
}

/** Refusal markers survive without creator/bootstrap attribution. Resource ids
 * and resource types are native identity; deleting a marker would permit a
 * second initialization and reissue its first-owner grants.
 */
export function nativeMinimization(store: string, role?: string): string | null {
  if (store === 'agent_verification_request' && role === 'requested_by') return 'requested_by=NULL';
  if (store === 'agent_verification_request' && role === 'decided_by')
    return 'decided_by=NULL,reason=NULL,problem_type=NULL,problem_detail=NULL';
  if (store === 'account' && role === 'controller_id')
    return 'controller_id=CASE WHEN account_id=controller_id THEN controller_id ELSE NULL END';
  if (store === 'account' && role === 'account_id') return TERMINAL_ACCOUNT_MINIMIZATION;
  if (store === 'resource_initialization') return 'creator_id=NULL,initialized_at=NULL';
  if (store === 'governance_bootstrap') return 'account_id=NULL,transaction_id=NULL';
  // Keep the public signing identity pinned. A subsequent submission cannot reclaim the namespace.
  if (store === 'launcher_publisher') return 'account_id=NULL';
  if (store === 'opening_venue') return 'owner_id=NULL,retired=true,current_round=NULL,evaluate_at=NULL';
  return null;
}

export function nativeResiduePredicate(store: string, role?: string): string {
  // Self attribution belongs to the subject's final skeleton page. Foreign
  // current relationships require their real controller transition first.
  if (store === 'account' && role === 'controller_id') return 'account_id<>controller_id';
  if (store === 'account' && role === 'account_id')
    return `NOT (handle IS NULL AND display_name IS NULL AND avatar_url IS NULL AND avatar IS NULL
    AND biography IS NULL AND birth_date IS NULL AND content_preferences='{}'::jsonb AND suspension_reason IS NULL
    AND registration_id IS NULL AND registration_expires_at IS NULL AND operator_account_id IS NULL AND controller_id IS NULL
    AND operator_reservation_id IS NULL AND handle_operation_id IS NULL AND handle_change_times='{}'::timestamptz[]
    AND links='[]'::jsonb AND public_views='{"posts":false,"reviews":false,"collections":false,"realms":false}'::jsonb
    AND NOT speakers_listed AND NOT agent_verified AND agent_subject_id IS NULL AND agent_verification_receipt_id IS NULL
    AND pending_agent_subject_id IS NULL AND pending_agent_receipt_id IS NULL AND created_at IS NULL
    AND public_changed_at IS NULL AND membership_time IS NULL AND rate_tier='ordinary' AND operator_relation_version=0)`;

  if (store === 'agent_identity_intent' && role === 'account_id') return 'NOT minimized';
  if (store === 'resource_initialization') return '(creator_id IS NOT NULL OR initialized_at IS NOT NULL)';
  return 'true';
}

/** Constants retain schema shape, not the erased person's former choices. The
 * authentication floor and current fence/transaction remain refusal evidence. */
export const TERMINAL_ACCOUNT_MINIMIZATION = `handle=NULL,display_name=NULL,avatar_url=NULL,avatar=NULL,
  biography=NULL,birth_date=NULL,content_preferences='{}'::jsonb,suspension_reason=NULL,
  registration_id=NULL,registration_expires_at=NULL,operator_account_id=NULL,controller_id=NULL,
  operator_reservation_id=NULL,handle_operation_id=NULL,handle_change_times='{}'::timestamptz[],
  links='[]'::jsonb,public_views='{"posts":false,"reviews":false,"collections":false,"realms":false}'::jsonb,
  speakers_listed=false,agent_verified=false,agent_subject_id=NULL,agent_verification_receipt_id=NULL,
  pending_agent_subject_id=NULL,pending_agent_receipt_id=NULL,created_at=NULL,public_changed_at=NULL,
  membership_time=NULL,rate_tier='ordinary',operator_relation_version=0`;
