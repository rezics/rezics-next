import { createKernelWithRetainedReactionSets } from '../support/retained-reaction-policy.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createAccess } from '../../src/access/index.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createBoardEffect } from '../../src/content/board-projection.ts';
import { refreshBoardRankBatch } from '../../src/content/board-rank.ts';
import { createReactionCountEffect } from '../../src/content/reaction-projection.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { discussionThreadsPath } from './support/discussion-place-seed.ts';
import {
  installRealmMember,
  provisionNativeDiscussionPlace,
  type NativeDiscussionPlace,
} from './support/native-board-host.ts';
import {
  createNativeContentSystemWithWriteRateOverrides,
  nativeOperator,
  type NativeContentSystem,
} from './support/native-system.ts';
import type { ContentCredential } from './support/system.ts';

const hour = 3_600_000;
let setupAt: number;
let at: number;
const sorts = ['hot', 'active', 'newest'] as const;
type Sort = (typeof sorts)[number];
type Persona = ContentCredential | null;
type Thread = { id: string; route: number; firstPost: { id: string } };
type RankedThread = Thread & { createdAt: number; activityAt: number; score: number };
type Page = { placeId: string; threads: Thread[]; next: string | null };
let system: NativeContentSystem;
let kernel: NativeContentSystem['kernel'];
let instant: number;
let bearer = async (actor: ContentCredential) => actor.bearer;
let banned: ContentCredential;
const writeRateOverrides = JSON.stringify({
  'new-account': { write: { maximum: 10_000, seconds: 86_400 } },
  member: { write: { maximum: 10_000, seconds: 86_400 } },
});
const sources = new Set<number>();
const consumer = `ranking_http_${crypto.randomUUID().replaceAll('-', '')}`;

async function request(actor: Persona, method: string, path: string, body?: unknown) {
  return kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        ...(actor ? { authorization: `Bearer ${await bearer(actor)}` } : {}),
        ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function json<T>(actor: Persona, method: string, path: string, body?: unknown): Promise<T> {
  const response = await request(actor, method, path, body);
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response.json() as Promise<T>;
}

beforeAll(async () => {
  system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL! },
    writeRateOverrides,
  );
  kernel = system.kernel;
  await bootstrapRelease(system.database.pool, bundledRelease);
  await json(nativeOperator(system), 'POST', `/v1/accounts/${system.actors.suspended.actor.accountId}:reinstate`, {
    reason: 'Active ranking reader',
  });
  banned = await system.auth.issue({
    accountId: system.actors.suspended.actor.accountId,
    clientId: system.auth.ordinaryClient.id,
    scopes: system.actors.author.actor.scopes,
  });
  // Anonymous Access observes the database clock. Create the Realm before moving the ranking clock.
  setupAt = Date.now();
  instant = setupAt;
  at = setupAt + 11 * 24 * hour;
  // The test issuer keeps JWT verification on wall time while the kernel clock moves between ranking samples.
  const pair = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'ranking', alg: 'ES256', use: 'sig' };
  const issuer = 'https://ranking.auth.test';
  const audience = 'https://content.test';
  bearer = async ({ actor }) => {
    const iat = Math.floor(Date.now() / 1000) - 2;
    return new SignJWT({
      client_id: actor.clientId,
      scope: actor.scopes.join(' '),
      authn_epoch: actor.authnEpoch,
      auth_time: iat,
      amr: ['pwd'],
    })
      .setSubject(actor.accountId)
      .setIssuedAt(iat)
      .setExpirationTime(iat + 300)
      .setIssuer(issuer)
      .setAudience(audience)
      .setProtectedHeader({ alg: 'ES256', kid: 'ranking', typ: 'at+jwt' })
      .sign(pair.privateKey);
  };
  kernel = createKernelWithRetainedReactionSets({
    receiptKeys: testReceiptKeys(),
    pool: system.database.pool,
    routeKey: system.routeKey,
    tokens: system.tokenKeys,
    clock: () => new Date(instant),
    content: { cursorNow: () => instant },
    access: (config) =>
      createAccess({
        ...config,
        auth: {
          issuer,
          audience,
          jwksUrl: `${issuer}/.well-known/jwks.json`,
          fetch: async () => Response.json({ keys: [jwk] }),
        },
      }),
    writeRate: createWriteRateLimiter({
      secret: crypto.randomUUID() + crypto.randomUUID(),
      overrides: writeRateOverrides,
    }),
    ratePeer: () => '127.0.0.1',
  });
  for (const actor of [system.actors.author, system.actors.other, system.actors.moderator])
    sources.add(partitionOf(routeOf(actor.actor.accountId)!));
}, 120_000);
afterAll(async () => {
  await system?.close();
});

