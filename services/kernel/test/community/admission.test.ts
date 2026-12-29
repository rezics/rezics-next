import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { Account, CommunityDriver, Fixture, Realm } from '../../../../specs/community-driver.ts';
import type { AdmissionPage, AdmissionReceipt, OwnAdmission } from '../../src/community/admission-contract.ts';
import { accountDeletionRuntime } from '../support/account-deletion.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
  queryCommunityDatabase,
} from './community-driver.ts';
import { characterRequest } from './character-journey.ts';

setDefaultTimeout(180_000);

let driver: CommunityDriver;
let fixture: Fixture;
const key = () => JSON.stringify(crypto.randomUUID());

beforeAll(async () => {
  driver = await createCommunityDriver();
  fixture = await driver.provision();
});

afterAll(async () => {
  await driver?.close();
  await closeCommunityDrivers();
});

async function create(options: Partial<Pick<Realm, 'visibility'>> & { discoverability?: string; joinPolicy?: string }) {
  const { realm } = await characterRequest<{ realm: Realm }>(
    driver,
    {
      actor: fixture.owner,
      method: 'POST',
      path: '/v1/realms',
      body: {
        title: 'Invitation and review',
        visibility: 'protected',
        summary: 'Private reading notes',
        contextId: fixture.contextId,
        ...options,
      },
    },
    201,
  );
  const path = `/v1/realms/${realm.realmId}`;
  const queue = `${path}/admissions`;
  return { realm, path, queue, own: `${queue}/me` };
}

const read = (actor: Account | null, path: string) => driver.request({ actor, method: 'GET', path });
const post = (actor: Account, path: string, body: unknown, idempotency = key()) =>
  driver.request({ actor, method: 'POST', path, key: idempotency, body });
const decide = (actor: Account, path: string, body: unknown, idempotency = key()) =>
  characterRequest<AdmissionReceipt>(driver, { actor, method: 'POST', path, body, key: idempotency });
const status = (actor: Account, path: string) => characterRequest<OwnAdmission>(driver, { actor, method: 'GET', path });

test('listed private requests disclose only their own status until an exact current approval publishes membership', async () => {
  const { owner, member, outsider } = fixture;
  const { realm, path, queue, own } = await create({ discoverability: 'listed', joinPolicy: 'approval_required' });
  const request = { action: 'request', message: 'Joining the reading group' };
  const submit = key();
  const initial = await decide(member, own, request, submit);
  expect(initial).toMatchObject({ state: 'pending', workflowId: null });
  expect(await decide(member, own, request, submit)).toEqual(initial);
  expect((await post(member, own, request)).status).toBe(409);
  expect((await read(member, path)).status).toBe(404);
  expect((await read(member, queue)).status).toBe(404);
  expect(await status(outsider, own)).toMatchObject({ entry: null, settlement: 'none' });
  const page = await read(owner, queue);
  expect(page.headers.get('cache-control')).toBe('private, no-store');
  expect((await page.json()) as AdmissionPage).toMatchObject({
    realmId: realm.realmId,
    joinPolicy: 'approval_required',
    next: null,
    items: [{ id: initial.id, kind: 'request', accountId: member.id, message: request.message }],
  });
  const approve = { action: 'approve', accountId: member.id, id: initial.id };
  await decide(member, own, { action: 'withdraw', id: initial.id });
  const second = await decide(member, own, request);
  expect(second.id).not.toBe(initial.id);
  expect((await post(owner, queue, approve)).status).toBe(409);
  await decide(owner, queue, { ...approve, id: second.id, action: 'reject' });
  expect(await status(member, own)).toMatchObject({ member: false, entry: { state: 'rejected', message: '' } });
  const final = await decide(member, own, request);
  const review = { ...approve, id: final.id };
  const approveKey = key();
  const approved = await decide(owner, queue, review, approveKey);
  expect(approved).toMatchObject({ id: final.id, state: 'approved', workflowId: expect.any(String) });
  await driver.settle();
  expect(await decide(owner, queue, review, approveKey)).toEqual(approved);
  expect((await read(member, path)).status).toBe(200);
  expect(await status(member, own)).toMatchObject({ member: true, settlement: 'joined', entry: { state: 'approved' } });
  expect((await read(outsider, path)).status).toBe(404);
  expect(
    (await driver.request({ actor: member, method: 'DELETE', path: `${path}/membership`, key: key() })).status,
  ).toBe(202);
  await driver.settle();
  expect(await status(member, own)).toMatchObject({ member: false, settlement: 'ended' });
  expect((await post(owner, queue, review)).status).toBe(409);
});

