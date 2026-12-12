import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { Account, CommunityDriver, Fixture } from '../../../../specs/community-driver.ts';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import { REALM_OWNER_ROLE } from '../../src/access/realm-ownership.ts';
import { MEMBERSHIP_OPERATION_COMMANDS } from '../../src/community/membership.ts';
import { createRealmParticipationCheck } from '../../src/community/participation.ts';
import { createRealmHomeDiscussionObservationReader } from '../../src/content/realm-discussion-home.ts';
import { createRealmHomePublicationObservationReader } from '../../src/community/realm-home-publications.ts';
import { createRealmHomeReader, type realmHomeResponse } from '../../src/community/realm-home.ts';
import countWindow from '../../src/content/reaction-count-page.sql';
import discussionPolicy from '../../src/content/read-publication-policy.sql';
import summaries from '../../src/semantic/summaries-read.sql';
import memberCount from '../../src/community/member-count-read.sql';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { projectReactionCounts } from '../../src/content/reaction-projection.ts';
import { repairConversationActivityPage } from '../../src/content/conversation-activity.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
  queryCommunityDatabase,
} from './community-driver.ts';

const memberCountSql = memberCount['~standard'].query.text;
const summariesSql = summaries['~standard'].query.text;
type Home = ReturnType<typeof realmHomeResponse>;
let driver: CommunityDriver;
let people: Fixture;
let runtime: ReturnType<typeof communityFixtureRuntime>;
const key = () => JSON.stringify(crypto.randomUUID());
const context = () => ({ actor: { kind: 'anonymous' as const }, deadline: Date.now() + 60_000 });
const deps = () => ({
  cursorNow: () => Date.now(),
  clock: () => new Date(),
  pool: runtime.system.database.pool,
  access: runtime.system.access,
  routeKey: runtime.system.routeKey,
  tokens: runtime.system.tokenKeys,
  deadlineNow: () => Date.now(),
});

beforeAll(async () => {
  driver = await createCommunityDriver();
  people = await driver.provision();
  runtime = communityFixtureRuntime();
}, 120_000);
afterAll(closeCommunityDrivers);

async function command<T>(
  path: string,
  body: unknown,
  method: 'POST' | 'PUT' | 'PATCH' = 'POST',
  head?: string,
  actor = people.owner,
  status = method === 'POST' ? 201 : 200,
) {
  const response = await driver.request({
    actor,
    path,
    method,
    body,
    key: key(),
    ...(head === undefined ? {} : { ifMatch: JSON.stringify(head) }),
  });
  const json = await response.json();
  expect(response.status, JSON.stringify(json)).toBe(status);
  return json as T;
}
function leave(actions: Home['actions']) {
  if (!('leave' in actions)) throw new Error('Signed-out Home has no leave advice');
  return actions.leave;
}
async function grantOwner(realmId: string, account: Account, actor: Account, revoke = false) {
  const response = await driver.request({
    actor,
    path: `/v1/roleGrants${revoke ? ':revoke' : ''}`,
    method: 'POST',
    key: key(),
    body: {
      resource: { route: routeOf(realmId)!, id: realmId },
      subject: { kind: 'account', id: account.id },
      role: REALM_OWNER_ROLE,
      valid: '(,)',
    },
  });
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(revoke ? 200 : 201);
}
async function realm(visibility: 'public' | 'protected' = 'public', configured = true) {
  const { realm } = await command<{ realm: { realmId: string; headRevisionId: string } }>('/v1/realms', {
    ...(configured ? { contextId: people.contextId } : {}),
    title: 'Home identity',
    summary: 'Current description',
    visibility,
  });
  return realm;
}
async function read(path: string, actor: Account | null = null) {
  return driver.request({ actor, method: 'GET', path });
}
async function home(id: string, actor: Account | null = null): Promise<Home> {
  const response = await read(`/v1/realms/${id}/home`, actor);
  const json = await response.json();
  expect(response.status, JSON.stringify(json)).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  return json as Home;
}
async function subject(type: string, label: string) {
  return (
    await command<{ subject: { id: string } }>(
      '/v1/subjects',
      {
        type,
        labels: { en: label },
      },
      'POST',
      undefined,
      people.subjectOwner,
    )
  ).subject.id;
}

