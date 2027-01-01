import { nativeErasureTable } from './erasure-native-stores.ts';
import { prepareLiveCopyDiscovery } from './live-copy-erasure.ts';
import { retainedLiveCopyPrefix } from './live-copy-seal.ts';
import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withConnection } from '../database/pool.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { LifecycleDeniedError } from './lifecycle-20261025094010-command.ts';
import checkpointStatement from './erasure-page.sql';

type Routing = 'owner' | 'zero' | 'partitions';
/** Scalar roles only. Typed JSON/delegation and HMAC associations have separate producer slices.
 * Keys are native primary keys, except the compact unique keys on permission/install stores.
 * No identifier or SQL predicate comes from a caller.
 */
export const ERASURE_DISCOVERY_ROLES: readonly (readonly [string, string, Routing, string, string])[] = [
  [
    'live_copy_inventory',
    'account_id',
    'partitions',
    'route:int,account_id:uuid,item:text,source_domain:uuid,transition_id:uuid',
    '',
  ],
  ['live_copy_business_inventory', 'account_id', 'partitions', 'route:int,account_id:uuid,kind:text,locator:jsonb', ''],
  ['trash_item', 'owner_id', 'partitions', 'route:int,ticket:uuid', ''],
  ['trash_recovery', 'owner_id', 'partitions', 'route:int,id:uuid', ''],
  ['trash_recovery', 'actor_id', 'partitions', 'route:int,id:uuid', ''],
  [
    'application_record',
    'account_id',
    'owner',
    'route:int,account_id:uuid,app:text,deletion_id:uuid,kind:text,record_id:text',
    'deletion_id IS NOT NULL',
  ],
  ['footprint_entry', 'account_id', 'owner', 'route:int,account_id:uuid,id:uuid', ''],
  ['footprint_provider_total', 'account_id', 'owner', 'route:int,account_id:uuid,id:uuid', ''],
  ['launcher_report', 'reporter', 'zero', 'route:int,id:uuid', ''],
  ['launcher_submission', 'account_id', 'zero', 'route:int,account_id:uuid,package_id:text', ''],
  ['launcher_publisher', 'account_id', 'zero', 'route:int,namespace:text', ''],
  ['opening_venue', 'owner_id', 'zero', 'route:int,id:uuid', ''],
  ['opening_standing', 'account_id', 'zero', 'route:int,account_id:uuid,id:uuid', ''],
  ['opening_activation', 'host_id', 'zero', 'route:int,venue_id:uuid,round_id:uuid,resource:text', ''],
  ['opening_intent', 'account_id', 'zero', 'route:int,venue_id:uuid,account_id:uuid', ''],
  ['opening_intent', 'host_id', 'zero', 'route:int,venue_id:uuid,account_id:uuid', ''],
  ['opening_retained_intent', 'account_id', 'zero', 'route:int,venue_id:uuid,account_id:uuid,intent_id:uuid', ''],
  ['opening_retained_intent', 'host_id', 'zero', 'route:int,venue_id:uuid,account_id:uuid,intent_id:uuid', ''],
  ['opening_seat', 'account_id', 'zero', 'route:int,venue_id:uuid,round_id:uuid,account_id:uuid', ''],
  ['opening_seat', 'host_id', 'zero', 'route:int,venue_id:uuid,round_id:uuid,account_id:uuid', ''],
  ['opening_notice', 'account_id', 'zero', 'route:int,venue_id:uuid,account_id:uuid,slot:text', ''],
  ['opening_notice', 'host_id', 'zero', 'route:int,venue_id:uuid,account_id:uuid,slot:text', ''],
  ['private_file_chunk', 'account_id', 'owner', 'route:int,account_id:uuid,snapshot_id:uuid,chunk_index:int', ''],
  ['private_file', 'account_id', 'owner', 'route:int,account_id:uuid,snapshot_id:uuid', ''],
  ['private_file_identity', 'account_id', 'owner', 'route:int,account_id:uuid,snapshot_id:uuid', ''],
  ['account', 'account_id', 'owner', 'route:int,account_id:uuid', ''],
  ['account', 'operator_account_id', 'partitions', 'route:int,account_id:uuid', ''],
  ['account', 'controller_id', 'partitions', 'route:int,account_id:uuid', ''],
  ['account_discovery_intent', 'account_id', 'owner', 'route:int,account_id:uuid', ''],
  ['account_discovery_claim_intent', 'account_id', 'partitions', 'route:int,account_id:uuid', ''],
  ['account_discovery_claim_cursor', 'account_id', 'owner', 'route:int,account_id:uuid,claim_partition:int', ''],
  ['account_preferences', 'account_id', 'owner', 'route:int,account_id:uuid', ''],
  ['agent_page', 'account_id', 'partitions', 'route:int,subject_id:uuid', ''],
  ['agent_identity_intent', 'account_id', 'owner', 'route:int,account_id:uuid,direction:text,receipt_id:uuid', ''],
  [
    'agent_identity_intent',
    'requested_by',
    'partitions',
    'route:int,account_id:uuid,direction:text,receipt_id:uuid',
    '',
  ],
  ['agent_identity_intent', 'decided_by', 'partitions', 'route:int,account_id:uuid,direction:text,receipt_id:uuid', ''],
  ['agent_identity_recovery', 'account_id', 'owner', 'route:int,account_id:uuid,direction:text,receipt_id:uuid', ''],
  [
    'agent_identity_recovery',
    'requested_by',
    'partitions',
    'route:int,account_id:uuid,direction:text,receipt_id:uuid',
    '',
  ],
  [
    'agent_identity_recovery',
    'decided_by',
    'partitions',
    'route:int,account_id:uuid,direction:text,receipt_id:uuid',
    '',
  ],
  ['agent_claim', 'account_id', 'partitions', 'route:int,claim_id:uuid', ''],
  ['external_identity', 'account_id', 'zero', 'route:int,account_id:uuid,provider:text', ''],
  ['agent_verification_request', 'account_id', 'zero', 'route:int,request_id:uuid', ''],
  ['agent_verification_request', 'requested_by', 'zero', 'route:int,request_id:uuid', ''],
  ['agent_verification_request', 'decided_by', 'zero', 'route:int,request_id:uuid', ''],
  ['committed_continuation', 'account_id', 'owner', 'route:int,continuation_id:uuid', ''],
  ['committed_continuation', 'prior_operator_account_id', 'partitions', 'route:int,continuation_id:uuid', ''],
  ['credential_floor_receipt', 'account_id', 'owner', 'route:int,account_id:uuid,opening_receipt_id:uuid', ''],
  ['erasure', 'account_id', 'owner', 'route:int,account_id:uuid', ''],
  ['erasure_acknowledgement', 'account_id', 'owner', 'route:int,account_id:uuid,participant:text', ''],
  ['realm_erasure_succession', 'account_id', 'partitions', 'route:int,resource_id:uuid,account_id:uuid', ''],
  ['realm_erasure_succession', 'best_account_id', 'partitions', 'route:int,resource_id:uuid,account_id:uuid', ''],
  ['realm_erasure_succession', 'cursor_subject_id', 'partitions', 'route:int,resource_id:uuid,account_id:uuid', ''],
  ['governance_bootstrap', 'account_id', 'zero', 'route:int,resource_id:uuid', ''],
  [
    'governance_reach',
    'actor_account_id',
    'partitions',
    'route:int,transaction_id:uuid,action:text,resource_id:uuid',
    '',
  ],
  ['governance_reach', 'resource_id', 'owner', 'route:int,transaction_id:uuid,action:text,resource_id:uuid', ''],
  ['handle_claim', 'account_id', 'partitions', 'route:int,normalized_handle:text', ''],
  ['lifecycle_coordination', 'account_id', 'owner', 'route:int,account_id:uuid,reservation_id:uuid', ''],
  ['lifecycle_coordination', 'related_account_id', 'partitions', 'route:int,account_id:uuid,reservation_id:uuid', ''],
  ['lifecycle_fence_receipt', 'account_id', 'owner', 'route:int,account_id:uuid,receipt_id:uuid', ''],
  [
    'lifecycle_fence_receipt',
    'prior_operator_account_id',
    'partitions',
    'route:int,account_id:uuid,receipt_id:uuid',
    '',
  ],
  ['lifecycle_fence_receipt', 'operator_account_id', 'partitions', 'route:int,account_id:uuid,receipt_id:uuid', ''],
  [
    'lifecycle_handle_effect',
    'account_id',
    'partitions',
    'route:int,normalized_handle:text,account_id:uuid,reservation_id:uuid,operation_id:text,effect:text',
    '',
  ],
  ['lifecycle_handle_operation', 'account_id', 'owner', 'route:int,account_id:uuid,operation_id:text', ''],
  [
    'lifecycle_membership_slot',
    'organization_id',
    'owner',
    'route:int,organization_id:uuid,member_account_id:uuid,reservation_id:uuid',
    '',
  ],
  [
    'lifecycle_membership_slot',
    'member_account_id',
    'partitions',
    'route:int,organization_id:uuid,member_account_id:uuid,reservation_id:uuid',
    '',
  ],
  ['lifecycle_registration_expiry', 'account_id', 'owner', 'route:int,account_id:uuid,reservation_id:uuid', ''],
  ['membership_inverse', 'account_id', 'owner', 'route:int,account_id:uuid,kind:text,group_id:uuid', ''],
  ['membership_inverse', 'group_id', 'partitions', 'route:int,account_id:uuid,kind:text,group_id:uuid', ''],
  [
    'membership_inverse_terminal',
    'account_id',
    'owner',
    'route:int,account_id:uuid,kind:text,group_id:uuid,reservation_id:uuid',
    '',
  ],
  [
    'membership_inverse_terminal',
    'group_id',
    'partitions',
    'route:int,account_id:uuid,kind:text,group_id:uuid,reservation_id:uuid',
    '',
  ],
  [
    'operator_opening_receipt',
    'operator_account_id',
    'owner',
    'route:int,operator_account_id:uuid,receipt_id:uuid',
    '',
  ],
  [
    'operator_opening_receipt',
    'subject_account_id',
    'partitions',
    'route:int,operator_account_id:uuid,receipt_id:uuid',
    '',
  ],
  [
    'operator_opening_receipt',
    'acting_human_id',
    'partitions',
    'route:int,operator_account_id:uuid,receipt_id:uuid',
    '',
  ],
  [
    'operator_relation_slot',
    'subject_account_id',
    'owner',
    'route:int,subject_account_id:uuid,reservation_id:uuid',
    '',
  ],
  [
    'operator_relation_slot',
    'operator_account_id',
    'partitions',
    'route:int,subject_account_id:uuid,reservation_id:uuid',
    '',
  ],
  ['organization_close', 'organization_id', 'owner', 'route:int,organization_id:uuid', ''],
  [
    'organization_member',
    'organization_id',
    'owner',
    'route:int,organization_id:uuid,member_account_id:uuid,valid:tstzrange',
    '',
  ],
  [
    'organization_member',
    'member_account_id',
    'partitions',
    'route:int,organization_id:uuid,member_account_id:uuid,valid:tstzrange',
    '',
  ],
  ['principal_assignment', 'principal_id', 'owner', 'route:int,principal_id:uuid,request_id:uuid', ''],
  ['principal_assignment', 'creator_principal_id', 'owner', 'route:int,principal_id:uuid,request_id:uuid', ''],
  ['principal_assignment', 'assigned_actor_id', 'partitions', 'route:int,principal_id:uuid,request_id:uuid', ''],
  ['rating_counter_controller', 'account_id', 'owner', 'route:int,account_id:uuid,effective_at:timestamptz', ''],
  [
    'rating_counter_controller',
    'controller_id',
    'partitions',
    'route:int,account_id:uuid,effective_at:timestamptz',
    '',
  ],
  ['resource_denial', 'resource_id', 'owner', 'route:int,erasure_key:bigint', ''],
  ['resource_denial', 'subject_id', 'partitions', 'route:int,erasure_key:bigint', ''],
  ['resource_grant', 'resource_id', 'owner', 'route:int,erasure_key:bigint', ''],
  ['resource_grant', 'subject_id', 'partitions', 'route:int,erasure_key:bigint', "subject_kind = 'identity'"],
  ['resource_initialization', 'resource_id', 'owner', 'route:int,resource_id:uuid', ''],
  ['resource_initialization', 'creator_id', 'partitions', 'route:int,resource_id:uuid', ''],
  ['resource_role_grant', 'resource_id', 'owner', 'route:int,erasure_key:bigint', ''],
  ['resource_role_grant', 'subject_id', 'partitions', 'route:int,erasure_key:bigint', "subject_kind = 'identity'"],
  ['standing_parent_installation', 'resource_id', 'owner', 'route:int,erasure_key:bigint', ''],
  ['workflow_approval', 'actor_id', 'owner', 'route:int,approval_id:uuid', ''],
  ['write_rate_counter', 'account_id', 'owner', 'route:int,identity_digest:text,family:text', ''],
  [
    'write_rate_chunk',
    'account_id',
    'owner',
    'route:int,identity_digest:text,operation_id:uuid,chunk_index:bigint',
    '',
  ],
  ['workflow_approval', 'erasure_subject_id', 'partitions', 'route:int,approval_id:uuid', ''],
  ['workflow_approval', 'erasure_operator_id', 'partitions', 'route:int,approval_id:uuid', ''],
  ['workflow_approval', 'erasure_member_id', 'partitions', 'route:int,approval_id:uuid', ''],
  ['workflow_approval', 'erasure_previous_operator_id', 'partitions', 'route:int,approval_id:uuid', ''],
  ['workflow_approval', 'erasure_previous_subject_id', 'partitions', 'route:int,approval_id:uuid', ''],
  ['workflow_approval', 'erasure_principal_id', 'partitions', 'route:int,approval_id:uuid', ''],
  [
    'operator_opening_receipt',
    'erasure_principal_id',
    'partitions',
    'route:int,operator_account_id:uuid,receipt_id:uuid',
    '',
  ],
  ['erasure_continuation_role', 'account_id', 'partitions', 'route:int,artifact:text,row_id:uuid', ''],
  // Technical role rows are constrained to the retained source Account subject.
  // Keep saved discovery phase identities; historical attribution rows are removed.
  [
    'agent_identity_technical_source',
    'account_id',
    'owner',
    'route:int,account_id:uuid,direction:text,receipt_id:uuid',
    '',
  ],
  [
    'agent_identity_technical_role',
    'account_id',
    'owner',
    'route:int,account_id:uuid,direction:text,receipt_id:uuid,role_account_id:uuid',
    '',
  ],
  [
    'agent_identity_technical_role',
    'role_account_id',
    'partitions',
    'route:int,account_id:uuid,direction:text,receipt_id:uuid,role_account_id:uuid',
    '',
  ],
  [
    'agent_identity_reversal_settlement',
    'account_id',
    'owner',
    'route:int,account_id:uuid,reversal_receipt_id:uuid',
    '',
  ],
  ['launcher_studio_member', 'account_id', 'zero', 'route:int,account_id:uuid,subject_id:uuid', ''],
];

