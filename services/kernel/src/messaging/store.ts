import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import {
  MESSAGING_BODY_LIMIT,
  MESSAGING_HISTORY_PAGE,
  MESSAGING_INBOX_PAGE,
  MESSAGING_MEMBER_LIMIT,
  MESSAGING_TITLE_LIMIT,
  MessagingError,
  requireMessagingText,
  type Membership,
  type Message,
  type MessagingMember,
  type MessagingSignal,
} from './contract.ts';

type ConversationRow = {
  id: string;
  kind: 'direct' | 'group';
  title: string | null;
  title_author_id: string | null;
  owner_account_id: string | null;
  direct_first: string | null;
  direct_second: string | null;
  direct_state: 'pending' | 'open' | 'closed' | null;
  accepted: boolean;
  position: string;
};

type MemberRow = {
  account_id: string;
  state: Membership;
  membership_id: string;
  activity_at: Date;
  first_position: string;
  read_position: string;
  read_message_id: string | null;
  own_total: string;
  own_total_at_read: string;
};

type ViewerRow = ConversationRow & MemberRow;
type InboxRow = ViewerRow & {
  message_id: string | null;
  message_sender: string | null;
  message_body: string | null;
  message_created_at: Date | null;
};

type MessageRow = {
  id: string;
  position: string;
  sender_account_id: string | null;
  body: string | null;
  created_at: Date | null;
};

type Send = { clientMessageId: string; body: string };
export type InboxCursor = Readonly<{ at: string; conversationId: string }>;

export type PreferMessagingOwner = (candidates: readonly string[]) => Promise<string | undefined>;

type MessagingWritePorts = {
  requireAccounts(accountIds: readonly string[]): Promise<void>;
  signal(change: MessagingSignal): Promise<void>;
  preferOwner: PreferMessagingOwner;
};

const notFound = () => new MessagingError('not_found');
const conflict = () => new MessagingError('conflict');
const invalidCursor = () => new MessagingError('invalid_cursor');

function projectMessage(row: MessageRow): Message {
  return {
    id: row.id,
    senderAccountId: row.sender_account_id,
    body: row.body,
    createdAt: row.created_at?.toISOString() ?? null,
  };
}

function peer(row: ConversationRow, accountId: string) {
  return row.direct_first === accountId ? row.direct_second : row.direct_first;
}

function readState(row: ViewerRow) {
  const canRead = row.state === 'active' && (row.kind === 'group' || row.accepted);
  const unread =
    Number(row.position) - Number(row.read_position) - (Number(row.own_total) - Number(row.own_total_at_read));
  return { readThroughMessageId: canRead ? row.read_message_id : null, unreadCount: canRead ? unread : 0 };
}

function summary(row: ViewerRow, latestMessage: Message | null) {
  const state = row.kind === 'group' ? (row.state === 'active' ? 'open' : 'pending') : row.direct_state!;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    titleAuthorId: row.title_author_id,
    ownerAccountId: row.owner_account_id,
    peerAccountId: peer(row, row.account_id),
    state,
    membership: row.state,
    membershipId: row.membership_id,
    updatedAt: row.activity_at.toISOString(),
    latestMessage,
    ...readState(row),
  };
}

const inboxProjection = `
  SELECT c.*, m.*, latest.id AS message_id, latest.sender_account_id AS message_sender,
    latest.body AS message_body, latest.created_at AS message_created_at
  FROM messaging.member m
  JOIN messaging.conversation c ON c.id = m.conversation_id
  LEFT JOIN LATERAL (
    SELECT id, sender_account_id, body, created_at FROM messaging.message
    WHERE conversation_id = c.id
      AND position >= CASE
        WHEN m.state = 'active' AND (c.kind = 'group' OR c.accepted) THEN m.first_position
        WHEN c.direct_state = 'pending' THEN 1
        ELSE c.position + 1
      END
    ORDER BY position DESC LIMIT 1
  ) latest ON true
`;

function projectedInboxRow(row: InboxRow) {
  const latest = row.message_id
    ? {
        id: row.message_id,
        senderAccountId: row.message_sender,
        body: row.message_body,
        createdAt: row.message_created_at?.toISOString() ?? null,
      }
    : null;
  return summary(row, latest);
}

export class MessagingStore {
  constructor(
    private readonly db: Pick<PoolClient, 'query'>,
    private readonly viewer: string,
    private readonly writes?: MessagingWritePorts,
  ) {}

