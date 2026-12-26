import { expect, test } from 'bun:test';
import { fetchRealmApps } from '../src/community/realm-app-directory-data';

const issuer = 'https://auth.example.test';
const first = '973cac10-9260-4095-ae53-4237c3b92fad';
const second = '04b21a28-5031-4520-8e45-4b9cfbd8fb6b';
const app = {
  app_id: first,
  name: 'Club reader',
  platform: 'web',
  organization: null,
  homepage: 'https://club.example.test/',
  privacy: 'https://club.example.test/private',
  support: 'https://club.example.test/contact',
};
const signal = new AbortController().signal;

test('Realm shortcuts resolve in configured order, without forwarding the reader or restoring a withdrawn listing', async () => {
  const result = await fetchRealmApps({ appIds: [first, second] }, issuer, signal, async (request) => {
    expect(request.url).toBe(issuer + '/connect/apps?app_id=' + first + '&app_id=' + second);
    expect(request.credentials).toBe('omit');
    expect(request.referrerPolicy).toBe('no-referrer');
    expect(request.redirect).toBe('manual');
    for (const header of ['cookie', 'authorization', 'referer']) expect(request.headers.has(header)).toBe(false);
    return Response.json({ apps: [app], next: null });
  });
  expect(result).toEqual({ issuer, apps: [app], next: null });
  const redirect = Response.json(
    { apps: [app], next: null },
    { status: 307, headers: { location: 'https://elsewhere.example.test/apps' } },
  );
  await expect(fetchRealmApps({ appIds: [first] }, issuer, signal, async () => redirect)).rejects.toThrow(
    'App directory unavailable',
  );
  const other = { ...app, app_id: second };
  for (const response of [
    { apps: [other, app], next: null },
    { apps: [app, app], next: null },
    { apps: [{ ...app, app_id: crypto.randomUUID() }], next: null },
    { apps: [app], next: first },
    { apps: [{ ...app, owner: 'private' }], next: null },
    { apps: [{ ...app, privacy: 'https://different.example.test/private' }], next: null },
    {
      apps: [{ ...app, organization: { handle: 'example', organization_id: second, email: 'not public' } }],
      next: null,
    },
  ])
    await expect(
      fetchRealmApps({ appIds: [first, second] }, issuer, signal, async () => Response.json(response)),
    ).rejects.toThrow();
});

test('Realm app selection cannot turn a missing selection into a full directory read or mix selection with paging', async () => {
  let reads = 0;
  const transport = async () => {
    reads++;
    return Response.json({ apps: [], next: null });
  };
  expect((await fetchRealmApps({ appIds: [] }, issuer, signal, transport)).apps).toEqual([]);
  for (const query of [
    { appIds: [first, first] },
    { appIds: [first], after: second },
    { appIds: ['app-' + first] },
    { after: 'unknown' },
  ])
    await expect(fetchRealmApps(query, issuer, signal, transport)).rejects.toThrow();
  expect(reads).toBe(0);
  expect(
    await fetchRealmApps({ after: second }, issuer, signal, async () => Response.json({ apps: [], next: first })),
  ).toEqual({ issuer, apps: [], next: first });
});
