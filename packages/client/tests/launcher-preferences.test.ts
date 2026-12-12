import { expect, test } from 'bun:test';
import {
  createKernelClient,
  isLauncherPreferences,
  LauncherPreferenceError,
  readLauncherPreferences,
  SESSION_HEADER,
  writeLauncherPreferences,
  type LauncherPreferences,
} from '../src/index.ts';

const account = '019a1b2c-3d4e-7f00-8a00-000000000001';
const key = 'b2fa71d8-da44-44bf-970d-a45fdcd01be8';
const settings: LauncherPreferences = {
  overlay: { enabled: true, shortcut: 'ctrl-shift-f10' },
  favoriteExtensions: ['team.loader', 'games.example-2'],
};
const allowedActions = { read: { allowed: true }, update: { allowed: false, reason: 'not_authorized' } };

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

test('a player can review and reset only Launcher settings with an account revision and a repeatable key', async () => {
  const { client, requests } = fixture((request) =>
    Response.json(
      {
        version: request.method === 'PATCH' ? 9 : 8,
        launcher: request.method === 'PATCH' ? {} : settings,
        allowedActions: request.method === 'PATCH' ? { update: { allowed: true } } : allowedActions,
        editor: { customFont: 'Private' },
        notifications: { mention: true },
      },
      { headers: { [SESSION_HEADER]: 'session-for-one-viewer' } },
    ),
  );
  const reviewed = await readLauncherPreferences(client, account);
  expect(reviewed).toEqual({ version: 8, launcher: settings, writable: false });
  const change = { key, expectedVersion: reviewed.version, launcher: null };
  const reset = await writeLauncherPreferences(client, account, change);
  expect(reset).toEqual({ version: 9, launcher: {}, writable: true });
  expect(await writeLauncherPreferences(client, account, change)).toEqual(reset);
  expect(requests.map((request) => request.method)).toEqual(['GET', 'PATCH', 'PATCH']);
  for (const request of requests) {
    expect(request.url).toBe(`https://kernel.test/v1/accounts/${account}/preferences`);
    expect(request.headers.get('authorization')).toBe('Bearer fixture');
    expect(request.redirect).toBe('error');
    if (request.method === 'PATCH') {
      expect(request.headers.get(SESSION_HEADER)).toBe('session-for-one-viewer');
      expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
      expect(await request.json()).toEqual({ expectedVersion: 8, launcher: null });
    }
  }
});

test('stale or rejected uploads preserve the status and do not retry or expose account data', async () => {
  for (const status of [401, 403, 409, 410, 422, 429, 503]) {
    const { client, requests } = fixture(() => Response.json({ detail: 'private', page: { version: 42 } }, { status }));
    const error = await writeLauncherPreferences(client, account, {
      key,
      expectedVersion: 7,
      launcher: settings,
    }).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(LauncherPreferenceError);
    expect(error).toMatchObject({ status });
    expect(String(error)).not.toContain('private');
    expect(requests).toHaveLength(1);
    expect(await requests[0]!.json()).toEqual({ expectedVersion: 7, launcher: settings });
  }
});

test('no transport is attempted for a path, bad revision, code grant or malformed favorite', async () => {
  const { client, requests } = fixture(() => Response.json({}));
  const input = { key, expectedVersion: 1, launcher: settings };
  for (const launcher of [
    { token: 'not-a-preference' },
    { granted: ['games.read'] },
    { overlay: { enabled: 1, shortcut: 'ctrl-shift-f9' } },
    { overlay: { enabled: true, shortcut: 'ctrl-shift-f9', executable: 'file' } },
    { favoriteExtensions: ['a.b', 'a.b'] },
    { favoriteExtensions: ['directory/plugin'] },
    { favoriteExtensions: ['dev.' + 'a'.repeat(49)] },
    { favoriteExtensions: Array.from({ length: 101 }, (_, index) => `owner.item${index}`) },
    { favoriteExtensions: new Array(1) },
  ]) {
    expect(isLauncherPreferences(launcher)).toBe(false);
    await expect(
      writeLauncherPreferences(client, account, { ...input, launcher: launcher as LauncherPreferences }),
    ).rejects.toMatchObject({ status: 400 });
  }
  await expect(readLauncherPreferences(client, '../other')).rejects.toMatchObject({ status: 400 });
  await expect(writeLauncherPreferences(client, account, { ...input, key: '' })).rejects.toMatchObject({ status: 400 });
  await expect(writeLauncherPreferences(client, account, { ...input, expectedVersion: -1 })).rejects.toMatchObject({
    status: 400,
  });
  expect(requests).toHaveLength(0);
});

test('a missing or malformed server projection cannot be confused with cleared settings', async () => {
  for (const payload of [
    { version: 4, allowedActions },
    { version: -1, launcher: {}, allowedActions },
    { version: 4, launcher: null, allowedActions },
    { version: 4, launcher: { favoriteExtensions: ['bad'] }, allowedActions },
    { version: 4, launcher: {}, allowedActions: { update: { allowed: 1 } } },
  ]) {
    const { client } = fixture(() => Response.json(payload));
    await expect(readLauncherPreferences(client, account)).rejects.toMatchObject({ status: 502 });
  }
});
