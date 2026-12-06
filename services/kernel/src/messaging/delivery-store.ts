import type { PoolClient } from 'pg';
import { MESSAGING_MEMBER_LIMIT, MESSAGING_RETENTION_PAGE, type MessagingSignal } from './contract.ts';
import {
  openMessagingDeliveryCursor,
  sealMessagingDeliveryCursor,
  type MessagingDeliveryKeys,
} from './delivery-cursor.ts';
import appendDelivery from './delivery-append.sql';
import readDelivery from './delivery-read.sql';
import setDeliveryNotifications from './delivery-notifications-set.sql';
import eraseDelivery from './delivery-erase.sql';
import type { MessagingDeliveryChange, MessagingDeliveryPage } from './delivery-poll.ts';

export const MESSAGING_DELIVERY_PAGE_SIZE = 32;
const retainedPositions = 512;
type Client = Pick<PoolClient, 'query'>;

/** Publish the durable refresh and hint. Local callers may wake the returned recipients after commit. */
export async function emitMessagingChange(client: Client, change: MessagingSignal, { returnRecipients = false } = {}) {
  const conversationIds = change.kind === 'conversations' ? change.conversationIds : [change.conversationId];
  const departedAccountIds = change.kind === 'conversations' ? (change.departedAccountIds ?? []) : [];
  if (
    conversationIds.length > MESSAGING_RETENTION_PAGE ||
    departedAccountIds.length > conversationIds.length * MESSAGING_MEMBER_LIMIT
  )
    throw new TypeError('Invalid Messaging delivery audience');
  const messageId = change.kind === 'message' ? change.messageId : null;
  const recipients = await appendDelivery.run(client, {
    conversation_id: change.kind === 'conversations' ? null : change.conversationId,
    refresh_ids: change.kind === 'conversations' ? [...change.conversationIds] : [],
    message_id: messageId,
    read_account_id: change.kind === 'read' ? change.accountId : null,
    excluded_account_id: change.kind === 'conversations' ? (change.excludedAccountId ?? null) : null,
    departed_account_ids: [...departedAccountIds],
    retained_positions: retainedPositions,
    recipient_limit: returnRecipients ? conversationIds.length * MESSAGING_MEMBER_LIMIT : 0,
  });
  await client.query('SELECT pg_notify($1, payload) FROM unnest($2::text[]) AS payload', [
    'rezics_messaging_change',
    conversationIds.map((conversationId) => JSON.stringify({ conversationId, messageId })),
  ]);
  return recipients.map(({ account_id }) => {
    if (account_id === null) throw new Error('Messaging delivery append omitted the recipient');
    return account_id;
  });
}

export class InvalidMessagingDeliveryCursor extends Error {}
export type NativeMessagingDeliveryPage = Omit<MessagingDeliveryPage, 'changes' | 'reset'> &
  Readonly<{ changes: MessagingDeliveryChange[]; reset: boolean; notificationsEnabled: boolean }>;

export async function readMessagingDelivery(
  client: Client,
  keys: MessagingDeliveryKeys,
  accountId: string,
  after: string | undefined,
): Promise<NativeMessagingDeliveryPage> {
  const afterPosition = after === undefined ? null : openMessagingDeliveryCursor(keys, accountId, after);
  if (after !== undefined && afterPosition === null) throw new InvalidMessagingDeliveryCursor();
  const rows = await readDelivery.run(client, {
    account_id: accountId,
    after: afterPosition,
    retained_positions: retainedPositions,
    page_limit: MESSAGING_DELIVERY_PAGE_SIZE,
  });
  const head = rows[0];
  if (!head || head.head_position === null) throw new Error('Messaging delivery query omitted the recipient head');
  const headPosition = head.head_position;
  const reset =
    afterPosition !== null &&
    (BigInt(afterPosition) > BigInt(headPosition) ||
      BigInt(afterPosition) < BigInt(headPosition) - BigInt(retainedPositions));
  const cursorPosition = reset || afterPosition === null ? headPosition : (rows.at(-1)?.seen_position ?? afterPosition);
  const changes: MessagingDeliveryChange[] = [];
  for (const row of rows) {
    if (row.visible_kind === 'conversations') changes.push({ kind: 'conversations' });
    if (row.visible_kind === 'read' && row.conversation_id)
      changes.push({ kind: 'read', conversationId: row.conversation_id });
    if (row.visible_kind === 'message' && row.conversation_id && row.message_id)
      changes.push({
        kind: 'message',
        conversationId: row.conversation_id,
        messageId: row.message_id,
        notify: row.notify === true,
      });
  }
  return {
    cursor:
      after && cursorPosition === afterPosition ? after : sealMessagingDeliveryCursor(keys, accountId, cursorPosition),
    changes,
    hasMore: cursorPosition !== headPosition,
    reset,
    notificationsEnabled: head.notification_enabled === true,
  };
}

export async function setMessagingDeliveryNotifications(
  client: Client,
  accountId: string,
  enabled: boolean,
): Promise<boolean> {
  const row = await setDeliveryNotifications.run(client, { account_id: accountId, enabled });
  if (!row) throw new Error('Messaging notification preference was not written');
  return row.notify === true;
}

export async function eraseMessagingDelivery(client: Client, accountId: string): Promise<void> {
  await eraseDelivery.run(client, { account_id: accountId });
}
