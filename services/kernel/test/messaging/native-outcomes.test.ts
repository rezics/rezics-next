import { expect, test } from 'bun:test';
import { preferMessagingOwner } from '../../src/access/gates/messaging-admission.ts';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { purgeMessagingAccountPage } from '../../src/messaging/retention.ts';
import { routeOf } from '../../src/route/route.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';
import { createNativeContentSystemWithWriteRateOverrides, nativeGrantor } from '../content/support/native-system.ts';

const base = '/v1/messaging/conversations';
const gate = 'gate:messaging';

type Bearer = { bearer: string };
type Message = { id: string; body: string | null; senderAccountId: string | null; createdAt: string | null };
type Conversation = {
  id: string;
  membershipId: string;
  membership: 'active' | 'invited';
  state: 'pending' | 'open' | 'closed';
  latestMessage: Message | null;
  initialMessageId: string | null;
  ownerAccountId: string | null;
  unreadCount: number;
};
type History = { items: Message[]; nextCursor: string | null };

async function fixture() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated Kernel template');
  const system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL },
    JSON.stringify({ 'new-account': { write: { maximum: 1000, seconds: 3600 } } }),
  );
  const { pool } = system.database;
  const [ada, bea, cal] = [system.actors.author, system.actors.other, system.actors.moderator];

  async function handle(
    viewer: Bearer | null,
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    body?: unknown,
    key = crypto.randomUUID(),
  ) {
    return system.kernel.handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          ...(viewer ? { authorization: `Bearer ${viewer.bearer}` } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(key) }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  }

  async function request<T = unknown>(
    viewer: Bearer | null,
    path: string,
    status = 200,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
    body?: unknown,
    key?: ReturnType<typeof crypto.randomUUID>,
  ): Promise<T> {
    const response = await handle(viewer, path, method, body, key);
    const raw = await response.text();
    expect(response.status, raw).toBe(status);
    expect(response.headers.get('cache-control'), path).toBe('private, no-store');
    return JSON.parse(raw) as T;
  }

  function grant(accountId: string, action = gate) {
    return installIdentityGrants(pool, PLATFORM_RESOURCE.id, accountId, [action]);
  }

  return { system, pool, ada, bea, cal, request, handle, grant };
}

const attempt = (membershipId: string, body: string) => ({ membershipId, body, clientMessageId: crypto.randomUUID() });

