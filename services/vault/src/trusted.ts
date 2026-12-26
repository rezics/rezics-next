import {
  approvalProof,
  recoveryApproval,
  deviceContext,
  trustProof,
  type DeviceDelivery,
  type DeviceRequest,
  type Identity,
  type RecoveryInbox,
  type Trust,
} from '@rezics/vault/protocol';
import { input } from './input.ts';
import { requireApproval } from './access.ts';
import { canApprove, requireThat, verifySignature, rewrap, type Session } from './store.ts';

type RequestRow = Omit<DeviceRequest, 'expires'> & { expires: Date };
const fields = 'r.id, r.device, r.public_key AS "publicKey", r.expires, r.purpose, r.binding, r.handoff';
const current = 'r.expires > clock_timestamp() AND r.base=p.protection_id';
function challenge(row: RequestRow): DeviceRequest {
  return {
    id: row.id,
    device: row.device,
    publicKey: row.publicKey,
    purpose: row.purpose,
    binding: row.binding,
    handoff: row.handoff,
    expires: row.expires.toISOString(),
  };
}

export async function recoveryInbox(s: Session): Promise<RecoveryInbox> {
  const canEnroll = await canApprove(s);
  const trusted = await s.tx.rows<Trust>(
    'SELECT id,device,verifier,proof FROM vault_trust WHERE profile=$1 AND NOT disabled ORDER BY id',
    s.actor,
  );
  if (!canEnroll || !trusted.some((t) => t.device === s.device)) return { canEnroll, trusted, requests: [] };
  const requests = await s.tx.rows<RequestRow>(
    `SELECT ${fields} FROM vault_recovery_requests r JOIN vault_profiles p ON r.profile=p.id
       WHERE r.profile=$1 AND r.device<>$2 AND r.authority IS NULL AND ${current} ORDER BY r.expires`,
    s.actor,
    s.device,
  );
  return { canEnroll, trusted, requests: requests.map(challenge) };
}

export async function enroll(s: Session, identity: Identity, body: unknown) {
  const trust = input.trust(body);
  requireThat(trust.device === s.device, 403);
  if (!(await canApprove(s))) {
    // Re-establish a lost approver with an independent proof from RV1. Verify
    // the exact new verifier, device and unique enrollment ID before granting.
    requireThat(trust.recoveryProof, 403);
    requireThat(identity.recoveryVerifier, 403);
    await verifySignature(identity.recoveryVerifier, trust.recoveryProof, recoveryApproval(identity, trust));
    requireThat(
      await s.tx.first(
        'SELECT 1 FROM vault_profiles WHERE id=$1 AND protection_id=$2 FOR SHARE',
        s.actor,
        identity.protectionId,
      ),
      409,
    );
    await s.tx.rows('UPDATE vault_devices SET can_approve=true WHERE profile=$1 AND id=$2', s.actor, s.device);
  }
  await verifySignature(identity.signingKey, trust.proof, trustProof(identity, trust));
  await s.tx.rows(
    'INSERT INTO vault_trust (id,profile,device,verifier,proof,device_wrap) VALUES ($1,$2,$3,$4,$5,$6)',
    trust.id,
    s.actor,
    s.device,
    trust.verifier,
    trust.proof,
    trust.unlock,
  );
  s.changed.add(s.actor);
  return { ok: true };
}

export async function disable(s: Session, id: string) {
  requireThat(await canApprove(s), 403);
  requireThat(
    await s.tx.first(
      'UPDATE vault_trust SET disabled=true,device_wrap=NULL WHERE profile=$1 AND id=$2 RETURNING id',
      s.actor,
      id,
    ),
    404,
  );
  await s.tx.rows(
    'UPDATE vault_devices SET can_approve=false WHERE profile=$1 AND id=(SELECT device FROM vault_trust WHERE id=$2) AND id<>$3',
    s.actor,
    id,
    s.device,
  );
  await s.tx.rows('DELETE FROM vault_recovery_requests WHERE profile=$1 AND authority=$2', s.actor, id);
  s.changed.add(s.actor);
  return { ok: true };
}

