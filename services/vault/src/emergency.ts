import { canApprove } from './store.ts';
import { domainOf, type Emergency, type EmergencyEvent } from '@rezics/vault/protocol';
import type { input } from './input.ts';
import { membership } from './history.ts';
import { queueAlerts } from './alerts.ts';
import { saveTakeover } from './takeover.ts';
import { audit, lockVault, person, requireThat, type Query, type Session } from './store.ts';

type Command = ReturnType<typeof input.emergency>;
type Arrangement = Omit<Emergency, 'peer' | 'ready' | 'requested' | 'deadline'>;

export function emergencyList({ tx, actor }: Session) {
  return tx.rows<Emergency>(
    `SELECT e.*, EXISTS (SELECT 1 FROM vault_takeovers t WHERE t.emergency=e.id AND t.completed IS NOT NULL) AS completed, e.status='requested' AND clock_timestamp()>=e.deadline AS ready,
       jsonb_build_object('id', p.id, 'publicKey', p.public_key, 'signingKey', p.signing_key) AS peer
     FROM vault_emergency e
     JOIN vault_profiles p ON p.id=CASE WHEN e.owner=$1 THEN e.contact ELSE e.owner END
     WHERE e.owner=$1 OR e.contact=$1 ORDER BY e.deadline, e.id`,
    actor,
  );
}

export function emergencyAudit({ tx, actor }: Session, before: number | null) {
  return tx.rows<EmergencyEvent>(
    `SELECT seq::float8, recorded, emergency, owner, contact, vault, delay, action, actor, device
     FROM vault_emergency_audit WHERE (owner=$1 OR contact=$1) AND ($2::bigint IS NULL OR seq<$2)
     ORDER BY seq DESC LIMIT 50`,
    actor,
    before,
  );
}

async function record(s: Session, row: Arrangement, action: Command['action']) {
  const { id, owner, contact, vault, delay } = row;
  await s.tx.rows(
    `INSERT INTO vault_emergency_audit (emergency,owner,contact,vault,delay,action,actor,device)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    id,
    owner,
    contact,
    vault,
    delay,
    action,
    s.actor,
    s.device,
  );
  s.changed.add(owner);
  s.changed.add(contact);
}

// A restored snapshot can predate a refusal. End every restored arrangement before opening the service.
export async function clearEmergency(tx: Query, destruction?: Session & { vault: string }) {
  const removed = await tx.rows<{ contact: string }>(
    `WITH removed AS (
       DELETE FROM vault_emergency WHERE ($1::uuid IS NULL OR vault=$1) RETURNING *
     )
     INSERT INTO vault_emergency_audit (emergency,owner,contact,vault,delay,action,actor,device)
     SELECT id,owner,contact,vault,delay,$2,$3,$4 FROM removed RETURNING contact`,
    destruction?.vault,
    destruction ? 'destroy' : 'recovery',
    destruction?.actor,
    destruction?.device,
  );
  for (const { contact } of removed) destruction?.changed.add(contact);
}

async function invite(s: Session, cmd: Extract<Command, { action: 'invite' }>) {
  const { id, vault, role, contact, delay } = cmd;
  requireThat((role === 'read') === !!vault && contact.id !== s.actor);
  requireThat(
    domainOf(contact.id) === domainOf(s.actor) && (role !== 'takeover' || domainOf(s.actor) === 'independent'),
    403,
  );
  if (vault) requireThat((await lockVault(s, vault)).owner === s.actor, 403);
  const peer = await person(s.tx, contact.id);
  requireThat(peer.publicKey === contact.publicKey && peer.signingKey === contact.signingKey, 409);
  const row = await s.tx.first<Arrangement>(
    `INSERT INTO vault_emergency (id,owner,contact,role,vault,delay) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    id,
    s.actor,
    contact.id,
    role,
    vault,
    delay,
  );
  requireThat(row, 409);
  // The unique audit entry fences replay even after revocation deletes the invitation.
  await record(s, row, 'invite');
}