async function workshop(configured = false) {
  const target = await realm('public', configured);
  type Thread = { id: string; boardId: string; firstPost: { id: string; revisionId: string } };
  const thread = async (title: string) =>
    (
      await command<{ thread: Thread }>('/v1/threads', {
        placeId: target.realmId,
        title,
        body: fromPlainText(title),
        licence: 'MIT',
        visibility: 'published',
        subjectIds: [],
      })
    ).thread;
  return { target, thread };
}

test('mounted community keeps a three-thread native prefix, exact destinations, and producer replies distinct from empty', async () => {
  const { target, thread } = await workshop();
  expect((await home(target.realmId)).discussions).toEqual({
    state: 'current',
    pinRevision: '0',
    threads: [],
    complete: true,
  });
  const created = [];
  for (let index = 0; index < 4; index++) created.push(await thread(`Recent discussion ${index}`));
  const latest = created.at(-1)!;
  await command(`/v1/threads/${latest.id}/posts`, {
    body: fromPlainText('One admitted reply'),
    licence: 'MIT',
    visibility: 'published',
    subjectIds: [],
  });
  await driver.settle();
  const partition = partitionOf(routeOf(latest.id)!);
  for (let page = 0; page < 10; page++) {
    const repaired = await repairConversationActivityPage(runtime.system.database.pool, partition, Date.now() + 30_000);
    // Finishing enumeration can queue an opening for a separate repair page.
    if (repaired.kind === 'idle') break;
  }
  const result = await home(target.realmId);
  const selected = result.discussions;
  expect(result.realm.contextId).toBeNull();
  expect(result.publications).toEqual({ items: [], next: null });
  if (selected.state !== 'current') throw new Error('Recent discussions were unavailable');
  expect(selected.complete).toBe(false);
  expect(selected.threads.map((item) => item.thread.id)).toEqual(
    created
      .slice(1)
      .reverse()
      .map((item) => item.id),
  );
  expect(selected.threads[0]).toMatchObject({
    thread: { title: 'Recent discussion 3', firstPost: { availability: 'available' } },
    target: { kind: 'thread', id: latest.id, boardId: latest.boardId },
    comments: { state: 'current', cohort: 'public', count: { kind: 'exact', value: 1 } },
  });
});

test('mounted Realm Home and thread agree after setting, switching and clearing a thread vote', async () => {
  const { target, thread } = await workshop();
  const selected = await thread('A vote shared across Realm Home and thread');
  const path = `/v1/threads/${selected.id}/reaction`;
  const ownerPartition = partitionOf(routeOf(people.owner.id)!);

  const verifyVote = async (kind: 'upvote' | 'downvote' | null, values: Record<string, number>) => {
    await projectReactionCounts(runtime.system.database.pool, ownerPartition);
    const trace = observeSql(runtime.system.database.pool);
    const realm = await home(target.realmId, people.owner).finally(() => trace.close());
    expect(trace.records.filter(({ statement }) => statement === countWindow.sql)).toHaveLength(1);
    const recent = realm.discussions;
    if (recent?.state !== 'current') throw new Error('Vote changed the Realm discussion selection');
    const row = recent.threads.find(({ target }) => target.id === selected.id);
    expect(row?.target).toEqual({ kind: 'thread', id: selected.id, boardId: selected.boardId });
    expect(row?.actions).toEqual({ react: 'allowed', reply: 'allowed', share: 'available' });
    const counts = row?.interaction.counts;
    if (counts?.state !== 'as-of') throw new Error('Vote counts were unavailable after reconciliation');
    expect(counts.values).toEqual(values);
    expect(row?.interaction.viewer).toEqual({ state: 'current', reaction: kind });

    const point = await read(`/v1/threads/${selected.id}`, people.owner);
    const payload = await point.json();
    expect(point.status, JSON.stringify(payload)).toBe(200);
    expect(payload.thread.reactions).toEqual(values);
    expect(payload.thread.viewerReaction).toBe(kind);
  };

  await command(path, { kind: 'upvote' }, 'PUT');
  await verifyVote('upvote', { upvote: 1 });

  const guest = (await home(target.realmId)).discussions;
  if (guest?.state !== 'current') throw new Error('Guest recent discussions were unavailable');
  expect(guest.threads[0]).toMatchObject({
    interaction: {
      target: { kind: 'thread', id: selected.id },
      counts: { state: 'as-of', values: { upvote: 1 } },
      viewer: { state: 'not-applicable' },
    },
    actions: { reply: 'sign-in', react: 'sign-in', share: 'available' },
  });

  await command(path, { kind: 'downvote' }, 'PUT');
  await verifyVote('downvote', { downvote: 1 });
  const cleared = await driver.request({ actor: people.owner, path, method: 'DELETE', key: key() });
  expect(cleared.status).toBe(204);
  await verifyVote(null, {});
});

