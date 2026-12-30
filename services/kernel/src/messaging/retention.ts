import type { PoolClient } from 'pg';
import { MESSAGING_RETENTION_PAGE } from './contract.ts';
import { emitMessagingChange, eraseMessagingDelivery } from './delivery-store.ts';
import { settleMessagingOwner, type PreferMessagingOwner } from './store.ts';

type Connection = Pick<PoolClient, 'query'>;

/** Requires the native terminal Account obligation and the caller's writable transaction. */
export async function purgeMessagingAccountPage(
  client: Connection,
  route: number,
  accountId: string,
  preferOwner: PreferMessagingOwner,
) {
  const terminal = await client.query(
    `SELECT e.account_id FROM access.erasure e JOIN access.account a USING (route, account_id)
     WHERE e.route = $1 AND e.account_id = $2 AND a.state = 'deleted' AND a.authn_fenced FOR UPDATE OF e`,
    [route, accountId],
  );
  if (terminal.rows.length !== 1) throw new Error('Messaging erasure requires a committed Account tombstone');

  // Use the same room lock as membership writes before choosing the refresh audience.
  const { rows: redactedRooms } = await client.query<{ conversation_id: string }>(
    `WITH page AS MATERIALIZED (
       SELECT conversation_id, position FROM messaging.message
       WHERE sender_account_id = $1 ORDER BY conversation_id, position LIMIT $2
     ), rooms AS MATERIALIZED (
       SELECT id FROM messaging.conversation WHERE id IN (SELECT conversation_id FROM page)
       ORDER BY id FOR UPDATE
     ), redacted AS (
       UPDATE messaging.message m SET
         sender_account_id = NULL, sender_index = NULL, client_message_id = NULL, body = NULL, created_at = NULL
       FROM page JOIN rooms ON rooms.id = page.conversation_id
       WHERE (m.conversation_id, m.position) = (page.conversation_id, page.position)
     )
     SELECT id AS conversation_id FROM rooms`,
    [accountId, MESSAGING_RETENTION_PAGE],
  );
  if (redactedRooms.length) {
    await emitMessagingChange(client, {
      kind: 'conversations',
      conversationIds: redactedRooms.map(({ conversation_id }) => conversation_id),
      excludedAccountId: accountId,
    });
    return false;
  }

  const { rows: conversations } = await client.query<{
    id: string;
    kind: 'direct' | 'group';
    owner_account_id: string | null;
    title_author_id: string | null;
  }>(
    `WITH candidates AS (
       (SELECT conversation_id AS id FROM messaging.member WHERE account_id = $1 ORDER BY id LIMIT $2)
       UNION (SELECT id FROM messaging.conversation WHERE direct_first = $1 ORDER BY id LIMIT $2)
       UNION (SELECT id FROM messaging.conversation WHERE direct_second = $1 ORDER BY id LIMIT $2)
       UNION (SELECT id FROM messaging.conversation WHERE owner_account_id = $1 ORDER BY id LIMIT $2)
       UNION (SELECT id FROM messaging.conversation WHERE title_author_id = $1 ORDER BY id LIMIT $2)
     )
     SELECT c.id, c.kind, c.owner_account_id, c.title_author_id FROM messaging.conversation c
     JOIN (SELECT id FROM candidates ORDER BY id LIMIT $2) page USING (id)
     ORDER BY c.id FOR UPDATE OF c`,
    [accountId, MESSAGING_RETENTION_PAGE],
  );
  const departed = new Set<string>();
  for (const row of conversations) {
    await client.query('DELETE FROM messaging.member WHERE conversation_id = $1 AND account_id = $2', [
      row.id,
      accountId,
    ]);
    if (row.kind === 'direct') {
      const { rows: invitations } = await client.query<{ account_id: string }>(
        "DELETE FROM messaging.member WHERE conversation_id = $1 AND state = 'invited' RETURNING account_id",
        [row.id],
      );
      for (const invitation of invitations) departed.add(invitation.account_id);
      await client.query(
        `UPDATE messaging.conversation c SET direct_first = NULL, direct_second = NULL, direct_state = 'closed',
           retired_at = CASE WHEN NOT EXISTS (SELECT 1 FROM messaging.member WHERE conversation_id = c.id)
                             THEN COALESCE(retired_at, clock_timestamp()) ELSE NULL END
         WHERE c.id = $1`,
        [row.id],
      );
    } else {
      if (row.owner_account_id === accountId) {
        for (const invitee of await settleMessagingOwner(client, row.id, preferOwner)) departed.add(invitee);
      }
      if (row.title_author_id === accountId) {
        await client.query(
          `UPDATE messaging.conversation SET title = 'Group conversation', title_author_id = NULL, group_create_key = NULL
           WHERE id = $1`,
          [row.id],
        );
      }
    }
  }
  if (conversations.length > 0) {
    await emitMessagingChange(client, {
      kind: 'conversations',
      conversationIds: conversations.map(({ id }) => id),
      departedAccountIds: [...departed],
      excludedAccountId: accountId,
    });
    return false;
  }
  await eraseMessagingDelivery(client, accountId);
  return true;
}
