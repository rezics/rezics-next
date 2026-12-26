import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Account, CommunityDriver, Fixture, Realm } from '../../../../specs/community-driver.ts';
import { routeOf } from '../../src/route/route.ts';
import {
  closeCommunityDrivers,
  createCommunityDriver,
  queryCommunityDatabase,
  restartWorker,
  worker,
} from './community-driver.ts';

let driver: CommunityDriver;
let fixture: Fixture;

beforeAll(async () => {
  driver = await createCommunityDriver();
  fixture = await driver.provision();
}, 180_000);

afterAll(closeCommunityDrivers);

async function call(
  method: 'GET' | 'POST' | 'DELETE' | 'PUT',
  path: string,
  actor: Account | null = fixture.owner,
  body?: unknown,
  key?: string,
) {
  return driver.request({
    method,
    path,
    actor,
    ...(body === undefined ? {} : { body }),
    ...(method === 'GET' ? {} : { key: key ?? JSON.stringify(crypto.randomUUID()) }),
  });
}

async function json<T>(response: Response, status = 200): Promise<T> {
  expect(response.status, response.status === status ? undefined : await response.clone().text()).toBe(status);
  return response.json() as Promise<T>;
}

async function realm(visibility: 'public' | 'protected' = 'public') {
  const { realm } = await json<{ realm: Realm }>(
    await call('POST', '/v1/realms', fixture.owner, {
      title: 'Members Realm',
      visibility,
      contextId: fixture.contextId,
    }),
    201,
  );
  return realm;
}

const memberPath = (value: Realm) => `/v1/realms/${value.realmId}/members`;

async function waitForMembershipWorkflow(workflowId: string) {
  const deadline = Date.now() + 45_000;
  let status: string | undefined;
  do {
    const [workflow] = await queryCommunityDatabase<{ status: string }>(
      'SELECT status FROM dbos.workflow_status WHERE workflow_uuid = $1',
      [workflowId],
    );
    status = workflow?.status;
    if (status === 'SUCCESS') return;
    if (status !== 'PENDING' && status !== 'ENQUEUED') break;
    await Bun.sleep(100);
  } while (Date.now() < deadline);
  throw new Error(`Membership workflow ${workflowId} did not succeed: ${status ?? 'missing'}`);
}