test('community retains original thread sources across foreign hydration and retries after a changed opening', async () => {
  const { target, thread } = await workshop();
  const created = await thread('Original opening');
  const changed = fromPlainText('Changed opening');
  await driver.settle();
  const observer = observeSql(runtime.system.database.pool);
  const barrier = observer.hold({ statement: memberCountSql }, 'after');
  const pending = read(`/v1/realms/${target.realmId}/home`);
  try {
    await barrier.entered;
    await command(
      `/v1/posts/${created.firstPost.id}/revisions`,
      { body: changed, subjectIds: [] },
      'POST',
      created.firstPost.revisionId,
      people.owner,
      200,
    );
    barrier.release();
    const stale = await pending;
    expect(stale.status).toBe(503);
    expect(await stale.text()).not.toContain('Original opening');
  } finally {
    barrier.release();
    await pending;
    await observer.close();
  }
  const retry = (await home(target.realmId)).discussions;
  expect(retry.state).toBe('current');
  if (retry.state === 'current')
    expect(retry.threads[0]!.thread.firstPost.body).toEqual(changed);
});

test('mounted empty home keeps carrier, identity, optional states, and anonymous sign-in distinct', async () => {
  const target = await realm();
  const initial = await home(target.realmId);
  expect(initial.realm.title).toBe('Home identity');
  expect(initial.realm.summary).toBe('Current description');
  expect(initial.presentation).not.toHaveProperty('join');
  expect(initial.presentation.avatar).toEqual({ state: 'none', value: null });
  expect(initial.presentation.rules).toEqual({ state: 'none', value: null });
  expect(initial.discussions).toMatchObject({ state: 'current', threads: [], complete: true });
  expect(initial.publications).toEqual({ items: [], next: null });
  expect(initial.viewer).toEqual({ state: 'anonymous' });
  expect(initial.actions).toEqual({ state: 'sign-in' });
  const signedIn = await home(target.realmId, people.owner);
  expect('readability' in signedIn.viewer).toBe(true);
  expect(signedIn.actions.state).toBe('current');
  if (signedIn.actions.state !== 'current') throw new Error('Native action advice is unavailable');
  expect(signedIn.actions.enter).toMatchObject({
    state: 'available',
    method: 'GET',
    path: `/v1/realms/${target.realmId}`,
    expectedStatus: 200,
  });
  const fault = observeSql(runtime.system.database.pool);
  try {
    fault.armFault({
      match: { statement: memberCountSql },
      boundary: 'after',
      error: Object.assign(new Error('Count source unavailable'), { severity: 'ERROR', code: 'XX000' }),
    });
    expect((await home(target.realmId)).presentation.members).toEqual({ state: 'unknown', count: null, version: null });
    // An unsettled connection failure invalidates the whole snapshot, including its permission checks.
    fault.armFault({
      match: { statement: memberCountSql },
      boundary: 'before',
      error: new AccessUnavailableError('overloaded'),
    });
    const failed = await read(`/v1/realms/${target.realmId}/home`);
    expect(failed.status).toBe(503);
    expect((await failed.json()).code).toBe('overloaded');
  } finally {
    await fault.close();
  }
  const protectedRealm = await realm('protected');
  expect((await read(`/v1/realms/${protectedRealm.realmId}/home`)).status).toBe(404);
  expect((await home(protectedRealm.realmId, people.owner)).realm.visibility).toBe('protected');
  const path = `/v1/realms/${target.realmId}/home`;
  expect((await read(`${path}?languages=en&languages=zh-Hans`)).status).toBe(200);
  const invalid = await read(`${path}?cursor=foreign`);
  expect(invalid.status).toBe(400);
  expect((await invalid.json()).code).toBe('invalid_request');
});

