import type { PoolClient } from 'pg';
import { NATIVE_CREATION_PARTY_PRODUCERS } from './creation-party-context.ts';
import { NATIVE_REQUEST_PARTY_PRODUCER } from './workflow-request-parties.ts';

// Positions are persisted on the original obligation and its independent restore checkpoint.
export const NATIVE_PHASE_VERSION = 3;
export const NATIVE_CREATION_PHASE = 88;
export const NATIVE_CLIENT_CONSENT_PHASE = 22;

type NativePhase =
  | { kind: 'clients' | 'assertion' | 'public-key' | 'counter' | 'done' }
  | { kind: 'subject' | 'request'; table: string; role: string };

export const nativePhases: readonly NativePhase[] = [
  { kind: 'clients' }, // 0
  { kind: 'subject', table: 'oauthAccessToken', role: 'userId' }, // 1
  { kind: 'subject', table: 'oauthAccessToken', role: 'erasure_human_id' }, // 2
  { kind: 'subject', table: 'oauthAccessToken', role: 'erasure_operator_id' }, // 3
  { kind: 'subject', table: 'oauthAccessToken', role: 'erasure_client_owner_id' }, // 4
  { kind: 'subject', table: 'oauthAccessToken', role: 'erasure_source_client_owner_id' }, // 5
  { kind: 'subject', table: 'verification', role: 'erasure_account_id' }, // 6
  { kind: 'subject', table: 'verification', role: 'erasure_human_id' }, // 7
  { kind: 'subject', table: 'verification', role: 'erasure_operator_id' }, // 8
  { kind: 'subject', table: 'verification', role: 'erasure_client_owner_id' }, // 9
  { kind: 'subject', table: 'verification', role: 'erasure_source_client_owner_id' }, // 10
  { kind: 'subject', table: 'auth_recent_oidc_session', role: 'account_id' }, // 11
  { kind: 'subject', table: 'auth_recent_oidc_session', role: 'erasure_human_id' }, // 12
  { kind: 'subject', table: 'auth_recent_oidc_session', role: 'erasure_operator_id' }, // 13
  { kind: 'subject', table: 'auth_recent_oidc_session', role: 'erasure_client_owner_id' }, // 14
  { kind: 'subject', table: 'auth_recent_oidc_session', role: 'erasure_source_client_owner_id' }, // 15
  { kind: 'subject', table: 'oauthClientAssertion', role: 'erasure_client_owner_id' }, // 16
  { kind: 'subject', table: 'oauthClientAssertion', role: 'erasure_source_client_owner_id' }, // 17
  { kind: 'subject', table: 'oauthRefreshToken', role: 'userId' }, // 18
  { kind: 'subject', table: 'oauthRefreshToken', role: 'erasure_human_id' }, // 19
  { kind: 'subject', table: 'oauthRefreshToken', role: 'erasure_operator_id' }, // 20
  { kind: 'subject', table: 'oauthRefreshToken', role: 'erasure_client_owner_id' }, // 21
  { kind: 'subject', table: 'oauthRefreshToken', role: 'erasure_source_client_owner_id' }, // 22
  { kind: 'subject', table: 'oauthRefreshFamily', role: 'erasure_account_id' }, // 23
  { kind: 'subject', table: 'oauthRefreshFamily', role: 'erasure_human_id' }, // 24
  { kind: 'subject', table: 'oauthRefreshFamily', role: 'erasure_operator_id' }, // 25
  { kind: 'subject', table: 'oauthRefreshFamily', role: 'erasure_client_owner_id' }, // 26
  { kind: 'subject', table: 'oauthRefreshFamily', role: 'erasure_source_client_owner_id' }, // 27
  { kind: 'subject', table: 'session', role: 'userId' }, // 28
  { kind: 'subject', table: 'session', role: 'erasure_human_id' }, // 29
  { kind: 'subject', table: 'session', role: 'erasure_operator_id' }, // 30
  { kind: 'subject', table: 'session', role: 'erasure_client_owner_id' }, // 31
  { kind: 'subject', table: 'session', role: 'erasure_source_client_owner_id' }, // 32
  { kind: 'subject', table: 'auth_session_opening', role: 'subject_account_id' }, // 33
  { kind: 'subject', table: 'auth_session_opening', role: 'acting_human_id' }, // 34
  { kind: 'subject', table: 'auth_session_opening', role: 'operator_account_id' }, // 35
  { kind: 'subject', table: 'auth_session_opening', role: 'erasure_client_owner_id' }, // 36
  { kind: 'subject', table: 'auth_session_opening', role: 'erasure_source_client_owner_id' }, // 37
  { kind: 'subject', table: 'auth_recovery_establishment', role: 'account_id' }, // 38
  { kind: 'subject', table: 'auth_recovery_establishment', role: 'erasure_human_id' }, // 39
  { kind: 'subject', table: 'auth_recovery_establishment', role: 'erasure_operator_id' }, // 40
  { kind: 'subject', table: 'auth_recovery_establishment', role: 'erasure_client_owner_id' }, // 41
  { kind: 'subject', table: 'auth_recovery_establishment', role: 'erasure_source_client_owner_id' }, // 42
  { kind: 'subject', table: 'auth_barrier_proof', role: 'account_id' }, // 43
  { kind: 'subject', table: 'auth_barrier_proof', role: 'erasure_human_id' }, // 44
  { kind: 'subject', table: 'auth_barrier_proof', role: 'erasure_operator_id' }, // 45
  { kind: 'subject', table: 'auth_barrier_proof', role: 'erasure_client_owner_id' }, // 46
  { kind: 'subject', table: 'auth_barrier_proof', role: 'erasure_source_client_owner_id' }, // 47
  { kind: 'subject', table: 'auth_provisioning_receipt', role: 'account_id' }, // 48
  { kind: 'subject', table: 'auth_provisioning_receipt', role: 'erasure_creator_id' }, // 49
  { kind: 'subject', table: 'auth_provisioning_receipt', role: 'erasure_operator_id' }, // 50
  { kind: 'subject', table: 'auth_provisioning_receipt', role: 'erasure_delegate_id' }, // 51
  { kind: 'subject', table: 'auth_provisioning_receipt', role: 'erasure_initiator_id' }, // 52
  { kind: 'subject', table: 'account', role: 'userId' }, // 53
  { kind: 'subject', table: 'passkey', role: 'userId' }, // 54
  { kind: 'subject', table: 'auth_recovery', role: 'account_id' }, // 55
  { kind: 'subject', table: 'auth_effect_receipt', role: 'account_id' }, // 56
  { kind: 'subject', table: 'auth_effect_receipt', role: 'acting_human_id' }, // 57
  { kind: 'subject', table: 'auth_effect_receipt', role: 'erasure_operator_id' }, // 58
  { kind: 'subject', table: 'auth_effect_receipt', role: 'erasure_client_owner_id' }, // 59
  { kind: 'subject', table: 'auth_effect_receipt', role: 'erasure_source_client_owner_id' }, // 60
  { kind: 'subject', table: 'auth_registration_stage', role: 'account_id' }, // 61
  { kind: 'subject', table: 'auth_registration_stage', role: 'erasure_creator_id' }, // 62
  { kind: 'subject', table: 'auth_registration_stage', role: 'erasure_operator_id' }, // 63
  { kind: 'subject', table: 'auth_registration_stage', role: 'erasure_delegate_id' }, // 64
  { kind: 'subject', table: 'auth_registration_stage', role: 'erasure_initiator_id' }, // 65
  { kind: 'subject', table: 'auth_client_reduction_progress', role: 'erasure_client_owner_id' }, // 66
  { kind: 'subject', table: 'auth_client_reduction_progress', role: 'erasure_source_client_owner_id' }, // 67
  { kind: 'subject', table: 'auth_client_reduction', role: 'erasure_client_owner_id' }, // 68
  { kind: 'subject', table: 'auth_client_reduction', role: 'erasure_source_client_owner_id' }, // 69
  { kind: 'subject', table: 'auth_client_coverage', role: 'erasure_client_owner_id' }, // 70
  { kind: 'subject', table: 'auth_client_coverage', role: 'erasure_source_client_owner_id' }, // 71
  { kind: 'subject', table: 'oauthClientResource', role: 'erasure_client_owner_id' }, // 72
  { kind: 'subject', table: 'oauthClientResource', role: 'erasure_source_client_owner_id' }, // 73
  { kind: 'subject', table: 'auth_consent', role: 'erasure_client_owner_id' }, // 74
  { kind: 'subject', table: 'auth_consent', role: 'erasure_source_client_owner_id' }, // 75
  { kind: 'assertion' }, // 76
  { kind: 'public-key' }, // 77
  { kind: 'counter' }, // 78
  { kind: 'request', table: 'auth_workflow_request', role: 'erasure_subject_id' }, // 79
  { kind: 'request', table: 'auth_workflow_request', role: 'erasure_human_id' }, // 80
  { kind: 'request', table: 'auth_workflow_request', role: 'erasure_operator_id' }, // 81
  { kind: 'request', table: 'auth_workflow_request', role: 'erasure_member_id' }, // 82
  { kind: 'request', table: 'auth_workflow_request', role: 'erasure_previous_operator_id' }, // 83
  { kind: 'request', table: 'auth_workflow_request', role: 'erasure_client_owner_id' }, // 84
  { kind: 'request', table: 'auth_workflow_request', role: 'erasure_source_client_owner_id' }, // 85
  { kind: 'request', table: 'auth_workflow_request', role: 'erasure_delegate_id' }, // 86
  { kind: 'request', table: 'auth_workflow_request', role: 'erasure_initiator_id' }, // 87
  ...NATIVE_CREATION_PARTY_PRODUCERS[0].accountPhases, // 88–93
  ...NATIVE_CREATION_PARTY_PRODUCERS[1].accountPhases, // 94–99
  ...NATIVE_REQUEST_PARTY_PRODUCER.accountPhases, // 100–101
  { kind: 'done' }, // 102
];
export const NATIVE_PHASE_END = nativePhases.length - 1;

