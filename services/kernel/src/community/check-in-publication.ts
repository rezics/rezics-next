import type { AccessClient, Resource } from '../request/access.ts';
import { partitionOf } from '../route/route.ts';

async function readCheckInRealm(client: AccessClient, realm: Resource, lock: boolean) {
  const { rows } = await client.query<{ realmId: string; contextId: string | null }>(
    `SELECT realm_id::text AS "realmId", context_id::text AS "contextId"
     FROM community.realm WHERE route = $1 AND realm_id = $2 AND state = 'active'${lock ? ' FOR SHARE NOWAIT' : ''}`,
    [realm.route, realm.id],
  );
  return rows[0] ?? null;
}

/** Hold the active Realm for attendance or XP until the writer finishes.
 * The caller must still check the account and Realm on this transaction. */
export async function lockCheckInRealm(client: AccessClient, realm: Resource): Promise<boolean> {
  return (await readCheckInRealm(client, realm, true)) !== null;
}

/** Capture the authorized Realm before admission locks its Context's home.
 * Only a fresh claim needs the publication check on the admitted writer. */
export async function prepareCheckInPublication(
  client: AccessClient,
  input: Readonly<{ realm: Resource; subjectId: string; accountId: string }>,
) {
  const { subjectId, accountId } = input;
  const realm = { route: input.realm.route, id: input.realm.id };
  const selected = await readCheckInRealm(client, realm, false);
  if (!selected?.contextId) return null;
  return {
    contextId: selected.contextId,
    async readPublicationTime(writer: AccessClient) {
      const current = await readCheckInRealm(writer, realm, true);
      if (!current || current.realmId !== selected.realmId || current.contextId !== selected.contextId) return null;
      return readCheckInPublicationTime(writer, { route: realm.route, realmId: current.realmId, subjectId, accountId });
    },
  } as const;
}

/** A shared Context alone carries no authority from the selected Realm. */
async function readCheckInPublicationTime(
  client: AccessClient,
  input: Readonly<{ route: number; realmId: string; subjectId: string; accountId: string }>,
): Promise<string | null> {
  const { route, realmId, subjectId, accountId } = input;
  const { rows } = await client.query<{ publishedAt: string }>(
    `SELECT to_char(basis.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "publishedAt"
     FROM community.publication_head h
     JOIN community.publication p ON p.route = h.route AND p.publication_id = h.publication_id
       AND p.realm_id = h.realm_id AND p.subject_id = h.subject_id AND p.verdict = 'adopt'
     JOIN editorial.write_basis basis ON basis.partition_no = $5
       AND basis.transaction_id = p.recorded_transaction_id
       AND basis.principal_kind = 'account' AND basis.principal_id = p.actor AND basis.requested_by IS NULL
     JOIN access.account publisher
       ON publisher.route = get_byte(uuid_send(p.actor), 10) * 256 + get_byte(uuid_send(p.actor), 11)
       AND publisher.account_id = p.actor AND publisher.kind = 'actor'
     WHERE h.route = $1 AND h.realm_id = $2 AND h.subject_id = $3 AND h.verdict = 'adopt'
       AND p.actor <> $4
     FOR SHARE OF h, p NOWAIT`,
    [route, realmId, subjectId, accountId, partitionOf(route)],
  );
  return rows[0]?.publishedAt ?? null;
}
