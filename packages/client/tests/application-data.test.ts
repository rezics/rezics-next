import { expect, test } from 'bun:test';
import {
  ApplicationDataError,
  clearApplicationData,
  createKernelClient,
  exportApplicationData,
  isApplicationDataValue,
  isGameSaveValue,
  listApplicationData,
  readApplicationData,
  readGameSave,
  SESSION_HEADER,
  writeApplicationData,
  writeGameSave,
  type GameSaveValue,
  type LauncherPreferences,
} from '../src/index.ts';

const account = '019a1b2c-3d4e-7f00-8a00-000000000001';
const key = 'b2fa71d8-da44-44bf-970d-a45fdcd01be8';
const path = `https://kernel.test/v1/accounts/${account}/application-data/launcher`;
const settings: LauncherPreferences = {
  overlay: { enabled: true, shortcut: 'ctrl-shift-f10' },
  favoriteExtensions: ['team.loader', 'games.example-2'],
};
const target = { kind: 'settings', id: 'default' } as const;
const saved = { ...target, generation: 2, revision: 8, value: settings };
const change = { ...target, key, generation: 2, expectedRevision: 8, value: null };

function fixture(reply: (request: Request) => Response) {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: 'Bearer fixture' },
    fetch: ((input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return Promise.resolve(reply(request));
    }) as typeof fetch,
  });
  return { client, requests };
}

test('two identical deliveries use the reviewed record revision and generation, with no account preferences', async () => {
  const deleted = { ...saved, revision: 9, value: null };
  const { client, requests } = fixture((request) =>
    Response.json(request.method === 'GET' ? { ...saved, writable: true } : deleted, {
      headers: { [SESSION_HEADER]: 'viewer-session' },
    }),
  );
  expect(await readApplicationData(client, account, target)).toEqual({ ...saved, writable: true });
  expect(await writeApplicationData(client, account, change)).toEqual(deleted);
  expect(await writeApplicationData(client, account, change)).toEqual(deleted);
  expect(requests.map((request) => request.method)).toEqual(['GET', 'PUT', 'PUT']);
  for (const request of requests) {
    expect(request.url).toBe(path + '/settings/default');
    expect(request.headers.get('authorization')).toBe('Bearer fixture');
    expect(request.redirect).toBe('error');
    if (request.method === 'PUT') {
      expect(request.headers.get(SESSION_HEADER)).toBe('viewer-session');
      expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
      expect(await request.json()).toEqual({ generation: 2, expectedRevision: 8, value: null });
    }
  }
});

test('a signed page cursor selects the incremental, export and reviewed whole-app clear operations', async () => {
  const page = { generation: 2, items: [saved], cursor: 'continued', hasMore: false, writable: true };
  const { client, requests } = fixture((request) =>
    Response.json(request.method === 'POST' ? { generation: 3 } : page),
  );
  expect(await listApplicationData(client, account, { limit: 1, cursor: 'previous' })).toEqual(page);
  expect(await exportApplicationData(client, account)).toEqual(page);
  expect(await clearApplicationData(client, account, { cursor: page.cursor, key })).toEqual({ generation: 3 });
  expect(new URL(requests[0]!.url).searchParams.get('cursor')).toBe('previous');
  expect(requests[1]!.url).toBe(path + '/export');
  expect(requests[2]!.url).toBe(path + '/clear');
  expect(await requests[2]!.json()).toEqual({ cursor: 'continued' });
});

test('rejected and ambiguous writes never retry automatically or include private error content', async () => {
  for (const status of [401, 403, 409, 410, 413, 422, 429, 503]) {
    const { client, requests } = fixture(() => Response.json({ private: 'secret' }, { status }));
    const error = await writeApplicationData(client, account, change).catch((error) => error);
    expect(error).toBeInstanceOf(ApplicationDataError);
    expect(error.status).toBe(status);
    expect(error.message).not.toContain('secret');
    expect(requests).toHaveLength(1);
  }
});

test('refuse malformed or executable inputs before dispatch', async () => {
  const { client, requests } = fixture(() => {
    throw new Error('Unexpected transport');
  });
  for (const value of [
    { enabled: true },
    { favoriteExtensions: ['bad'] },
    { favoriteExtensions: ['a.b', 'a.b'] },
    { overlay: { enabled: true, shortcut: 'ctrl-shift-space', args: ['--execute'] } },
    { ...settings, grants: ['network'] },
  ]) {
    expect(isApplicationDataValue('settings', value)).toBe(false);
    await expect(
      writeApplicationData(client, account, { ...change, value: value as LauncherPreferences }),
    ).rejects.toMatchObject({ status: 400 });
  }
  await expect(readApplicationData(client, '../other', target)).rejects.toMatchObject({ status: 400 });
  await expect(readApplicationData(client, account, { kind: 'journal', id: '../other' })).rejects.toMatchObject({
    status: 400,
  });
  await expect(writeApplicationData(client, account, { ...change, generation: -1 })).rejects.toMatchObject({
    status: 400,
  });
  await expect(writeApplicationData(client, account, { ...change, key: '' })).rejects.toMatchObject({ status: 400 });
  await expect(listApplicationData(client, account, { limit: 51 })).rejects.toMatchObject({ status: 400 });
  expect(requests).toHaveLength(0);
});