  async inbox(after?: InboxCursor) {
    const { rows } = await this.db.query<InboxRow>(
      `${inboxProjection}
       WHERE m.account_id = $1 AND ($2::timestamptz IS NULL OR
         (m.activity_at, m.conversation_id) < ($2::timestamptz, $3::uuid))
       ORDER BY m.activity_at DESC, m.conversation_id DESC LIMIT $4`,
      [this.viewer, after?.at ?? null, after?.conversationId ?? null, MESSAGING_INBOX_PAGE + 1],
    );
    const visible = rows.slice(0, MESSAGING_INBOX_PAGE);
    const last = visible.at(-1);
    return {
      items: visible.map(projectedInboxRow),
      next:
        last && rows.length > visible.length ? { at: last.activity_at.toISOString(), conversationId: last.id } : null,
    };
  }

  async detail(conversationId: string) {
    const {
      rows: [row],
    } = await this.db.query<InboxRow>(`${inboxProjection} WHERE m.account_id = $1 AND c.id = $2`, [
      this.viewer,
      conversationId,
    ]);
    if (!row) throw notFound();
    const { rows } = await this.db.query<MessagingMember>(
      `SELECT account_id AS "accountId", membership_id AS "membershipId", state AS membership FROM messaging.member
       WHERE conversation_id = $1
         AND ($2 OR account_id = $3 OR ($4 AND state = 'active') OR account_id = $5)
       ORDER BY member_since, account_id LIMIT $6`,
      [
        conversationId,
        row.kind === 'direct' || row.owner_account_id === this.viewer,
        this.viewer,
        row.state === 'active',
        row.owner_account_id,
        MESSAGING_MEMBER_LIMIT,
      ],
    );
    return { ...projectedInboxRow(row), members: rows };
  }

  async history(conversationId: string, cursor: { before?: string; after?: string }) {
    const member = await this.viewerRow(conversationId);
    this.requireHistory(member);
    const forward = cursor.after !== undefined;
    const anchorId = cursor.before ?? cursor.after;
    const anchor = anchorId && anchorId !== 'start' ? await this.position(member, anchorId) : null;
    const comparison = forward ? '>' : '<';
    const order = forward ? 'ASC' : 'DESC';
    const { rows } = await this.db.query<MessageRow>(
      `SELECT id, position, sender_account_id, body, created_at
       FROM messaging.message
       WHERE conversation_id = $1 AND position >= $2
         AND position ${comparison} $3
       ORDER BY position ${order} LIMIT $4`,
      [
        conversationId,
        member.first_position,
        anchor ?? (forward ? Number(member.first_position) - 1 : Number(member.position) + 1),
        MESSAGING_HISTORY_PAGE + 1,
      ],
    );
    const items = rows.slice(0, MESSAGING_HISTORY_PAGE).map(projectMessage);
    return { items, nextCursor: rows.length > items.length ? items.at(-1)!.id : null };
  }

  async findDirect(accountId: string) {
    if (accountId === this.viewer) throw new MessagingError('invalid_request');
    const {
      rows: [existing],
    } = await this.db.query<{ id: string }>(
      'SELECT id FROM messaging.conversation WHERE direct_first = $1 AND direct_second = $2',
      [this.viewer, accountId].sort(),
    );
    if (!existing) throw notFound();
    return this.detail(existing.id);
  }

  async openDirect(accountId: string, input: Send) {
    if (accountId === this.viewer) throw new MessagingError('invalid_request');
    const body = requireMessagingText(input.body, MESSAGING_BODY_LIMIT);
    const [first, second] = [this.viewer, accountId].sort();
    const {
      rows: [created],
    } = await this.db.query<{ id: string }>(
      `INSERT INTO messaging.conversation (id, kind, direct_first, direct_second, direct_state)
       VALUES ($1, 'direct', $2, $3, 'pending') ON CONFLICT (direct_first, direct_second) DO NOTHING RETURNING id`,
      [randomUUID(), first, second],
    );
    if (created) {
      await this.writes!.requireAccounts([this.viewer, accountId]);
      await this.addMember(created.id, this.viewer, 'active');
      await this.addMember(created.id, accountId, 'invited');
      const member = await this.viewerRow(created.id);
      const initial = await this.append(member, input.clientMessageId, body);
      return { entry: await this.detail(created.id), initialMessageId: initial.id };
    }

    // A conflicting start may have waited for the winning native commit. Read it in a fresh statement.
    const {
      rows: [existing],
    } = await this.db.query<{ id: string }>(
      `SELECT id FROM messaging.conversation WHERE direct_first = $1 AND direct_second = $2`,
      [first, second],
    );
    if (!existing) throw notFound();
    const member = await this.lockViewer(existing.id);
    await this.writes!.requireAccounts([this.viewer, accountId]);
    if (member.direct_state === 'closed' && !member.accepted) throw conflict();
    const initial = await this.replay(member, input.clientMessageId, body);
    return { entry: await this.detail(existing.id), initialMessageId: initial?.id ?? null };
  }