test('discussion and publication windows have independent continuations', async () => {
  const { target, thread } = await workshop(true);
  for (let index = 0; index < 4; index++) await thread(`Discussion ${index}`);
  for (let index = 0; index < 13; index++) {
    const subjectId = await subject('schema:Book', `Home work ${index}`);
    await command(`/v1/realms/${target.realmId}/publications`, { subjectId });
  }
  await driver.settle();
  const initial = await home(target.realmId);
  if (initial.discussions.state !== 'current') throw new Error('Missing workshop discussion');
  expect(initial.discussions.threads).toHaveLength(3);
  expect(initial.discussions.complete).toBe(false);
  expect(initial.publications.items).toHaveLength(12);
  expect(initial.publications.next).toBeString();
  expect(initial.publications.items.every((item) => item.summary.id === item.publication.subjectId)).toBe(true);
  const observed = observeSql(runtime.system.database.pool);
  try {
    const path = `/v1/publication-places/${target.realmId}/threads?kind=discussion&sort=newest&limit=3`;
    const first = await read(path);
    expect(first.status).toBe(200);
    const raw = await first.json();
    expect(raw.threads.map((row: { id: string }) => row.id)).toEqual(
      initial.discussions.threads.map(({ thread }) => thread.id),
    );
    const response = await read(`${path}&cursor=${encodeURIComponent(raw.next)}`);
    expect(response.status).toBe(200);
    const page = await response.json();
    expect(page.threads).toHaveLength(1);
    expect(page.next).toBeNull();
    expect(initial.discussions.threads.map(({ thread }) => thread.id)).not.toContain(page.threads[0].id);
    expect(observed.records.some((entry) => entry.statement === summariesSql)).toBe(false);
  } finally {
    await observed.close();
  }
  const observedPublications = observeSql(runtime.system.database.pool);
  try {
    const response = await read(
      `/v1/realms/${target.realmId}/publicationShelf?cursor=${encodeURIComponent(initial.publications.next!)}`,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).items).toHaveLength(1);
    expect(
      observedPublications.records.some((entry) => entry.statement === discussionPolicy['~standard'].query.text),
    ).toBe(false);
  } finally {
    await observedPublications.close();
  }
  const raw = await (await read(`/v1/realms/${target.realmId}/publications?limit=12`)).json();
  expect(raw.items.map((item: { subjectId: string }) => item.subjectId)).toEqual(
    initial.publications.items.map((item) => item.publication.subjectId),
  );
  const next = `/v1/realms/${target.realmId}/publicationShelf?cursor=${encodeURIComponent(raw.next)}`;
  expect((await (await read(next)).json()).items).toHaveLength(1);
  expect((await read(next, people.owner)).status).toBe(400);
});

