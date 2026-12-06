import { expect, spyOn, test } from 'bun:test';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { withConnection } from '../../src/database/pool.ts';
import deliveryAppend from '../../src/messaging/delivery-append.sql';
import { openMessagingDeliveryCursor, sealMessagingDeliveryCursor } from '../../src/messaging/delivery-cursor.ts';
import { messagingDeliveryPollFor } from '../../src/messaging/delivery-poll.ts';
import deliveryRead from '../../src/messaging/delivery-read.sql';
import { emitMessagingChange, type NativeMessagingDeliveryPage } from '../../src/messaging/delivery-store.ts';
import { createNativeContentSystemWithWriteRateOverrides, nativeGrantor } from '../content/support/native-system.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const prefix = '/v1/messaging';
const conversations = `${prefix}/conversations`;
const gate = 'gate:messaging';
const pageSize = 32;
const retainedPositions = 512;
const deliveryReadSql = deliveryRead['~standard'].query.text;
const deliveryAppendSql = deliveryAppend['~standard'].query.text;

type Viewer = { bearer: string };
type Conversation = { id: string; membershipId: string };
type Message = { id: string };

function changesPath(after?: string, wait = false) {
  if (after === undefined) return `${prefix}/changes`;
  return `${prefix}/changes?${new URLSearchParams({ after, wait: String(wait) })}`;
}

function sendInput(membershipId: string, body: string) {
  return { membershipId, body, clientMessageId: crypto.randomUUID() };
}

function messageChange(conversationId: string, messageId: string, notify: boolean) {
  return { kind: 'message' as const, conversationId, messageId, notify };
}

