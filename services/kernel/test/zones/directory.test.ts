import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { ZoneDirectoryPage as ClientDirectoryPage } from '@rezics/client';
import type { ZoneLanguage } from '@rezics/composition';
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
      pages: [{ id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document: page(name) }],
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

async function list(
  limit: number,
  cursor?: string,
  who: 'anonymous' | 'owner' = 'anonymous',
  primaryLanguage?: ZoneLanguage,
) {
  const query = new URLSearchParams({
    limit: String(limit),
    ...(cursor ? { cursor } : {}),
    ...(primaryLanguage ? { primaryLanguage } : {}),
  });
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
    { pointers: ['/labels/en', '/primaryLanguage', '/introductions/en', '/pages/0/document/content/0/props/text'] },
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
    if (id === first.id) expect(target.body.document.content[0].props.text).toBe('');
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
  const body = { pointers: ['/pages/0/document/content/0/type'] };
  const withheld = await fixture.call(
    'operator',
    'POST',
    `/v1/zones/${toHide.id}:takedown`,
    body,
    fixture.conditional(current.body.zone.revision),
  );
  expect(withheld.status, JSON.stringify(withheld.body)).toBe(200);
  expect((await fixture.read(toHide.id)).status).toBe(404);
  expect((await list(24)).zones.map(({ id }) => id)).toEqual([expected[0]!, expected[2]!]);
  const skipped = await list(1, beforeSecond);
  expect(skipped.zones).toEqual([]);
  expect(skipped.next).toBeString();
  const remaining: string[] = [];
  for (let position = skipped.next, turn = 0; position && turn < 8; turn++) {
    const page = await list(1, position);
    remaining.push(...page.zones.map(({ id }) => id));
    position = page.next;
  }
  expect(remaining).toEqual([expected[2]!]);
  expect((await fixture.read(expected[2]!)).status).toBe(200);

  const released = await fixture.call(
    'operator',
    'POST',
    `/v1/zones/${toHide.id}:releaseTakedown`,
    body,
    fixture.conditional(withheld.body.zone.revision),
  );
  expect(released.status, JSON.stringify(released.body)).toBe(200);
  expect((await fixture.read(toHide.id)).status).toBe(200);
  expect((await list(1, beforeSecond)).zones.map(({ id }) => id)).toEqual([toHide.id]);
  await publish(released.body.zone, 'private');
  const resumed = await list(1, beforeSecond);
  expect(resumed.zones.every(({ id }) => id > expected[1]!)).toBe(true);
  expect((await list(24)).zones.map(({ id }) => id)).toEqual([expected[0]!, expected[2]!]);
}, 120_000);

test('a directory language seek follows the current disclosed primary language', async () => {
  async function createLanguageRoom(name: string, primaryLanguage: 'ja' | 'en') {
    const created = await fixture.call('owner', 'POST', '/v1/zones', {
      ...createBody(),
      configuration: {
        labels: { ja: name, ...(primaryLanguage === 'en' ? { en: name } : {}) },
        primaryLanguage,
        scope: [],
        pages: [{ id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document: page(name) }],
      },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    return publish(created.body.zone, 'public');
  }

  const translation = await createLanguageRoom('Translation', 'en');
  const first = await createLanguageRoom('First Japanese Room', 'ja');
  const second = await createLanguageRoom('Second Japanese Room', 'ja');
  const withheld = await createLanguageRoom('Withheld Language', 'ja');
  const redacted = await fixture.call(
    'operator',
    'POST',
    `/v1/zones/${withheld.id}:takedown`,
    { pointers: ['/primaryLanguage'] },
    fixture.conditional(withheld.revision),
  );
  expect(redacted.status, JSON.stringify(redacted.body)).toBe(200);

  const unfiltered = await list(24);
  for (const { id } of [translation, withheld]) {
    expect(unfiltered.zones.some((zone) => zone.id === id)).toBe(true);
  }
  const sorted = [first.id, second.id].sort();
  const firstPage = await list(1, undefined, 'anonymous', 'ja');
  expect(firstPage.zones.map(({ id }) => id)).toEqual([sorted[0]!]);
  expect(firstPage.next).toBeString();
  expect(await list(1, firstPage.next!, 'anonymous', 'ja')).toMatchObject({
    zones: [{ id: sorted[1], primaryLanguage: 'ja' }],
    next: null,
  });

  for (const primaryLanguage of ['', 'en']) {
    const query = new URLSearchParams({ limit: '1', cursor: firstPage.next! });
    if (primaryLanguage) query.set('primaryLanguage', primaryLanguage);
    const result = await fixture.call('anonymous', 'GET', `${directory}?${query}`);
    expect(result.status).toBe(400);
    expect(result.body.code).toBe('invalid_cursor');
  }

  const hidden = first.id === sorted[1] ? first : second;
  const updated = await fixture.call(
    'operator',
    'POST',
    `/v1/zones/${hidden.id}:takedown`,
    { pointers: ['/primaryLanguage'] },
    fixture.conditional(hidden.revision),
  );
  expect(updated.status).toBe(200);
  expect(await list(1, firstPage.next!, 'anonymous', 'ja')).toEqual({ zones: [], next: null });
}, 120_000);