test('retained observations reject late publication replacement and required hydration failure retries the same window', async () => {
  const target = await realm();
  const subjectId = await subject('schema:Book', 'No stale home label');
  const { publication } = await command<{ publication: { publicationId: string } }>(
    `/v1/realms/${target.realmId}/publications`,
    { subjectId },
  );
  await driver.settle();
  const selected = await createRealmHomePublicationObservationReader(deps())(target.realmId, context());
  const discussions = await createRealmHomeDiscussionObservationReader({
    ...deps(),
    realmParticipation: createRealmParticipationCheck(deps()),
  })(target.realmId, context());
  expect(await selected!.current()).toBe(true);
  expect(await discussions.current()).toBe(true);
  const fault = observeSql(runtime.system.database.pool);
  try {
    fault.armFault({
      match: { statement: summariesSql },
      boundary: 'before',
      error: new AccessUnavailableError('overloaded'),
    });
    const response = await read(`/v1/realms/${target.realmId}/home`);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('No stale home label');
  } finally {
    await fault.close();
  }
  expect((await home(target.realmId)).publications.items[0]!.summary.label?.value).toBe('No stale home label');
  const withdrawn = await driver.request({
    actor: people.owner,
    method: 'POST',
    path: `/v1/realms/${target.realmId}/publications/${subjectId}:withdraw`,
    key: key(),
    body: {},
    ifMatch: JSON.stringify(publication.publicationId),
  });
  expect(withdrawn.status).toBe(200);
  const terminal = (await withdrawn.json()).publication;
  await command(`/v1/realms/${target.realmId}/publications`, { subjectId }, 'POST', terminal.publicationId);
  expect(await selected!.current()).toBe(false);
  await driver.settle();
  const barrierObserver = observeSql(runtime.system.database.pool);
  const barrier = barrierObserver.hold({ statement: summariesSql }, 'after');
  const pending = read(`/v1/realms/${target.realmId}/home`);
  try {
    await barrier.entered;
    await command(`/v1/realms/${target.realmId}`, { summary: 'New description' }, 'PATCH', target.headRevisionId);
    barrier.release();
    const stale = await pending;
    expect(stale.status).toBe(503);
    expect(await stale.text()).not.toContain('Current description');
  } finally {
    barrier.release();
    await pending;
    await barrierObserver.close();
  }
  expect((await home(target.realmId)).realm.summary).toBe('New description');
});

test('first configuration retires the original social-only Home and shelf observations', async () => {
  const target = await realm('public', false);
  const path = `/v1/realms/${target.realmId}`;
  const shelf = await createRealmHomePublicationObservationReader(deps())(target.realmId, context());
  expect(shelf?.page).toEqual({ items: [], next: null });
  expect(await shelf?.current()).toBe(true);
  const observer = observeSql(runtime.system.database.pool);
  const pause = observer.hold({ statement: memberCountSql }, 'after');
  const pending = read(`${path}/home`);
  try {
    await pause.entered;
    await command(path, { contextId: people.contextId }, 'PATCH', target.headRevisionId);
    pause.release();
    expect((await pending).status).toBe(503);
  } finally {
    pause.release();
    await pending;
    await observer.close();
  }
  expect(await shelf?.current()).toBe(false);
  const fresh = await home(target.realmId);
  expect(fresh.realm.contextId).toBe(people.contextId);
  expect(fresh.presentation.contextId).toBe(people.contextId);
});