test('Messaging devices resume in order, share unread state, and stop receiving after exit or revocation', async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated Kernel template');
  const system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL },
    JSON.stringify({ 'new-account': { write: { maximum: 1000, seconds: 3600 } } }),
  );
  const { pool } = system.database;
  const { author: sender, other: phone, moderator: outsider } = system.actors;
  const recipientId = phone.actor.accountId;

  function handle(viewer: Viewer, path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: unknown) {
    return system.kernel.handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          authorization: `Bearer ${viewer.bearer}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  }

  async function json<T = unknown>(
    viewer: Viewer,
    path: string,
    status = 200,
    method: 'GET' | 'POST' | 'PUT' = 'GET',
    body?: unknown,
  ): Promise<T> {
    const response = await handle(viewer, path, method, body);
    const raw = await response.text();
    expect(response.status, raw).toBe(status);
    if (path.startsWith(prefix)) expect(response.headers.get('cache-control'), path).toBe('private, no-store');
    return JSON.parse(raw) as T;
  }

  const sync = (viewer: Viewer, after?: string, wait?: boolean) =>
    json<NativeMessagingDeliveryPage>(viewer, changesPath(after, wait));

  async function pollAcross<T>(
    viewer: Viewer,
    cursor: string,
    transition: (observer: ReturnType<typeof observeSql>) => Promise<T>,
  ) {
    const observer = observeSql(pool);
    const firstRead = observer.hold({ statement: deliveryReadSql }, 'after');
    const pending = handle(viewer, changesPath(cursor, true));
    try {
      await Promise.race([
        firstRead.entered,
        pending.then((response) => {
          throw new Error(`Messaging wait missed its first snapshot: ${response.status}`);
        }),
      ]);
      const result = await transition(observer);
      firstRead.release();
      const response = await pending;
      const reads = observer.records.filter(({ statement }) => statement === deliveryReadSql).length;
      return { result, response, reads };
    } finally {
      firstRead.release();
      await pending.catch(() => {});
      await observer.close();
    }
  }

  const wake = spyOn(messagingDeliveryPollFor(pool), 'wake');
  try {
    await installIdentityGrants(pool, PLATFORM_RESOURCE.id, sender.actor.accountId, [gate]);
    await installIdentityGrants(pool, PLATFORM_RESOURCE.id, recipientId, [gate]);
    await installIdentityGrants(pool, PLATFORM_RESOURCE.id, outsider.actor.accountId, ['gate:any']);
    expect(await json(outsider, changesPath(), 403)).toMatchObject({ code: 'platform_closed' });

    // A second device signs in through ordinary Auth and keeps its own feed cursor.
    const desktop = await system.auth.issue({
      accountId: recipientId,
      clientId: system.auth.ordinaryClient.id,
      scopes: system.auth.ordinaryScopes,
    });
    const direct = await json<Conversation>(sender, `${conversations}/direct`, 200, 'POST', {
      accountId: recipientId,
      body: 'Opening request',
      clientMessageId: crypto.randomUUID(),
    });
    const directPath = `${conversations}/${direct.id}`;
    const directInvite = await json<Conversation>(phone, directPath);
    await json(phone, `${directPath}/accept`, 200, 'POST', { membershipId: directInvite.membershipId });

    const group = await json<Conversation>(sender, `${conversations}/group`, 200, 'POST', {
      title: 'Delivery room',
      accountIds: [recipientId],
    });
    const groupPath = `${conversations}/${group.id}`;
    const groupInvite = await json<Conversation>(phone, groupPath);
    await json(phone, `${groupPath}/accept`, 200, 'POST', { membershipId: groupInvite.membershipId });

    // A cursorless sync starts at the current head. Optional alerts start disabled.
    const initial = await sync(phone);
    expect(initial).toEqual({
      cursor: expect.any(String),
      changes: [],
      hasMore: false,
      reset: false,
      notificationsEnabled: false,
    });
    const silent = await json<Message>(
      sender,
      `${directPath}/messages`,
      200,
      'POST',
      sendInput(direct.membershipId, 'Before opting in'),
    );
    expect((await sync(phone, initial.cursor)).changes).toEqual([messageChange(direct.id, silent.id, false)]);
    for (const viewer of [phone, sender]) {
      expect(await json(viewer, `${prefix}/notificationPreference`, 200, 'PUT', { enabled: true })).toEqual({
        enabled: true,
      });
    }
    const phoneHead = await sync(phone);
    const desktopHead = await sync(desktop);
    const senderHead = await sync(sender);
    expect(desktopHead.notificationsEnabled).toBe(true);

    // Replay exact client intents. Committed locators must appear once across page boundaries.
    const input = sendInput(direct.membershipId, 'Incoming direct message');
    const sent = await json<Message>(sender, `${directPath}/messages`, 200, 'POST', input);
    expect(await json(sender, `${directPath}/messages`, 200, 'POST', input)).toEqual(sent);
    const expected = [messageChange(direct.id, sent.id, true)];
    for (let index = 0; index < pageSize; index++) {
      const groupInput = sendInput(group.membershipId, `Incoming group message ${index + 1}`);
      const message = await json<Message>(sender, `${groupPath}/messages`, 200, 'POST', groupInput);
      if (index === 0) expect(await json(sender, `${groupPath}/messages`, 200, 'POST', groupInput)).toEqual(message);
      expected.push(messageChange(group.id, message.id, true));
    }
    const phonePage = await sync(phone, phoneHead.cursor, true);
    expect(phonePage).toMatchObject({ changes: expected.slice(0, pageSize), hasMore: true, reset: false });
    const desktopPage = await sync(desktop, desktopHead.cursor);
    expect(desktopPage.changes).toEqual(phonePage.changes);
    const phoneTail = await sync(phone, phonePage.cursor);
    const desktopTail = await sync(desktop, desktopPage.cursor);
    expect(phoneTail).toMatchObject({ changes: expected.slice(pageSize), hasMore: false, reset: false });
    expect(desktopTail.changes).toEqual(phoneTail.changes);
    expect((await sync(sender, senderHead.cursor)).changes).toEqual(
      expected.slice(0, pageSize).map((change) => ({ ...change, notify: false })),
    );

    // Reading on the phone updates desktop unread state without another message locator.
    expect(await json(phone, `${directPath}/read`, 200, 'PUT', { messageId: sent.id })).toEqual({
      readThroughMessageId: sent.id,
      unreadCount: 0,
    });
    expect((await sync(desktop, desktopTail.cursor)).changes).toEqual([{ kind: 'read', conversationId: direct.id }]);
    expect(await json(desktop, directPath)).toMatchObject({ readThroughMessageId: sent.id, unreadCount: 0 });
    expect((await sync(desktop, desktopHead.cursor)).changes.at(0)).toEqual(messageChange(direct.id, sent.id, false));

    // A former member replaying an old page receives the inbox refresh without the old group locator.
    await json(phone, `${groupPath}/leave`, 200, 'POST', { membershipId: groupInvite.membershipId });
    const afterExit = await sync(desktop, desktopPage.cursor);
    expect(afterExit).toMatchObject({
      changes: [{ kind: 'read', conversationId: direct.id }, { kind: 'conversations' }],
      hasMore: false,
      reset: false,
    });
    await json(desktop, `${groupPath}/messages`, 404);

    // A send committed after the first empty snapshot reaches the pending device on its second read.
    wake.mockClear();
    const live = await pollAcross(desktop, afterExit.cursor, async (observer) => {
      const append = observer.hold({ statement: deliveryAppendSql }, 'after');
      const sent = json<Message>(
        sender,
        `${directPath}/messages`,
        200,
        'POST',
        sendInput(direct.membershipId, 'Committed during wait'),
      );
      try {
        await Promise.race([
          append.entered,
          sent.then(() => {
            throw new Error('Messaging send missed its durable append');
          }),
        ]);
        expect(wake).not.toHaveBeenCalled();
      } finally {
        append.release();
      }
      return sent;
    });
    expect(wake).toHaveBeenCalledTimes(1);
    expect(new Set(wake.mock.calls[0]![0])).toEqual(new Set([sender.actor.accountId, recipientId]));
    const livePage = (await live.response.json()) as NativeMessagingDeliveryPage;
    expect(live.response.status, JSON.stringify(livePage)).toBe(200);
    expect(live.response.headers.get('cache-control')).toBe('private, no-store');
    expect(live.reads).toBe(2);
    expect(livePage).toMatchObject({
      changes: [messageChange(direct.id, live.result.id, true)],
      hasMore: false,
      reset: false,
    });
    expect((await sync(phone, afterExit.cursor)).changes).toEqual(livePage.changes);

    // Five authorized waits compete for the same account's four idle slots.
    const devices = [phone, desktop, phone, desktop, phone];
    const observer = observeSql(pool);
    const snapshots = devices.map((_, index) =>
      observer.hold({ statement: deliveryReadSql, occurrence: index + 1 }, 'after'),
    );
    const barriers = [...snapshots];
    const waits = devices.map((viewer) => handle(viewer, changesPath(livePage.cursor, true)));
    const first = Promise.race(waits);
    const completedEarly = first.then((response) => {
      throw new Error(`Messaging capacity request finished before its empty transaction committed: ${response.status}`);
    });
    const readCount = () => observer.records.filter(({ statement }) => statement === deliveryReadSql).length;
    try {
      await Promise.race([Promise.all(snapshots.map(({ entered }) => entered)), completedEarly]);
      // Wait for all COMMIT results before releasing the requests together into idle admission.
      const commits = devices.map((_, index) => observer.hold({ statement: 'COMMIT', occurrence: index + 1 }, 'after'));
      barriers.push(...commits);
      for (const snapshot of snapshots) snapshot.release();
      await Promise.race([Promise.all(commits.map(({ entered }) => entered)), completedEarly]);
      for (const commit of commits) commit.release();

      expect((await first).status).toBe(200);
      expect(readCount()).toBe(5);
      expect(pool.idleCount).toBe(pool.totalCount);
      for (const response of await Promise.all(waits)) {
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        expect(await response.json()).toEqual({ ...livePage, changes: [] });
      }
      expect(readCount()).toBe(9);
    } finally {
      for (const barrier of barriers) barrier.release();
      await Promise.allSettled(waits);
      await observer.close();
    }

    // A worker-style commit publishes the durable change without a local wake. The timer still receives it.
    wake.mockClear();
    const background = await pollAcross(desktop, livePage.cursor, () =>
      withConnection(pool, async (client) => {
        await client.query('BEGIN');
        const recipients = await emitMessagingChange(client, {
          kind: 'read',
          accountId: recipientId,
          conversationId: direct.id,
        });
        await client.query('COMMIT');
        return recipients;
      }),
    );
    const backgroundPage = (await background.response.json()) as NativeMessagingDeliveryPage;
    expect(background.response.status).toBe(200);
    expect(background.result).toEqual([]);
    expect(background.reads).toBe(2);
    expect(backgroundPage.changes).toEqual([{ kind: 'read', conversationId: direct.id }]);
    expect(wake).not.toHaveBeenCalled();

    // Revoking the exact grant after the first empty snapshot stops the second read.
    const revokerScopes = ['access:grant', 'gate:any'];
    const revokerClientId = `messaging-revoker-${crypto.randomUUID()}`;
    await system.nativeAuth.internal.registerClient({
      clientId: revokerClientId,
      firstParty: true,
      scopes: revokerScopes,
    });
    const revoker = await system.auth.issue({
      accountId: nativeGrantor(system).actor.accountId,
      clientId: revokerClientId,
      scopes: revokerScopes,
    });
    const revoked = await pollAcross(desktop, backgroundPage.cursor, () =>
      json(revoker, '/v1/grants:revoke', 200, 'POST', {
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account', id: recipientId },
        actions: [gate],
        valid: '(,)',
      }),
    );
    const problem = await revoked.response.json();
    expect(revoked.response.status, JSON.stringify(problem)).toBe(403);
    expect(problem).toMatchObject({ code: 'platform_closed' });
    expect(revoked.response.headers.get('cache-control')).toBe('private, no-store');
    expect(revoked.reads).toBe(1);

    // Seed the full retained tail, then cross its boundary through an ordinary group send.
    const senderId = sender.actor.accountId;
    await pool.query('DELETE FROM messaging.delivery_change WHERE account_id = $1', [senderId]);
    await pool.query('UPDATE messaging.delivery_head SET position = $2 WHERE account_id = $1', [
      senderId,
      retainedPositions,
    ]);
    await pool.query(
      `INSERT INTO messaging.delivery_change (account_id, position, kind)
       SELECT $1, position, 'conversations' FROM generate_series(1, $2::integer) AS positions(position)`,
      [senderId, retainedPositions],
    );
    const tail = await json<Message>(
      sender,
      `${groupPath}/messages`,
      200,
      'POST',
      sendInput(group.membershipId, 'Moves the retention boundary'),
    );
    const cursorAt = (position: number) => sealMessagingDeliveryCursor(system.tokenKeys, senderId, String(position));
    const positionOf = (cursor: string) => openMessagingDeliveryCursor(system.tokenKeys, senderId, cursor);
    const oldest = await sync(sender, cursorAt(1));
    expect(oldest).toMatchObject({
      changes: Array.from({ length: pageSize }, () => ({ kind: 'conversations' })),
      hasMore: true,
      reset: false,
    });
    expect(positionOf(oldest.cursor)).toBe(String(1 + pageSize));
    const expired = await sync(sender, cursorAt(0), true);
    expect(expired).toMatchObject({ changes: [], hasMore: false, reset: true });
    expect(positionOf(expired.cursor)).toBe(String(retainedPositions + 1));
    expect((await sync(sender, cursorAt(retainedPositions))).changes).toEqual([
      messageChange(group.id, tail.id, false),
    ]);
    const retained = await pool.query(
      `SELECT count(*)::integer AS count, min(position)::integer AS oldest, max(position)::integer AS newest
       FROM messaging.delivery_change WHERE account_id = $1`,
      [senderId],
    );
    expect(retained.rows).toEqual([{ count: retainedPositions, oldest: 2, newest: retainedPositions + 1 }]);
  } finally {
    wake.mockRestore();
    await system.close();
  }
}, 180_000);