export type ErasureDiscoveryPage = {
  page: number;
  partition: number;
  keys: string[][];
  done: boolean;
};

/** Trusted platform discovery. A caller supplies a monotonically increasing page number;
 * retrying the most recently committed page returns its durable result, even after a lost response.
 * Advancing commits only the checkpoint: native rows and coordinator state are never modified.
 * At most 101 native entries including lookahead, one home of at most
 * 100 returned keys and 64 KiB. An exhausted scalar page may spend the
 * unused lookahead on the next occupied route. At most 8 scalar statements.
 * Copy pages may cross only homes with independently committed permanent
 * seals. No one page returns keys from more than one home.
 */
export async function discoverErasurePage(
  pool: Pool,
  input: { accountId: string; store: string; role: string; page: number },
): Promise<ErasureDiscoveryPage> {
  const { accountId, store, role, page } = input;
  const route = routeOf(accountId);
  const spec = ERASURE_DISCOVERY_ROLES.find((entry) => entry[0] === store && entry[1] === role);
  if (route === null || !spec || !Number.isSafeInteger(page) || page < 0 || page > 2147483647)
    throw new LifecycleDeniedError();
  const [, , routing, rawKey, predicate] = spec;
  const columns = rawKey.split(',').map((entry) => {
    const [name, type] = entry.split(':');
    return { name: name!, type: type! };
  });
  const seekColumns = columns.filter(({ name }) => name !== role);
  const copy = store === 'live_copy_inventory' || store === 'live_copy_business_inventory';
  const sealed = copy ? await prepareLiveCopyDiscovery(pool, store, accountId, page) : null;
  return withConnection(pool, async (tx) => {
    await tx.query('BEGIN');
    try {
      // The obligation is immutable and permanent. Never restore or consult an initiating actor.
      const obligation = await tx.query('SELECT version FROM access.erasure WHERE route=$1 AND account_id=$2', [
        route,
        accountId,
      ]);
      if (!obligation.rowCount) throw new LifecycleDeniedError();
      const progress = await nativeSourceQuery(tx, checkpointStatement, {
        route,
        account_id: accountId,
        store,
        role,
        partition_no: routing === 'owner' ? partitionOf(route) : 0,
      });
      if (!progress) throw new LifecycleDeniedError();
      if (page === progress.last_page && progress.result) {
        await tx.query('COMMIT');
        return progress.result as ErasureDiscoveryPage;
      }
      if ((copy && !sealed) || page !== progress.last_page + 1 || progress.state === 'discovered')
        throw new LifecycleDeniedError();
      const partition = progress.partition_no;
      if (sealed !== null && sealed.partition !== partition)
        throw new Error('Live copy discovery frontier changed; retry original page');
      const low = routing === 'owner' ? route : partition * 16;
      const values: unknown[] = [accountId, low];
      let routePredicate = 'route = $2::integer';
      if (routing === 'partitions') {
        values.push(low + 15);
        routePredicate = 'route >= $2::integer AND route <= $3::integer';
      }
      const cursor = progress.cursor;
      const after = cursor
        ? `AND (${seekColumns.map(({ name }) => name).join(',')}) > (${seekColumns
            .map(({ name, type }) => {
              values.push(cursor[columns.findIndex((column) => column.name === name)]);
              return `$${values.length}::${type}`;
            })
            .join(',')})`
        : '';
      const selected = await tx.query<{ key: string[] }>(
        `SELECT ARRAY[${columns.map(({ name }) => `${name}::text`).join(',')}] AS key
         FROM ${nativeErasureTable(store)}
         WHERE ${role}=$1::uuid AND ${routePredicate}
         ${predicate ? `AND ${predicate}` : ''} ${after}
         ORDER BY ${seekColumns.map(({ name }) => name).join(',')} LIMIT 101`,
        values,
      );
      const keys = selected.rows.slice(0, 100).map(({ key }) => key);
      const more = selected.rows.length > 100;
      let next = partition + 1;
      if (
        sealed?.reused ||
        (!more && routing === 'partitions' && next < PARTITIONS && (!sealed || next < sealed.end))
      ) {
        // The account checkpoint never writes another home. A split map
        // still walks one home at a time, with its local operational seal.
        const topology = await tx.query('SELECT 1 FROM core.partition_coverage WHERE singleton AND ready FOR SHARE');
        if (!topology.rowCount && sealed?.reused)
          throw new Error('Live copy discovery placement changed; retry original page');
        if (topology.rowCount === 1) {
          // A committed seal blocks inserts in both stores. Each store
          // still uses its own cursor, coverage proof and exact index.
          const end = sealed ? await retainedLiveCopyPrefix(tx, accountId, partition, sealed.end) : PARTITIONS;
          if (end <= partition) throw new Error('Live copy discovery proof changed; retry original page');
          if (!more && next < end) {
            const suffix = await tx.query<{ route: number }>(
              `SELECT route FROM ${nativeErasureTable(store)}
               WHERE ${role}=$1::uuid AND route >= $2::integer AND route <= $3::integer
               ${predicate ? `AND ${predicate}` : ''}
               ORDER BY route LIMIT 1`,
              [accountId, next * 16, end * 16 - 1],
            );
            next = suffix.rows[0] ? partitionOf(suffix.rows[0].route) : end;
          }
        }
      }
      const done = !more && (routing !== 'partitions' || next === PARTITIONS);
      const result: ErasureDiscoveryPage = { page, partition, keys, done };
      if (
        selected.rows.some(({ key }) => Buffer.byteLength(JSON.stringify(key)) > 1024) ||
        Buffer.byteLength(JSON.stringify(result)) > 65536
      )
        throw new RangeError('Erasure discovery page exceeds its byte bound');
      await tx.query(
        `UPDATE access.erasure_progress SET partition_no=$5,cursor=$6,state=$7,last_page=$8,result=$9
         WHERE route=$1 AND account_id=$2 AND store=$3 AND role=$4`,
        [
          route,
          accountId,
          store,
          role,
          more || done ? partition : next,
          more ? keys.at(-1) : null,
          done ? 'discovered' : 'discovering',
          page,
          JSON.stringify(result),
        ],
      );
      await tx.query('COMMIT');
      return result;
    } catch (error) {
      await tx.query('ROLLBACK');
      throw error;
    }
  });
}

// Narrow cleanup entry for the native identity family. It independently revalidates the current
// committed root and native source; scalar discovery/result replay itself never releases custody.
export { minimizeDiscoveredAgentIdentitySources } from './erasure-agent-identity.ts';
