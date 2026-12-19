import { securityActivityKinds } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import type { SecurityCursorBinding } from './security-cursor.ts';

function project(entry: unknown) {
  if (!entry || typeof entry !== 'object' || !('kind' in entry) || !('at' in entry))
    throw new Error('Activity unavailable');
  const kind = securityActivityKinds.find((candidate) => candidate === entry.kind);
  const { at } = entry;
  if (!kind || typeof at !== 'string' || !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== at)
    throw new Error('Activity unavailable');
  return { kind, at };
}

export async function securityActivity(database: Pool, accountId: string) {
  const result = await database.query<{ events: unknown; revision: string | null; unreviewed: boolean }>(
    `SELECT COALESCE(a.events,'[]'::jsonb) AS events, a.revision::text, COALESCE(a.unreviewed,false) AS unreviewed
       FROM "user" u
     LEFT JOIN auth_security_activity a ON u.id=a.account_id WHERE u.id=$1`,
    [accountId],
  );
  const data = result.rows[0]?.events;
  if (!Array.isArray(data) || data.length > 20) throw new Error('Activity unavailable');
  const events = data.map(project).sort((a, b) => (a.at > b.at ? -1 : a.at < b.at ? 1 : 0));
  const { revision, unreviewed } = result.rows[0]!;
  return { account_id: accountId, events, revision, unreviewed };
}

export async function securityActivityPending(database: Pool, accountId: string) {
  const result = await database.query<{ unreviewed: boolean }>(
    'SELECT unreviewed FROM auth_security_activity WHERE account_id=$1',
    [accountId],
  );
  return result.rows[0]?.unreviewed ?? false;
}

// Never acknowledge an account supplied by the caller or a newer snapshot.
// A repeated acknowledgement of the same revision has no additional effect.
export async function reviewSecurityActivity(database: Pool, binding: SecurityCursorBinding, revision: string) {
  const result = await database.query(
    `WITH live AS MATERIALIZED (
      SELECT public.auth_erasure_admit(s."userId") FROM session s
       WHERE s.id=$1 AND s."userId"=$2 AND s."clientId"=$3 AND s."authnEpoch"=$4 AND s."expiresAt">clock_timestamp()
       FOR SHARE OF s
    )
    UPDATE auth_security_activity SET unreviewed=false
      WHERE account_id=$2 AND revision=$5::uuid AND EXISTS(SELECT FROM live)`,
    [binding.sessionId, binding.accountId, binding.clientId, binding.epoch, revision],
  );
  if (result.rowCount !== 1) throw Object.assign(new Error('Security activity changed'), { status: 409 });
  return { account_id: binding.accountId, revision, unreviewed: false };
}
