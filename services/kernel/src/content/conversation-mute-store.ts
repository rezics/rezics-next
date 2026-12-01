import type { AccessClient } from '../request/access.ts';

export type ConversationMuteKey = Readonly<{ route: number; accountId: string; threadId: string }>;
type ConversationMuteOwner = Omit<ConversationMuteKey, 'threadId'>;
type ActiveMute = Readonly<{ mute_id: string; thread_id: string }>;

export async function pageActiveConversationMutes(
  client: AccessClient,
  owner: ConversationMuteOwner,
  limit: number,
  after: string | null,
): Promise<ActiveMute[]> {
  const result = await client.query<ActiveMute>(
    `SELECT mute_id, thread_id FROM content.conversation_notice_mute
     WHERE route=$1 AND account_id=$2 AND unmuted_at IS NULL
       AND mute_id > COALESCE($3::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
     ORDER BY mute_id LIMIT $4`,
    [owner.route, owner.accountId, after, limit],
  );
  return result.rows;
}

export async function findActiveConversationMute(
  client: AccessClient,
  owner: ConversationMuteOwner,
  muteId: string,
): Promise<string | undefined> {
  const result = await client.query<{ thread_id: string }>(
    `SELECT thread_id FROM content.conversation_notice_mute
     WHERE route=$1 AND account_id=$2 AND mute_id=$3 AND unmuted_at IS NULL`,
    [owner.route, owner.accountId, muteId],
  );
  return result.rows[0]?.thread_id;
}

/** Serialize the private choice with optional send finalization for this exact conversation. */
export async function lockConversationMute(client: AccessClient, key: ConversationMuteKey): Promise<void> {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('content.conversation-mute:' || $1::uuid::text || ':' || $2::uuid::text,0))",
    [key.accountId, key.threadId],
  );
}

export async function conversationMuteApplies(
  client: AccessClient,
  key: ConversationMuteKey,
  publishedAt?: Date,
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM content.conversation_notice_mute
     WHERE route=$1 AND account_id=$2 AND thread_id=$3
       AND (unmuted_at IS NULL OR unmuted_at >= $4::timestamptz)`,
    [key.route, key.accountId, key.threadId, publishedAt?.toISOString() ?? null],
  );
  return result.rowCount === 1;
}

/** An unmute leaves a cutoff so a late ordinary event cannot backfill the muted conversation. */
export async function writeConversationMute(
  client: AccessClient,
  key: ConversationMuteKey,
  muted: boolean,
  at: Date,
  expectedMuteId: string | null = null,
): Promise<void> {
  if (muted) {
    await client.query(
      `INSERT INTO content.conversation_notice_mute (route, account_id, thread_id)
       VALUES ($1,$2,$3)
       ON CONFLICT (route, account_id, thread_id) DO UPDATE SET unmuted_at=NULL, mute_id=EXCLUDED.mute_id
       WHERE conversation_notice_mute.unmuted_at IS NOT NULL`,
      [key.route, key.accountId, key.threadId],
    );
  } else {
    await client.query(
      `UPDATE content.conversation_notice_mute SET unmuted_at=$4::timestamptz
       WHERE route=$1 AND account_id=$2 AND thread_id=$3 AND unmuted_at IS NULL
         AND ($5::uuid IS NULL OR mute_id=$5)`,
      [key.route, key.accountId, key.threadId, at.toISOString(), expectedMuteId],
    );
  }
}

export async function deleteAccountConversationMutes(
  client: AccessClient,
  route: number,
  accountId: string,
  limit: number,
): Promise<number> {
  if (limit === 0) return 0;
  const result = await client.query(
    `WITH page AS MATERIALIZED (
       SELECT thread_id FROM content.conversation_notice_mute
       WHERE route=$1 AND account_id=$2 ORDER BY thread_id LIMIT $3 FOR UPDATE
     )
     DELETE FROM content.conversation_notice_mute AS mute USING page
     WHERE mute.route=$1 AND mute.account_id=$2 AND mute.thread_id=page.thread_id`,
    [route, accountId, limit],
  );
  return result.rowCount ?? 0;
}

export async function deleteExpiredConversationMutes(
  client: AccessClient,
  route: number,
  cutoff: Date,
  limit: number,
): Promise<number> {
  if (limit === 0) return 0;
  const result = await client.query(
    `WITH page AS MATERIALIZED (
       SELECT account_id, thread_id FROM content.conversation_notice_mute
       WHERE route=$1 AND unmuted_at<$2::timestamptz
       ORDER BY unmuted_at, account_id, thread_id LIMIT $3 FOR UPDATE
     )
     DELETE FROM content.conversation_notice_mute AS mute USING page
     WHERE mute.route=$1 AND mute.account_id=page.account_id AND mute.thread_id=page.thread_id`,
    [route, cutoff.toISOString(), limit],
  );
  return result.rowCount ?? 0;
}
