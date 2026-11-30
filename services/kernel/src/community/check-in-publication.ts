import type { AccessClient, Resource } from '../request/access.ts';
import { partitionOf } from '../route/route.ts';

/** The current Realm and its content Context belong to this exact Space. */
export async function readCheckInRealm(client: AccessClient, space: Resource, lock = false) {
  const { rows } = await client.query<{ realmId: string; contextId: string }>(
    `SELECT realm_id::text AS "realmId", context_id::text AS "contextId"
     FROM community.realm WHERE route = $1 AND space_id = $2 AND state = 'active'${lock ? ' FOR SHARE NOWAIT' : ''}`,
    [space.route, space.id],
  );
  return rows[0] ?? null;
}

export async function lockActiveCheckInSpace(client: AccessClient, { route, id }: Resource): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM community.space WHERE route = $1 AND space_id = $2 AND state = 'active' FOR SHARE NOWAIT`,
    [route, id],
  );
  return result.rowCount === 1;
}

/** A shared Context alone carries no authority from the selected Space. */
export async function readCheckInPublicationTime(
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
