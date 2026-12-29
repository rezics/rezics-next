import { expect, test } from 'bun:test';
import { directoryZoneFixtureIdentity, directoryZoneFixtureIds } from '../src/kernel/fake/directory-zone-identity';
import { type ReceivedZonePage } from '../src/zones/receive';
import { admittedSiteHome, siteZoneBindings, siteZoneKey } from '../src/zones/site-entry';
import {
  directoryZoneSearch,
  realmBrowseSearch,
  zoneBrowseSearch,
  zoneDirectorySearch,
} from '../src/zones/directory/role';

const env = {
  ZONES_DIRECTORY_ZONE_ID: directoryZoneFixtureIds.zones,
  REALMS_DIRECTORY_ZONE_ID: directoryZoneFixtureIds.realms,
};
const home = { route: '' };

function ready(role: 'zones' | 'realms'): ReceivedZonePage {
  return {
    zone: directoryZoneFixtureIdentity(role),
    profile: 'test',
    template: { scope: 'route', key: '' },
    document: { root: { props: {} }, content: [] },
    reads: {},
  };
}

test('a real directory mounts only from its configured exact public home read', () => {
  for (const role of ['zones', 'realms'] as const) {
    const page = ready(role);
    const input = { id: page.zone.id, target: home };
    expect(admittedSiteHome(env, input, page)).toBe(role);
    expect(admittedSiteHome({}, input, page)).toBeUndefined();
    expect(admittedSiteHome(env, { ...input, target: { route: 'directory' } }, page)).toBeUndefined();
    expect(admittedSiteHome(env, { ...input, target: { subject: input.id } }, page)).toBeUndefined();
    expect(admittedSiteHome(env, input, { ...page, template: { scope: 'route', key: 'directory' } })).toBeUndefined();
    expect(admittedSiteHome(env, input, { ...page, zone: { ...page.zone, navigation: [] } })).toBeUndefined();
    for (const visibility of ['private', 'unlisted'] as const)
      expect(admittedSiteHome(env, input, { ...page, zone: { ...page.zone, visibility } })).toBeUndefined();
  }
  const page = ready('zones');
  const input = { id: page.zone.id, target: home };
  expect(admittedSiteHome(env, input, ready('realms'))).toBeUndefined();
  expect(admittedSiteHome({ CATALOGUE_ZONE_ID: page.zone.id }, input, page)).toBe('catalogue');
  expect(admittedSiteHome({ ...env, CATALOGUE_ZONE_ID: page.zone.id }, input, page)).toBeUndefined();
  expect(admittedSiteHome({ BOOKS_ZONE_ID: page.zone.id }, input, page)).toBe('authored');
  expect(admittedSiteHome({ ...env, BOOKS_ZONE_ID: page.zone.id }, input, page)).toBeUndefined();
  const upper = page.zone.id.toUpperCase();
  expect(admittedSiteHome({ ...env, ZONES_DIRECTORY_ZONE_ID: upper }, input, page)).toBe('zones');
  expect(admittedSiteHome({ ...env, REALMS_DIRECTORY_ZONE_ID: upper }, input, page)).toBeUndefined();
  expect(admittedSiteHome({ ZONES_DIRECTORY_ZONE_ID: page.zone.id + '\n' }, input, page)).toBeUndefined();
});

test('only absent settings select a built-in and ambiguous IDs remain unavailable in every placement', () => {
  const id = directoryZoneFixtureIds.zones;
  expect(() => siteZoneKey('missing')).toThrow();
  const unbound = siteZoneBindings({});
  for (const [key, binding] of [
    ['zones', 'ZONES_DIRECTORY_ZONE_ID'],
    ['realms', 'REALMS_DIRECTORY_ZONE_ID'],
    ['books', 'BOOKS_ZONE_ID'],
    ['assets', 'ASSETS_ZONE_ID'],
    ['catalogue', 'CATALOGUE_ZONE_ID'],
  ] as const) {
    expect(unbound.targets.get(key)).toEqual({ kind: 'builtin' });
    for (const invalid of ['', id + ' ', null, 1])
      expect(siteZoneBindings({ [binding]: invalid }).targets.get(key)).toEqual({ kind: 'unavailable' });
  }
  const ambiguous = siteZoneBindings({
    ZONES_DIRECTORY_ZONE_ID: id,
    BOOKS_ZONE_ID: id.toUpperCase(),
    ASSETS_ZONE_ID: id,
    CATALOGUE_ZONE_ID: id,
    GUEST_SIDEBAR_ZONE_IDS: id,
  });
  for (const key of ['zones', 'books', 'assets', 'catalogue'] as const)
    expect(ambiguous.targets.get(key)).toEqual({ kind: 'unavailable' });
  expect(ambiguous.guest).not.toContain(id);
  expect(ambiguous.home(id)).toBeUndefined();
});

test('independently selected sites use their authored Homes and cannot borrow native directory roles', () => {
  const first = ready('zones');
  const second = ready('realms');
  const entries = { BOOKS_ZONE_ID: first.zone.id, GUEST_SIDEBAR_ZONE_IDS: second.zone.id };
  for (const page of [first, second]) {
    const input = { id: page.zone.id, target: home };
    expect(admittedSiteHome(entries, input, page)).toBe('authored');
    expect(admittedSiteHome(entries, input, { ...page, alias: 'elsewhere' })).toBeUndefined();
    expect(admittedSiteHome(entries, input, { ...page, subject: first.zone.id })).toBeUndefined();
    expect(
      admittedSiteHome(entries, input, { ...page, zone: { ...page.zone, visibility: 'unlisted' } }),
    ).toBeUndefined();
  }
});

test('Zone composition continuation is separate from bounded directory continuation and criteria', () => {
  expect(
    directoryZoneSearch({
      cursor: 'zone-revision',
      directoryCursor: 'native-next',
      sort: 'popular',
      primaryLanguage: 'zh-Hant',
    }),
  ).toEqual({ cursor: 'zone-revision', directoryCursor: 'native-next', sort: 'popular', primaryLanguage: 'zh-Hant' });
  expect(directoryZoneSearch({ directoryCursor: 'x'.repeat(4096) })).toEqual({ directoryCursor: 'x'.repeat(4096) });
  for (const invalid of ['x'.repeat(4097), '/outside', ['two', 'cursors']])
    expect(directoryZoneSearch({ directoryCursor: invalid, sort: 'not-a-sort' })).toEqual({});
  expect(zoneDirectorySearch({ cursor: 'native-next', primaryLanguage: 'en' })).toEqual({
    cursor: 'native-next',
    primaryLanguage: 'en',
  });
  expect(zoneDirectorySearch({ primaryLanguage: 'ZH-hant' })).toEqual({});
});

test('discovery and the full catalogue have distinct links without changing native window criteria', () => {
  for (const parse of [zoneBrowseSearch, realmBrowseSearch, directoryZoneSearch]) {
    expect(parse({})).toEqual({});
    expect(parse({ view: 'all' })).toEqual({ view: 'all' });
    expect(parse({ view: 'other' })).toEqual({});
  }
  expect(zoneBrowseSearch({ view: 'all', cursor: 'next', primaryLanguage: 'ja' })).toEqual({
    cursor: 'next',
    primaryLanguage: 'ja',
  });
  expect(realmBrowseSearch({ view: 'all', sort: 'trending' })).toEqual({ sort: 'trending' });
  expect(zoneDirectorySearch({ view: 'all' })).toEqual({});
});