export const nativeClientPhases = [
  { table: 'oauthAccessToken', role: 'clientId' }, // 0
  { table: 'oauthAccessToken', role: 'erasure_source_client_id' }, // 1
  { table: 'verification', role: 'erasure_client_id' }, // 2
  { table: 'verification', role: 'erasure_source_client_id' }, // 3
  { table: 'auth_recent_oidc_session', role: 'erasure_client_id' }, // 4
  { table: 'oauthClientAssertion', role: 'erasure_client_id' }, // 5
  { table: 'oauthRefreshToken', role: 'clientId' }, // 6
  { table: 'oauthRefreshToken', role: 'erasure_source_client_id' }, // 7
  { table: 'oauthRefreshFamily', role: 'clientId' }, // 8
  { table: 'oauthRefreshFamily', role: 'erasure_source_client_id' }, // 9
  { table: 'session', role: 'clientId' }, // 10
  { table: 'auth_session_opening', role: 'erasure_client_id' }, // 11
  { table: 'auth_recovery_establishment', role: 'erasure_client_id' }, // 12
  { table: 'auth_recovery_establishment', role: 'erasure_source_client_id' }, // 13
  { table: 'auth_barrier_proof', role: 'erasure_client_id' }, // 14
  { table: 'auth_barrier_proof', role: 'erasure_source_client_id' }, // 15
  { table: 'auth_effect_receipt', role: 'client_id' }, // 16
  { table: 'auth_client_reduction_progress', role: 'client_id' }, // 17
  { table: 'auth_client_reduction', role: 'client_id' }, // 18
  { table: 'auth_client_coverage', role: 'client_id' }, // 19
  { table: 'oauthClientResource', role: 'clientId' }, // 20
  { table: 'auth_workflow_request', role: 'erasure_client_id' }, // 21
  null, // 22, consent uses its own traversal ordinal.
  NATIVE_REQUEST_PARTY_PRODUCER.clientPhase, // 23
  ...NATIVE_CREATION_PARTY_PRODUCERS[0].clientPhases, // 24–25
  ...NATIVE_CREATION_PARTY_PRODUCERS[1].clientPhases, // 26–27
] as const;
export const NATIVE_CLIENT_PHASE_END = nativeClientPhases.length;

