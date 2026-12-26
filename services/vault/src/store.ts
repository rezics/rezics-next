import { profileAddress, type Domain, type Directory, type Identity, type Profile } from '@rezics/vault/protocol';
import type { Pool, PoolClient, QueryResultRow } from 'pg';

export class Fault extends Error {
  constructor(readonly status: number) {
    super('Vault request rejected');
  }
}

export function requireThat(condition: unknown, status = 400): asserts condition {
  if (!condition) throw new Fault(status);
}

export async function verifySignature(publicKey: string, signature: string, message: string) {
  const key = await crypto.subtle.importKey('raw', Buffer.from(publicKey, 'base64'), 'Ed25519', false, ['verify']);
  requireThat(
    await crypto.subtle.verify('Ed25519', key, Buffer.from(signature, 'base64'), new TextEncoder().encode(message)),
    403,
  );
}

export class Query {
  irreversible = false;
  constructor(readonly db: PoolClient | Pool) {}

  async rows<T extends QueryResultRow>(text: string, ...values: unknown[]): Promise<T[]> {
    return (await this.db.query<T>(text, values)).rows;
  }

  async first<T extends QueryResultRow>(text: string, ...values: unknown[]): Promise<T | undefined> {
    return (await this.rows<T>(text, ...values))[0];
  }
}

export type Session = {
  tx: Query;
  actor: string;
  device: string;
  changed: Set<string>;
  revokedDevice?: string;
  delegated?: boolean;
};
export type Vault = Pick<Directory, 'id' | 'owner' | 'head' | 'epoch' | 'destroyKey'> & { destroyed: boolean };

export async function enter(
  tx: Query,
  account: string,
  device: string,
  installation: string,
  domain: Domain,
  profile?: Profile,
  stream = false,
) {
  let creating = false;
  if (profile) {
    requireThat(
      domain === 'independent' && profile.id === (await profileAddress(domain, profile.publicKey, profile.signingKey)),
      403,
    );
    creating = !!(await tx.first(
      `INSERT INTO vault_profiles (id, account, public_key, signing_key, wrapped_key, recovery, protection_id,recovery_verifier,domain)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'independent') ON CONFLICT DO NOTHING RETURNING id`,
      profile.id,
      account,
      profile.publicKey,
      profile.signingKey,
      profile.wrappedKey,
      profile.recovery,
      profile.protectionId,
      profile.recoveryVerifier,
    ));
  }
  const identity = await tx.first<Identity>(
    `SELECT id, account, public_key AS "publicKey", signing_key AS "signingKey", wrapped_key AS "wrappedKey", recovery,
            protection_id AS "protectionId",recovery_verifier AS "recoveryVerifier"
     FROM vault_profiles WHERE account=$1 AND domain=$2`,
    account,
    domain,
  );
  requireThat(identity, profile ? 409 : 404);
  if (profile) {
    requireThat(
      profile.id === identity.id &&
        profile.publicKey === identity.publicKey &&
        profile.signingKey === identity.signingKey &&
        profile.protectionId === identity.protectionId &&
        profile.wrappedKey === identity.wrappedKey &&
        profile.recoveryVerifier === identity.recoveryVerifier &&
        profile.recovery === identity.recovery,
      409,
    );
  }
  // Serialize with revocation until this request commits.
  const active = await tx.first(
    stream
      ? 'SELECT id FROM vault_devices WHERE profile=$1 AND id=$2 AND installation=$3 AND NOT revoked FOR SHARE'
      : `INSERT INTO vault_devices (profile,id,installation,can_approve) VALUES ($1,$2,$3,$4)
         ON CONFLICT (profile,id) DO UPDATE SET last_seen=clock_timestamp()
         WHERE vault_devices.installation=$3 AND NOT vault_devices.revoked RETURNING id`,
    identity.id,
    device,
    installation,
    ...(stream ? [] : [creating]),
  );
  // Keep device revocation distinct from losing access to one shared vault mid-pull.
  requireThat(active, 423);
  return { identity, session: { tx, actor: identity.id, device, changed: new Set<string>() } };
}

