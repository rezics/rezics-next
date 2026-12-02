import { expect, test } from 'bun:test';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import deliveryRead from '../../src/messaging/delivery-read.sql';
import type { NativeMessagingDeliveryPage } from '../../src/messaging/delivery-store.ts';
import { createNativeContentSystemWithWriteRateOverrides } from '../content/support/native-system.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const prefix = '/v1/messaging';
const conversations = `${prefix}/conversations`;
const gate = 'gate:messaging';
const pageSize = 32;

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

    // Park the first empty snapshot, revoke the exact grant, then let the waiting request recheck.
    const observer = observeSql(pool);
    const firstRead = observer.hold({ statement: deliveryRead.sql }, 'after');
    const pending = handle(desktop, changesPath(afterExit.cursor, true));
    try {
      await Promise.race([
        firstRead.entered,
        pending.then((response) => {
          throw new Error(`Messaging wait missed its first snapshot: ${response.status}`);
        }),
      ]);
      await json(phone, '/v1/grants:revoke', 200, 'POST', {
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account', id: recipientId },
        actions: [gate],
        valid: '(,)',
      });
      firstRead.release();
      const denied = await pending;
      const problem = await denied.json();
      expect(denied.status, JSON.stringify(problem)).toBe(403);
      expect(problem).toMatchObject({ code: 'platform_closed' });
      expect(denied.headers.get('cache-control')).toBe('private, no-store');
      expect(observer.records.filter(({ statement }) => statement === deliveryRead.sql)).toHaveLength(1);
    } finally {
      firstRead.release();
      await pending.catch(() => {});
      await observer.close();
    }
  } finally {
    await system.close();
  }
}, 180_000);
