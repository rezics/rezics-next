import { expect, test } from 'bun:test';
import { withConnection } from '../../src/database/pool.ts';
import { openMessagingDeliveryCursor } from '../../src/messaging/delivery-cursor.ts';
import {
  emitMessagingChange,
  readMessagingDelivery,
  setMessagingDeliveryNotifications,
} from '../../src/messaging/delivery-store.ts';
import { MessagingStore } from '../../src/messaging/store.ts';
import { newId } from '../../src/route/route.ts';
import { assertGrowth, measure, openGrowthDatabase, type GrowthSample } from '../support/growth.ts';

test('native Messaging send, replay and delivery stay bounded as unrelated inboxes grow', async () => {
  const db = await openGrowthDatabase();
  try {
    const sender = newId(1);
    const recipient = newId(2);
    const conversationId = crypto.randomUUID();
    const membershipId = crypto.randomUUID();
    const keys = { current: 1, keys: new Map([[1, crypto.getRandomValues(new Uint8Array(32))]]) };
    await db.admin.query(
      `INSERT INTO messaging.conversation (id, kind, title, owner_account_id)
       VALUES ($1, 'group', 'Group conversation', $2)`,
      [conversationId, sender],
    );
    await db.admin.query(
      `INSERT INTO messaging.member (conversation_id, account_id, membership_id, state)
       VALUES ($1, $2, $3, 'active'), ($1, $4, gen_random_uuid(), 'active')`,
      [conversationId, sender, membershipId, recipient],
    );
    await withConnection(db.pool, (client) => setMessagingDeliveryNotifications(client, recipient, true));

    const read = (cursor?: string) =>
      withConnection(db.pool, (client) => readMessagingDelivery(client, keys, recipient, cursor));
    const send = (clientMessageId: string) =>
      withConnection(db.pool, async (client) => {
        const recipients: string[] = [];
        const store = new MessagingStore(client, sender, {
          async requireAccounts(ids) {
            expect(ids).toEqual([sender]);
          },
          async signal(change) {
            recipients.push(...(await emitMessagingChange(client, change, { returnRecipients: true })));
          },
          async preferOwner() {
            throw new Error('Sending a message does not transfer ownership');
          },
        });
        await client.query('BEGIN');
        try {
          const message = await store.send(conversationId, { clientMessageId, membershipId, body: 'Fixed message' });
          await client.query('COMMIT');
          return { message, recipients: recipients.sort() };
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      });

    const writes: GrowthSample[] = [];
    const replays: GrowthSample[] = [];
    const reads: GrowthSample[] = [];
    const warm = await send(crypto.randomUUID());
    expect(warm.recipients).toEqual([sender, recipient].sort());
    let cursor = (await read()).cursor;
    let previous = 0;
    for (const scale of [64, 512, 4096]) {
      const noise = [conversationId, previous + 1, scale];
      await db.admin.query(
        `INSERT INTO messaging.conversation (id, kind, title, position)
         SELECT md5($1 || '-conversation-' || n)::uuid, 'group', 'Group conversation', 8
         FROM generate_series($2::int, $3::int) n`,
        noise,
      );
      await db.admin.query(
        `INSERT INTO messaging.member (conversation_id, account_id, state, own_total)
         SELECT md5($1 || '-conversation-' || n)::uuid, md5($1 || '-recipient-' || n)::uuid, 'active', 8
         FROM generate_series($2::int, $3::int) n`,
        noise,
      );
      await db.admin.query(
        `INSERT INTO messaging.message
           (conversation_id, position, id, sender_account_id, sender_index, client_message_id, body, created_at)
         SELECT md5($1 || '-conversation-' || n)::uuid, pos, gen_random_uuid(),
                md5($1 || '-recipient-' || n)::uuid, pos, gen_random_uuid(), 'Unrelated message', now()
         FROM generate_series($2::int, $3::int) n CROSS JOIN generate_series(1, 8) pos`,
        noise,
      );
      await db.admin.query(
        `WITH heads AS (
           INSERT INTO messaging.delivery_head (account_id, position)
           SELECT md5($1 || '-recipient-' || n)::uuid, 8 FROM generate_series($2::int, $3::int) n
           RETURNING account_id
         )
         INSERT INTO messaging.delivery_change (account_id, position, kind)
         SELECT account_id, pos, 'conversations' FROM heads CROSS JOIN generate_series(1, 8) pos`,
        noise,
      );
      previous = scale;
      await db.admin.query(
        'ANALYZE messaging.conversation, messaging.member, messaging.message, messaging.delivery_head, messaging.delivery_change',
      );

      const clientMessageId = crypto.randomUUID();
      const written = await measure(db, () => send(clientMessageId));
      expect(written.value.recipients).toEqual([sender, recipient].sort());
      writes.push({ scale, cost: written.cost });
      const replayed = await measure(db, () => send(clientMessageId));
      expect(replayed.value).toEqual({ message: written.value.message, recipients: [] });
      replays.push({ scale, cost: replayed.cost });
      const delivered = await measure(db, () => read(cursor));
      expect(delivered.value).toMatchObject({
        changes: [{ kind: 'message', conversationId, messageId: written.value.message.id, notify: true }],
        hasMore: false,
        reset: false,
        notificationsEnabled: true,
      });
      expect(BigInt(openMessagingDeliveryCursor(keys, recipient, delivered.value.cursor)!)).toBe(
        BigInt(openMessagingDeliveryCursor(keys, recipient, cursor)!) + 1n,
      );
      cursor = delivered.value.cursor;
      reads.push({ scale, cost: delivered.cost });
    }
    for (const samples of [writes, replays, reads]) {
      assertGrowth(samples, { rows: 'constant', blocks: 'logarithmic', statements: 'constant' });
    }
    const report = (samples: GrowthSample[]) =>
      samples.map(({ scale, cost: { rows, blocks, statements } }) => ({ scale, rows, blocks, statements }));
    console.info(
      'Messaging delivery growth',
      JSON.stringify({ writes: report(writes), replays: report(replays), reads: report(reads) }),
    );
  } finally {
    await db.close();
  }
}, 90_000);
