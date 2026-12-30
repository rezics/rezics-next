import '../../src/http/kernel.ts';
import { expect, setDefaultTimeout, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { fromPlainText } from '@rezics/document';
import { createAuthorItemEffect } from '../../src/content/author-item-index.ts';
import { routeOf } from '../../src/route/route.ts';
import { deliverAuthorItems } from './support/deliver-author-items.ts';
import { slowModeFixture } from './support/slow-mode-fixture.ts';
import type { PublicationPost } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);

test('a verified Telegram sender can take exactly the enrolled public revision and keep it after unlink', async () => {
  const f = await slowModeFixture();
  const account = f.author.actor.accountId;
  const publisher = f.system.actors.other.actor.accountId;
  const operator = f.system.actors.moderator.actor.accountId;
  const config = {
    TELEGRAM_LOGIN_CLIENT_ID: '432123456',
    TELEGRAM_LOGIN_CLIENT_SECRET: randomBytes(24).toString('hex'),
    TELEGRAM_LOGIN_REDIRECT_URI: 'https://web.example/en/external-identities',
    TELEGRAM_PUBLISHER_ACCOUNT: publisher,
    TELEGRAM_PUBLISHER_OPERATOR: operator,
    EXTERNAL_IDENTITY_KEY: randomBytes(32).toString('hex'),
  };
  const old = Object.keys(config).map((name) => [name, process.env[name]] as const);
  Object.assign(process.env, config);
  try {
    await f.pool.query('UPDATE access.account SET operator_account_id=$3 WHERE route=$1 AND account_id=$2', [
      routeOf(publisher),
      publisher,
      operator,
    ]);
    const sender = 6789012345;
    const externalContribution = { provider: 'telegram', userId: String(sender) };
    const opening = {
      body: fromPlainText('Opening'),
      title: 'Reading',
      licence: 'MIT',
      placeId: f.placeId,
      visibility: 'published',
      externalContribution,
    };
    // A personal actor cannot enroll arbitrary contributions by specifying a provider ID.
    expect((await f.call('POST', '/v1/threads', opening)).status).toBe(403);
    const started = await f.call('POST', '/v1/threads', opening, { other: true });
    expect(started.status).toBe(201);
    const { thread } = started.value;
    const first: PublicationPost = thread.firstPost;
    const publish = async (userId?: string) => {
      const response = await f.call(
        'POST',
        '/v1/threads/' + thread.id + '/posts',
        {
          body: fromPlainText('A comment'),
          licence: 'MIT',
          parentId: first.id,
          ...(userId ? { externalContribution: { provider: 'telegram', userId } } : {}),
        },
        { other: true },
      );
      expect(response.status).toBe(201);
      return response.value.post as PublicationPost;
    };
    const reply = await publish(String(sender));
    const other = await publish(String(sender + 1));
    const anonymous = await publish();
    const changed = await publish(String(sender));
    expect((await f.revise(changed, {}, { other: true })).status).toBe(200);
    const originals = await deliverAuthorItems(thread.id, f.pool);

    const root = '/v1/accounts/' + account + '/external-identities';
    const start = await f.call('GET', root);
    expect(start.status).toBe(200);
    const authorization = new URL(start.value.authorizeUrl);
    const state = authorization.searchParams.get('state')!;
    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    const originalFetch = globalThis.fetch;
    // Exercise the real verifier with local responses only. The signed Telegram
    // user ID differs from the OIDC subject and the bot's client ID.
    let exchanges = 0;
    const issuer = 'https://oauth.telegram.org';
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      if (url === issuer + '/.well-known/jwks.json') return Response.json({ keys: [{ ...jwk, kid: 'fixture' }] });
      if (url !== issuer + '/token') throw new Error('Unexpected provider request');
      exchanges++;
      const body = new URLSearchParams(String(init?.body));
      if (
        createHash('sha256').update(body.get('code_verifier')!).digest('base64url') !==
        authorization.searchParams.get('code_challenge')
      )
        return new Response(null, { status: 400 });
      if (body.get('code') === 'oversize') return Response.json({ unexpected: 'x'.repeat(70_000) });
      const token = await new SignJWT({ id: sender })
        .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
        .setSubject(String(sender + 1))
        .setIssuer(issuer)
        .setAudience(body.get('code') === 'verified' ? config.TELEGRAM_LOGIN_CLIENT_ID : 'another-client')
        .setIssuedAt()
        .setExpirationTime('2m')
        .sign(privateKey);
      return Response.json({ id_token: token });
    }) as typeof fetch;
    try {
      const link = (state: string, code: string) => f.call('POST', root + '/telegram', { state, code });
      expect((await link(state + 'x', 'verified')).status).toBe(403);
      expect(exchanges).toBe(0);
      expect((await link(state, 'oversize')).status).toBe(503);
      expect((await link(state, 'wrong-client')).status).toBe(403);
      expect((await link(state, 'verified')).value).toEqual({ linked: true });
    } finally {
      globalThis.fetch = originalFetch;
    }
    const linked = await f.call('GET', root);
    const connection = root + '/' + linked.value.telegram.linkId;
    const page = connection + '/contributions';
    const available = await f.call('GET', page);
    expect(available.status).toBe(200);
    expect(available.value.items.map((row: { postId: string }) => row.postId).sort()).toEqual(
      [first.id, reply.id].sort(),
    );
    expect(JSON.stringify(available.value)).not.toContain(String(sender));
    expect((await f.call('GET', page, undefined, { other: true })).status).toBe(403);
    const claim = (post: PublicationPost, key = crypto.randomUUID()) =>
      f.call('POST', page + '/' + post.id + '/claim', { threadId: thread.id, revisionId: post.revisionId }, { key });
    for (const denied of [other, anonymous, changed, { ...first, revisionId: reply.revisionId }]) {
      expect((await claim(denied)).status).toBe(404);
    }
    const posts = async (ownerId: string) =>
      Number(
        (
          await f.pool.query(
            `SELECT resources FROM content.file_inventory
             WHERE owner_kind='account' AND owner_id=$1 AND category='post' AND stripe=0`,
            [ownerId],
          )
        ).rows[0]?.resources ?? 0,
      );
    const before = [await posts(publisher), await posts(account)] as const;
    for (const post of [first, reply]) {
      const key = crypto.randomUUID();
      expect((await claim(post, key)).status).toBe(200);
      expect((await claim(post, key)).value).toEqual({ threadId: thread.id, postId: post.id });
      expect((await claim(post)).status).toBe(404);
    }
    await deliverAuthorItems(thread.id, f.pool);
    expect(await posts(publisher)).toBe(before[0] - 2);
    expect(await posts(account)).toBe(before[1] + 2);
    // Redelivery of the bot's real creation envelopes must never recreate its
    // private locators, even if the prior command is now routed to the human.
    const projection = createAuthorItemEffect(f.pool);
    for (const event of originals.toReversed()) await projection.run(event);
    for (const [id, count] of [[publisher, 0], [account, 3]] as const) {
      const locators = await f.pool.query(
        `SELECT item_id FROM content.author_item
         WHERE route=$1 AND author_account_id=$2 AND item_id=ANY($3::uuid[])`,
        [routeOf(id), id, [thread.id, first.id, reply.id]],
      );
      expect(locators.rows).toHaveLength(count);
    }
    expect((await f.call('GET', page)).value.items).toEqual([]);
    expect((await f.call('DELETE', connection)).value).toEqual({ linked: false });
    expect((await f.call('GET', page)).status).toBe(403);
    const publicRead = await f.call('GET', '/v1/threads/' + thread.id + '/reading-page', undefined, {
      anonymous: true,
    });
    expect(publicRead.value.thread).toMatchObject({
      id: thread.id,
      authorId: account,
      firstPost: { id: first.id, revisionId: first.revisionId, authorId: account },
    });
    expect(publicRead.value.replies.items).toContainEqual(
      expect.objectContaining({ id: reply.id, parentId: first.id, authorId: account }),
    );
    expect(publicRead.value.replies.items).toContainEqual(
      expect.objectContaining({ id: other.id, parentId: first.id, authorId: publisher }),
    );
    expect(JSON.stringify(publicRead.value)).not.toContain(String(sender));
    expect((await f.revise(reply, {}, { other: true })).status).toBe(403);
    expect((await f.revise(reply, {})).status).toBe(200);
  } finally {
    for (const [name, value] of old) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await f.close();
  }
});