  async createGroup(titleInput: string, accountIds: readonly string[], key: string) {
    const title = requireMessagingText(titleInput, MESSAGING_TITLE_LIMIT);
    const requested = new Set(accountIds);
    if (requested.size !== accountIds.length || requested.has(this.viewer) || requested.size >= MESSAGING_MEMBER_LIMIT)
      throw new MessagingError('invalid_request');
    const id = randomUUID();
    const {
      rows: [created],
    } = await this.db.query<{ id: string }>(
      `INSERT INTO messaging.conversation (id, kind, title, owner_account_id, title_author_id, group_create_key)
       VALUES ($1, 'group', $2, $3, $3, $4)
       ON CONFLICT (title_author_id, group_create_key) DO NOTHING RETURNING id`,
      [id, title, this.viewer, key],
    );
    if (!created) {
      const {
        rows: [existing],
      } = await this.db.query<{ id: string }>(
        `SELECT id FROM messaging.conversation WHERE title_author_id = $1 AND group_create_key = $2`,
        [this.viewer, key],
      );
      if (!existing) throw notFound();
      await this.lockViewer(existing.id);
      await this.writes!.requireAccounts([this.viewer]);
      return this.detail(existing.id);
    }
    await this.writes!.requireAccounts([this.viewer, ...accountIds]);
    await this.addMember(id, this.viewer, 'active');
    if (accountIds.length) {
      await this.db.query(
        `INSERT INTO messaging.member (conversation_id, account_id, state)
         SELECT $1, invited, 'invited' FROM unnest($2::uuid[]) invited`,
        [id, accountIds],
      );
    }
    await this.writes!.signal({ kind: 'conversations', conversationIds: [id] });
    return this.detail(id);
  }

  async send(conversationId: string, input: Send & { membershipId: string }) {
    const viewer = await this.lockViewer(conversationId);
    this.requireHistory(viewer);
    if (viewer.membership_id !== input.membershipId) throw conflict();
    if (viewer.kind === 'direct' && viewer.direct_state !== 'open') throw conflict();
    const other = peer(viewer, this.viewer);
    await this.writes!.requireAccounts(other ? [this.viewer, other] : [this.viewer]);
    const body = requireMessagingText(input.body, MESSAGING_BODY_LIMIT);
    return (await this.replay(viewer, input.clientMessageId, body)) ?? this.append(viewer, input.clientMessageId, body);
  }

  async markRead(conversationId: string, messageId: string) {
    const viewer = await this.lockViewer(conversationId);
    this.requireHistory(viewer);
    await this.writes!.requireAccounts([this.viewer]);
    const through = await this.position(viewer, messageId);
    if (Number(through) <= Number(viewer.read_position)) return readState(viewer);
    const {
      rows: [sender],
    } = await this.db.query<{ sender_index: string }>(
      `SELECT sender_index FROM messaging.message WHERE sender_account_id = $1 AND conversation_id = $2
       AND position BETWEEN $3 AND $4 ORDER BY position DESC LIMIT 1`,
      [this.viewer, conversationId, viewer.first_position, through],
    );
    await this.db.query(
      `UPDATE messaging.member SET read_position = $3, read_message_id = $4, own_total_at_read = $5
       WHERE conversation_id = $1 AND account_id = $2`,
      [conversationId, this.viewer, through, messageId, sender?.sender_index ?? '0'],
    );
    await this.writes!.signal({ kind: 'read', conversationId, accountId: this.viewer });
    return readState({
      ...viewer,
      read_position: through,
      read_message_id: messageId,
      own_total_at_read: sender?.sender_index ?? '0',
    });
  }

  async accept(conversationId: string, membershipId: string) {
    const viewer = await this.lockViewer(conversationId);
    if (viewer.membership_id !== membershipId) throw conflict();
    if (viewer.state === 'active') {
      await this.writes!.requireAccounts([this.viewer]);
      return this.detail(conversationId);
    }

    const other = peer(viewer, this.viewer);
    if (viewer.kind === 'direct' && (viewer.direct_state !== 'pending' || !other)) throw conflict();
    await this.writes!.requireAccounts(other ? [this.viewer, other] : [this.viewer]);
    const position = viewer.kind === 'direct' ? 0 : Number(viewer.position);
    await this.db.query(
      `UPDATE messaging.member SET state = 'active', first_position = $3::bigint + 1, read_position = $3,
         activity_at = date_trunc('milliseconds', clock_timestamp()), member_since = clock_timestamp()
       WHERE conversation_id = $1 AND account_id = $2`,
      [conversationId, this.viewer, position],
    );
    if (other) {
      await this.db.query(`UPDATE messaging.conversation SET direct_state = 'open', accepted = true WHERE id = $1`, [
        conversationId,
      ]);
    }
    await this.writes!.signal({ kind: 'conversations', conversationIds: [conversationId] });
    return this.detail(conversationId);
  }