test.serial(
  'the manager reads actual members, inspects an exact account, and follows existing membership and ban outcomes',
  async () => {
    const currentRealm = await realm();
    const empty = await json<{
      realmId: string;
      realmLabel: string;
      pageBound: number;
      state: string;
      viewer: { accountId: string; authority: string } | null;
      items: unknown[];
      next: string | null;
      selected: null;
    }>(await call('GET', memberPath(currentRealm)));
    expect(empty).toMatchObject({
      realmId: currentRealm.realmId,
      realmLabel: 'Members Realm',
      pageBound: 20,
      state: 'ready',
      viewer: { accountId: fixture.owner.id },
      items: [],
      next: null,
      selected: null,
    });
    expect(empty.viewer?.authority).toMatch(/^mra1\.\d+\.[A-Za-z0-9_-]{43}$/);
    const ownerInspection = await json<{
      selected: { actions: { ban: { state: string; reason?: string } } };
    }>(await call('GET', `${memberPath(currentRealm)}?accountId=${fixture.owner.id}`));
    expect(ownerInspection.selected).toMatchObject({
      membership: 'none',
      actions: { addMember: { state: 'available', body: { accountId: fixture.owner.id } } },
    });
    expect(ownerInspection.selected.actions.ban).toMatchObject({
      state: 'prohibited',
      reason: 'protected_owner_or_moderator',
    });

    await worker.stop();
    try {
      const key = JSON.stringify(crypto.randomUUID());
      const pendingAdd = await json<{ workflowId: string }>(
        await call('POST', memberPath(currentRealm), fixture.owner, { accountId: fixture.member.id }, key),
        202,
      );
      const replay = await json<{ workflowId: string }>(
        await call('POST', memberPath(currentRealm), fixture.owner, { accountId: fixture.member.id }, key),
        202,
      );
      expect(replay).toEqual(pendingAdd);
      const pending = await json<{ items: { accountId: string }[]; selected: { membership: string } }>(
        await call('GET', `${memberPath(currentRealm)}?accountId=${fixture.member.id}`),
      );
      expect(pending.items).toEqual([]);
      expect(pending.selected).toMatchObject({ accountId: fixture.member.id, membership: 'none' });
    } finally {
      await restartWorker();
      await driver.settle();
    }

    const populated = await json<{
      items: {
        accountId: string;
        identity: { state: string; displayName: string | null } | null;
        displayName: string;
        actions: { ban: { state: string; method?: string; path?: string; expectedStatus?: number } };
      }[];
      selected: {
        accountId: string;
        membership: string;
        banState: string;
        actions: { addMember: { state: string; method?: string; path?: string; expectedStatus?: number } };
      } | null;
      next: string | null;
    }>(await call('GET', `${memberPath(currentRealm)}?accountId=${fixture.outsider.id}`));
    expect(populated.items).toHaveLength(1);
    expect(populated.items[0]).toMatchObject({
      accountId: fixture.member.id,
      membership: 'member',
      displayName: 'Member',
    });
    expect(populated.items[0]?.identity?.state).toBe('active');
    expect(populated.items[0]?.actions.ban).toMatchObject({
      state: 'available',
      method: 'PUT',
      path: `/v1/realms/${currentRealm.realmId}/bans/${fixture.member.id}`,
      expectedStatus: 200,
    });
    expect(populated.selected).toMatchObject({ accountId: fixture.outsider.id, membership: 'none' });
    expect(populated.selected?.banState).toBe('clear');
    expect(populated.selected?.actions.addMember).toMatchObject({
      state: 'available',
      method: 'POST',
      path: `/v1/realms/${currentRealm.realmId}/members`,
      expectedStatus: 202,
    });
    expect(populated.next).toBeNull();

    await worker.stop();
    try {
      expect((await call('DELETE', `/v1/realms/${currentRealm.realmId}/membership`, fixture.member)).status).toBe(202);
      const pendingLeave = await json<{ items: { accountId: string }[] }>(await call('GET', memberPath(currentRealm)));
      expect(pendingLeave.items.map((item) => item.accountId)).toEqual([fixture.member.id]);
    } finally {
      await restartWorker();
      await driver.settle();
    }
    const afterLeave = await json<{ items: unknown[]; selected: { membership: string; banState: string } }>(
      await call('GET', `${memberPath(currentRealm)}?accountId=${fixture.member.id}`),
    );
    expect(afterLeave.items).toEqual([]);
    expect(afterLeave.selected).toMatchObject({ membership: 'none', banState: 'clear' });

    await json(
      await call('POST', '/v1/grants', fixture.owner, {
        resource: { route: routeOf(currentRealm.realmId), id: currentRealm.realmId },
        subject: { kind: 'account', id: fixture.outsider.id },
        actions: ['realm:manage'],
        valid: '(,)',
      }),
      201,
    );
    const expectBanWithheld = async () => {
      const path = `${memberPath(currentRealm)}?accountId=${fixture.member.id}`;
      expect(await json(await call('GET', path, fixture.outsider))).toMatchObject({
        selected: {
          accountId: fixture.member.id,
          membership: 'none',
          banState: 'unknown',
          actions: {
            addMember: { state: 'uncertain', reason: 'authority_unavailable' },
            ban: { state: 'prohibited', reason: 'not_authorized' },
            unban: { state: 'prohibited', reason: 'not_authorized' },
          },
        },
      });
    };
    await expectBanWithheld();

    await json(await call('POST', memberPath(currentRealm), fixture.owner, { accountId: fixture.member.id }), 202);
    await driver.settle();
    await worker.stop();
    try {
      await json(
        await call('PUT', `/v1/realms/${currentRealm.realmId}/bans/${fixture.member.id}`, fixture.owner, {
          reason: 'Repeated abuse',
        }),
      );
      const pendingRemoval = await json<{ items: { accountId: string; banState: string }[] }>(
        await call('GET', memberPath(currentRealm)),
      );
      expect(pendingRemoval.items).toMatchObject([{ accountId: fixture.member.id, banState: 'banned' }]);
    } finally {
      await restartWorker();
      await driver.settle();
    }
    const afterBan = await json<{
      items: unknown[];
      selected: {
        membership: string;
        banState: string;
        actions: {
          addMember: { state: string; reason?: string };
          unban: { state: string; method?: string; path?: string; expectedStatus?: number };
        };
      };
    }>(await call('GET', `${memberPath(currentRealm)}?accountId=${fixture.member.id}`));
    expect(afterBan.items).toEqual([]);
    expect(afterBan.selected).toMatchObject({ membership: 'none', banState: 'banned' });
    expect(afterBan.selected.actions.addMember).toMatchObject({ state: 'prohibited', reason: 'already_banned' });
    await expectBanWithheld();
    expect(afterBan.selected.actions.unban).toMatchObject({
      state: 'available',
      method: 'DELETE',
      path: `/v1/realms/${currentRealm.realmId}/bans/${fixture.member.id}`,
      expectedStatus: 204,
    });

    expect((await call('DELETE', `/v1/realms/${currentRealm.realmId}/bans/${fixture.member.id}`)).status).toBe(204);
    const afterUnban = await json<{
      selected: { membership: string; banState: string; actions: { unban: { state: string; reason?: string } } };
    }>(await call('GET', `${memberPath(currentRealm)}?accountId=${fixture.member.id}`));
    expect(afterUnban.selected).toMatchObject({ membership: 'none', banState: 'clear' });
    expect(afterUnban.selected.actions.unban).toMatchObject({ state: 'prohibited', reason: 'not_banned' });
  },
);