test('native home carries membership and current entry, management, and leave advice', async () => {
  const target = await realm('public', false);
  const empty = await home(target.realmId, people.outsider);
  expect(empty.discussions).toMatchObject({ state: 'current', threads: [] });
  expect(empty.publications.items).toEqual([]);
  if (!('readability' in empty.viewer) || empty.actions.state !== 'current')
    throw new Error('Public signed-in viewer was not observed');
  expect(empty.viewer.membership).toEqual({
    state: 'none',
    since: null,
    reservationId: null,
    transactionId: null,
  });
  expect(empty.actions.enter).toMatchObject({ state: 'available', method: 'GET' });
  expect(empty.actions.leave).toEqual({ state: 'prohibited', reason: 'not_member' });
  expect(empty.actions.manage).toEqual({ state: 'prohibited', reason: 'not_authorized' });

  const joinKey = key();
  const join = {
    actor: people.member,
    method: 'POST' as const,
    path: `/v1/realms/${target.realmId}/membership`,
    key: joinKey,
  };
  // Discard the first result as an uncertain response. Home observes the committed
  // native membership but does not repair or issue the membership command.
  await driver.request(join);
  await driver.settle();
  const readback = await home(target.realmId, people.member);
  expect(readback.viewer).toMatchObject({ readability: 'allowed', membership: { state: 'member' } });
  // Join derives the acceptance receipt key from the workflow ID. Locate the
  // original operation by its Realm and initiator even when the response was lost.
  const joinReceipts = () =>
    queryCommunityDatabase<{ workflowId: string; transactionId: string }>(
      `SELECT o.creation_idempotency_key AS "workflowId", r.transaction_id::text AS "transactionId"
         FROM community.realm_membership_operation o
         JOIN core.receipt r ON r.partition_no = o.route / 16 AND r.transaction_id = o.recorded_transaction_id
           AND r.principal_kind = 'account' AND r.principal_id = o.initiator_account_id
           AND r.command_kind = o.creation_command_kind
        WHERE o.route = $1 AND o.realm_id = $2 AND o.member_account_id = $3 AND o.initiator_account_id = $3
          AND o.kind = 'join' AND o.creation_command_kind = $4`,
      [routeOf(target.realmId), target.realmId, people.member.id, MEMBERSHIP_OPERATION_COMMANDS.join],
    );
  const receipts = await joinReceipts();
  expect(receipts).toHaveLength(1);

  // Retry the exact original command and key after readback.
  const replay = await driver.request(join);
  expect(replay.status).toBe(202);
  expect(await replay.json()).toEqual({ workflowId: receipts[0]!.workflowId });
  expect(await joinReceipts()).toEqual(receipts);
  const evidence = await driver.commandEvidence(people.member, joinKey);
  expect(evidence.lastAttempt).toEqual({ authorized: true, receiptRead: true, storedResponseReturned: true });
  await driver.settle();

  const member = await home(target.realmId, people.member);
  if (!('readability' in member.viewer) || member.actions.state !== 'current')
    throw new Error('Member viewer was not observed');
  expect(member.viewer.membership.state).toBe('member');
  expect(member.actions.leave).toMatchObject({
    state: 'available',
    method: 'DELETE',
    path: `/v1/realms/${target.realmId}/membership`,
    expectedStatus: 202,
  });
  expect(member.actions.manage).toEqual({ state: 'prohibited', reason: 'not_authorized' });

  const left = await driver.request({
    actor: people.member,
    method: 'DELETE',
    path: `/v1/realms/${target.realmId}/membership`,
  });
  expect(left.status).toBe(202);
  await driver.settle();
  const returned = await home(target.realmId, people.member);
  if (!('readability' in returned.viewer) || returned.actions.state !== 'current')
    throw new Error('Returned member viewer was not observed');
  expect(returned.viewer.membership.state).toBe('none');
  expect(returned.actions.leave).toEqual({ state: 'prohibited', reason: 'not_member' });

  expect(
    (
      await driver.request({
        actor: people.owner,
        method: 'POST',
        path: `/v1/realms/${target.realmId}/membership`,
        key: key(),
      })
    ).status,
  ).toBe(202);
  await driver.settle();
  const owner = await home(target.realmId, people.owner);
  if (!('readability' in owner.viewer) || owner.actions.state !== 'current')
    throw new Error('Owner viewer was not observed');
  expect(owner.viewer.membership.state).toBe('member');
  expect(owner.actions.leave).toEqual({
    state: 'unavailable',
    reason: 'last_explicit_holder',
  });
  expect(owner.actions.manage).toMatchObject({ state: 'available', method: 'GET' });
  expect(
    (
      await driver.request({
        actor: people.owner,
        method: 'DELETE',
        path: `/v1/realms/${target.realmId}/membership`,
      })
    ).status,
  ).toBe(409);

  const protectedTarget = await realm('protected', false);
  expect((await driver.grantModerator(protectedTarget.realmId, people.moderator)).status).toBe(201);
  const protectedModerator = await home(protectedTarget.realmId, people.moderator);
  expect(protectedModerator.realm.visibility).toBe('protected');
  expect(protectedModerator.realm.contextId).toBeNull();
  if (!('readability' in protectedModerator.viewer) || protectedModerator.actions.state !== 'current')
    throw new Error('Protected moderator viewer was not observed');
  expect(protectedModerator.viewer.membership.state).toBe('none');
  expect(protectedModerator.actions.manage).toEqual({ state: 'prohibited', reason: 'not_authorized' });
  expect((await read(`/v1/realms/${protectedTarget.realmId}/settings`, people.moderator)).status).toBe(404);
});

