import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { AtlasDetail, AtlasList, AtlasResult } from '@rezics/document/atlas';
import { createProfileEntryFixture, type NativeProfileFixture } from '../library/support/profile-entry-fixture.ts';
import { draft } from './draft.ts';

const path = '/v1/atlases';
const scopes = ['atlas:read', 'atlas:write', 'subject:read'];
let native: NativeProfileFixture;
let author: string;
let reader: string;
beforeAll(async () => {
  native = await createProfileEntryFixture({ projectLinks: false });
  author = (await native.identity(scopes)).bearer;
  reader = (await native.identity(scopes)).bearer;
}, 120000);
afterAll(async () => {
  await native?.close();
});

async function send<T = AtlasResult>(who: string, url: string, body?: unknown, status = 200, key?: string): Promise<T> {
  const response = await native.send(who, body === undefined ? 'GET' : 'POST', url, body, key);
  const value = await response.json();
  expect({ status: response.status, value }).toMatchObject({ status });
  if (status === 200) expect(response.headers.get('cache-control')).toBe('private, no-store');
  return value as T;
}
const detail = (who: string, id: string, query = '') => send<AtlasDetail>(who, path + '/' + id + query);
const list = (who: string, query: string) => send<AtlasList>(who, path + '?' + query);
const release = (id: string, version: number, revision: number) =>
  send(author, path, { action: 'publish', visibility: 'public', id, version, revision });

test('exact release history skips private gaps, including embedded views for the editor', async () => {
  const first = draft('Original timetable');
  first.subjectIds = [native.baselineSubject];
  const { id } = await send(author, path, { action: 'create', draft: first });
  const url = path + '/' + id;
  await send(reader, url, undefined, 404);
  await send(author, url + '?published=1', undefined, 404);
  await send(reader, path, { action: 'publish', id, version: 1, revision: 1, visibility: 'public' }, 404);
  await release(id, 1, 1);
  const original = await detail('anonymous', id);
  expect(original).toMatchObject({ title: first.title, definition: first.definition, editable: false });
  const secret = draft('Unreleased');
  await send(author, path, { action: 'edit', id, version: 2, draft: secret });
  expect(await detail(author, id)).toMatchObject({ latest: 2, revision: 2, published: 1, editable: true, version: 3 });
  expect(await detail(author, id, '?published=1')).toEqual(original);
  expect(await detail(reader, id)).toEqual(original);
  expect((await list(author, 'scope=mine&q=Unreleased')).items.map((row) => row.id)).toContain(id);
  expect((await list(author, 'scope=public&q=Unreleased')).items.map((row) => row.id)).not.toContain(id);
  expect((await list('anonymous', 'subjectId=' + native.baselineSubject)).items.map((row) => row.id)).toContain(id);

  await send(author, path, { action: 'edit', id, version: 3, draft: draft('Summer timetable') });
  await release(id, 4, 3);
  expect((await list('anonymous', 'subjectId=' + native.baselineSubject)).items.map((row) => row.id)).not.toContain(id);
  const past = await detail(reader, id, '?revision=1&published=1');
  expect(past).toMatchObject({ revision: 1, latest: 3, published: 3, definition: first.definition });
  expect(past.history.map((item) => item.revision)).toEqual([3, 1]);
  expect((await detail(reader, id, '?before=3')).history.map((item) => item.revision)).toEqual([1]);
  expect((await detail(author, id)).history.map((item) => item.revision)).toEqual([3, 2, 1]);
  await send(reader, url + '?revision=2', undefined, 404);
  await send(author, url + '?published=1&revision=2', undefined, 404);
  await send(reader, path, { action: 'create', source: { id, revision: 2 }, draft: secret }, 404);

  const source = { id, revision: 1 };
  const copy = await send(reader, path, { action: 'create', draft: first, source });
  expect((await detail(reader, copy.id)).source).toEqual(source);
  await send(author, path, { action: 'publish', id, version: 5, revision: 2, visibility: 'private' });
  await send(reader, url + '?revision=1', undefined, 404);
  await send(author, url + '?published=1&revision=3', undefined, 404);
  expect(await detail(reader, copy.id)).toMatchObject({ source: null, definition: first.definition });
  expect((await detail(author, id)).published).toBeNull();
  await release(id, 6, 1);
  expect((await detail(reader, id)).history.map((item) => item.revision)).toEqual([3, 1]);
  expect((await detail(reader, copy.id)).source).toEqual(source);
  await send(author, path, { action: 'retire', id, version: 7 });
  await send(reader, url + '?revision=3', undefined, 404);
  await send(author, path, { action: 'create', source, draft: first }, 404);
  await send(author, path, { action: 'edit', id, version: 8, draft: first }, 409);
  await send(author, path, { action: 'restore', id, version: 8 });
  await send(reader, url, undefined, 404);
  expect(await detail(author, id)).toMatchObject({
    retired: false,
    visibility: 'private',
    published: null,
    version: 9,
  });
}, 45000);

