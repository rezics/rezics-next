import { expect, test } from 'bun:test';
import { accessDestination, accessSource } from '../src/accounts/resource-access/return';
import { snapshot, resourceId, readerId } from '../src/stories/account/account-access/fixtures';

const collection = snapshot.resource;
const realm = { ...collection, type: 'community.realm' };
const community = `/en/realms/${resourceId}/manage?section=community`;
const reading = `/en/collections/${resourceId}?cursor=opaque%2Bnext&layout=grid&f.tag=one&f.tag=two`;

test('review returns to the exact reading window or Community section, keeping the nested public return', () => {
  const workspace = `${community}&from=${encodeURIComponent('/en/realms/by-address/readers?view=about')}`;
  const staff = '/en/platform/staff?view=permissions';
  expect(accessDestination(realm, staff, 'en')).toEqual({ kind: 'staff', href: staff });
  expect(accessDestination(undefined, staff, 'en').kind).toBe('accounts');
  expect(accessDestination(realm, workspace, 'en')).toEqual({ kind: 'management', href: workspace });
  expect(accessDestination(collection, reading, 'en')).toEqual({ kind: 'collection', href: reading });
  expect(accessDestination(realm, undefined, 'en')).toEqual({ kind: 'realm', href: `/en/realms/${resourceId}` });
  expect(accessDestination(undefined, workspace, 'en')).toEqual({ kind: 'accounts', href: '/en/accounts' });
  expect(accessDestination({ ...realm, type: 'other' }, workspace, 'en').href).toBe('/en/accounts');
});

test('a handoff cannot change the resource, section, origin or language or turn denial into a management link', () => {
  for (const candidate of [
    '/fr/platform/staff?view=permissions',
    '/en/platform/staff?view=permissions&from=foreign',
    community.replace(resourceId, readerId),
    community.replace('community', 'bans'),
    community.replace('/en/', '/fr/'),
    `${community}&section=community`,
    `${community}#section`,
    `${community}&from=https://example.org`,
    `${community}&from=${'x'.repeat(32768)}`,
    'https://[',
    '//example.org',
    '/\\example.org',
    reading,
    null,
    [community],
  ]) {
    expect(accessSource(candidate, realm, 'en')).toBeUndefined();
    expect(accessDestination(realm, candidate, 'en').kind).toBe('realm');
  }
  for (const candidate of [
    community,
    reading.replace(resourceId, readerId),
    `${reading}&secret=oops`,
    'https://site.test' + reading,
  ]) {
    expect(accessDestination(collection, candidate, 'en').href).toBe(`/en/collections/${resourceId}`);
  }
});
