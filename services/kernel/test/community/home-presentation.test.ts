import { afterAll, beforeAll, expect, test } from 'bun:test';
import { serializeDocument } from '@rezics/document';
import { Compile } from 'typebox/compile';
import { readRealmHomePresentation } from '../../src/community/realm-home-presentation.ts';
import openMembership from '../../src/community/membership-open.sql';
import { CommunityPresentationSchema } from '../../src/content/community-presentation-model.ts';
import type { Access } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createReactionRelayBase, type ReactionRelayBase } from '../content/reaction-relay-convergence-fixture.ts';

let world: ReactionRelayBase;
beforeAll(async () => {
  world = await createReactionRelayBase();
}, 120_000);
afterAll(async () => {
  await world?.system.close();
});

async function adoptedRealm(title: string) {
  const target = await world.createRealmTarget(title, 'public');
  const realm = await world.call('GET', `/v1/realms/${target.realmId}`, { bearer: world.author.bearer });
  expect(realm.response.status, realm.text).toBe(200);
  const post = await world.call('GET', `/v1/posts/${target.postId}`);
  expect(post.response.status, post.text).toBe(200);
  const pin = { postId: target.postId, revisionId: post.value!.post.revisionId as string };
  const selected = await patch(target.realmId, realm.value!.realm.headRevisionId, {
    summary: '',
    presentation: { avatarMediaId: null, bannerMediaId: null, rules: pin },
  });
  return { ...target, realm: selected.value!.realm, post: post.value!.post, pin };
}

async function patch(realmId: string, head: string, body: unknown, expectedStatus = 200) {
  const result = await world.call('PATCH', `/v1/realms/${realmId}`, {
    bearer: world.author.bearer,
    key: crypto.randomUUID(),
    headers: { 'if-match': JSON.stringify(head) },
    body,
  });
  expect(result.response.status, result.text).toBe(expectedStatus);
  return result;
}

function read(realmId: string, access = world.system.access) {
  return readRealmHomePresentation(
    { pool: world.system.database.pool, access, clock: () => new Date(), deadlineNow: () => Date.now() },
    realmId,
    {
      actor: { kind: 'anonymous' },
      deadline: Date.now() + 30_000,
    },
  );
}

/** The native reader releases its first home snapshot before preparing rules. */
function atRulesBoundary(work: () => Promise<void>): Access {
  const native = world.system.access;
  let pending = true;
  return {
    ...native,
    async prepareReadDecisions(input) {
      if (pending && input.actions.has('post:read')) {
        pending = false;
        await work();
      }
      return native.prepareReadDecisions!(input);
    },
  };
}

test.serial(
  'Expose the adopted native Realm presentation for its home',
  async () => {
    const target = await adoptedRealm('Native Realm home');
    const result = await world.call('GET', `/v1/realms/${target.realmId}/presentation`);
    expect(result.response.status, result.text).toBe(200);
    expect(Object.keys(result.value!)).toEqual(['community']);
    const community = result.value!.community;
    expect(Compile(CommunityPresentationSchema()).Check(community)).toBe(true);
    expect(community).toMatchObject({
      realmId: target.realmId,
      contextId: target.realm.contextId,
      name: 'Native Realm home',
      description: '',
      avatar: { state: 'none', value: null },
      banner: { state: 'none', value: null },
      members: { state: 'current', count: 0, version: '0' },
      rules: {
        state: 'available',
        value: { ...target.pin, licence: target.post.licence, sha256: target.post.sha256 },
      },
      join: { membership: 'unknown', action: 'sign-in' },
    });
    expect(serializeDocument(community.rules.value.body)).toBe(serializeDocument(target.post.body));
  },
  120_000,
);