// A fresh account sign-in can only ask for help. It cannot write keys or approve a request.
export async function ask(s: Session, digest: string, body: unknown) {
  const { id, publicKey } = input.requestKey(body);
  requireThat(
    await s.tx.first('SELECT 1 FROM vault_trust WHERE profile=$1 AND device<>$2 AND NOT disabled', s.actor, s.device),
    404,
  );
  await s.tx.rows('DELETE FROM vault_recovery_requests WHERE expires<=clock_timestamp()');
  const row = await s.tx.first<RequestRow>(
    `INSERT INTO vault_recovery_requests AS r(id,profile,device,session_digest,public_key,base,purpose,binding,handoff,expires)
       SELECT $1,p.id,$3,t.digest,$5,p.protection_id,
         CASE WHEN p.wrapped_key IS NULL THEN 'unlock' ELSE 'reset' END,
         encode(sha256(convert_to(json_build_array(t.account,t.digest,t.generation,t.installation,p.protection_id,t.handoff)::text,'UTF8')),'hex'),
         CASE WHEN t.handoff_deadline>clock_timestamp() AND p.wrapped_key IS NULL THEN t.handoff END,
         CASE WHEN t.handoff_deadline>clock_timestamp() AND p.wrapped_key IS NULL THEN t.handoff_deadline
           ELSE clock_timestamp()+interval '10 minutes' END
       FROM vault_profiles p JOIN vault_sessions t ON p.account=t.account AND p.domain=t.domain
       WHERE p.id=$2 AND t.device=$3 AND t.digest=$4 AND t.issued>clock_timestamp()-interval '10 minutes'
       ON CONFLICT (profile,device) DO UPDATE SET id=EXCLUDED.id,public_key=EXCLUDED.public_key,
       base=EXCLUDED.base,purpose=EXCLUDED.purpose,binding=EXCLUDED.binding,handoff=EXCLUDED.handoff,promote=false,expires=EXCLUDED.expires,session_digest=EXCLUDED.session_digest,authority=NULL,authorizing_session=NULL,claimed_at=NULL,envelope=NULL,proof=NULL
       RETURNING ${fields}`,
    id,
    s.actor,
    s.device,
    digest,
    publicKey,
  );
  requireThat(row, 401);
  if (row.handoff) {
    const consumed = await s.tx.first(
      'UPDATE vault_sessions SET handoff=NULL,handoff_deadline=NULL WHERE digest=$1 AND handoff=$2 RETURNING digest',
      digest,
      row.handoff,
    );
    requireThat(consumed, 409);
  }
  s.changed.add(s.actor);
  return challenge(row);
}

export async function cancel(s: Session, id: string, digest?: string) {
  if (!digest) requireThat(await canApprove(s), 403);
  await s.tx.rows(
    `DELETE FROM vault_recovery_requests WHERE profile=$1 AND id=$2
       AND ($3::text IS NULL OR (device=$4 AND session_digest=$3))`,
    s.actor,
    id,
    digest ?? null,
    s.device,
  );
  s.changed.add(s.actor);
  return { ok: true };
}

export async function approve(s: Session, identity: Identity, id: string, body: unknown, digest: string) {
  requireThat(await canApprove(s), 403);
  const { authority, box, proof, promote } = input.deviceApproval(body);
  const trust = await s.tx.first<Trust>(
    'SELECT id,device,verifier,proof FROM vault_trust WHERE profile=$1 AND id=$2 AND device=$3 AND NOT disabled FOR SHARE',
    s.actor,
    authority,
    s.device,
  );
  requireThat(trust, 403);
  const row = await s.tx.first<RequestRow>(
    `SELECT ${fields} FROM vault_recovery_requests r JOIN vault_profiles p ON r.profile=p.id
    WHERE r.id=$1 AND r.profile=$2 AND r.device<>$3 AND r.authority IS NULL AND ${current} FOR UPDATE OF r`,
    id,
    s.actor,
    s.device,
  );
  requireThat(row, 410);
  await verifySignature(trust.verifier, proof, approvalProof(deviceContext(identity, challenge(row), promote), box));
  await s.tx.rows(
    'UPDATE vault_recovery_requests SET authority=$2,envelope=$3,proof=$4,promote=$5,authorizing_session=$6 WHERE id=$1',
    id,
    authority,
    box,
    proof,
    promote,
    digest,
  );
  s.changed.add(s.actor);
  return { ok: true };
}

export async function ready(s: Session, id: string, digest: string) {
  const status = await s.tx.first<{ ready: boolean }>(
    `SELECT r.authority IS NOT NULL AS ready FROM vault_recovery_requests r JOIN vault_profiles p ON r.profile=p.id
     WHERE r.id=$1 AND r.profile=$2 AND r.device=$3 AND r.session_digest=$4 AND r.claimed_at IS NULL AND ${current}`,
    id,
    s.actor,
    s.device,
    digest,
  );
  requireThat(status, 410);
  return status;
}

