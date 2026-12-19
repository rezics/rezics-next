import { securityActivityKinds } from '@rezics/auth-contract';
import type { Pool } from 'pg';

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
  const result = await database.query<{ events: unknown }>(
    `SELECT COALESCE(a.events,'[]'::jsonb) AS events FROM "user" u
     LEFT JOIN auth_security_activity a ON u.id=a.account_id WHERE u.id=$1`,
    [accountId],
  );
  const data = result.rows[0]?.events;
  if (!Array.isArray(data) || data.length > 20) throw new Error('Activity unavailable');
  const events = data.map(project).sort((a, b) => (a.at > b.at ? -1 : a.at < b.at ? 1 : 0));
  return { account_id: accountId, events };
}