async function discussionPlace(realmVisibility: 'public' | 'protected') {
  instant = setupAt;
  return provisionNativeDiscussionPlace(
    kernel,
    system.database.pool,
    { bearer: await bearer(system.actors.author) },
    { label: 'Ranked', realmVisibility },
  );
}

async function publicPlace() {
  const place = await discussionPlace('public');
  const { author, other, moderator } = system.actors;
  await installRealmMember(system.database.pool, place.realmId, other.actor.accountId, new Date(setupAt).toISOString());
  expect(await json(other, 'GET', `/v1/realms/${place.realmId}/members/me`)).toMatchObject({ state: 'member' });
  await json(author, 'POST', '/v1/roleGrants', {
    resource: { route: routeOf(place.realmId), id: place.realmId },
    subject: { kind: 'account', id: moderator.actor.accountId },
    role: 'community.realm.moderator',
    valid: '(,)',
  });
  await json(moderator, 'PUT', `/v1/realms/${place.realmId}/bans/${banned.actor.accountId}`, {
    reason: 'Ranking banned reader',
  });
  expect((await request(banned, 'GET', `/v1/realms/${place.realmId}/participation`)).status).toBe(403);
  return place;
}

async function reply(thread: RankedThread, time: number) {
  instant = time;
  await json(system.actors.other, 'POST', `/v1/threads/${thread.id}/posts`, {
    parentId: thread.firstPost.id,
    body: fromPlainText('Recent reply'),
    licence: 'MIT',
    subjectIds: [],
  });
  thread.activityAt = time;
}

async function vote(thread: RankedThread, actor: ContentCredential, kind: 'upvote' | 'downvote') {
  await json(actor, 'PUT', `/v1/threads/${thread.id}/reaction`, { kind });
  thread.score += kind === 'upvote' ? 1 : -1;
}

async function thread(place: NativeDiscussionPlace, age: number, score = 0, replyAge?: number): Promise<RankedThread> {
  const createdAt = at - Math.round(age * hour);
  instant = createdAt;
  const result = await json<{ thread: Thread }>(system.actors.author, 'POST', '/v1/threads', {
    placeId: place.realmId,
    kind: 'discussion',
    title: `Age ${age}, score ${score}`,
    body: fromPlainText('Ranked opening'),
    licence: 'MIT',
    subjectIds: [],
    visibility: 'published',
  });
  sources.add(partitionOf(result.thread.route));
  const value: RankedThread = { ...result.thread, createdAt, activityAt: createdAt, score: 0 };
  if (replyAge !== undefined) await reply(value, at - replyAge * hour);
  const voters = [system.actors.other, system.actors.moderator, system.actors.author];
  for (let index = 0; index < Math.abs(score); index++)
    await vote(value, voters[index]!, score > 0 ? 'upvote' : 'downvote');
  return value;
}

async function refresh(place: NativeDiscussionPlace, time = at) {
  const boardEffect = createBoardEffect(system.database.pool);
  const reactionEffect = createReactionCountEffect(system.database.pool);
  for (const partition of sources) {
    for (;;) {
      const events: CloudEvent[] = [];
      const batch = await readBatch(system.database.pool, {
        partition,
        consumer,
        apply: async (envelopes) => {
          events.push(...envelopes.flatMap((envelope) => envelope.events));
        },
      });
      expect(batch.status).toBe('read');
      if (batch.status !== 'read' || batch.envelopes === 0) break;
      for (const event of events) {
        if (
          event.type === 'com.rezics.content.thread.created.v1' ||
          event.type === 'com.rezics.content.post.created.v1'
        )
          await boardEffect.run(event);
        if (event.type === 'com.rezics.content.reaction.changed.v1') await reactionEffect.run(event);
      }
    }
  }
  instant = time;
  await refreshBoardRankBatch(system.database.pool, new Date(time), [partitionOf(routeOf(place.policyId)!)]);
}

// LemmyNet/lemmy 0.19.21: crates/db_schema/replaceable_schema/utils.sql (r.hot_rank).
// REZICS retains h = 168 and clamps h <= 0 as documented in board-rank.ts.
// This oracle uses only fixture inputs; neither stored ranks nor the production rank function supply expectations.
function expectedRank(score: number, timestamp: number, time: number) {
  const age = (time - timestamp) / hour;
  return age > 168 ? 0 : Math.log10(Math.max(2, score + 2)) / (Math.max(0, age) + 2) ** 1.8;
}

function order(threads: readonly RankedThread[], sort: Sort, time: number): string[] {
  // Lemmy 0.19.21 crates/db_views/src/post_view.rs: SortType::New orders by published DESC.
  // REZICS spells it "newest" and breaks ties by descending ID; ranked ties use ascending ID.
  return [...threads]
    .sort((a, b) => {
      if (sort === 'newest') return b.createdAt - a.createdAt || b.id.localeCompare(a.id);
      const key = sort === 'hot' ? 'createdAt' : 'activityAt';
      return expectedRank(b.score, b[key], time) - expectedRank(a.score, a[key], time) || a.id.localeCompare(b.id);
    })
    .map(({ id }) => id);
}

