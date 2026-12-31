/** Source lookup and readback bind $1 to the home and $2 to the physical key. */
export function erasureRecordPredicate(store: string): string {
  // Keep the raw route range for pruning alongside the indexed home equality.
  if (store === 'subject' || store === 'revision' || store === 'fact' || store === 'identity_epoch_mapping_fence')
    return 'route >= $1 * 16 AND route < ($1 + 1) * 16 AND route / 16 = $1 AND erasure_key = $2';
  if (store === 'write_basis') return 'partition_no=$1 AND record_key=$2';
  if (store.startsWith('identity_epoch_') && !['identity_epoch_mapping', 'identity_epoch_home_gate'].includes(store))
    return 'partition_no=$1 AND erasure_key=$2';
  const route = store === 'release_composite' ? 'extension_route' : 'route';
  return `${route} BETWEEN $1*16 AND $1*16+15 AND erasure_key=$2`;
}

/** Physical producer inventory. Native roles are captured at source commit, before effect delivery. */
export const SEMANTIC_ERASURE_STORES = [
  'release_composite',
  'fact',
  'record_source_set',
  'record_source_set_member',
  'revision',
  'candidate',
  'acceptance',
  'acceptance_current',
  'adoption',
  'retraction',
  'hidden_candidate',
  'moderation',
  'context',
  'context_directory_entry',
  'context_directory_home',
  'context_extension',
  'context_extension_activation',
  'definition_release',
  'definition_activation',
  'external_claim',
  'source_candidate',
  'provider_review_queue_key',
  'provider_review_queue_entry',
  'statement_disclosure',
  'subject',
  'redirect',
  'account_agent_subject',
  'account_agent_moved_link',
  'outbound_link',
  'inbound_link',
  'identity_epoch_job',
  'identity_epoch_prearm_bridge',
  'identity_epoch_prearm_inverse',
  'identity_epoch_prearm_directory',
  'identity_epoch_prearm_page',
  'identity_epoch_prearm_disposition',
  'identity_epoch_prearm_custody',
  'identity_epoch_prearm_claim',
  'identity_epoch_prearm_decision',

  'identity_epoch_home_gate',
  'identity_epoch_mapping',
  'identity_epoch_ack',
  'identity_epoch_admission_attempt',
  'identity_epoch_admission_plan',
  'identity_epoch_admission_receipt',
  'identity_epoch_admission_source',
  'identity_epoch_change',
  'identity_epoch_effect_receipt',
  'identity_epoch_input',
  'identity_epoch_step',
  'identity_epoch_source_consumer_custody',
  'identity_epoch_source_consumer_terminal',
  'identity_epoch_mapping_head',
  'identity_epoch_mapping_plan',
  'identity_epoch_mapping_effect',
  'identity_epoch_mapping_payload',
  'identity_epoch_mapping_generation',
  'identity_epoch_mapping_fence',
  'identity_epoch_mapping_withdrawal',
  'identity_epoch_mapping_undo',
  'identity_epoch_mapping_point_custody',
] as const;
export type SemanticErasureStore = (typeof SEMANTIC_ERASURE_STORES)[number] | 'zone' | 'write_basis';

/** Native receiving stores contain identity/effect proof skeletons, not Library Source bodies. */
export const SEMANTIC_RECEIVING_ERASURE_STORES = [
  'identity_epoch_receiving_plan',
  'identity_epoch_receiving_record',
  'identity_epoch_receiving_effect',
  'identity_epoch_receiving_custody',
] as const;

const allowedStores = new Set<string>([
  ...SEMANTIC_ERASURE_STORES,
  ...SEMANTIC_RECEIVING_ERASURE_STORES,
  'zone',
  'write_basis',
]);

export function isKnownErasureStore(store: string): boolean {
  return allowedStores.has(store);
}

/** Additional same-home point probes, including eight copied roles and
 * the overflow key on an undo image. The receiving owner rechecks the cut. */
export function identityMappingProofKeys(store: string) {
  return store === 'identity_epoch_job' || store.startsWith('identity_epoch_mapping_') ? 32 : 0;
}
