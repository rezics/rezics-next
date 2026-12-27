import { createNativeContentSystemWithWriteRateOverrides, type NativeContentSystem } from './support/native-system.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { installRealmMember, provisionNativeDiscussionPlace } from './support/native-board-host.ts';
import { discussionThreadsPath, replayDiscussionEvents } from './support/discussion-place-seed.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import type { ContentCredential } from './support/system.ts';

type Thread = { id: string; firstPost: { id: string } };
type Page = { placeId: string; pinnedThreads: Thread[]; threads: Thread[]; next: string | null };
let system: NativeContentSystem;
const owner = () => system.actors.author;
const member = () => system.actors.other;
const moderator = () => system.actors.moderator;
const highWriteBudget = JSON.stringify({
  'new-account': { write: { maximum: 10_000, seconds: 86_400 } },
  member: { write: { maximum: 10_000, seconds: 86_400 } },
});

async function request(
  actor: ContentCredential,
  method: string,
  path: string,
  body?: unknown,
  key = crypto.randomUUID(),
) {
  return system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${actor.bearer}`,
        ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(key) }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function json<T>(actor: ContentCredential, method: string, path: string, body?: unknown): Promise<T> {
  const response = await request(actor, method, path, body);
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response.json() as Promise<T>;
}

async function grantRole(
  realmId: string,
  actor: ContentCredential,
  role: 'community.realm.member' | 'community.realm.moderator',
) {
  await json(owner(), 'POST', '/v1/roleGrants', {
    resource: { route: routeOf(realmId), id: realmId },
    subject: { kind: 'account', id: actor.actor.accountId },
    role,
    valid: '(,)',
  });
}

beforeAll(async () => {
  system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL! },
    highWriteBudget,
  );
  await bootstrapRelease(system.database.pool, bundledRelease);
}, 120_000);

afterAll(async () => {
  await system?.close();
});

test.serial(
  'Realm pins are ordered, bounded, current-authorized and separate from sparse discussion continuation',
  async () => {
    const pool = system.database.pool;
    const place = await provisionNativeDiscussionPlace(system.kernel, pool, owner(), {
      label: 'Pinned discussions',
      realmVisibility: 'protected',
    });
    const { realmId, policyId } = place;
    // Owning a discussion policy and reading the Realm do not confer Realm curation authority.
    await pool.query(
      `INSERT INTO access.resource_role_grant(route,resource_id,subject_id,subject_role,grant_role,valid,transaction_id)
       VALUES ($1,$2,$3,'','content.board.owner','(,)',$4)`,
      [routeOf(policyId), policyId, member().actor.accountId, crypto.randomUUID()],
    );
    await installRealmMember(pool, realmId, member().actor.accountId);
    await grantRole(realmId, member(), 'community.realm.member');
    const threads: Thread[] = [];
    for (let index = 0; index < 8; index++) {
      const title = `Pin candidate ${index}`;
      const { thread } = await json<{ thread: Thread }>(owner(), 'POST', '/v1/threads', {
        placeId: realmId,
        kind: 'discussion',
        title,
        body: fromPlainText(title),
        licence: 'MIT',
        visibility: 'published',
      });
      threads.push(thread);
    }
    // The isolated host has no projection worker. Drain each source partition before pinning.
    const sources = new Map(threads.map(({ id }) => [partitionOf(routeOf(id)!), routeOf(id)!] as const));
    for (const route of sources.values()) await replayDiscussionEvents(pool, route);
    const list = discussionThreadsPath(place);
    const visible = await json<Page>(member(), 'GET', list);
    expect(visible.placeId).toBe(realmId);
    expect(visible.threads).toHaveLength(8);
    const path = ({ id }: Thread) => `/v1/publication-places/${realmId}/pins/${id}?kind=discussion`;
    const change = (thread: Thread, pinned: boolean, key = crypto.randomUUID()) =>
      request(member(), 'PUT', path(thread), { pinned }, key);
    const pin = (thread: Thread, pinned: boolean) =>
      json<{ pinPosition: number | null }>(member(), 'PUT', path(thread), { pinned });
    expect((await change(threads[0]!, true)).status).toBe(403);
    for (const actor of [member(), moderator()]) await grantRole(realmId, actor, 'community.realm.moderator');

    const replayKey = crypto.randomUUID();
    const replayTarget = threads[1]!;
    for (const index of [0, 1, 2, 4]) {
      const thread = threads[index]!;
      expect((await change(thread, true, thread === replayTarget ? replayKey : undefined)).status).toBe(200);
    }
    // Competing commands for the last slot serialize on the publication policy.
    const attempts = await Promise.all([6, 7].map((index) => change(threads[index]!, true)));
    expect(attempts.map((response) => response.status).sort()).toEqual([200, 409]);
    const fifth = threads[attempts[0]!.ok ? 6 : 7]!;
    const ordinary = [threads[3]!, threads[5]!, threads[attempts[0]!.ok ? 7 : 6]!];
    expect((await pin(threads[0]!, true)).pinPosition).toBe(5);
    await pin(threads[2]!, false);
    await pin(threads[2]!, true);
    const pinned = [threads[2]!.id, fifth.id, threads[4]!.id, threads[1]!.id, threads[0]!.id];
    const pagePath = (sort: string, cursor?: string | null) =>
      discussionThreadsPath(place, { limit: '1', sort, ...(cursor ? { cursor } : {}) });
    const page = (sort: string, cursor?: string | null) => json<Page>(member(), 'GET', pagePath(sort, cursor));
    const stale = async (path: string) => {
      const response = await request(member(), 'GET', path);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'invalid_cursor' });
    };
    for (const sort of ['newest', 'oldest', 'active', 'hot']) {
      const first = await page(sort);
      expect(first.pinnedThreads.map(({ id }) => id)).toEqual(pinned);
      expect(first.next).toBeString();
      const seen = new Set(first.threads.map(({ id }) => id));
      let cursor = first.next;
      while (cursor) {
        const result = await page(sort, cursor);
        expect(result.pinnedThreads).toEqual([]);
        for (const thread of result.threads) {
          expect(pinned).not.toContain(thread.id);
          expect(seen.has(thread.id)).toBe(false);
          seen.add(thread.id);
        }
        cursor = result.next;
      }
      expect(seen).toEqual(new Set(ordinary.map(({ id }) => id)));
      const previous = pagePath(sort, first.next);
      // Fresh keys and unchanged desired state keep the original cursor valid.
      await pin(threads[0]!, true);
      await pin(ordinary[0]!, false);
      expect((await request(member(), 'GET', previous)).status).toBe(200);
      await pin(threads[2]!, false);
      await stale(previous);
      const unpinned = await page(sort);
      expect(unpinned.next).toBeString();
      await pin(threads[2]!, true);
      await stale(previous);
      await stale(pagePath(sort, unpinned.next));
    }

    // Hold an actual native read after it observed the cohort, then mutate
    // through the mounted pin command before allowing disclosure to finish.
    const prepare = system.access.prepareReadDecisions;
    if (!prepare) throw new Error('Native read decisions unavailable');
    const entered = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    let held = false;
    system.access.prepareReadDecisions = async (input) => {
      const decisions = await prepare.call(system.access, input);
      return {
        ...decisions,
        async decide(...args: Parameters<typeof decisions.decide>) {
          const input = args[1];
          if (!held && input.action === 'thread:read') {
            held = true;
            entered.resolve();
            await released.promise;
          }
          return decisions.decide(...args);
        },
      };
    };
    const racingRead = request(member(), 'GET', pagePath('newest'));
    try {
      await Promise.race([
        entered.promise,
        racingRead.then(() => {
          throw new Error('Read missed cohort barrier');
        }),
      ]);
      await pin(threads[2]!, false);
    } finally {
      released.resolve();
      system.access.prepareReadDecisions = prepare;
    }
    expect((await racingRead).status).toBe(400);
    await pin(threads[2]!, true);
    const retainedCursor = (await page('newest')).next;
    expect(retainedCursor).toBeString();

    // Inert native projection references force a sparse page to exhaust its entire
    // raw window; the real ordinary candidates are beyond that first 200-row batch.
    const ghosts = Array.from({ length: 205 }, () => newId(routeOf(policyId)!));
    await system.database.pool.query(
      `INSERT INTO content.publication_policy_thread (route, board_id, thread_id, created_at, published_at, source_epoch, source_position)
     SELECT $1, $2, id, '2099-01-01'::timestamptz, '2099-01-01'::timestamptz, 1, 1 FROM unnest($3::uuid[]) AS id`,
      [routeOf(policyId), policyId, ghosts],
    );
    const sparse = await page('newest');
    expect(sparse.threads).toEqual([]);
    expect(sparse.pinnedThreads.map(({ id }) => id)).toEqual(pinned);
    expect(sparse.next).toBeString();
    const readablePayload = Buffer.from(sparse.next!.split('.')[0]!, 'base64url').subarray(2).toString();
    for (const id of [...ghosts, ...pinned]) expect(readablePayload).not.toContain(id);
    const beyond = await page('newest', sparse.next);
    expect(beyond.pinnedThreads).toEqual([]);
    expect(ordinary.map(({ id }) => id)).toContain(beyond.threads[0]!.id);

    const hidden = threads[0]!;
    const hiddenDown = await request(member(), 'POST', `/v1/posts/${hidden.firstPost.id}:takeDown`, {
      reason: 'Hide pinned thread',
    });
    expect(hiddenDown.status).toBe(200);
    expect((await change(hidden, true)).status).toBe(404);
    const afterHide = await json<Page>(member(), 'GET', list);
    expect(afterHide.pinnedThreads.map(({ id }) => id)).toEqual(pinned.filter((id) => id !== hidden.id));

    // Realm bans require the fixture's curation role to be withdrawn first.
    await system.database.pool.query(
      `DELETE FROM access.resource_role_grant
       WHERE route = $1 AND resource_id = $2 AND subject_id = $3 AND grant_role = 'community.realm.moderator'`,
      [routeOf(realmId), realmId, member().actor.accountId],
    );
    expect((await change(replayTarget, true, replayKey)).status).toBe(403);
    // An independent moderation grant cannot bypass a protected Realm read ban.
    await seedGovernanceAuthority(pool, routeOf(realmId)!, realmId, member().actor.accountId, ['moderation:takedown']);
    expect((await change(replayTarget, true, replayKey)).status).toBe(200);
    await json(moderator(), 'PUT', `/v1/realms/${realmId}/bans/${member().actor.accountId}`, {
      reason: 'Revoked moderator',
    });
    const replay = await change(replayTarget, true, replayKey);
    expect(replay.status).toBe(404);
    expect(await replay.text()).not.toContain(replayTarget.id);
    const concealedRealm = await request(member(), 'GET', pagePath('newest', retainedCursor));
    expect(concealedRealm.status).toBe(404);
    const concealedBody = await concealedRealm.text();
    for (const id of pinned) expect(concealedBody).not.toContain(id);
  },
  120_000,
);
