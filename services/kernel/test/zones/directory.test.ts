import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { ZoneDirectoryPage as ClientDirectoryPage } from '@rezics/client';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import type { ZoneDirectoryPage } from '../../src/zones/contract.ts';
import { createBody, page, resourceFixture, type ResourceFixture } from './resource-fixture.ts';

const directory = '/v1/zones/directory';
let fixture: ResourceFixture;
beforeAll(async () => {
  fixture = await resourceFixture();
  await fixture.available();
  await fixture.access.grant({ route: 0, id: GLOBAL_CONTEXT }, 'operator', 'moderation:takedown');
}, 120_000);
afterAll(async () => {
  await fixture?.close();
});

async function createRoom(name: string, visibility: 'private' | 'unlisted' | 'public' = 'public') {
  const created = await fixture.call('owner', 'POST', '/v1/zones', {
    ...createBody(),
    configuration: {
      labels: { en: name, 'zh-Hant': `讀書室 ${name}` },
      primaryLanguage: 'en',
      introductions: { en: `Read and discuss ${name}.`, 'zh-Hant': `一起閱讀 ${name}。` },
      scope: [],
      pages: [{ route: '', document: page(name) }],
    },
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const zone = created.body.zone as { id: string; revision: string };
  if (visibility === 'private') return zone;
  return await publish(zone, visibility);
}

async function publish(zone: { id: string; revision: string }, visibility: 'private' | 'unlisted' | 'public') {
  const result = await fixture.call(
    'owner',
    'POST',
    `/v1/zones/${zone.id}:publish`,
    { visibility },
    fixture.conditional(zone.revision),
  );
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body.zone as { id: string; revision: string };
}

async function list(limit: number, cursor?: string, who: 'anonymous' | 'owner' = 'anonymous') {
  const query = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) });
  const response = await fixture.call(who, 'GET', `${directory}?${query}`);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const native = response.body as ZoneDirectoryPage;
  const client: ClientDirectoryPage = native;
  return client;
}

test('the public directory follows current native Zone disclosure and resumes in ID order', async () => {
  const first = await createRoom('Copy Desk');
  const second = await createRoom('Field Notes');
  const third = await createRoom('Paper Room');
  const privateRoom = await createRoom('Private Room', 'private');
  const unlisted = await createRoom('Unlisted Room', 'unlisted');
  const withdrawn = await createRoom('Withdrawn Room');
  const deleted = await createRoom('Deleted Room');
  const dynamic = await publish(await fixture.create(), 'public');

  const takedown = await fixture.call(
    'operator',
    'POST',
    `/v1/zones/${withdrawn.id}:takedown`,
    { pointers: ['/pages/0/document'] },
    fixture.conditional(withdrawn.revision),
  );
  expect(takedown.status, JSON.stringify(takedown.body)).toBe(200);
  const redaction = await fixture.call(
    'operator',
    'POST',
    `/v1/zones/${first.id}:takedown`,
    { pointers: ['/labels/en', '/primaryLanguage', '/introductions/en'] },
    fixture.conditional(first.revision),
  );
  expect(redaction.status, JSON.stringify(redaction.body)).toBe(200);
  expect(
    (await fixture.call('owner', 'DELETE', `/v1/zones/${deleted.id}`, undefined, fixture.conditional(deleted.revision)))
      .status,
  ).toBe(200);

  const complete = await list(24);
  const expected = [first.id, second.id, third.id].sort();
  expect(complete.zones.map(({ id }) => id)).toEqual(expected);
  expect(complete.next).toBeNull();
  expect(await list(24, undefined, 'owner')).toEqual(complete);
  expect(complete.zones.find(({ id }) => id === first.id)).toEqual({
    id: first.id,
    labels: { 'zh-Hant': '讀書室 Copy Desk' },
    primaryLanguage: null,
    introductions: { 'zh-Hant': '一起閱讀 Copy Desk。' },
    sections: [],
  });
  for (const { id } of complete.zones) {
    const target = await fixture.read(id);
    expect(target.status).toBe(200);
    expect(target.body.reads).toEqual({});
  }
  for (const hidden of [privateRoom, withdrawn, deleted]) expect((await fixture.read(hidden.id)).status).toBe(404);
  expect((await fixture.read(unlisted.id)).status).toBe(200);
  expect((await fixture.read(dynamic.id)).status).toBe(403);
  expect((await fixture.call('anonymous', 'GET', '/v1/zones')).status).toBe(401);

  const seen: string[] = [];
  let cursor: string | undefined;
  let beforeSecond: string | undefined;
  for (let pages = 0; pages < 8; pages++) {
    const current = await list(1, cursor);
    expect(await list(1, cursor)).toEqual(current);
    if (current.zones[0]?.id === expected[1]) beforeSecond = cursor;
    seen.push(...current.zones.map(({ id }) => id));
    cursor = current.next ?? undefined;
    if (!cursor) break;
  }
  expect(cursor).toBeUndefined();
  expect(seen).toEqual(expected);
  expect(beforeSecond).toBeDefined();
  const rebound = await fixture.call('anonymous', 'GET', `${directory}?limit=2&cursor=${beforeSecond}`);
  expect(rebound.status).toBe(400);
  expect(rebound.body.code).toBe('invalid_cursor');
  const tampered = await fixture.call('anonymous', 'GET', `${directory}?limit=1&cursor=${beforeSecond}x`);
  expect(tampered.status).toBe(400);
  expect(tampered.body.code).toBe('invalid_cursor');

  const toHide = [first, second, third].find(({ id }) => id === expected[1])!;
  const current = await fixture.configuration(toHide.id);
  await publish(current.body.zone, 'private');
  const resumed = await list(1, beforeSecond);
  expect(resumed.zones.every(({ id }) => id > expected[1]!)).toBe(true);
  expect((await list(24)).zones.map(({ id }) => id)).toEqual([expected[0], expected[2]]);
}, 120_000);
