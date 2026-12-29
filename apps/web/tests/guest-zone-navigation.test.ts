import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { QueryClient } from '@tanstack/react-query';
import { siteZoneBindings } from '../src/zones/site-entry';
import { loadShellGuestZones, siteZoneShortcuts } from '../src/shell/guest-zone-navigation';
import { refreshFollowing, shellFollowingQueryKey } from '../src/library/mine-following-refresh';
import { anonymousZoneFetch } from '../src/zones/public-zone-read';

const id = (value: number) => `0193ca00-0000-7000-8000-${String(value).padStart(12, '0')}`;
const catalogue = id(10);
const zones = id(11);
const realms = id(12);
const unlisted = id(13);
const wrongIdentity = id(14);
const failed = id(15);
const unlabelled = id(16);
const noHome = id(17);
const noLanguage = id(18);
const avatar = { id: id(32), format: 'webp' as const, width: 32, height: 32 };

test('a confirmed follow change refreshes shell and Work rating sources for the acting viewer', () => {
  const client = new QueryClient();
  const shell = [
    ['en', 'current'],
    ['ja', 'current'],
  ].map(([locale, lifetime]) => [...shellFollowingQueryKey('acting'), locale, lifetime]);
  const workRatings = (viewer: string | null, work: string, locale: string) =>
    ['work-rating-sources', viewer, work, 'current', locale, 'screen', null] as const;
  const acting = [...shell, workRatings('acting', id(1), 'en'), workRatings('acting', id(2), 'ja')];
  const unchanged = [
    [...shellFollowingQueryKey('other'), 'en', 'other'],
    ['shell-guest-zones', 'en'],
    workRatings('other', id(1), 'en'),
    workRatings(null, id(1), 'en'),
  ];
  for (const key of [...acting, ...unchanged]) client.setQueryData(key, []);
  refreshFollowing(client, 'acting', true);
  for (const key of acting) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  for (const key of unchanged) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
});

test('guest selection preserves ordered distinct native Zone IDs and caps fan-out at twelve', () => {
  const many = Array.from({ length: 15 }, (_, index) => id(index + 1));
  const input = ` ,${catalogue.toUpperCase()}, invalid, ${catalogue}, ${many.join(',')}`;
  const { guest } = siteZoneBindings({ GUEST_SIDEBAR_ZONE_IDS: input });
  expect(guest).toHaveLength(12);
  expect(guest.slice(3)).toEqual([catalogue, ...many.slice(0, 8)]);
  expect(siteZoneBindings({ GUEST_SIDEBAR_ZONE_IDS: 'x'.repeat(4097) }).guest).toHaveLength(3);
});

test('guest rows use current anonymous Zone identity, locale and avatar in configured order', async () => {
  const requested: string[] = [];
  const records = {
    [catalogue]: { labels: { en: 'Formerly Games', ja: 'ゲーム資料室' }, primaryLanguage: 'en', avatar },
    [zones]: {
      labels: { en: 'Zone atlas', fr: '📚'.repeat(80) },
      primaryLanguage: 'en',
      // The media route cannot serve this width. Header artwork cannot replace a missing sidebar avatar.
      avatar: { id: id(33), format: 'webp', width: 321, height: 321 },
      headerArtwork: { id: id(34), format: 'avif', width: 640, height: 256 },
    },
    [realms]: { labels: { ja: '交流の案内' }, primaryLanguage: null },
    [unlisted]: { labels: { en: 'Withheld from the public sidebar' }, primaryLanguage: 'en', visibility: 'unlisted' },
    [wrongIdentity]: { id: id(98), labels: { en: 'Another Zone' }, primaryLanguage: 'en' },
    [unlabelled]: { labels: {}, primaryLanguage: null },
    [noHome]: { labels: { en: 'Withheld Home' }, primaryLanguage: 'en', navigation: [] },
    [noLanguage]: { labels: { ja: '未指定の言語' } },
  };
  const client = createKernelClient('https://kernel.test', {
    fetch: anonymousZoneFetch((async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      const selected = url.pathname.split('/').at(-1)!;
      requested.push(selected);
      expect(request.method).toBe('GET');
      expect(url.pathname).toBe(`/v1/zones/${selected}`);
      expect(request.headers.get('authorization')).toBeNull();
      expect(init?.credentials).toBe('omit');
      expect(request.cache).toBe('no-store');
      expect(request.redirect).toBe('manual');
      if (selected === failed) return Response.json({ code: 'unavailable' }, { status: 503 });
      if (selected === catalogue) await Bun.sleep(20);
      return Response.json({
        zone: {
          id: selected,
          revision: '1',
          visibility: 'public',
          appearance: {},
          navigation: [{ route: '' }],
          ...records[selected],
        },
      });
    }) as typeof fetch),
  });
  const ordered = [catalogue, failed, zones, wrongIdentity, realms, unlisted, unlabelled, noHome, noLanguage];
  expect(await loadShellGuestZones(client, ordered, 'ja')).toEqual([
    {
      id: catalogue,
      kind: 'zone',
      title: 'ゲーム資料室',
      titleLanguage: 'ja',
      avatar: `/media/${avatar.id}/webp-32`,
      path: `/zones/${catalogue}`,
    },
    { id: zones, kind: 'zone', title: 'Zone atlas', titleLanguage: 'en', path: `/zones/${zones}` },
    { id: realms, kind: 'zone', title: '交流の案内', titleLanguage: 'ja', path: `/zones/${realms}` },
  ]);
  expect(requested.toSorted()).toEqual(ordered.toSorted());
  expect((await siteZoneShortcuts(client, {}, 'en')).map((row) => row.path)).toEqual([
    '/zones',
    '/realms/directory',
    '/books',
  ]);
  const selected = await siteZoneShortcuts(
    client,
    {
      ZONES_DIRECTORY_ZONE_ID: zones,
      REALMS_DIRECTORY_ZONE_ID: realms,
      BOOKS_ZONE_ID: unlisted,
      GUEST_SIDEBAR_ZONE_IDS: [realms, catalogue, zones].join(','),
    },
    'ja',
  );
  expect(selected.map((row) => row.id)).toEqual([zones, realms, catalogue]);
  requested.length = 0;
  const authored = await siteZoneShortcuts(
    client,
    { BOOKS_ZONE_ID: catalogue, ASSETS_ZONE_ID: realms, GUEST_SIDEBAR_ZONE_IDS: [catalogue, realms, noHome].join(',') },
    'ja',
  );
  expect(authored.map((row) => row.path)).toEqual([
    '/zones',
    '/realms/directory',
    `/zones/${catalogue}`,
    `/zones/${realms}`,
  ]);
  expect(requested.toSorted()).toEqual([catalogue, realms, noHome].toSorted());
});
