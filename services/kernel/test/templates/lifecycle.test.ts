import { afterAll, beforeAll, expect, test } from 'bun:test';
import { checkDocument, documentVersion } from '@rezics/document';
import type { TemplateDraft, TemplateList, TemplateDetail, TemplateResult } from '@rezics/document/template-library';
import { createProfileEntryFixture, type NativeProfileFixture } from '../library/support/profile-entry-fixture.ts';
import { forkAllowed, nextHead } from '../../src/templates/commands.ts';
import { accessFor, type Head } from '../../src/templates/policy.ts';

const path = '/v1/templates';
const draft: TemplateDraft = {
  title: 'Personal ranking',
  description: 'Start with a favorite',
  language: 'en',
  tags: ['games'],
  subjectIds: [],
  definition: {
    format: 1,
    fields: [{ key: 'game', label: 'Game', type: 'text', required: true }],
    body: {
      version: documentVersion,
      profile: 'blocks',
      doc: {
        type: 'doc',
        content: [
          { type: 'paragraph', attrs: { id: 'start' }, content: [{ type: 'text', text: 'My pick is {{game}}' }] },
        ],
      },
    },
  },
};
let native: NativeProfileFixture;
let author: string;
let reader: string;
beforeAll(async () => {
  native = await createProfileEntryFixture({ projectLinks: false });
  const scopes = ['template:read', 'template:write', 'subject:read'];
  author = (await native.identity(scopes)).bearer;
  reader = (await native.identity(scopes)).bearer;
}, 120000);
afterAll(async () => {
  await native?.close();
});

async function send<T = TemplateResult>(
  who: string,
  url: string,
  body?: unknown,
  status = 200,
  key?: string,
): Promise<T> {
  const response = await native.send(who, body === undefined ? 'GET' : 'POST', url, body, key);
  const value = await response.json();
  expect({ status: response.status, value }).toMatchObject({ status });
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  return value as T;
}
const create = () => send(author, path, { action: 'create', draft });
const list = (who: string, query: string) => send<TemplateList>(who, path + '?' + query);
const detail = (who: string, id: string) => send<TemplateDetail>(who, path + '/' + id);

test('draft edits, publication selection, withdrawal and source links have separate lifetimes', async () => {
  const { id } = await create();
  const url = path + '/' + id;
  const created = await detail(author, id);
  expect(created.history).toMatchObject([{ revision: 1, createdAt: created.updatedAt }]);
  await send(reader, url, undefined, 404);
  await send(reader, path, { action: 'publish', id, revision: 1, visibility: 'public', version: 1 }, 404);
  await send(author, path, { action: 'publish', id, revision: 1, visibility: 'public', version: 1 });
  const published = await detail(author, id);
  const update = { action: 'edit', id, version: 2, draft: { ...draft, title: 'Private next revision' } };
  await send(author, path, update);
  await send(author, path, update, 409);
  expect(await detail(author, id)).toMatchObject({ version: 3, latest: 2, revision: 2, published: 1 });
  expect(await detail('anonymous', id)).toMatchObject({
    title: draft.title,
    updatedAt: published.updatedAt,
    revision: 1,
    latest: 1,
    history: [],
    inputSchema: { required: ['game'] },
  });
  await send(reader, url + '?revision=2', undefined, 404);
  expect((await list('anonymous', 'q=Private%20next%20revision')).items.map((item) => item.id)).not.toContain(id);
  expect((await list('anonymous', 'tag=games&language=en&kind=document')).items.map((item) => item.id)).toContain(id);
  const source = { id, revision: 1 };
  const fork = await send(reader, path, { action: 'create', draft, source });
  await send(reader, path, { action: 'publish', id: fork.id, revision: 1, visibility: 'public', version: 1 });
  expect((await detail('anonymous', fork.id)).source).toEqual(source);
  await send(author, path, { action: 'publish', id, revision: 2, visibility: 'public', version: 3 });
  await send(reader, url + '?revision=1', undefined, 404);
  await send(reader, path, { action: 'use', ...source, inputs: { game: 'A' } }, 404);
  expect((await detail('anonymous', fork.id)).source).toBeNull();
  await send(author, path, { action: 'retire', id, version: 4 });
  await send(reader, url, undefined, 404);
  expect((await detail(author, id)).retired).toBe(true);
  await send(author, path, { action: 'restore', id, version: 5 });
  await send(reader, url, undefined, 404);
  expect(await detail(author, id)).toMatchObject({ retired: false, visibility: 'private', latest: 2, version: 6 });
  expect((await detail('anonymous', fork.id)).definition).toEqual(draft.definition);
}, 45000);

