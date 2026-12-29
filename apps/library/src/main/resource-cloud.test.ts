import { SESSION_HEADER } from '@rezics/client';
import type { LibraryWrite } from '@rezics/library-contract';
import { expect, mock, test } from 'bun:test';
import { fixtureAccess } from '../../scripts/device-access-fixture';
import { createResourceCloud } from './resource-cloud';

const accountId = '019a1b2c-3d4e-7f00-8a00-000000000001';
const id = '019a1b2c-3d4e-7f00-8a00-000000000002';
const scope = 'organization:019a1b2c-3d4e-7f00-8a00-000000000003';
const token = 'fixture.access.token';
const catalogUrl = 'http://127.0.0.1:3300/v1/';

function fixture(replies: (Response | Promise<Response>)[]) {
  const controller = new AbortController();
  const current = { accountId, signal: controller.signal };
  const authorize = mock(async (_scopes: readonly string[]) => ({ ...current, ...fixtureAccess(catalogUrl, token) }));
  const started = Promise.withResolvers<void>();
  const sent: { url: string; init: RequestInit; headers: Headers }[] = [];
  const fetcher = (async (input, init: RequestInit = {}) => {
    sent.push({ url: input instanceof Request ? input.url : String(input), init, headers: new Headers(init.headers) });
    started.resolve();
    const response = replies.shift();
    if (!response) throw new Error('Unexpected request');
    return response;
  }) as typeof fetch;
  const connection = { currentAccount: () => current, authorize, catalogUrl, fetcher };
  return { connection, controller, current, authorize, sent, started: started.promise };
}

test('the device signs each page and reviewed change with dedicated permissions for one viewer', async () => {
  const { connection, authorize, sent } = fixture([
    Response.json({ items: [], next: 'more' }),
    Response.json({ items: [], next: null }),
    Response.json({ id, revision: 1 }, { headers: { [SESSION_HEADER]: 'after-save' } }),
    Response.json({ resource: null }),
  ]);
  const reader = createResourceCloud(connection, accountId);
  await expect(reader.find({ scope: 'local' })).rejects.toMatchObject({ status: 400 });
  expect(authorize).not.toHaveBeenCalled();
  const first = await reader.find({ scope });
  await reader.find({ scope, cursor: first.next! });
  const change: LibraryWrite = {
    scope,
    id,
    expectedRevision: 0,
    commandId: crypto.randomUUID(),
    draft: { name: 'Reviewed', kind: 'project', targets: [] },
  };
  const saving = reader.save(change);
  change.draft!.name = 'Unreviewed';
  expect(await saving).toEqual({ id, revision: 1 });
  await reader.get(scope, id);
  expect(authorize.mock.calls.map(([scopes]) => scopes)).toEqual([
    ['library_resource:read'],
    ['library_resource:read'],
    ['library_resource:write'],
    ['library_resource:read'],
  ]);
  expect(JSON.parse(String(sent[2]!.init.body))).toMatchObject({ draft: { name: 'Reviewed' } });
  expect(sent[3]!.headers.get(SESSION_HEADER)).toBe('after-save');
  for (const request of sent) {
    expect(request.url.startsWith(catalogUrl + 'accounts/' + accountId + '/library-resources')).toBe(true);
    expect(request.headers.get('authorization')).toBe('DPoP ' + token);
    expect(request.headers.has('dpop')).toBe(true);
    expect(request.init.credentials).toBe('omit');
  }
});

test('a replacement session for the same account cannot adopt pending approval or reuse the old reader', async () => {
  const { connection, current, sent } = fixture([]);
  expect(() => createResourceCloud(connection, id)).toThrow();
  const reader = createResourceCloud(connection, accountId);
  const pending = reader.get('personal', id);
  current.signal = new AbortController().signal;
  await expect(pending).rejects.toMatchObject({ status: 401 });
  await expect(reader.get('personal', id)).rejects.toMatchObject({ status: 401 });
  expect(sent).toHaveLength(0);
});

test('a device rejection cancels outstanding reads even when their transport ignores cancellation', async () => {
  const reply = Promise.withResolvers<Response>();
  const { connection, sent, started } = fixture([reply.promise, new Response(null, { status: 401 })]);
  const reader = createResourceCloud(connection, accountId);
  const pending = reader.get('personal', id);
  await started;
  await expect(reader.find({ scope })).rejects.toMatchObject({ status: 401 });
  expect(sent[0]!.init.signal?.aborted).toBe(true);
  reply.resolve(Response.json({ resource: null }));
  await expect(pending).rejects.toMatchObject({ status: 401 });
  await expect(reader.find({ scope })).rejects.toMatchObject({ status: 401 });
  expect(sent).toHaveLength(2);
});

test('a denied team does not revoke personal reads and echoed credentials cannot reach the renderer', async () => {
  const { connection, controller, sent } = fixture([
    new Response(null, { status: 403 }),
    Response.json({ items: [], next: token }),
    Response.json({ resource: null }),
  ]);
  const reader = createResourceCloud(connection, accountId);
  await expect(reader.find({ scope })).rejects.toMatchObject({ status: 403 });
  await expect(reader.find({ scope: 'personal' })).rejects.toMatchObject({ status: 502 });
  expect(await reader.get('personal', id)).toBeNull();
  controller.abort();
  await expect(reader.get('personal', id)).rejects.toMatchObject({ status: 401 });
  expect(sent).toHaveLength(3);
});