async function pages(place: NativeDiscussionPlace, threads: readonly RankedThread[], time = at) {
  for (const sort of sorts) {
    const expected = order(threads, sort, time);
    for (const actor of [null, system.actors.other, system.actors.moderator, banned]) {
      const seen: string[] = [];
      let cursor: string | null = null;
      for (let offset = 0; offset < expected.length; offset += 2) {
        const path = discussionThreadsPath(place, { sort, limit: '2', ...(cursor ? { cursor } : {}) });
        const page = await json<Page>(actor, 'GET', path);
        expect(page.placeId).toBe(place.realmId);
        const ids = page.threads.map(({ id }) => id);
        expect(ids, `${actor?.actor.accountId ?? 'anonymous'} ${sort} page ${offset / 2}`).toEqual(
          expected.slice(offset, offset + 2),
        );
        seen.push(...ids);
        cursor = page.next;
        if (offset + 2 < expected.length) expect(cursor).toBeString();
        else expect(cursor).toBeNull();
      }
      expect(seen).toEqual(expected);
    }
  }
}

test.serial(
  "hot, active and newest discussion pages match orders computed independently from Lemmy's formulas",
  async () => {
    const publicListing = await publicPlace();
    const threads = [
      await thread(publicListing, 0),
      await thread(publicListing, -0.25),
      await thread(publicListing, 1),
      await thread(publicListing, 2, 2),
      await thread(publicListing, 4, 3, 0.5),
      await thread(publicListing, 4, 1, 3),
      await thread(publicListing, 4, 1, 3),
      await thread(publicListing, 0.75, -2),
      await thread(publicListing, 168 - 1 / hour),
      await thread(publicListing, 168),
      await thread(publicListing, 168 + 1 / hour),
      await thread(publicListing, 240, 1, 1),
    ];
    await refresh(publicListing);
    await pages(publicListing, threads);
    const stored = await system.database.pool.query<{
      thread_id: string;
      created_at: string;
      last_activity_at: string;
      score: number;
      hot_rank: number;
      active_rank: number;
    }>(
      `SELECT thread_id, created_at::text, last_activity_at::text, score, hot_rank, active_rank
       FROM content.publication_policy_thread WHERE route=$1 AND board_id=$2`,
      [routeOf(publicListing.policyId), publicListing.policyId],
    );
    for (const value of threads) {
      const row = stored.rows.find(({ thread_id }) => thread_id === value.id)!;
      expect(Date.parse(row.created_at)).toBe(value.createdAt);
      expect(Date.parse(row.last_activity_at)).toBe(value.activityAt);
      expect(row.score).toBe(value.score);
      expect(row.hot_rank).toBeCloseTo(expectedRank(value.score, value.createdAt, at), 12);
      expect(row.active_rank).toBeCloseTo(expectedRank(value.score, value.activityAt, at), 12);
      if (value.createdAt === at - 168 * hour) expect(row.hot_rank).toBeGreaterThan(0);
      if (value.createdAt === at - 168 * hour - 1) expect(row.hot_rank).toBe(0);
    }
    const protectedListing = await discussionPlace('protected');
    const hidden = await thread(protectedListing, 1);
    await refresh(protectedListing);
    for (const actor of [null, system.actors.other, banned]) {
      for (const sort of sorts) {
        const response = await request(actor, 'GET', discussionThreadsPath(protectedListing, { sort, limit: '2' }));
        expect(response.status).toBe(404);
        expect(await response.text()).not.toContain(hidden.id);
      }
    }
  },
  120_000,
);

test.serial(
  'replies and votes move a thread in active and hot exactly as the formulas say for every readable persona',
  async () => {
    const place = await publicPlace();
    const leader = await thread(place, 0.5);
    const voted = await thread(place, 0.75);
    const replied = await thread(place, 6);
    const threads = [leader, voted, replied];
    await refresh(place);
    await pages(place, threads);
    const beforeHot = order(threads, 'hot', at);
    expect(order(threads, 'active', at)).toEqual([leader.id, voted.id, replied.id]);
    await reply(replied, at);
    await refresh(place);
    expect(order(threads, 'active', at)).toEqual([replied.id, leader.id, voted.id]);
    expect(order(threads, 'hot', at)).toEqual(beforeHot);
    await pages(place, threads);
    const votedAt = at + 10 * 60_000;
    instant = votedAt;
    await vote(voted, system.actors.other, 'upvote');
    await refresh(place, votedAt);
    expect(order(threads, 'hot', votedAt)).toEqual([voted.id, leader.id, replied.id]);
    await pages(place, threads, votedAt);
  },
  120_000,
);
