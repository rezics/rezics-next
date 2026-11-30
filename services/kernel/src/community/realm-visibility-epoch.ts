import type { AccessClient } from '../request/access.ts';

/** A source-change witness for directory continuations; no Realm or Space disclosure. */
export async function readRealmVisibilityEpoch(client: AccessClient): Promise<string | null> {
  const { rows } = await client.query<{ epoch: string }>(
    'SELECT epoch::text FROM community.realm_visibility_epoch WHERE singleton',
  );
  return rows[0]?.epoch ?? null;
}