test('home retires a replaced explicit owner source even when leave advice stays available', async () => {
  const target = await realm('public', false);
  const joined = await driver.request({
    actor: people.owner,
    method: 'POST',
    path: `/v1/realms/${target.realmId}/membership`,
    key: key(),
  });
  expect(joined.status).toBe(202);
  const member = await driver.request({
    actor: people.member,
    method: 'POST',
    path: `/v1/realms/${target.realmId}/membership`,
    key: key(),
  });
  expect(member.status).toBe(202);
  await driver.settle();
  await grantOwner(target.realmId, people.member, people.owner);
  // Observe the exact open-ended grant just created. The founding owner's
  // original role has its own validity interval and remains in force.
  const before = await home(target.realmId, people.member);
  expect(leave(before.actions)).toMatchObject({ state: 'available', method: 'DELETE' });

  const observer = observeSql(runtime.system.database.pool);
  const barrier = observer.hold({ statement: memberCountSql }, 'after');
  const pending = read(`/v1/realms/${target.realmId}/home`, people.member);
  try {
    await barrier.entered;
    await grantOwner(target.realmId, people.member, people.owner, true);
    await grantOwner(target.realmId, people.member, people.owner);
    barrier.release();
    const stale = await pending;
    expect(stale.status).toBe(503);
    expect((await stale.json()).code).toBe('transaction_retry_exhausted');
  } finally {
    barrier.release();
    await pending;
    await observer.close();
  }
  expect(leave((await home(target.realmId, people.member)).actions)).toMatchObject({
    state: 'available',
    method: 'DELETE',
  });
});