test('validation is stateless and retrying a use cannot inflate either counter or reopen retired content', async () => {
  const { id } = await create();
  await send(author, path, { action: 'publish', id, revision: 1, visibility: 'public', version: 1 });
  const use = { action: 'use', id, revision: 1, inputs: { game: 'A' } };
  const key = crypto.randomUUID();
  const preview = await send<{ body: unknown }>('anonymous', path + ':preview', {
    definition: draft.definition,
    inputs: use.inputs,
  });
  expect(checkDocument(preview.body)).toBe(true);
  await send(reader, path + ':preview', { definition: draft.definition, inputs: { unknown: 'A' } }, 400);
  expect((await detail(author, id)).uses).toBe(0);
  await send(reader, path, { action: 'save', id, saved: true });
  await send(reader, path, { action: 'save', id, saved: true });
  expect((await list(reader, 'scope=saved')).items.map((row) => row.id)).toContain(id);
  let previous: TemplateResult['body'];
  for (let index = 0; index < 2; index++) {
    const { body } = await send(reader, path, use, 200, key);
    if (previous) expect(body).toEqual(previous);
    previous = body;
    expect(body?.doc.content?.[0]?.content?.[0]?.text).toEqual('My pick is A');
  }
  expect(await detail(reader, id)).toMatchObject({ uses: 1, saves: 1, saved: true });
  await send(reader, path, { ...use, inputs: { game: 'B' } }, 422, key);
  await send(author, path, { action: 'retire', version: 2, id });
  expect((await list(reader, 'scope=saved')).items.map((row) => row.id)).not.toContain(id);
  await send(reader, path, use, 404, key);
}, 45000);

test('reader access follows the Realm even for the creator, and cannot be moved into a personal fork', () => {
  const head: Head = {
    route: 0,
    id: 'template',
    realm_id: 'home',
    owner_id: 'creator',
    version: 2,
    latest: 1,
    published: 1,
    retired: false,
    visibility: 'realm',
    source_id: null,
    source_revision: null,
    updated_at: new Date(),
    published_at: new Date(),
    saves: '0',
    uses: '0',
  };
  expect(accessFor(head, 'creator', { manage: false, read: false })).toEqual({ editable: false, visible: false });
  expect(accessFor(head, 'member', { manage: false, read: true })).toEqual({ editable: false, visible: true });
  expect(accessFor(head, 'manager', { manage: true, read: true }).editable).toBe(true);
  expect(forkAllowed('realm', 'home', null)).toBe(false);
  expect(forkAllowed('realm', 'home', 'home')).toBe(true);
  expect(() =>
    nextHead(head, { id: head.id, action: 'publish', version: 2, revision: 1, visibility: 'public' }),
  ).toThrow();
});

test('operators can pause, retire one kind or switch the service off without a dependency in a completed document', async () => {
  const { id } = await create();
  const result = await send(author, path, { action: 'use', id, revision: 1, inputs: { game: 'Journey' } });
  const previousMode = process.env.REZICS_TEMPLATES;
  const previousKinds = process.env.REZICS_TEMPLATE_KINDS;
  try {
    process.env.REZICS_TEMPLATES = 'read-only';
    expect((await detail(author, id)).definition).toEqual(draft.definition);
    await send(author, path, { action: 'retire', id, version: 1 }, 409);
    process.env.REZICS_TEMPLATES = 'active';
    process.env.REZICS_TEMPLATE_KINDS = 'board';
    await send(reader, path + '/' + id + '/archive', undefined, 404);
    expect(await send(author, path + '/' + id + '/archive?revision=1')).toMatchObject({
      archiveVersion: 1,
      revision: 1,
      draft,
    });
    expect((await detail(author, id)).kind).toBe('document');
    await send(author, path, { action: 'use', id, revision: 1, inputs: { game: 'Journey' } }, 409);
    process.env.REZICS_TEMPLATES = 'off';
    await send(author, path + '/' + id, undefined, 410);
    expect(await send('anonymous', path + '/capabilities')).toMatchObject({ mode: 'off', kinds: [], schema: null });
    expect(checkDocument(result.body)).toBe(true);
    expect(JSON.stringify(result.body)).not.toContain(id);
  } finally {
    if (previousMode === undefined) delete process.env.REZICS_TEMPLATES;
    else process.env.REZICS_TEMPLATES = previousMode;
    if (previousKinds === undefined) delete process.env.REZICS_TEMPLATE_KINDS;
    else process.env.REZICS_TEMPLATE_KINDS = previousKinds;
  }
}, 45000);
