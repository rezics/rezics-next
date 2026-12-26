import { delegationProof, replacementProof, takeoverContext, type Profile } from '@rezics/vault/protocol';
import { generation } from './access.ts';
import { queueAlerts } from './alerts.ts';
import { input } from './input.ts';
import { person, requireThat, rewrap, verifySignature, type Session, type Query } from './store.ts';

export async function saveTakeover(s: Session, id: string, contact: string, value: unknown) {
  const { box, proof } = input.delegation(value);
  const owner = await person(s.tx, s.actor);
  const recipient = await person(s.tx, contact);
  const context = takeoverContext(id, owner, recipient);
  await verifySignature(owner.signingKey, proof, delegationProof(context, box));
  await s.tx.rows('INSERT INTO vault_takeovers (emergency,envelope,proof) VALUES ($1,$2,$3)', id, box, proof);
}

// Delegation permits access to the Vault profile only. Keep the authenticated account
// of the emergency contact and check the live grant on every request, including sync.
export async function delegatedAccount(tx: Query, id: string, account: string, device: string) {
  const row = await tx.first<{ account: string }>(
    `SELECT owner.account FROM vault_emergency e
     JOIN vault_takeovers t ON t.emergency=e.id
     JOIN vault_profiles owner ON owner.id=e.owner
     JOIN vault_profiles contact ON contact.id=e.contact
     WHERE e.id=$1 AND e.role='takeover' AND e.status='granted' AND t.completed IS NOT NULL
       AND contact.account=$2 AND owner.domain='independent' AND contact.domain='independent'
       AND NOT EXISTS (SELECT 1 FROM vault_devices d WHERE d.profile=e.contact AND d.id=$3 AND d.revoked)
     FOR SHARE OF e,t`,
    id,
    account,
    device,
  );
  requireThat(row, 403);
  return row.account;
}

async function released(s: Session, id: string) {
  const row = await s.tx.first<{
    account: string;
    owner: Profile;
    envelope: string;
    proof: string;
    completed: Date | null;
  }>(
    `SELECT p.account, jsonb_build_object('id',p.id,'publicKey',p.public_key,'signingKey',p.signing_key,
         'protectionId',p.protection_id,'wrappedKey',p.wrapped_key,'recovery',p.recovery,'recoveryVerifier',p.recovery_verifier) AS owner,t.envelope,t.proof,t.completed
       FROM vault_emergency e JOIN vault_takeovers t ON t.emergency=e.id
       JOIN vault_profiles p ON p.id=e.owner
       WHERE e.id=$1 AND e.contact=$2 AND e.status='granted' AND e.role='takeover'
         AND e.deadline<=clock_timestamp() FOR UPDATE OF e,t`,
    id,
    s.actor,
  );
  requireThat(row, 403);
  // These calls use the contact's own session before a delegated session exists.
  await generation(row.account, 403);
  return row;
}

async function audit(s: Session, id: string, action: string) {
  await s.tx.rows(
    `INSERT INTO vault_emergency_audit(emergency,owner,contact,vault,delay,action,actor,device)
    SELECT id,owner,contact,vault,delay,$2,$3,$4 FROM vault_emergency WHERE id=$1`,
    id,
    action,
    s.actor,
    s.device,
  );
}

export async function releaseKey(s: Session, id: string) {
  const { owner, envelope, proof, completed } = await released(s, id);
  if (completed) return { completed: true };
  await audit(s, id, 'release');
  s.changed.add(owner.id);
  return { owner, transfer: { box: envelope, proof } };
}

export async function resetByContact(s: Session, id: string, body: unknown) {
  const { previous, protectionId, wrappedKey, proof } = input.replacement(body);
  const { owner, completed } = await released(s, id);
  const context = takeoverContext(id, owner, await person(s.tx, s.actor));
  await verifySignature(owner.signingKey, proof, replacementProof(context, previous, protectionId, wrappedKey));
  if (completed) {
    requireThat(owner.protectionId === protectionId && owner.wrappedKey === wrappedKey, 409);
    return { ok: true };
  }
  await rewrap({ ...s, actor: owner.id }, previous, protectionId, wrappedKey);
  // Never return a usable transfer twice after reset. The owner retains the original recovery code.
  await s.tx.rows(
    'UPDATE vault_takeovers SET completed=clock_timestamp(), envelope=NULL,proof=NULL WHERE emergency=$1',
    id,
  );
  await queueAlerts(s.tx, id, 'takeover');
  await audit(s, id, 'takeover');
  s.changed.add(s.actor);
  return { ok: true };
}