test('home retries on leave/rejoin, Realm revision change and management revocation during hydration', async () => {
  const target = await realm();
  const subjectId = await subject('schema:Book', 'Home race label');
  await command(`/v1/realms/${target.realmId}/publications`, { subjectId });
  await driver.settle();

  const joinMember = async () => {
    const response = await driver.request({
      actor: people.member,
      method: 'POST',
      path: `/v1/realms/${target.realmId}/membership`,
      key: key(),
    });
    expect(response.status).toBe(202);
    await driver.settle();
  };
  const leaveMember = async () => {
    const response = await driver.request({
      actor: people.member,
      method: 'DELETE',
      path: `/v1/realms/${target.realmId}/membership`,
    });
    expect(response.status).toBe(202);
    await driver.settle();
  };
  await joinMember();

  const membershipObserver = observeSql(runtime.system.database.pool);
  const membershipBarrier = membershipObserver.hold({ statement: summariesSql }, 'after');
  const memberPage = read(`/v1/realms/${target.realmId}/home`, people.member);
  let committed: ReturnType<typeof membershipObserver.hold> | undefined;
  try {
    const selected = await membershipBarrier.entered;
    // Hold the completed snapshot's response, so the two real workflows
    // cannot hit PostgreSQL's idle-in-transaction timeout during hydration.
    committed = membershipObserver.hold({ statement: 'COMMIT' }, 'after');
    membershipBarrier.release();
    expect((await committed.entered).connectionId).toBe(selected.connectionId);
    await leaveMember();
    await joinMember();
    committed.release();
    const stale = await memberPage;
    expect(stale.status).toBe(503);
    expect((await stale.json()).code).toBe('transaction_retry_exhausted');
  } finally {
    membershipBarrier.release();
    committed?.release();
    await memberPage;
    await membershipObserver.close();
  }
  expect((await home(target.realmId, people.member)).viewer).toMatchObject({
    readability: 'allowed',
    membership: { state: 'member' },
  });

  const realmObserver = observeSql(runtime.system.database.pool);
  const realmBarrier = realmObserver.hold({ statement: summariesSql }, 'after');
  const pendingRealm = read(`/v1/realms/${target.realmId}/home`, people.member);
  try {
    await realmBarrier.entered;
    const response = await read(`/v1/realms/${target.realmId}`, people.owner);
    const { realm } = (await response.json()) as { realm: { headRevisionId: string } };
    await command(`/v1/realms/${target.realmId}`, { summary: 'Changed Realm' }, 'PATCH', realm.headRevisionId);
    realmBarrier.release();
    const stale = await pendingRealm;
    expect(stale.status).toBe(503);
    expect((await stale.json()).code).toBe('transaction_retry_exhausted');
  } finally {
    realmBarrier.release();
    await pendingRealm;
    await realmObserver.close();
  }
  expect((await home(target.realmId, people.member)).realm.summary).toBe('Changed Realm');

  const management = {
    resource: { route: routeOf(target.realmId)!, id: target.realmId },
    subject: { kind: 'account', id: people.moderator.id },
    actions: ['realm:manage'],
    valid: '(,)',
  };
  await command('/v1/grants', management);
  const beforeRole = await home(target.realmId, people.moderator);
  if (beforeRole.actions.state !== 'current' || beforeRole.actions.manage.state !== 'available')
    throw new Error('Moderation advice was not current before revocation');
  const managePath = beforeRole.actions.manage.path;
  const roleObserver = observeSql(runtime.system.database.pool);
  const roleBarrier = roleObserver.hold({ statement: summariesSql }, 'after');
  const pendingRole = read(`/v1/realms/${target.realmId}/home`, people.moderator);
  try {
    await roleBarrier.entered;
    const revoked = await driver.request({
      actor: people.owner,
      method: 'POST',
      path: '/v1/grants:revoke',
      body: management,
      key: key(),
    });
    expect(revoked.status).toBe(200);
    roleBarrier.release();
    const stale = await pendingRole;
    expect(stale.status).toBe(503);
    expect((await stale.json()).code).toBe('transaction_retry_exhausted');
  } finally {
    roleBarrier.release();
    await pendingRole;
    await roleObserver.close();
  }
  const currentRole = await home(target.realmId, people.moderator);
  if (currentRole.actions.state !== 'current') throw new Error('Native action advice is unavailable');
  expect(currentRole.actions.manage).toEqual({ state: 'prohibited', reason: 'not_authorized' });
  expect((await driver.request({ actor: people.moderator, method: 'GET', path: managePath })).status).toBe(404);

  const actorObserver = observeSql(runtime.system.database.pool);
  const actorBarrier = actorObserver.hold({ statement: summariesSql }, 'after');
  const mutableContext = context();
  const pendingActor = createRealmHomeReader(deps())(target.realmId, mutableContext);
  try {
    await actorBarrier.entered;
    mutableContext.actor = { kind: 'anonymous' };
    actorBarrier.release();
    await expect(pendingActor).rejects.toThrow();
  } finally {
    actorBarrier.release();
    await pendingActor.catch(() => undefined);
    await actorObserver.close();
  }
});

test('home keeps banned concealment and suspended-account authentication failures', async () => {
  const target = await realm('protected', false);
  await command('/v1/grants', {
    resource: { route: routeOf(target.realmId)!, id: target.realmId },
    subject: { kind: 'account', id: people.outsider.id },
    actions: ['realm:read'],
    valid: '(,)',
  });
  expect((await home(target.realmId, people.outsider)).realm.contextId).toBeNull();
  const banned = await driver.request({
    actor: people.owner,
    method: 'PUT',
    path: `/v1/realms/${target.realmId}/bans/${people.outsider.id}`,
    key: key(),
    body: { reason: 'Home reader ban' },
  });
  expect(banned.status).toBe(200);
  await driver.settle();
  expect((await read(`/v1/realms/${target.realmId}/home`, people.outsider)).status).toBe(404);

  expect((await driver.suspend(people.member)).status).toBe(200);
  expect((await read(`/v1/realms/${target.realmId}/home`, people.member)).status).toBe(401);
});