  async depart(conversationId: string, membershipId: string, invitation: boolean) {
    const viewer = await this.lockViewer(conversationId);
    if (viewer.membership_id !== membershipId || (viewer.state === 'invited') !== invitation) throw conflict();
    await this.writes!.requireAccounts([this.viewer]);
    await this.deleteMember(conversationId, this.viewer);
    const departedAccountIds = [this.viewer];

    if (viewer.kind === 'direct') {
      // Closing the invitation revokes disclosure. No participant can dispose of the sender's message.
      const { rows: invitations } = await this.db.query<{ account_id: string }>(
        "DELETE FROM messaging.member WHERE conversation_id = $1 AND state = 'invited' RETURNING account_id",
        [conversationId],
      );
      departedAccountIds.push(...invitations.map(({ account_id }) => account_id));
      await this.db.query(
        `UPDATE messaging.conversation c SET direct_state = 'closed',
           retired_at = CASE WHEN NOT EXISTS (SELECT 1 FROM messaging.member WHERE conversation_id = c.id)
                             THEN clock_timestamp() ELSE NULL END
         WHERE c.id = $1`,
        [conversationId],
      );
    } else if (viewer.owner_account_id === this.viewer) {
      departedAccountIds.push(...(await settleMessagingOwner(this.db, conversationId, this.writes!.preferOwner)));
    }
    await this.writes!.signal({ kind: 'conversations', conversationIds: [conversationId], departedAccountIds });
    return { ok: true as const };
  }

  async invite(conversationId: string, accountId: string) {
    const viewer = await this.lockViewer(conversationId);
    this.requireOwner(viewer);
    await this.writes!.requireAccounts([this.viewer, accountId]);
    const { rows } = await this.db.query<{ account_id: string }>(
      'SELECT account_id FROM messaging.member WHERE conversation_id = $1 LIMIT $2',
      [conversationId, MESSAGING_MEMBER_LIMIT],
    );
    if (rows.some((member) => member.account_id === accountId)) return this.detail(conversationId);
    if (rows.length === MESSAGING_MEMBER_LIMIT) throw conflict();
    await this.addMember(conversationId, accountId, 'invited');
    await this.writes!.signal({ kind: 'conversations', conversationIds: [conversationId] });
    return this.detail(conversationId);
  }

  async remove(conversationId: string, accountId: string) {
    if (accountId === this.viewer) throw new MessagingError('invalid_request');
    const viewer = await this.lockViewer(conversationId);
    this.requireOwner(viewer);
    await this.writes!.requireAccounts([this.viewer]);
    const result = await this.deleteMember(conversationId, accountId);
    if (result.rowCount)
      await this.writes!.signal({
        kind: 'conversations',
        conversationIds: [conversationId],
        departedAccountIds: [accountId],
      });
    return this.detail(conversationId);
  }

  async transfer(conversationId: string, accountId: string) {
    const viewer = await this.lockViewer(conversationId);
    this.requireOwner(viewer);
    const {
      rows: [member],
    } = await this.db.query<{ state: Membership }>(
      'SELECT state FROM messaging.member WHERE conversation_id = $1 AND account_id = $2',
      [conversationId, accountId],
    );
    if (member?.state !== 'active') throw notFound();
    await this.writes!.requireAccounts([this.viewer, accountId]);
    await this.db.query('UPDATE messaging.conversation SET owner_account_id = $2 WHERE id = $1', [
      conversationId,
      accountId,
    ]);
    await this.writes!.signal({ kind: 'conversations', conversationIds: [conversationId] });
    return this.detail(conversationId);
  }

  private deleteMember(conversationId: string, accountId: string) {
    return this.db.query('DELETE FROM messaging.member WHERE conversation_id = $1 AND account_id = $2', [
      conversationId,
      accountId,
    ]);
  }

  private requireOwner(viewer: ViewerRow) {
    if (viewer.kind !== 'group' || viewer.state !== 'active' || viewer.owner_account_id !== this.viewer)
      throw new MessagingError('forbidden');
  }