test.serial(
  'home presentation obeys current rules, protected Realm and removal disclosure',
  async () => {
    const { realmId, realm, pin } = await adoptedRealm('Home disclosure');
    const media = await patch(
      realmId,
      realm.headRevisionId,
      { presentation: { avatarMediaId: newId(routeOf(realmId)!), bannerMediaId: null, rules: pin } },
      409,
    );
    expect(media.value!.code).toBe('media_unavailable');
    const current = await world.call('GET', `/v1/realms/${realmId}`, { bearer: world.author.bearer });
    expect(current.response.status, current.text).toBe(200);
    expect(current.value!.realm.headRevisionId).toBe(realm.headRevisionId);
    expect(current.value!.realm.presentation).toEqual({ avatarMediaId: null, bannerMediaId: null, rules: pin });

    await world.command(
      'POST',
      `/v1/posts/${pin.postId}:takeDown`,
      { reason: 'Hide native rules' },
      {
        bearer: world.governance.bearer,
        expectedStatus: 200,
      },
    );
    const concealed = await world.call('GET', `/v1/realms/${realmId}/presentation`);
    expect(concealed.response.status, concealed.text).toBe(200);
    expect(concealed.value!.community.rules).toEqual({ state: 'none', value: null });
    expect(concealed.value!.community.avatar).toEqual({ state: 'none', value: null });
    expect(concealed.text).not.toContain(pin.revisionId);

    const protectedRealm = await patch(realmId, realm.headRevisionId, { visibility: 'protected' });
    const denied = await world.call('GET', `/v1/realms/${realmId}/presentation`);
    const missing = await world.call('GET', `/v1/realms/${newId(routeOf(realmId)!)}/presentation`);
    expect(denied.response.status, denied.text).toBe(404);
    expect(missing.response.status, missing.text).toBe(404);
    expect(denied.value!.code).toBe(missing.value!.code);
    expect(denied.text).not.toContain(realmId);
    const owner = await world.call('GET', `/v1/realms/${realmId}/presentation`, {
      bearer: world.author.bearer,
    });
    expect(owner.response.status, owner.text).toBe(200);
    expect(owner.value!.community).toMatchObject({
      realmId,
      contextId: realm.contextId,
      members: { state: 'current', count: 0, version: '0' },
      join: { membership: 'nonmember', action: null },
    });
    const empty = { avatarMediaId: null, bannerMediaId: null, rules: null };
    const cleared = await patch(realmId, protectedRealm.value!.realm.headRevisionId, { presentation: empty });
    expect(cleared.value!.realm.presentation).toEqual(empty);

    const lifecycle = await world.call('GET', `/v1/realms/${realmId}/lifecycle`, {
      bearer: world.author.bearer,
    });
    expect(lifecycle.response.status, lifecycle.text).toBe(200);
    await world.command(
      'POST',
      `/v1/realms/${realmId}/removal`,
      {
        expectedVersion: lifecycle.value!.container.version,
        reason: 'Remove the Realm',
      },
      {
        headers: { 'if-match': JSON.stringify(lifecycle.value!.container.headRevisionId) },
        expectedStatus: 200,
      },
    );
    const removed = await world.call('GET', `/v1/realms/${realmId}/presentation`, {
      bearer: world.author.bearer,
    });
    expect(removed.response.status, removed.text).toBe(404);
    expect(removed.text).not.toContain(realmId);
  },
  120_000,
);

test.serial(
  'home composition preserves native unavailable states and withholds changed final sources',
  async () => {
    const target = await adoptedRealm('Home source transitions');
    const native = world.system.access;
    await expect(
      read(target.realmId, {
        ...native,
        async prepareReadDecisions() {
          throw new Error('Required native Realm source unavailable');
        },
      }),
    ).rejects.toMatchObject({ code: 'dependency_unavailable' });

    const unavailable = await read(
      target.realmId,
      atRulesBoundary(async () => {
        throw new Error('Optional native rules source unavailable');
      }),
    );
    expect(unavailable?.rules).toEqual({ state: 'unavailable', value: null });
    expect((await read(target.realmId))?.rules.state).toBe('available');

    const changed = await read(
      target.realmId,
      atRulesBoundary(async () => {
        // Exercise the actual producer trigger, without a replacement count source.
        await openMembership.run(world.system.database.pool, {
          route: routeOf(target.realmId)!,
          realm_id: target.realmId,
          account_id: world.other.accountId,
          reservation_id: newId(routeOf(world.other.accountId)!),
          transaction_id: newId(routeOf(target.realmId)!),
          at: new Date().toISOString(),
        });
      }),
    );
    expect(changed?.members).toEqual({ state: 'unknown', count: null, version: null });
    expect((await read(target.realmId))?.members).toEqual({ state: 'current', count: 1, version: '1' });

    const lost = await read(
      target.realmId,
      atRulesBoundary(async () => {
        await patch(target.realmId, target.realm.headRevisionId, { visibility: 'protected' });
      }),
    );
    expect(lost).toBeNull();
  },
  120_000,
);