test('native direct request, outsider denial, commit order, offline replay and self-read state', async () => {
  const { system, pool, ada, bea, cal, request, handle, grant } = await fixture();
  try {
    const target = bea.actor.accountId;
    const outsider = cal.actor.accountId;
    await grant(ada.actor.accountId);
    await grant(target);
    await grant(outsider, 'gate:any');
    expect(await request(null, base, 403)).toMatchObject({ code: 'platform_closed' });
    expect(await request(cal, base, 403)).toMatchObject({ code: 'platform_closed' });
    await grant(outsider);

    const direct = { accountId: target, body: 'First, privately', clientMessageId: crypto.randomUUID() };
    await request(ada, `${base}/direct?accountId=${target}`, 404);
    const opened = await request<Conversation>(ada, `${base}/direct`, 200, 'POST', direct);
    if (!opened.initialMessageId) throw new Error('Missing initial direct message');
    const path = `${base}/${opened.id}`;
    expect(opened).toMatchObject({ state: 'pending', membership: 'active', initialMessageId: expect.any(String) });
    expect(await request(ada, `${base}/direct`, 200, 'POST', direct)).toMatchObject({
      id: opened.id,
      initialMessageId: opened.initialMessageId,
    });
    expect(
      await request(ada, `${base}/direct`, 200, 'POST', { ...direct, clientMessageId: crypto.randomUUID() }),
    ).toMatchObject({ id: opened.id, initialMessageId: null });

    expect(await request(cal, base)).toMatchObject({ viewerAccountId: outsider, items: [] });
    await request(cal, path, 404);
    await request(cal, `${path}/messages`, 404);
    await request(cal, `${path}/messages`, 404, 'POST', attempt(opened.membershipId, 'guess'));
    await request(cal, `${path}/read`, 404, 'PUT', { messageId: opened.initialMessageId });
    const invite = await request<Conversation>(bea, path);
    expect(invite).toMatchObject({ membership: 'invited', latestMessage: { body: direct.body }, unreadCount: 0 });
    await request(bea, `${path}/messages`, 404);
    await request(ada, `${path}/messages`, 404, 'POST', attempt(opened.membershipId, 'too early'));

    await request(bea, `${path}/accept`, 200, 'POST', { membershipId: invite.membershipId });
    const reply = attempt(invite.membershipId, 'Reply after acceptance');
    const original = await request<Message>(bea, `${path}/messages`, 200, 'POST', reply);
    expect(await request<Message>(bea, `${path}/messages`, 200, 'POST', reply)).toEqual(original);
    await request(bea, `${path}/messages`, 409, 'POST', { ...reply, body: 'Changed replay' });

    expect(await request(bea, `${path}/read`, 200, 'PUT', { messageId: opened.initialMessageId })).toMatchObject({
      readThroughMessageId: opened.initialMessageId,
      unreadCount: 0,
    });
    expect(await request(ada, path)).toMatchObject({ readThroughMessageId: null, unreadCount: 1 });

    const subsequent: string[] = [];
    for (let index = 0; index < 50; index++) {
      const message = await request<Message>(
        ada,
        `${path}/messages`,
        200,
        'POST',
        attempt(opened.membershipId, `Text ${index}`),
      );
      subsequent.push(message.id);
    }
    const recent = await request<History>(bea, `${path}/messages`);
    expect(recent.items.map(({ id }) => id)).toEqual(subsequent.toReversed());
    const earlier = await request<History>(bea, `${path}/messages?before=${recent.nextCursor}`);
    expect(earlier.items.map(({ id }) => id)).toEqual([original.id, opened.initialMessageId]);
    const missed = await request<History>(bea, `${path}/messages?after=${original.id}`);
    expect(missed.items.map(({ id }) => id)).toEqual(subsequent);
    await request(bea, `${path}/messages?after=${crypto.randomUUID()}`, 400);
    expect(await request(bea, path)).toMatchObject({ unreadCount: 50 });

    const revoke = {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: target },
      actions: [gate],
      valid: '(,)',
    };
    const revoked = await handle(nativeGrantor(system), '/v1/grants:revoke', 'POST', revoke);
    expect(revoked.status, await revoked.text()).toBe(200);
    expect(await request(bea, path, 403)).toMatchObject({ code: 'platform_closed' });
    expect(await request(bea, `${path}/messages`, 403, 'POST', reply)).toMatchObject({ code: 'platform_closed' });
    await request(ada, `${path}/messages`, 404, 'POST', attempt(opened.membershipId, 'Recipient is revoked'));
    expect(
      (await pool.query('SELECT id FROM messaging.message WHERE conversation_id = $1', [opened.id])).rowCount,
    ).toBe(52);
  } finally {
    await system.close();
  }
}, 120_000);

test('group history follows each tenure through invitation, leave, removal and ownership transfer', async () => {
  const { system, ada, bea, cal, request, grant } = await fixture();
  try {
    const [owner, reader, third] = [ada.actor.accountId, bea.actor.accountId, cal.actor.accountId];
    for (const accountId of [owner, reader, third]) await grant(accountId);
    const create = { title: 'Group', accountIds: [reader] };
    const key = crypto.randomUUID();
    const group = await request<Conversation>(ada, `${base}/group`, 200, 'POST', create, key);
    expect((await request<Conversation>(ada, `${base}/group`, 200, 'POST', create, key)).id).toBe(group.id);
    const path = `${base}/${group.id}`;
    const hidden = await request<Message>(
      ada,
      `${path}/messages`,
      200,
      'POST',
      attempt(group.membershipId, 'Before admission'),
    );
    await request(cal, path, 404);
    const firstInvite = await request<Conversation>(bea, path);
    expect(firstInvite).toMatchObject({ membership: 'invited', latestMessage: null, unreadCount: 0 });
    await request(bea, `${path}/messages`, 404);
    await request(bea, `${path}/accept`, 200, 'POST', { membershipId: firstInvite.membershipId });
    await request(bea, `${path}/messages?after=${hidden.id}`, 400);
    const firstSend = attempt(firstInvite.membershipId, 'My first tenure');
    const old = await request<Message>(bea, `${path}/messages`, 200, 'POST', firstSend);
    expect(await request(bea, `${path}/messages?after=start`)).toMatchObject({ items: [{ id: old.id }] });

    await request(ada, `${path}/members/${reader}`, 200, 'DELETE');
    await request(bea, path, 404);
    await request(bea, `${path}/messages`, 404, 'POST', firstSend);
    await request(ada, `${path}/members`, 200, 'POST', { accountId: reader });
    const secondInvite = await request<Conversation>(bea, path);
    expect(secondInvite.membershipId).not.toBe(firstInvite.membershipId);
    await request(bea, `${path}/accept`, 409, 'POST', { membershipId: firstInvite.membershipId });
    await request(bea, `${path}/accept`, 200, 'POST', { membershipId: secondInvite.membershipId });
    await request(bea, `${path}/messages`, 409, 'POST', firstSend);
    await request(bea, `${path}/messages`, 409, 'POST', attempt(firstInvite.membershipId, 'Unsent stale draft'));
    await request(bea, `${path}/messages?before=${old.id}`, 400);
    await request(bea, `${path}/leave`, 409, 'POST', { membershipId: firstInvite.membershipId });

    const visible = await request<Message>(
      ada,
      `${path}/messages`,
      200,
      'POST',
      attempt(group.membershipId, 'After rejoin'),
    );
    expect(await request(bea, `${path}/messages`)).toMatchObject({ items: [{ id: visible.id }] });
    await request(cal, `${path}/owner`, 404, 'PUT', { accountId: third });
    await request(ada, `${path}/owner`, 200, 'PUT', { accountId: reader });
    expect(await request(bea, path)).toMatchObject({ ownerAccountId: reader });
    await request(ada, `${path}/members`, 403, 'POST', { accountId: third });
    await request(bea, `${path}/leave`, 200, 'POST', { membershipId: secondInvite.membershipId });
    expect(await request(ada, path)).toMatchObject({ ownerAccountId: owner });
    await request(bea, `${path}/messages`, 404);
  } finally {
    await system.close();
  }
}, 120_000);

