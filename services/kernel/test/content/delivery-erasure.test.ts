import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { routeOf } from '../../src/route/route.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { createNativeContentSystemWithWriteRateOverrides, type NativeContentSystem } from './support/native-system.ts';
import { HIGH_RATE_OVERRIDES, seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { erasureFixture, type Person } from './support/erasure-fixture.ts';

setDefaultTimeout(360_000);
let system: NativeContentSystem;
let f: Awaited<ReturnType<typeof erasureFixture>>;

let monitoredLateMedia: string | null = null;
let monitoredLateAccount: string | null = null;
let lateDeleteHadOpenItem: boolean[] = [];

async function grant(person: Person, resourceId: string, actions: string[]) {
  const route = routeOf(resourceId)!;
  await seedGovernanceAuthority(system.database.pool, route, resourceId, f.staff().accountId, [
    'access:grant',
    ...actions,
  ]);
  await f.call(f.staff(), 'POST', '/v1/grants', {
    resource: { route, id: resourceId },
    subject: { kind: 'account', id: person.accountId },
    actions,
    valid: '(,)',
  });
}

async function deleteAccount(person: Person) {
  const runtime = accountDeletionRuntime(system);
  return deletePersona({ version: 1, pool: system.database.pool, auth: runtime.auth }, person);
}

beforeAll(async () => {
  system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL! },
    HIGH_RATE_OVERRIDES,
  );
  f = await erasureFixture(system, {
    label: 'Delivery',
    grant,
    async beforeDelete(key) {
      if (monitoredLateMedia && monitoredLateAccount && key.startsWith(`m/${monitoredLateMedia}/`)) {
        const status = await readErasureStatus(system.database.pool, monitoredLateAccount);
        lateDeleteHadOpenItem.push(status?.outstanding.lateItems === true);
      }
    },
  });
});

afterAll(async () => {
  try {
    await f?.close();
  } finally {
    await system?.close();
  }
});

test("deleting an account acknowledges delivery erased only after every stored object of its erased media is deleted, and keeps retained media's objects", async () => {
  const person = await f.createPerson();
  await f.grantMediaCreate(person);
  const thread = await f.createThread(person, 'Retained media contribution');
  await f.grantMediaCreate(person, thread.id);
  const avatar = await f.upload(person, person.accountId, 'avatar');
  const standalone = await f.upload(person, thread.id);
  const retained = await f.upload(person, thread.id);
  await Promise.all([f.waitMediaReady(avatar), f.waitMediaReady(standalone), f.waitMediaReady(retained)]);
  await grant(person, thread.id, ['post:create', 'thread:read']);
  await f.call(person, 'POST', `/v1/threads/${thread.id}/posts`, {
    body: fromPlainText('Retained image'),
    mediaIds: [retained],
    licence: 'CC0-1.0',
    subjectIds: [],
    parentId: thread.firstPost.id,
  });
  await f.drainRelays();

  f.fake.failingMedia.add(avatar);
  await deleteAccount(person);
  await f.waitUntil(async () => {
    const status = await readErasureStatus(system.database.pool, person.accountId);
    return status?.participants.delivery?.outcome === 'pending' && f.fake.failedDeletes.has(avatar);
  }, 'a failed object deletion to keep delivery pending');
  expect(f.fake.objects.has(`m/${avatar}/original`)).toBe(true);
  expect(f.fake.objects.has(`m/${retained}/original`)).toBe(true);

  f.fake.failingMedia.delete(avatar);
  await f.waitParticipant(person, 'delivery', 'erased');
  for (const id of [avatar, standalone])
    expect([...f.fake.objects.keys()].some((key) => key.startsWith(`m/${id}/`))).toBe(false);
  expect([...f.fake.objects.keys()].some((key) => key.startsWith(`m/${retained}/`))).toBe(true);
});

test('deleting an account that never uploaded acknowledges delivery none', async () => {
  const person = await f.createPerson();
  await deleteAccount(person);
  await f.waitParticipant(person, 'delivery', 'none');
});

test('an upload whose locator effect runs after the erasure fence closes has its objects deleted before its late item resolves', async () => {
  await f.stopWorker();
  const person = await f.createPerson();
  await f.grantMediaCreate(person);
  const mediaId = await f.upload(person, person.accountId, 'avatar');
  monitoredLateMedia = mediaId;
  monitoredLateAccount = person.accountId;
  lateDeleteHadOpenItem = [];
  f.fake.failingMedia.add(mediaId);
  await deleteAccount(person);
  await f.startWorker({ holdAccountUploadIndex: true });
  await f.waitUntil(
    async () => f.workerOutput.includes('account-upload-index-held'),
    'the registered upload locator effect to pause',
  );
  await f.waitUntil(async () => {
    const { rows } = await system.database.pool.query<{ closed_at: string | null }>(
      'SELECT closed_at::text FROM content.erasure_fence WHERE route=$1 AND account_id=$2',
      [routeOf(person.accountId), person.accountId],
    );
    return rows[0]?.closed_at !== null && rows[0]?.closed_at !== undefined;
  }, 'the normal content participant to close the account locator fence');

  f.releaseHeldAccountUploadIndex();
  await f.waitUntil(async () => {
    const status = await readErasureStatus(system.database.pool, person.accountId);
    return status?.outstanding.lateItems === true && f.fake.failedDeletes.has(mediaId);
  }, 'a late upload locator item to stay open while object deletion fails');
  expect(f.fake.objects.has(`m/${mediaId}/original`)).toBe(true);
  expect((await readErasureStatus(system.database.pool, person.accountId))?.outstanding.lateItems).toBe(true);
  f.fake.failingMedia.delete(mediaId);
  await f.waitUntil(async () => {
    const status = await readErasureStatus(system.database.pool, person.accountId);
    return status?.outstanding.lateItems === false && !f.fake.objects.has(`m/${mediaId}/original`);
  }, 'the registered upload locator effect to delete its object and resolve the late item');
  expect(lateDeleteHadOpenItem.length).toBeGreaterThan(0);
  expect(lateDeleteHadOpenItem.every(Boolean)).toBe(true);
  expect(f.fake.objects.has(`m/${mediaId}/original`)).toBe(false);
  expect((await readErasureStatus(system.database.pool, person.accountId))?.outstanding.lateItems).toBe(false);
  monitoredLateMedia = null;
  monitoredLateAccount = null;
});