type NativeCursor = {
  native_phase_version: number;
  phase: number;
  client_phase: number;
  after_key: string;
  client_id: string | null;
};

export function requireNativeCursor(cursor: NativeCursor): void {
  if (
    cursor.native_phase_version !== NATIVE_PHASE_VERSION ||
    !Number.isInteger(cursor.phase) ||
    cursor.phase < 0 ||
    cursor.phase > NATIVE_PHASE_END ||
    !Number.isInteger(cursor.client_phase) ||
    cursor.client_phase < 0 ||
    cursor.client_phase > NATIVE_CLIENT_PHASE_END ||
    typeof cursor.after_key !== 'string' ||
    Buffer.byteLength(cursor.after_key) > 1024 ||
    (cursor.client_id !== null && (typeof cursor.client_id !== 'string' || Buffer.byteLength(cursor.client_id) > 1024))
  )
    throw new Error('Auth native phase cursor unavailable');
}

// Lock the deployed inventory for this transaction before touching native stores.
export async function requireNativePhaseVersion(client: PoolClient): Promise<void> {
  const marker = await client.query(
    'SELECT 1 FROM auth_native_phase_deployment WHERE singleton AND version=$1 FOR SHARE',
    [NATIVE_PHASE_VERSION],
  );
  if (!marker.rowCount) throw new Error('Auth native phase deployment unavailable');
  await client.query("SELECT set_config('auth.native_phase_worker','3',true)");
}

/** Both live and restored erasure writers take the Kind frontier before the per-account lock. */
export async function lockNativeErasureFrontier(client: PoolClient): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['auth-kind-consent-frontier']);
  await requireNativePhaseVersion(client);
}

export function nativePhaseComplete(cursor: { native_phase_version: number; phase: number }): boolean {
  return cursor.native_phase_version === NATIVE_PHASE_VERSION && cursor.phase === NATIVE_PHASE_END;
}