async function lock(s: Session, id: string) {
  // Take the same locks in the same order as destruction. A contact can act on the invitation
  // before they can read the vault. The locked invitation authorizes that action.
  const target = await s.tx.first<{ vault: string | null }>(
    'SELECT vault FROM vault_emergency WHERE id=$1 AND (owner=$2 OR contact=$2)',
    id,
    s.actor,
  );
  requireThat(target, 404);
  if (target.vault) {
    requireThat(await s.tx.first('SELECT id FROM vaults WHERE id=$1 AND NOT destroyed FOR UPDATE', target.vault), 410);
  }
  const row = await s.tx.first<Arrangement>('SELECT * FROM vault_emergency WHERE id=$1 FOR UPDATE', id);
  requireThat(row, 404);
  return row;
}

export async function emergency(s: Session, cmd: Command) {
  if (cmd.action === 'invite' || cmd.action === 'confirm' || cmd.action === 'revoke')
    requireThat(await canApprove(s), 403);
  if (cmd.action === 'invite') {
    await invite(s, cmd);
    return { ok: true };
  }
  const { id, action, version } = cmd;
  const row = await lock(s, id);
  const { owner, contact, vault, status } = row;
  const byOwner = action === 'confirm' || action === 'deny' || action === 'revoke';
  requireThat((byOwner ? owner : contact) === s.actor, 403);
  requireThat(row.version === version, 409);
  const tx = s.tx;
  switch (action) {
    case 'accept':
      requireThat(status === 'invited', 409);
      await tx.rows("UPDATE vault_emergency SET status='accepted',version=version+1 WHERE id=$1", id);
      break;
    case 'confirm':
      requireThat(status === 'accepted', 409);
      await tx.rows("UPDATE vault_emergency SET status='confirmed',version=version+1 WHERE id=$1", id);
      if (vault) {
        requireThat(!cmd.transfer && cmd.grant && cmd.grant.member.id === contact);
        await membership(s, vault, cmd.grant.epoch, contact, null, cmd.grant, id);
      } else {
        requireThat(!cmd.grant && cmd.transfer);
        await saveTakeover(s, id, contact, cmd.transfer);
      }
      break;
    case 'request':
      requireThat(status === 'confirmed', 409);
      await tx.rows(
        `WITH tick AS (SELECT clock_timestamp() AS started)
         UPDATE vault_emergency SET status='requested',version=version+1,
           requested=started,deadline=started + delay * interval '24 hours' FROM tick WHERE id=$1`,
        id,
      );
      break;
    case 'deny':
    case 'cancel':
      requireThat(status === 'requested', 409);
      await tx.rows(
        "UPDATE vault_emergency SET status='confirmed',version=version+1,requested=NULL,deadline=NULL WHERE id=$1",
        id,
      );
      break;
    case 'claim':
      requireThat(status === 'requested', 409);
      requireThat(
        await tx.first(
          `UPDATE vault_emergency SET status='granted',version=version+1
         WHERE id=$1 AND deadline<=clock_timestamp() RETURNING id`,
          id,
        ),
        403,
      );
      if (vault) {
        // Only current heads at release survive. Never deliver superseded passwords from the waiting period.
        await tx.rows(
          `DELETE FROM vault_boxes b USING vault_grants g, vault_revisions r
           WHERE g.emergency=$1 AND b.access_id=g.id AND b.vault=g.vault
             AND (r.vault,r.seq,r.ordinal)=(b.vault,b.seq,b.ordinal) AND NOT r.is_head`,
          id,
        );
        await tx.rows('UPDATE vaults SET epoch=epoch+1 WHERE id=$1', vault);
        await audit(s, vault, 'emergency-claim', contact);
      }
      break;
    case 'decline':
    case 'revoke':
      requireThat(action === 'revoke' || status !== 'granted', 409);
      await tx.rows('DELETE FROM vault_emergency WHERE id=$1', id);
      if (vault && status !== 'invited' && status !== 'accepted') {
        await tx.rows('UPDATE vaults SET epoch=epoch+1 WHERE id=$1', vault);
        await audit(s, vault, 'emergency-' + action, contact);
      }
      break;
  }
  if (action === 'request' || action === 'claim' || action === 'deny' || action === 'cancel')
    await queueAlerts(tx, id, action);
  await record(s, row, action);
  return { ok: true };
}