export async function rewrap(
  { tx, actor, changed }: Session,
  previous: string,
  protectionId: string,
  next: string | null,
) {
  // Even a second device-only state needs its own identity. A retry is safe
  // only if the exact requested protection is still current.
  requireThat(previous !== protectionId);
  const result = await tx.first(
    `UPDATE vault_profiles SET wrapped_key=$4, protection_id=$3
     WHERE id=$1 AND domain='independent' AND (protection_id=$2 OR (protection_id=$3 AND wrapped_key IS NOT DISTINCT FROM $4))
     RETURNING id`,
    actor,
    previous,
    protectionId,
    next,
  );
  requireThat(result, 409);
  await tx.rows('DELETE FROM vault_recovery_requests WHERE profile=$1', actor);
  changed.add(actor);
  return { ok: true };
}

export async function canApprove(s: Session) {
  return !!(await s.tx.first(
    'SELECT 1 FROM vault_devices WHERE profile=$1 AND id=$2 AND can_approve AND NOT revoked FOR SHARE',
    s.actor,
    s.device,
  ));
}

export async function revokeDevice(s: Session, target: string) {
  requireThat(target === s.device || (await canApprove(s)), 403);
  const { tx, actor, changed } = s;
  s.revokedDevice = target;
  requireThat(
    await tx.first(
      'UPDATE vault_devices SET revoked=true,can_approve=false WHERE profile=$1 AND id=$2 RETURNING id',
      actor,
      target,
    ),
    404,
  );
  await tx.rows('UPDATE vault_trust SET disabled=true,device_wrap=NULL WHERE profile=$1 AND device=$2', actor, target);
  await tx.rows(
    `DELETE FROM vault_recovery_requests WHERE profile=$1 AND (device=$2 OR authority IN
    (SELECT id FROM vault_trust WHERE profile=$1 AND device=$2))`,
    actor,
    target,
  );
  await tx.rows(
    'DELETE FROM vault_pairing WHERE device=$1 AND (account,domain)=(SELECT account,domain FROM vault_profiles WHERE id=$2)',
    target,
    actor,
  );
  await tx.rows(
    'DELETE FROM vault_sessions WHERE device=$1 AND (account,domain)=(SELECT account,domain FROM vault_profiles WHERE id=$2)',
    target,
    actor,
  );
  changed.add(actor);
  return { ok: true };
}

export async function person(tx: Query, id: string) {
  const result = await tx.first<Pick<Profile, 'id' | 'publicKey' | 'signingKey'>>(
    'SELECT id, public_key AS "publicKey", signing_key AS "signingKey" FROM vault_profiles WHERE id=$1',
    id,
  );
  requireThat(result, 404);
  return result;
}

// An item recipient sees only scopes relevant to items they can open.
export function directories({ tx, actor }: Session, vault: string | null = null) {
  return tx.rows<Directory>(
    `SELECT v.id, v.owner, v.head::float8, v.epoch::float8, v.destroy_key AS "destroyKey",
            jsonb_agg(jsonb_build_object('id', g.recipient, 'publicKey', p.public_key, 'signingKey', p.signing_key, 'item', g.item,
              'write', g.writable, 'history', g.history) || jsonb_strip_nulls(
                jsonb_build_object('proof',g.proof,'emergency',g.emergency)) ORDER BY g.id) AS members,
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object('id', k.recipient, 'publicKey', q.public_key, 'signingKey', q.signing_key,
                'item', null, 'write', false, 'history', false, 'proof', k.proof, 'emergency', k.emergency) ORDER BY k.id)
              FROM vault_grants k JOIN vault_emergency e ON e.id=k.emergency JOIN vault_profiles q ON q.id=k.recipient
              WHERE k.vault=v.id AND e.status<>'granted' AND EXISTS (
                SELECT 1 FROM vault_access a WHERE a.vault=v.id AND a.recipient=$1 AND a.writable)
            ),'[]'::jsonb) AS standby
     FROM vaults v JOIN vault_access g ON g.vault=v.id JOIN vault_profiles p ON p.id=g.recipient
     WHERE NOT v.destroyed AND ($2::uuid IS NULL OR v.id=$2)
       AND EXISTS (SELECT 1 FROM vault_access mine WHERE mine.vault=v.id AND mine.recipient=$1
         AND (mine.item IS NULL OR g.item IS NULL OR g.item=mine.item))
     GROUP BY v.id ORDER BY v.id`,
    actor,
    vault,
  );
}

