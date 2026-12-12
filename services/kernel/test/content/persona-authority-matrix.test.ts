import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { openThreadBoardSystem } from './support/thread-board-system.ts';

let system: Awaited<ReturnType<typeof openThreadBoardSystem>>;
beforeAll(async () => {
  system = await openThreadBoardSystem();
}, 180_000);
afterAll(async () => {
  await system?.close();
}, 120_000);

function opening(title: string) {
  return {
    title,
    kind: 'discussion',
    subjectIds: [system.subjectId],
    body: fromPlainText('Persona matrix opening'),
    licence: 'CC-BY-4.0',
    visibility: 'published',
  };
}

test('anonymous, member, outsider and suspended see current Realm disclosure and write authority', async () => {
  const published = await system.place('public');
  const protectedPlace = await system.place('protected');
  const publishedThread = await system.thread(published);
  const protectedThread = await system.thread(protectedPlace);
  await system.drain(published);
  await system.drain(protectedPlace);

  expect((await system.get(`/v1/threads/${publishedThread.id}`)).status).toBe(200);
  expect((await system.get(`/v1/threads/${publishedThread.id}`, system.author)).status).toBe(200);
  expect((await system.get(`/v1/threads/${publishedThread.id}`, system.member)).status).toBe(200);
  expect((await system.get(`/v1/threads/${publishedThread.id}`, system.outsider)).status).toBe(200);

  expect((await system.get(`/v1/threads/${protectedThread.id}`)).status).toBe(404);
  expect((await system.get(`/v1/threads/${protectedThread.id}`, system.outsider)).status).toBe(404);
  expect((await system.get(`/v1/threads/${protectedThread.id}`, system.member)).status).toBe(200);
  expect((await system.get(`/v1/threads/${protectedThread.id}`, system.author)).status).toBe(200);

  const denied = await system.request('POST', '/v1/threads', system.suspended, {
    ...opening('Suspended cannot publish'),
    placeId: published.realmId,
  });
  expect([401, 403]).toContain(denied.status);
  expect(await denied.text()).not.toContain('Suspended cannot publish');

  const authored = await system.request('POST', '/v1/threads', system.author, {
    ...opening('Author still publishes'),
    placeId: published.realmId,
  });
  expect(authored.status).toBe(201);
  const created = (await authored.json()) as { thread: { id: string } };
  expect(typeof created.thread.id).toBe('string');
}, 120_000);

test('Realm removal conceals the thread from every later reader', async () => {
  const place = await system.place('public');
  const thread = await system.thread(place);
  await system.drain(place);
  expect((await system.get(`/v1/threads/${thread.id}`)).status).toBe(200);
  await system.remove(place);
  for (const actor of [null, system.author, system.member, system.outsider, system.moderator])
    expect((await system.get(`/v1/threads/${thread.id}`, actor)).status).toBe(404);
  // A suspended bearer fails authentication before the resource is named, so it cannot
  // distinguish a taken-down thread from any other GET.
  expect([401, 403]).toContain((await system.get(`/v1/threads/${thread.id}`, system.suspended)).status);
}, 60_000);