  private async viewerRow(conversationId: string) {
    const {
      rows: [row],
    } = await this.db.query<ViewerRow>(
      `SELECT c.*, m.* FROM messaging.conversation c JOIN messaging.member m ON m.conversation_id = c.id
       WHERE c.id = $1 AND m.account_id = $2`,
      [conversationId, this.viewer],
    );
    if (!row) throw notFound();
    return row;
  }

  private async lockViewer(conversationId: string) {
    const result = await this.db.query(
      `SELECT c.id FROM messaging.conversation c JOIN messaging.member m ON m.conversation_id = c.id
       WHERE c.id = $1 AND m.account_id = $2 FOR UPDATE OF c`,
      [conversationId, this.viewer],
    );
    if (result.rowCount !== 1) throw notFound();
    return this.viewerRow(conversationId);
  }

  private requireHistory(viewer: ViewerRow) {
    if (viewer.state !== 'active' || (viewer.kind === 'direct' && !viewer.accepted)) throw notFound();
  }

  private async position(viewer: ViewerRow, messageId: string) {
    const {
      rows: [anchor],
    } = await this.db.query<{ position: string }>(
      'SELECT position FROM messaging.message WHERE conversation_id = $1 AND id = $2 AND position >= $3',
      [viewer.id, messageId, viewer.first_position],
    );
    if (!anchor) throw invalidCursor();
    return anchor.position;
  }

  private async replay(viewer: ViewerRow, clientMessageId: string, body: string) {
    const {
      rows: [previous],
    } = await this.db.query<MessageRow>(
      `SELECT id, position, sender_account_id, body, created_at
       FROM messaging.message WHERE conversation_id = $1 AND sender_account_id = $2 AND client_message_id = $3`,
      [viewer.id, this.viewer, clientMessageId],
    );
    if (!previous) return null;
    if (Number(previous.position) < Number(viewer.first_position) || previous.body !== body) throw conflict();
    return projectMessage(previous);
  }

  private async append(viewer: ViewerRow, clientMessageId: string, body: string) {
    const {
      rows: [written],
    } = await this.db.query<MessageRow>(
      `WITH committed AS (
         UPDATE messaging.conversation SET position = position + 1 WHERE id = $1 RETURNING position
       ), entry AS (
         INSERT INTO messaging.message (conversation_id, position, id, sender_account_id, sender_index, client_message_id, body, created_at)
         SELECT $1, position, $2, $3, $4, $5, $6, date_trunc('milliseconds', clock_timestamp())
         FROM committed RETURNING id, position, sender_account_id, body, created_at
       ), inbox AS (
         UPDATE messaging.member m SET activity_at = GREATEST(m.activity_at, e.created_at),
           own_total = m.own_total + CASE WHEN account_id = $3 THEN 1 ELSE 0 END
         FROM entry e
         WHERE conversation_id = $1 AND (state = 'active' OR $7)
       )
       SELECT * FROM entry`,
      [
        viewer.id,
        randomUUID(),
        this.viewer,
        Number(viewer.own_total) + 1,
        clientMessageId,
        body,
        viewer.direct_state === 'pending',
      ],
    );
    if (!written) throw notFound();
    await this.writes!.signal({ kind: 'message', conversationId: viewer.id, messageId: written.id });
    return projectMessage(written);
  }

  private async addMember(conversationId: string, accountId: string, state: Membership) {
    await this.db.query('INSERT INTO messaging.member (conversation_id, account_id, state) VALUES ($1, $2, $3)', [
      conversationId,
      accountId,
      state,
    ]);
  }
}

/** The caller owns the conversation lock and has removed the departing owner. */
export async function settleMessagingOwner(
  db: Pick<PoolClient, 'query'>,
  conversationId: string,
  preferOwner: PreferMessagingOwner,
) {
  const { rows } = await db.query<{ account_id: string }>(
    `SELECT account_id FROM messaging.member
     WHERE conversation_id = $1 AND state = 'active' ORDER BY member_since, account_id LIMIT $2`,
    [conversationId, MESSAGING_MEMBER_LIMIT],
  );
  if (rows.length) {
    const candidates = rows.map(({ account_id }) => account_id);
    const replacement = (await preferOwner(candidates)) ?? candidates[0]!;
    await db.query('UPDATE messaging.conversation SET owner_account_id = $2 WHERE id = $1', [
      conversationId,
      replacement,
    ]);
    return [];
  }
  const { rows: invitations } = await db.query<{ account_id: string }>(
    'DELETE FROM messaging.member WHERE conversation_id = $1 RETURNING account_id',
    [conversationId],
  );
  await db.query(
    'UPDATE messaging.conversation SET owner_account_id = NULL, retired_at = clock_timestamp() WHERE id = $1',
    [conversationId],
  );
  return invitations.map(({ account_id }) => account_id);
}