test.serial(
  'a Realm manager removes only the reviewed current membership and retains a replayable receipt',
  async () => {
    const currentRealm = await realm();
    const roster = memberPath(currentRealm);
    const removal = `${roster}/${fixture.member.id}`;
    const follow = `/v1/follows/${currentRealm.realmId}`;
    const inspect = async () =>
      json<{
        viewer: { authority: string };
        items: { accountId: string }[];
        selected: {
          episode: string;
          membership: 'member' | 'none';
          banState: string;
          actions: { removeMember: unknown };
        };
      }>(await call('GET', `${roster}?accountId=${fixture.member.id}`));
    const membership = `/v1/realms/${currentRealm.realmId}/membership`;
    const first = await json<{ workflowId: string }>(await call('POST', membership, fixture.member), 202);
    await waitForMembershipWorkflow(first.workflowId);
    const originalFollow = await json(await call('GET', follow, fixture.member));
    expect(originalFollow).toMatchObject({ follow: { state: 'following', reason: 'membership' } });
    const original = await inspect();
    const reviewed = { episode: original.selected.episode, authority: original.viewer.authority };
    expect(original.selected.actions.removeMember).toMatchObject({
      state: 'available',
      method: 'DELETE',
      path: removal,
      body: { episode: reviewed.episode },
      expectedStatus: 202,
    });
    expect((await call('DELETE', removal, fixture.outsider, reviewed)).status).toBe(403);
    expect(
      (
        await call('DELETE', removal, fixture.owner, {
          ...reviewed,
          episode: reviewed.authority.replace('mra1', 'mep1'),
        })
      ).status,
    ).toBe(412);

    const key = JSON.stringify(crypto.randomUUID());
    const receipt = await json<{ realmId: string; accountId: string; episode: string; workflowId: string }>(
      await call('DELETE', removal, fixture.owner, reviewed, key),
      202,
    );
    expect({ ...receipt }).toEqual({
      realmId: currentRealm.realmId,
      accountId: fixture.member.id,
      episode: reviewed.episode,
      workflowId: expect.any(String),
    });
    await waitForMembershipWorkflow(receipt.workflowId);
    const after = await inspect();
    expect(after.items).toEqual([]);
    expect(after.selected).toMatchObject({ membership: 'none', banState: 'clear' });
    expect(await json(await call('GET', follow, fixture.member))).toEqual(originalFollow);

    const next = await json<{ workflowId: string }>(await call('POST', membership, fixture.member), 202);
    await waitForMembershipWorkflow(next.workflowId);
    const rejoined = await inspect();
    expect(rejoined.selected.membership).toBe('member');
    expect(rejoined.selected.episode).not.toBe(reviewed.episode);
    expect((await call('DELETE', removal, fixture.owner, reviewed)).status).toBe(412);
    expect(await json(await call('DELETE', removal, fixture.owner, reviewed, key), 202)).toEqual(receipt);
    expect((await inspect()).selected.episode).toBe(rejoined.selected.episode);
    expect(await json(await call('GET', follow, fixture.member))).toEqual(originalFollow);
  },
);

// Suspension retires the shared Auth host. Run it after the other independent Realm cases.
test.serial('readers cannot enumerate the management roster and suspension or concealment withholds it', async () => {
  const publicRealm = await realm();
  const denied = await call('GET', memberPath(publicRealm), fixture.outsider);
  expect(denied.status).toBe(403);

  const protectedRealm = await realm('protected');
  const roster = memberPath(protectedRealm);
  const owner = await json(await call('GET', `${roster}?accountId=${fixture.owner.id}`));
  expect(owner).toMatchObject({
    selected: {
      accountId: fixture.owner.id,
      membership: 'none',
      actions: { addMember: { state: 'prohibited', reason: 'not_authorized' } },
    },
  });
  const self = await call('POST', roster, fixture.owner, { accountId: fixture.owner.id });
  expect(await json(self, 403)).toMatchObject({ code: 'forbidden', effect_status: 'not_applied' });
  const concealed = await call('GET', roster, fixture.outsider);
  const missing = await call('GET', `/v1/realms/${fixture.unknown.realm}/members`, fixture.outsider);
  expect(concealed.status).toBe(404);
  const { request_id: concealedRequest, ...concealedBody } = await concealed.json();
  const { request_id: missingRequest, ...missingBody } = await missing.json();
  expect(concealedRequest).toEqual(expect.any(String));
  expect(missingRequest).toEqual(expect.any(String));
  expect(concealedBody).toEqual(missingBody);

  expect((await driver.suspend(fixture.owner)).status).toBe(200);
  const suspended = await call('GET', memberPath(publicRealm), fixture.owner);
  expect(suspended.status).toBe(401);
});