test('a hidden Realm link identifies no resource to another account and a superseded invitation cannot be accepted', async () => {
  const { owner, member, outsider } = fixture;
  const { realm, path, queue, own } = await create({});
  const invite = { action: 'invite', accountId: member.id };
  expect((await read(null, own)).status).toBe(401);
  expect((await read(member, own)).status).toBe(404);
  expect((await post(member, own, { action: 'request' })).status).toBe(404);
  const first = await decide(owner, queue, invite);
  await driver.settle();
  expect(first).toMatchObject({ state: 'pending', workflowId: null });
  expect((await read(member, path)).status).toBe(404);
  expect((await read(outsider, own)).status).toBe(404);
  const response = await read(member, own);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const preview = await response.json();
  expect(preview).toMatchObject({
    realmId: realm.realmId,
    title: realm.title,
    member: false,
    entry: { id: first.id, accountId: member.id, kind: 'invitation', state: 'pending' },
  });
  expect(JSON.stringify(preview)).not.toContain('Private reading notes');
  expect((await post(outsider, own, { action: 'accept', id: first.id })).status).toBe(404);
  await decide(owner, queue, { ...invite, action: 'revoke', id: first.id });
  expect((await read(member, own)).status).toBe(404);
  const second = await decide(owner, queue, invite);
  expect((await post(member, own, { action: 'accept', id: first.id })).status).toBe(404);
  await decide(member, own, { action: 'decline', id: second.id });
  expect((await read(member, own)).status).toBe(404);
  const last = await decide(owner, queue, invite);
  const accept = { action: 'accept', id: last.id };
  const acceptKey = key();
  const accepted = await decide(member, own, accept, acceptKey);
  expect(accepted).toMatchObject({ state: 'accepted', workflowId: expect.any(String) });
  await driver.settle();
  expect(await decide(member, own, accept, acceptKey)).toEqual(accepted);
  expect(await status(member, own)).toMatchObject({ member: true, settlement: 'joined' });
  expect((await read(member, path)).status).toBe(200);
  expect((await read(outsider, own)).status).toBe(404);
});

test('public readership cannot bypass review, and neither a policy round trip nor unban restores an application', async () => {
  const { owner, member } = fixture;
  const { realm, path, queue, own } = await create({ visibility: 'public', joinPolicy: 'approval_required' });
  const mutable = async (head: string, joinPolicy: string) =>
    (
      await characterRequest<{ realm: Realm }>(driver, {
        actor: owner,
        method: 'PATCH',
        path,
        ifMatch: JSON.stringify(head),
        body: { joinPolicy },
      })
    ).realm.headRevisionId;
  expect((await read(member, path)).status).toBe(200);
  expect((await driver.request({ actor: member, method: 'POST', path: `${path}/membership`, key: key() })).status).toBe(
    403,
  );
  expect((await post(owner, `${path}/members`, { accountId: owner.id })).status).toBe(403);
  const request = { action: 'request' };
  const first = await decide(member, own, request);
  const closed = await mutable(realm.headRevisionId, 'closed');
  expect((await post(member, own, request)).status).toBe(409);
  expect((await post(owner, queue, { action: 'invite', accountId: member.id })).status).toBe(409);
  await mutable(closed, 'approval_required');
  const approve = { action: 'approve', accountId: member.id };
  expect((await post(owner, queue, { ...approve, id: first.id })).status).toBe(409);
  const second = await decide(member, own, request);
  const ban = `${path}/bans/${member.id}`;
  await characterRequest(driver, { actor: owner, method: 'PUT', path: ban, body: { reason: 'Membership suspension' } });
  expect((await driver.request({ actor: owner, method: 'DELETE', path: ban, key: key() })).status).toBe(204);
  expect((await post(owner, queue, { ...approve, id: second.id })).status).toBe(409);
  expect(await status(member, own)).toMatchObject({ entry: { state: 'expired' }, member: false });
  const resumed = await decide(member, own, request);
  expect(resumed.state).toBe('pending');
  await driver.settle();
  const locator = await queryCommunityDatabase<{ key: string }>(
    "SELECT key FROM community.party_locator WHERE account_id = $1 AND kind = 'admission' AND owner_id = $2 AND key = $3",
    [member.id, realm.realmId, resumed.id],
  );
  expect(locator).toEqual([{ key: resumed.id }]);
});

test('manager continuation starts after the twentieth entry and cannot cross a change of admission policy', async () => {
  const { owner } = fixture;
  const { realm, path, queue, own } = await create({ discoverability: 'unlisted', joinPolicy: 'approval_required' });
  const accounts = accountDeletionRuntime(communityFixtureRuntime().system);
  const ids: string[] = [];
  for (let i = 0; i < 21; i++) {
    const { accountId, bearer } = await accounts.person();
    const request = await decide({ id: accountId, bearer }, own, { action: 'request' });
    ids.push(request.id);
  }
  const first = await characterRequest<AdmissionPage>(driver, { actor: owner, method: 'GET', path: queue });
  expect(first.items.length).toBe(20);
  expect(first.next).toEqual(expect.any(String));
  const page = `${queue}?cursor=${encodeURIComponent(first.next!)}`;
  const last = await characterRequest<AdmissionPage>(driver, { actor: owner, method: 'GET', path: page });
  expect(last.items.length).toBe(1);
  expect(last.next).toBeNull();
  expect([...first.items, ...last.items].map((row) => row.id).sort()).toEqual(ids.sort());
  await characterRequest(driver, {
    actor: owner,
    method: 'PATCH',
    path,
    ifMatch: JSON.stringify(realm.headRevisionId),
    body: { joinPolicy: 'closed' },
  });
  expect((await read(owner, page)).status).toBe(409);
});
