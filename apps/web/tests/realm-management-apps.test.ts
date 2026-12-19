import { createKernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import * as v from 'valibot';
import { changeRealmApps, realmAppsCommand } from '../src/community/realm-management/apps-command';
import recording from '../src/kernel/recorded/realm.json';

const retained = '00000000-0000-4000-8000-000000000001';
const added = '00000000-0000-4000-8000-000000000002';
const head = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const command = {
  realmId: recording.realm.realmId,
  head: recording.realm.headRevisionId,
  subject: recording.realm.creator,
  key: '0192f3a0-6c1e-7b2a-9d4e-000000000004',
  appIds: [added, retained],
};

test('the server admits only ordered public IDs and never accepts a caller-supplied previous list', () => {
  expect(v.is(realmAppsCommand, command)).toBe(true);
  expect(v.is(realmAppsCommand, { ...command, appIds: [] })).toBe(true);
  expect(v.is(realmAppsCommand, { ...command, previous: [added] })).toBe(false);
  for (const appIds of [
    [retained, retained],
    [head],
    ['https://site.test/'],
    Array.from({ length: 5 }, () => crypto.randomUUID()),
  ])
    expect(v.is(realmAppsCommand, { ...command, appIds })).toBe(false);
});

test('only additions need a listing, and an already applied edit still requires its exact native receipt', async () => {
  const requests: Request[] = [];
  let realm = { ...recording.realm, appIds: [retained] };
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: 'Bearer manager' },
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      if (request.method === 'PATCH') {
        realm = { ...realm, appIds: command.appIds, headRevisionId: head };
        if (requests.filter((item) => item.method === 'PATCH').length === 1) throw new Error('lost response');
      }
      return Response.json({ realm });
    },
  });
  const lookups: string[][] = [];
  let listed = false;
  const save = () =>
    changeRealmApps(client, command, async ({ appIds }) => {
      lookups.push(appIds);
      return {
        issuer: 'https://auth.test',
        next: null,
        apps: listed
          ? [
              {
                app_id: added,
                name: 'Reading list',
                platform: 'web',
                organization: null,
                homepage: 'https://books.test/',
                privacy: 'https://books.test/privacy',
                support: 'https://books.test/help',
              },
            ]
          : [],
      };
    });
  expect(await save()).toEqual({ kind: 'invalid' });
  expect(requests.map((request) => request.method)).toEqual(['GET']);
  listed = true;
  expect(await save()).toEqual({ kind: 'unknown' });
  listed = false;
  expect(await save()).toEqual({ kind: 'saved', head });
  expect(lookups).toEqual([[added], [added]]);
  expect(requests.map((request) => request.method)).toEqual(['GET', 'GET', 'PATCH', 'GET', 'PATCH']);
  for (const request of requests) {
    expect(request.headers.get('authorization')).toBe('Bearer manager');
    expect(new URL(request.url).pathname).toBe('/v1/realms/' + command.realmId);
    if (request.method !== 'PATCH') continue;
    expect(request.headers.get('if-match')).toBe(JSON.stringify(command.head));
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(command.key));
    expect(await request.json()).toEqual({ appIds: command.appIds });
  }
  realm = { ...realm, appIds: [retained, added] };
  expect(await save()).toEqual({ kind: 'conflict' });
  expect(requests.length).toBe(6);
});