test('a replay returns its original receipt and only one writer can advance the same version', async () => {
  const body = { action: 'create', draft: draft('First') };
  const key = crypto.randomUUID();
  const created = await send(author, path, body, 200, key);
  const { id } = created;
  const edit = { action: 'edit', id, version: 1, draft: draft('Changed') };
  const attempts = await Promise.all([
    native.send(author, 'POST', path, edit),
    native.send(author, 'POST', path, { ...edit, draft: draft('Racing') }),
  ]);
  expect(attempts.map((item) => item.status).sort()).toEqual([200, 409]);
  expect(await send(author, path, body, 200, key)).toEqual(created);
  await send(author, path, { ...body, draft: draft('Different') }, 422, key);
  expect(await detail(author, id)).toMatchObject({ latest: 2, version: 2, published: null });
  await send(author, path, { action: 'publish', id, version: 2, revision: 1, visibility: 'realm' }, 400);
  const noRead = await native.identity(['atlas:write']);
  await send(noRead.bearer, path, body, 403);
  const noWrite = await native.identity(['atlas:read']);
  await send(noWrite.bearer, path, body, 403);
}, 45000);

test('event references and authored metadata must be valid, map locators transfer no drawing data', async () => {
  const invalid = draft('Bad date');
  invalid.definition.events[0]!.at = 100;
  await send(author, path, { action: 'create', draft: invalid }, 400);
  const broken = draft('Broken title');
  broken.definition.sheets[0]!.title = 'Train\0station';
  await send(author, path, { action: 'create', draft: broken }, 400);
  const hidden = draft('Unknown event subject');
  hidden.definition.events[0]!.subjectId = native.unknownSubject();
  await send(author, path, { action: 'create', draft: hidden }, 404);
  const injected = draft('Copied geometry');
  Object.assign(injected.definition.sheets[0]!.source, { markers: [{ label: 'Hidden station' }] });
  await send(author, path, { action: 'create', draft: injected }, 400);
  await send(reader, path + '?scope=realm', undefined, 400);
  await send(reader, path + '?cursor=wrong', undefined, 400);
}, 45000);

test('a fenced owner disappears from current and historical reads, searches and citations', async () => {
  const origin = await native.identity(scopes);
  const body = draft('Fencepost');
  const { id } = await send(origin.bearer, path, { action: 'create', draft: body });
  await send(origin.bearer, path, { action: 'publish', id, version: 1, revision: 1, visibility: 'public' });
  const source = { id, revision: 1 };
  const fork = await send(reader, path, { action: 'create', draft: draft('Independent copy'), source });
  expect((await detail(reader, fork.id)).source).toEqual(source);
  await native.revokeIdentity(origin.actor.accountId);
  await send(reader, path + '/' + id + '?revision=1', undefined, 404);
  await send('anonymous', path + '/' + id, undefined, 404);
  await send(reader, path, { action: 'create', draft: body, source }, 404);
  expect((await list('anonymous', 'q=Fencepost')).items.map((row) => row.id)).not.toContain(id);
  expect(await detail(reader, fork.id)).toMatchObject({ title: 'Independent copy', source: null });
}, 45000);

test('a working copy can cite a private draft without disclosing that draft in a release', async () => {
  const { id } = await send(author, path, { action: 'create', draft: draft('Private storyboard') });
  const source = { id, revision: 1 };
  const fork = await send(author, path, { action: 'create', draft: draft('Public route'), source });
  await release(fork.id, 1, 1);
  expect((await detail(author, fork.id)).source).toEqual(source);
  expect((await detail(author, fork.id, '?published=1')).source).toBeNull();
  expect((await detail('anonymous', fork.id)).source).toBeNull();
  expect((await list(reader, 'q=Public%20route')).items.find((row) => row.id === fork.id)?.source).toBeNull();
  await send(reader, path + '/' + id, undefined, 404);
}, 45000);

test('a gallery cursor continues only the same account and filters', async () => {
  const created: string[] = [];
  for (let i = 0; i < 21; i++) {
    const { id } = await send(author, path, { action: 'create', draft: draft('Seaside ' + i) });
    created.push(id);
  }
  const query = 'scope=mine&q=Seaside';
  const first = await list(author, query);
  expect(first.items).toHaveLength(20);
  expect(first.next).toBeTruthy();
  const next = '&cursor=' + first.next;
  const second = await list(author, query + next);
  expect(second.next).toBeNull();
  expect([...first.items, ...second.items].map((row) => row.id).sort()).toEqual(created.sort());
  await send(reader, path + '?' + query + next, undefined, 400);
  await send(author, path + '?scope=mine&q=Other' + next, undefined, 400);
}, 45000);