test('an unavailable or misdirected read is never interpreted as an empty record', async () => {
  for (const data of [
    null,
    {},
    { ...saved, writable: 'yes' },
    { ...saved, generation: -1, writable: true },
    { ...saved, revision: 0, writable: true },
    { ...saved, value: { install: true }, writable: true },
    { ...saved, kind: 'sources', value: { sources: [] }, writable: true },
  ]) {
    const { client } = fixture(() => Response.json(data));
    await expect(readApplicationData(client, account, target)).rejects.toMatchObject({ status: 502 });
  }
  for (const items of [[{ ...saved, generation: 1 }], [saved, saved], [{ ...saved, value: { credentials: [] } }]]) {
    const { client } = fixture(() =>
      Response.json({ items, generation: 2, writable: true, cursor: 'x', hasMore: false }),
    );
    await expect(listApplicationData(client, account)).rejects.toMatchObject({ status: 502 });
  }
  const { client } = fixture(() => Response.json({ ...saved, revision: 9, value: { favoriteExtensions: [] } }));
  await expect(writeApplicationData(client, account, { ...change, value: settings })).rejects.toMatchObject({
    status: 502,
  });
});

const gameKey = '245cfc82-c1d9-8f84-a720-b698a78d7c16';
const gameValue: GameSaveValue = { slots: [{ name: 'A-1', data: 'AA==' }] };
const gameChange = { gameKey, generation: 0, expectedRevision: 4, value: gameValue, key };

test('website game requests address one game and repeat a reviewed write without echoing save data', async () => {
  const review = { generation: 0, revision: 4, value: null, writable: true };
  const receipt = { generation: 0, revision: 5 };
  const { client, requests } = fixture((request) =>
    Response.json(request.method === 'GET' ? review : receipt, { headers: { [SESSION_HEADER]: 'viewer' } }),
  );
  expect(await readGameSave(client, account, gameKey)).toEqual(review);
  expect(await writeGameSave(client, account, gameChange)).toEqual(receipt);
  expect(await writeGameSave(client, account, gameChange)).toEqual(receipt);
  expect(requests.map(({ method }) => method)).toEqual(['GET', 'PUT', 'PUT']);
  for (const request of requests) {
    expect(request.url).toBe(`https://kernel.test/v1/accounts/${account}/application-data/game-saves/${gameKey}`);
    expect(request.headers.get('authorization')).toBe('Bearer fixture');
    expect(request.redirect).toBe('error');
    if (request.method === 'PUT') {
      expect(request.headers.get(SESSION_HEADER)).toBe('viewer');
      expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
      expect(await request.json()).toEqual({ generation: 0, expectedRevision: 4, value: gameValue });
    }
  }
});

test('malformed game requests fail before transport, stale writes stay conflicts without automatic retry', async () => {
  const { client, requests } = fixture(() => Response.json({ data: 'private' }, { status: 409 }));
  const invalid = { slots: [{ name: 'auto', data: '/x==' }] };
  expect(isGameSaveValue(invalid)).toBe(false);
  for (const change of [
    { gameKey: gameKey.toUpperCase() },
    { expectedRevision: 2147483647 },
    { generation: -1 },
    { key: 'invalid' },
    { value: invalid },
  ]) {
    await expect(writeGameSave(client, account, { ...gameChange, ...change })).rejects.toMatchObject({ status: 400 });
  }
  await expect(readGameSave(client, '../account', gameKey)).rejects.toMatchObject({ status: 400 });
  await expect(readGameSave(client, account, '../game')).rejects.toMatchObject({ status: 400 });
  expect(requests).toHaveLength(0);
  const error = await writeGameSave(client, account, { ...gameChange, value: null }).catch((error) => error);
  expect(error).toBeInstanceOf(ApplicationDataError);
  expect(error.status).toBe(409);
  expect(error.message).not.toContain('private');
  expect(requests).toHaveLength(1);
  expect(await requests[0]!.json()).toEqual({ generation: 0, expectedRevision: 4, value: null });
});

test('a bad game response never becomes a blank save or a successful receipt', async () => {
  const receipt = { generation: 0, revision: 5 };
  const read = { ...receipt, value: gameValue, writable: false };
  for (const data of [
    { ...read, revision: 0 },
    { ...read, writable: 'no' },
    { ...read, value: { slots: [] } },
    { ...read, value: { slots: [{ name: 'auto', data: 'AA==' }, { name: 'auto', data: '' }] } },
    { ...read, value: { ...gameValue, secret: 'private' } },
    { ...read, accountId: account },
  ]) {
    const { client } = fixture(() => Response.json(data));
    await expect(readGameSave(client, account, gameKey)).rejects.toMatchObject({ status: 502 });
  }
  for (const data of [{ ...receipt, generation: 1 }, { ...receipt, revision: 4 }, { ...receipt, value: gameValue }]) {
    const { client } = fixture(() => Response.json(data));
    await expect(writeGameSave(client, account, gameChange)).rejects.toMatchObject({ status: 502 });
  }
});