test('the Account terminal point redacts history before bounded native cleanup', async () => {
  const { system, pool, bea, request, handle, grant } = await fixture();
  try {
    const runtime = accountDeletionRuntime(system);
    const departing = await runtime.person();
    const recipient = bea.actor.accountId;
    await grant(departing.accountId);
    await grant(recipient);
    const original = { accountId: recipient, body: 'Private authored text', clientMessageId: crypto.randomUUID() };
    const started = await request<Conversation>(departing, `${base}/direct`, 200, 'POST', original);
    if (!started.initialMessageId) throw new Error('Missing initial direct message');
    const path = `${base}/${started.id}`;
    const invite = await request<Conversation>(bea, path);
    await request(bea, `${path}/accept`, 200, 'POST', { membershipId: invite.membershipId });
    const survivor = await request<Message>(
      bea,
      `${path}/messages`,
      200,
      'POST',
      attempt(invite.membershipId, 'My text'),
    );

    const changesPath = '/v1/messaging/changes';
    const { cursor } = await request<{ cursor: string }>(bea, changesPath);
    await deletePersona({ pool, auth: runtime.auth }, departing);
    const blocked = await handle(departing, `${path}/messages`, 'GET');
    expect(blocked.status).toBeGreaterThanOrEqual(400);
    const read = await request<History>(bea, `${path}/messages`);
    expect(read.items).toEqual([
      survivor,
      { id: started.initialMessageId, body: null, senderAccountId: null, createdAt: null },
    ]);

    const client = await pool.connect();
    try {
      let complete = false;
      for (let page = 0; page < 4 && !complete; page++) {
        await client.query('BEGIN');
        complete = await purgeMessagingAccountPage(
          client,
          routeOf(departing.accountId)!,
          departing.accountId,
          (candidates) => preferMessagingOwner(client, candidates),
        );
        await client.query('COMMIT');
      }
      expect(complete).toBe(true);
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
    const retained = await pool.query(
      `SELECT sender_account_id, body, client_message_id FROM messaging.message WHERE conversation_id=$1 AND id=$2`,
      [started.id, started.initialMessageId],
    );
    expect(retained.rows).toEqual([{ sender_account_id: null, body: null, client_message_id: null }]);
    expect(await request(bea, path)).toMatchObject({ state: 'closed', peerAccountId: null });
    const changes = await request(bea, `${changesPath}?after=${encodeURIComponent(cursor)}`);
    expect(changes).toMatchObject({
      changes: [{ kind: 'conversations' }, { kind: 'conversations' }],
      hasMore: false,
      reset: false,
    });
    expect(await request<History>(bea, `${path}/messages?after=${started.initialMessageId}`)).toEqual({
      items: [survivor],
      nextCursor: null,
    });
  } finally {
    await system.close();
  }
}, 120_000);
