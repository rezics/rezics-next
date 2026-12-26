import { createCipheriv, createDecipheriv, generateKeyPairSync, randomBytes } from 'node:crypto';
import { profileAddress, releaseLabel, type Identity, type ManagedRelease } from '@rezics/vault/protocol';
import { hosted } from './access.ts';
import { create, requireThat, type Query, type Session } from './store.ts';

type Purpose = 'content' | 'authority';

function custody(purpose: Purpose) {
  const config = hosted();
  requireThat(config, 403);
  const { VAULT_RECOVERY_KEY: recovery, VAULT_AUTHORITY_KEY: authority } = process.env;
  requireThat(
    recovery &&
      authority &&
      [recovery, authority].every(
        (value) =>
          Buffer.from(value, 'base64url').length === 32 &&
          Buffer.from(value, 'base64url').toString('base64url') === value,
      ) &&
      new Set([recovery, authority, config.secret, config.pairingSecret, config.sessionSecret]).size === 5,
    503,
  );
  return Buffer.from(purpose === 'content' ? recovery : authority, 'base64url');
}

export function validateCustody() {
  // Validate the pair before a hosted service can advertise readiness.
  custody('content').fill(0);
}

function binding(profile: Identity, purpose: Purpose) {
  return Buffer.from(
    JSON.stringify(['rezics-vault-managed-v1', profile.account, profile.id, profile.protectionId, purpose]),
  );
}

function seal(profile: Identity, purpose: Purpose, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', custody(purpose), iv);
  cipher.setAAD(binding(profile, purpose));
  const bytes = Buffer.from(secret, 'base64url');
  try {
    return Buffer.concat([iv, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
  } finally {
    bytes.fill(0);
  }
}

// Only this transaction can allocate managed identities. A caller cannot
// designate an existing independent profile or supply a recovery envelope.
export async function provision(tx: Query, digest: string, account: string) {
  const fresh = await tx.first(
    `SELECT 1 FROM vault_sessions WHERE digest=$1 AND domain='managed' AND delegation IS NULL
    AND generation IS NOT NULL AND issued>clock_timestamp()-interval '10 minutes' AND released IS NULL FOR UPDATE`,
    digest,
  );
  requireThat(fresh, 401);
  if (await tx.first("SELECT 1 FROM vault_profiles WHERE account=$1 AND domain='managed'", account)) return false;
  const content = generateKeyPairSync('x25519').privateKey.export({ format: 'jwk' });
  const authority = generateKeyPairSync('ed25519').privateKey.export({ format: 'jwk' });
  const publicKey = Buffer.from(content.x!, 'base64url').toString('base64');
  const signingKey = Buffer.from(authority.x!, 'base64url').toString('base64');
  const profile: Identity = {
    account,
    id: await profileAddress('managed', publicKey, signingKey),
    publicKey,
    signingKey,
    protectionId: crypto.randomUUID(),
    wrappedKey: null,
    recovery: null,
    recoveryVerifier: null,
  };
  const inserted = await tx.first(
    `INSERT INTO vault_profiles(id,account,domain,public_key,signing_key,protection_id)
     VALUES ($1,$2,'managed',$3,$4,$5) ON CONFLICT (account,domain) DO NOTHING RETURNING id`,
    profile.id,
    account,
    publicKey,
    signingKey,
    profile.protectionId,
  );
  if (!inserted) return false;
  await tx.rows(
    'INSERT INTO vault_managed_keys(profile,content,authority) VALUES($1,$2,$3)',
    profile.id,
    seal(profile, 'content', content.d!),
    seal(profile, 'authority', authority.d!),
  );
  return true;
}

// The installation signs the ephemeral RSA public key in the request body.
// A database snapshot, a recovery key or an old sync session cannot issue a writer.
export async function release(
  s: Session,
  profile: Identity,
  digest: string,
  input: { recipient: string; destroyKey?: string; expected?: string; temporary: boolean },
  created: boolean,
): Promise<ManagedRelease> {
  requireThat(!input.expected || input.expected === profile.id, 409);
  const recipient = await crypto.subtle
    .importKey('spki', Buffer.from(input.recipient, 'base64'), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, [
      'encrypt',
    ])
    .catch(() => undefined);
  requireThat(recipient && (recipient.algorithm as RsaHashedKeyAlgorithm).modulusLength === 2048);
  const { tx, device, actor } = s;
  const secrets = await tx.first<{ content: Buffer; authority: Buffer }>(
    'SELECT content,authority FROM vault_managed_keys WHERE profile=$1',
    actor,
  );
  requireThat(secrets, 503);
  const encrypt = async (purpose: Purpose) => {
    const record = secrets[purpose];
    const cipher = createDecipheriv('aes-256-gcm', custody(purpose), record.subarray(0, 12));
    cipher.setAAD(binding(profile, purpose));
    cipher.setAuthTag(record.subarray(-16));
    const key = Buffer.concat([cipher.update(record.subarray(12, -16)), cipher.final()]);
    try {
      const label = releaseLabel(profile.account, device, actor, purpose);
      return Buffer.from(await crypto.subtle.encrypt({ name: 'RSA-OAEP', label }, recipient, key)).toString('base64');
    } finally {
      key.fill(0);
    }
  };
  if (created) {
    requireThat(input.destroyKey && !input.temporary, 409);
    await create(s, profile.protectionId, input.destroyKey);
  }
  const result = { created, profile, content: await encrypt('content'), authority: await encrypt('authority') };
  requireThat(
    await tx.first(
      `UPDATE vault_sessions SET released=clock_timestamp(),
       expires=CASE WHEN $2 THEN LEAST(expires,clock_timestamp()+interval '3 minutes') ELSE expires END
    WHERE digest=$1 AND expires>clock_timestamp() AND released IS NULL RETURNING digest`,
      digest,
      input.temporary,
    ),
    401,
  );
  await tx.rows('UPDATE vault_devices SET can_approve=true WHERE profile=$1 AND id=$2', actor, device);
  await tx.rows('INSERT INTO vault_managed_releases(profile,device) VALUES($1,$2)', actor, device);
  return result;
}
