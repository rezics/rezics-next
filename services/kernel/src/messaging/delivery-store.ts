import type { PoolClient } from 'pg';
import { MESSAGING_MEMBER_LIMIT, type MessagingSignal } from './contract.ts';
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

/** Called in the native source transaction after a real state change. */
export async function appendMessagingDelivery(
  client: Client,
  { conversationId, messageId, readAccountId, departedAccountIds = [] }: MessagingSignal,
): Promise<void> {
  if (
    departedAccountIds.length > MESSAGING_MEMBER_LIMIT ||
    new Set(departedAccountIds).size !== departedAccountIds.length ||
    (readAccountId !== undefined && (messageId !== null || departedAccountIds.length > 0))
  )
    throw new TypeError('Invalid Messaging delivery audience');
  await appendDelivery.run(client, {
    conversation_id: conversationId,
    message_id: messageId,
    read_account_id: readAccountId ?? null,
    departed_account_ids: [...departedAccountIds],
    retained_positions: retainedPositions,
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