// Polling returns no key material. Only the reviewed, session-bound installation
// can claim the encrypted envelope, exactly once. A lost response needs fresh review.
export async function claim(s: Session, id: string, digest: string) {
  const approved = await delivery(s, id, digest);
  requireThat(approved, 409);
  const consumed = await s.tx.first(
    `UPDATE vault_recovery_requests SET claimed_at=clock_timestamp()
     WHERE id=$1 AND profile=$2 AND device=$3 AND session_digest=$4 AND claimed_at IS NULL
     AND expires>clock_timestamp() AND authority=$5 RETURNING id`,
    id,
    s.actor,
    s.device,
    digest,
    approved.authority.id,
  );
  requireThat(consumed, 410);
  return approved;
}

async function delivery(s: Session, id: string, digest: string): Promise<DeviceDelivery | null> {
  const row = await s.tx.first<
    RequestRow & {
      authorizing_session: string;
      promote: boolean;
      authority: string | null;
      envelope: string;
      proof: string;
    }
  >(
    `SELECT ${fields},r.promote,r.authority,r.authorizing_session,r.envelope,r.proof FROM vault_recovery_requests r JOIN vault_profiles p ON r.profile=p.id
      WHERE r.id=$1 AND r.profile=$2 AND r.device=$3 AND r.session_digest=$4 AND ${current}`,
    id,
    s.actor,
    s.device,
    digest,
  );
  requireThat(row, 410);
  if (!row.authority) return null;
  const authority = await s.tx.first<Trust>(
    'SELECT id,device,verifier,proof FROM vault_trust WHERE profile=$1 AND id=$2 AND NOT disabled FOR SHARE',
    s.actor,
    row.authority,
  );
  requireThat(authority, 410);
  const source = await s.tx.first<{ account: string; generation: string | null }>(
    `
    SELECT t.account,t.generation FROM vault_sessions t
    JOIN vault_profiles p ON p.account=t.account AND p.domain=t.domain JOIN vault_devices d ON d.profile=p.id AND d.id=t.device
    WHERE t.digest=$1 AND t.device=$2 AND t.delegation IS NULL AND t.expires>clock_timestamp()
      AND p.id=$3 AND t.installation=d.installation AND d.can_approve AND NOT d.revoked FOR SHARE OF t,d`,
    row.authorizing_session,
    authority.device,
    s.actor,
  );
  requireThat(source, 410);
  await requireApproval(source.account, source.generation);
  return {
    promote: row.promote,
    recipient: challenge(row),
    authority,
    transfer: { box: row.envelope, proof: row.proof },
  };
}

export async function complete(s: Session, id: string, digest: string, body: unknown) {
  // Serialize competing completions before locking one request. A password
  // update invalidates every outstanding request in the same transaction.
  await s.tx.rows('SELECT id FROM vault_profiles WHERE id=$1 FOR NO KEY UPDATE', s.actor);
  const approved = await delivery(s, id, digest);
  requireThat(approved, 409);
  // Locking the approving enrollment above serializes this decision with revocation.
  requireThat(
    await s.tx.first(
      `DELETE FROM vault_recovery_requests WHERE id=$1 AND profile=$2 AND device=$3
    AND session_digest=$4 AND claimed_at IS NOT NULL AND authority IS NOT NULL AND expires>clock_timestamp() RETURNING id`,
      id,
      s.actor,
      s.device,
      digest,
    ),
    410,
  );
  const unlock = approved.recipient.purpose === 'unlock' ? input.finishUnlock(body) : undefined;
  if (approved.promote && !unlock?.temporary)
    await s.tx.rows(
      'UPDATE vault_devices SET can_approve=true WHERE profile=$1 AND id=$2 AND NOT revoked',
      s.actor,
      s.device,
    );
  if (unlock) {
    const { previous } = unlock;
    requireThat(
      await s.tx.first(
        'SELECT 1 FROM vault_profiles WHERE id=$1 AND protection_id=$2 AND wrapped_key IS NULL',
        s.actor,
        previous,
      ),
      409,
    );
    s.changed.add(s.actor);
    return { ok: true };
  }
  const { previous, protectionId, wrappedKey } = input.key(body);
  requireThat(wrappedKey);
  return rewrap(s, previous, protectionId, wrappedKey);
}

// A locked enrolled installation needs a fresh account approval, its private
// enrollment record and the separate passphrase. Never cache this wrap on disk.
export async function deviceWrap(s: Session, id: string, digest: string) {
  const row = await s.tx.first<{ unlock: string }>(
    `SELECT a.device_wrap AS unlock FROM vault_trust a JOIN vault_sessions t ON t.device=a.device
     WHERE a.profile=$1 AND a.id=$2 AND a.device=$3 AND NOT a.disabled AND t.digest=$4
       AND t.delegation IS NULL AND t.issued>clock_timestamp()-interval '10 minutes' FOR SHARE OF a`,
    s.actor,
    id,
    s.device,
    digest,
  );
  requireThat(row, 403);
  return row;
}