export async function lockVault(s: Session, id: string, mode: 'read' | 'write' | 'destroy' = 'write') {
  const v = await s.tx.first<Vault>(
    `SELECT id, owner, head::float8, epoch::float8, destroy_key AS "destroyKey", destroyed
     FROM vaults WHERE id=$1 ${mode === 'read' ? 'FOR SHARE' : 'FOR UPDATE'}`,
    id,
  );
  if (
    !v &&
    (await s.tx.first("SELECT 1 FROM vault_erasures WHERE vault=$1 AND owner=$2 AND kind='vault'", id, s.actor))
  )
    throw new Fault(410);
  requireThat(v, 404);
  if (mode !== 'destroy') requireThat(!v.destroyed, 410);
  if (v.owner !== s.actor) {
    requireThat(await s.tx.first('SELECT 1 FROM vault_access WHERE vault=$1 AND recipient=$2', id, s.actor), 403);
  }
  return v;
}

export async function audit(s: Session, vault: string, action: string, target?: string, item?: string | null) {
  await s.tx.rows(
    'INSERT INTO vault_audit (vault,actor,device,action,target,item) VALUES ($1,$2,$3,$4,$5,$6)',
    vault,
    s.actor,
    s.device,
    action,
    target,
    item,
  );
  const recipients = await s.tx.rows<{ recipient: string }>(
    'SELECT DISTINCT recipient FROM vault_access WHERE vault=$1',
    vault,
  );
  for (const { recipient } of recipients) s.changed.add(recipient);
}

export async function events(s: Session, id: string, after: number) {
  const v = await lockVault(s, id, 'read');
  requireThat(v.owner === s.actor, 403);
  const events = await s.tx.rows<{ seq: number }>(
    `SELECT seq::float8, recorded, actor, device, action, target, item FROM vault_audit
     WHERE vault=$1 AND seq>$2 ORDER BY seq LIMIT 100`,
    id,
    after,
  );
  return { events, next: events.at(-1)?.seq ?? after };
}

export async function create(s: Session, id: string, key: string) {
  // The profile's own UUID reserves an owner-only log, including when the
  // first private changes are queued independently by two offline devices.
  if (id !== s.actor) requireThat(!(await s.tx.first('SELECT id FROM vault_profiles WHERE id=$1', id)), 409);
  const tombstones = await s.tx.rows<{ kind: string; owner: string; destroy_key: string }>(
    'SELECT kind,owner,destroy_key FROM vault_erasures WHERE vault=$1',
    id,
  );
  for (const entry of tombstones) {
    requireThat(entry.kind !== 'vault', 410);
    requireThat(entry.owner === s.actor && entry.destroy_key === key, 409);
  }
  const inserted = await s.tx.first(
    'INSERT INTO vaults (id,owner,destroy_key) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',
    id,
    s.actor,
    key,
  );
  if (inserted) {
    await s.tx.rows(
      'INSERT INTO vault_grants (vault,recipient,writable,history) VALUES ($1,$2,true,true)',
      id,
      s.actor,
    );
    await audit(s, id, 'create');
  }
  const v = await lockVault(s, id);
  requireThat(v.owner === s.actor && (id === s.actor || v.destroyKey === key), 409);
  return { ok: true };
}
