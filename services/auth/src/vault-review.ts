import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { verifyInstallation } from './installation.ts';

const headers = { 'Cache-Control': 'private, no-store' };
const denied = () => new Response(null, { status: 403, headers });
const ok = () => new Response(null, { status: 204, headers });
type Input = Record<string, unknown>;

// Only Vault Web may create and consume a review, over the private authenticated channel.
// The public review ID identifies the transaction but cannot grant access to either service.
export async function reviewPairing(db: Pool, account: string, session: string, body: Input) {
  const { code, generation, review, callback } = body;
  if (
    typeof callback !== 'string' ||
    !callback ||
    callback.length > 2048 ||
    typeof code !== 'string' ||
    !/^[A-F0-9]{12}$/.test(code) ||
    typeof generation !== 'string' ||
    !generation ||
    generation.length > 512
  )
    return denied();
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([account, session, generation, code, callback]))
    .digest('base64url');
  if (review !== undefined) {
    if (typeof review !== 'string' || !/^[0-9a-f-]{36}$/.test(review)) return denied();
    // Only a completed installation-bound review can carry the optional Account handoff.
    // Consume both references in one statement. No caller-supplied correlation is accepted.
    const result = await db.query<{ handoff: string | null; deadline: Date | null }>(
      `WITH used AS (DELETE FROM auth_vault_review
      WHERE session_id=$1 AND review=$2 AND fingerprint=$3 AND approved AND expires_at>clock_timestamp()
      RETURNING session_id), existing AS MATERIALIZED (
        SELECT s.session_id,s.vault_handoff,s.vault_deadline FROM auth_installation_session s
        JOIN used USING(session_id) WHERE NOT s.temporary FOR UPDATE OF s
      )
      UPDATE auth_installation_session i SET vault_handoff=NULL,vault_deadline=NULL
      FROM existing e WHERE e.session_id=i.session_id
      RETURNING e.vault_handoff AS handoff,e.vault_deadline AS deadline`,
      [session, review, fingerprint],
    );
    const used = result.rows[0];
    if (!used) return denied();
    const response = ok();
    if (used.handoff && used.deadline && used.deadline.getTime() > Date.now()) {
      response.headers.set('X-Vault-Handoff', used.handoff);
      response.headers.set('X-Vault-Deadline', used.deadline.toISOString());
    }
    return response;
  }
  const policy = await db.query('SELECT 1 FROM auth_device_policy WHERE account_id=$1', [account]);
  if (!policy.rowCount) return ok();
  const id = randomUUID();
  const inserted = await db.query(
    `INSERT INTO auth_vault_review(session_id,review,fingerprint,suffix,callback,expires_at)
    SELECT session_id,$2,$3,$4,$5,clock_timestamp()+interval '5 minutes' FROM auth_installation_session
    JOIN auth_client c ON c.client_id='rezics-vault-web' AND c.first_party AND NOT c.disabled
      AND NOT c.erasure_fenced AND c."redirectUris" @> jsonb_build_array($5::text)
    WHERE session_id=$1 AND NOT temporary
    ON CONFLICT (session_id) DO UPDATE SET review=excluded.review,fingerprint=excluded.fingerprint,
      suffix=excluded.suffix,callback=excluded.callback,expires_at=excluded.expires_at,approved=false`,
    [session, id, fingerprint, code.slice(-4), callback],
  );
  return inserted.rowCount === 1 ? Response.json({ review: id }, { status: 202, headers }) : denied();
}

export async function confirmPairing(db: Pool, account: string, session: string, body: Input) {
  const { review, action, proof } = body;
  if (typeof review !== 'string' || !/^[0-9a-f-]{36}$/.test(review)) return denied();
  const row = (
    await db.query<{ installation_id: string; fingerprint: string; suffix: string; redirect: string }>(
      `
    SELECT s.installation_id,r.fingerprint,r.suffix,r.callback AS redirect
    FROM auth_vault_review r JOIN auth_installation_session s USING(session_id)
    JOIN auth_installation i ON i.id=s.installation_id
    JOIN auth_client c ON c.client_id='rezics-vault-web' AND c.first_party AND NOT c.disabled AND NOT c.erasure_fenced
    AND c."redirectUris" @> jsonb_build_array(r.callback)
    WHERE r.session_id=$1 AND r.review=$2 AND i.account_id=$3 AND NOT s.temporary AND NOT r.approved
      AND r.expires_at>clock_timestamp()`,
      [session, review, account],
    )
  ).rows[0];
  if (!row) return denied();
  const challenge = JSON.stringify([review, row.fingerprint]);
  if (action === 'inspect') return Response.json({ challenge, account, suffix: row.suffix }, { headers });
  if (action === 'cancel') {
    await db.query('DELETE FROM auth_vault_review WHERE session_id=$1 AND review=$2', [session, review]);
    return ok();
  }
  if (action !== 'confirm') return denied();
  try {
    if (verifyInstallation(account, 'vault-pair', challenge, proof) !== row.installation_id) return denied();
  } catch {
    return denied();
  }
  const target = new URL('/auth/vault/confirmed', row.redirect);
  target.searchParams.set('review', review);
  const result = await db.query(
    `UPDATE auth_vault_review SET approved=true
     WHERE session_id=$1 AND review=$2 AND NOT approved AND expires_at>clock_timestamp()`,
    [session, review],
  );
  return result.rowCount === 1 ? Response.json({ returnTo: target.href }, { headers }) : denied();
}
