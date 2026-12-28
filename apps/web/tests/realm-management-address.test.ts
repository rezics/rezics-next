import { expect, test } from 'bun:test';
import { managementOrigin, managementSearch, realmReturnPath } from '../src/community/realm-management/address';
import { permittedSections } from '../src/community/realm-management/sections';
import { parseRealmView, realmViews } from '../src/community/realm-community/views';

const realm = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000001', address: 'reading' };
const noAccess = { manage: false, bans: false, reports: false, discussions: false };

test('public destinations do not depend on management and private sections fail closed', () => {
  expect(parseRealmView('settings')).toBeUndefined();
  expect(realmViews).toContain('categories');
  expect(realmViews).toContain('classification');
  expect(managementSearch({})).toEqual({});
  expect(managementSearch({ section: ['bans', 'appearance'] })).toEqual({ section: 'invalid' });
  expect(managementSearch({ section: 'appearance', manage: 'true' })).toEqual({ section: 'appearance' });
  expect(permittedSections({ ...noAccess, manage: true }, true, false)).toEqual([
    'overview',
    'community',
    'schedule',
    'settings',
    'appearance',
    'lifecycle',
  ]);
  expect(permittedSections({ ...noAccess, manage: true }, false, false, true)).toContain('classification');
  expect(permittedSections(noAccess, true, true)).toEqual([]);
  expect(permittedSections({ ...noAccess, reports: true }, true, true)).toEqual(['overview', 'moderation']);
  expect(permittedSections({ ...noAccess, discussions: true }, true, true, true)).toEqual(['overview', 'moderation']);
  expect(permittedSections({ ...noAccess, bans: true }, true, true)).toEqual(['overview', 'bans']);
  expect(permittedSections({ ...noAccess, manage: true }, false, true)).toEqual([
    'overview',
    'community',
    'publishing',
    'settings',
    'appearance',
    'lifecycle',
  ]);
});

test('both Realm addresses retain locale, public list and valid continuation without accepting another destination', () => {
  const named = '/fr/realms/by-address/reading';
  const byId = `/fr/realms/${realm.id}`;
  expect(realmReturnPath(realm, 'fr')).toBe(named);
  expect(realmReturnPath({ id: realm.id }, 'fr')).toBe(byId);
  for (const path of [named, byId]) {
    for (const suffix of [
      '',
      '?view=categories',
      '?view=about',
      '?view=catalogue#realm-catalogue-works',
      `?view=catalogue&filter=${encodeURIComponent(JSON.stringify({ realm: { id: realm.id } }))}&searchCursor=next#search-results`,
      '?view=polls&pollStatus=closed&pollCursor=second',
      '?view=classification&type=skos%3AConcept&directoryCursor=second',
      `?view=classification&type=skos%3AConcept&subject=${realm.id}&directoryCursor=second&threadCursor=page-2`,
      '?node=publications&cursor=more%2Fbooks#realm-published-heading',
      '?view=categories&node=characters&cursor=next#realm-characters-heading',
    ]) {
      const href = `${path}${suffix}`;
      expect(managementOrigin(href, realm, 'fr')).toBe(href);
    }
  }
  for (const input of [
    `${named}?view=catalogue&filter=${encodeURIComponent(JSON.stringify({ realm: { id: '0192f3a0-6c1e-7b2a-9d4e-000000000002' } }))}#search-results`,
    `${named}?view=classification&threadCursor=orphan`,
    `${named}?view=classification&type=skos%3AConcept&subject=${realm.id}&directoryCursor=first&directoryCursor=next`,
    `${named}?view=classification&type=skos%3AConcept&subject=${realm.id}&threadCursor=bad%2Fposition`,
    `${named}?view=classification&type=skos%3AConcept&subject=${'-'.repeat(36)}`,
    '//other.test',
    `https://site.test${named}`,
    '/en/realms/by-address/reading',
    '/fr/realms/by-address/other',
    `${byId}/manage`,
    `${named}?view=classification&view=about`,
    `${byId}?token=secret`,
    `${byId}?section=bans`,
    `${named}?view=classification&from=admin`,
    `${named}?view=unknown`,
    `${byId}#private-draft`,
    `${named}?view=polls&pollStatus=unknown`,
  ])
    expect(managementOrigin(input, realm, 'fr')).toBeUndefined();
});
