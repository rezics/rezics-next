import { expect, test } from 'bun:test';
import type { LibraryDraft, LibraryWrite } from '@rezics/library-contract';
import { createLibraryReader, LibraryRequestError, SESSION_HEADER } from '../src/index.ts';
import { json, recordingClient } from './recording-client.ts';

const accountId = '019a1b2c-3d4e-7f00-8a00-000000000001';
const scope = 'organization:019a1b2c-3d4e-7f00-8a00-000000000002';
const id = '019a1b2c-3d4e-7f00-8a00-000000000003';
const commandId = '019a1b2c-3d4e-7f00-8a00-000000000004';
const repositoryId = '019a1b2c-3d4e-7f00-8a00-000000000006';
const base = `https://kernel.test/v1/accounts/${accountId}/library-resources`;
const draft: LibraryDraft = {
  kind: 'project',
  name: 'REZICS Next',
  targets: [
    {
      id: '019a1b2c-3d4e-7f00-8a00-000000000005',
      kind: 'folder',
      name: 'Web & API',
      repositoryId,
      relativePath: 'apps/web',
    },
  ],
};
const resource = { ...draft, id, revision: 3 };
const change: LibraryWrite = { scope, id, commandId, expectedRevision: 3, draft };

test('continue an empty team search as the current human, then distinguish a missing personal resource', async () => {
  const next = 'cursor/2+more=';
  const { client, sent } = recordingClient(
    [
      json(200, { items: [], next }, { [SESSION_HEADER]: 'viewer' }),
      json(200, { items: [resource], next: null }),
      json(200, { resource }),
      json(200, { resource: null }),
    ],
    { headers: { authorization: 'Bearer fixture' } },
  );
  const reader = createLibraryReader(client, accountId);
  const query = { scope, query: 'web & API', kind: 'project', repositoryId, limit: 1 } as const;
  const page = await reader.find(query);
  expect(page).toEqual({ items: [], next });
  expect(await reader.find({ ...query, cursor: page.next! })).toEqual({ items: [resource], next: null });
  expect(await reader.get(scope, id)).toEqual(resource);
  expect(await reader.get('personal', id)).toBeNull();
  const continuation = new URL(sent[1]!.url);
  expect(continuation.origin + continuation.pathname).toBe(base);
  expect(Object.fromEntries(continuation.searchParams)).toEqual({ ...query, limit: '1', cursor: next });
  expect(sent[1]!.headers.get(SESSION_HEADER)).toBe('viewer');
  expect(sent[2]!.url).toBe(base + '/' + id + '?scope=' + encodeURIComponent(scope));
  expect(sent[3]!.url).toBe(base + '/' + id + '?scope=personal');
  for (const request of sent) {
    expect(request.headers.get('authorization')).toBe('Bearer fixture');
    expect(request.redirect).toBe('error');
  }
});

test('an ambiguous retirement keeps its reviewed revision, scope and command across explicit retry', async () => {
  const receipt = { id, revision: 4 };
  const { client, sent } = recordingClient([json(503, { private: 'hidden' }), json(200, receipt)]);
  const reader = createLibraryReader(client, accountId);
  const retire = { ...change, draft: null };
  await expect(reader.save(retire)).rejects.toEqual(new LibraryRequestError(503));
  expect(sent).toHaveLength(1);
  expect(await reader.save(retire)).toEqual(receipt);
  for (const request of sent) {
    expect(request.method).toBe('PUT');
    expect(request.url).toBe(base + '/' + id);
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(commandId));
    expect(await request.json()).toEqual({ scope, expectedRevision: 3, draft: null });
  }
});

test('local choices and device fields cannot reach the authenticated transport', async () => {
  const { client, sent } = recordingClient();
  expect(() => createLibraryReader(client, '../other')).toThrow(LibraryRequestError);
  const reader = createLibraryReader(client, accountId);
  const privateDraft = { ...draft, path: '/private' };
  await expect(reader.save({ ...change, draft: privateDraft })).rejects.toMatchObject({ status: 400 });
  await expect(reader.save({ ...change, scope: 'local' })).rejects.toMatchObject({ status: 400 });
  await expect(reader.find({ scope: 'local' })).rejects.toMatchObject({ status: 400 });
  await expect(reader.get('local', id)).rejects.toMatchObject({ status: 400 });
  await expect(reader.get(scope, '../other')).rejects.toMatchObject({ status: 400 });
  expect(sent).toHaveLength(0);
});

test('ending a viewer discards an arriving response and stops the next call before dispatch', async () => {
  const session = new AbortController();
  const { client, sent } = recordingClient(() => {
    session.abort(new Error('Viewer changed'));
    return json(200, { resource });
  });
  const reader = createLibraryReader(client, accountId, session.signal);
  await expect(reader.get(scope, id)).rejects.toThrow('Viewer changed');
  await expect(reader.find({ scope })).rejects.toThrow('Viewer changed');
  expect(sent).toHaveLength(1);
});

test('deny stale or malformed results instead of displaying a different resource or confirming the wrong edit', async () => {
  const { client } = recordingClient([
    json(403, { resource: null }),
    new Response('private text', { headers: { 'content-type': 'application/json' } }),
    json(200, { resource: { ...resource, id: commandId } }),
    json(200, { items: [resource], next: null }),
    json(200, { items: [], next: 'same' }),
    json(409, { items: [], next: null }),
    json(200, { id: commandId, revision: 4 }),
    json(200, { id, revision: 3 }),
  ]);
  const reader = createLibraryReader(client, accountId);
  await expect(reader.get(scope, id)).rejects.toMatchObject({ status: 403 });
  await expect(reader.get(scope, id)).rejects.toEqual(new LibraryRequestError(502));
  await expect(reader.get(scope, id)).rejects.toMatchObject({ status: 502 });
  await expect(reader.find({ scope, kind: 'game' })).rejects.toMatchObject({ status: 502 });
  await expect(reader.find({ scope, cursor: 'same' })).rejects.toMatchObject({ status: 502 });
  await expect(reader.find({ scope, cursor: 'expired' })).rejects.toMatchObject({ status: 409 });
  await expect(reader.save(change)).rejects.toMatchObject({ status: 502 });
  await expect(reader.save(change)).rejects.toMatchObject({ status: 502 });
});
