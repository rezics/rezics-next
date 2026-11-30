import { expect, test } from 'bun:test';
import { createNavigation, navigationForPlacement, resolveNavigation } from './navigation';

const navigation = createNavigation([
  {
    id: 'community.realms',
    kind: 'navigation',
    group: 'primary',
    order: 30,
    href: '/realms',
    match: 'prefix',
    label: 'Your Realms',
  },
]);

test('localized route prefixes select the intended link only at segment boundaries', () => {
  const realm = resolveNavigation(navigation, { locale: 'ja', pathname: '/ja/realms/example' })[0];
  expect(realm).toMatchObject({
    id: 'community.realms',
    group: 'primary',
    order: 30,
    href: '/ja/realms',
    current: true,
  });

  const neighboringPath = resolveNavigation(navigation, { locale: 'ja', pathname: '/ja/realmstone' })[0];
  expect(neighboringPath?.current).toBe(false);
});

test('global placement admits only essentials and signed-in Library without changing contextual navigation', () => {
  const entries = createNavigation([
    ...[
      'shell.home',
      'books.catalogue',
      'catalogue.screen',
      'catalogue.games',
      'shell.search',
      'shell.library',
      'shell.orders',
      'shell.inbox',
      'library.import',
      'zone.editor',
    ].map((id, order) => ({
      id,
      order,
      kind: 'navigation' as const,
      group: 'primary' as const,
      href: `/${id}` as const,
      label: id,
      signedIn: id === 'shell.library',
    })),
    {
      id: 'zones.featured',
      order: 0,
      kind: 'navigation',
      group: 'zones',
      href: '/zones/featured',
      label: 'Featured Zone',
    },
    {
      id: 'realms.directory',
      order: 0,
      kind: 'navigation',
      group: 'realms',
      href: '/realms/directory',
      label: 'Realm directory',
    },
    { id: 'create.post', order: 0, kind: 'creation', group: 'create', href: '/new', label: 'Create' },
  ]);
  expect(navigationForPlacement(entries, 'global-sidebar', 'signed-in').map(({ id }) => id)).toEqual([
    'shell.home',
    'books.catalogue',
    'catalogue.screen',
    'catalogue.games',
    'shell.search',
    'shell.library',
  ]);
  for (const session of ['unknown', 'signed-out', 'unavailable'] as const)
    expect(navigationForPlacement(entries, 'global-sidebar', session).map(({ id }) => id)).toEqual([
      'shell.home',
      'books.catalogue',
      'catalogue.screen',
      'catalogue.games',
      'shell.search',
    ]);
  expect(navigationForPlacement(entries, 'contextual', 'signed-in')).toBe(entries);
  expect(navigationForPlacement(entries, 'zones', 'signed-out').map(({ id }) => id)).toEqual(['zones.featured']);
  expect(navigationForPlacement(entries, 'realms', 'signed-out').map(({ id }) => id)).toEqual(['realms.directory']);
  expect(navigationForPlacement(entries, 'account-tools', 'signed-in').map(({ id }) => id)).toEqual([
    'shell.orders',
    'library.import',
    'zone.editor',
  ]);
});

test('the current catalogue query takes precedence over the plain Search link', () => {
  const entries = createNavigation(
    ['/search', '/search?condition=movies', '/search?condition=games'].map((href, order) => ({
      id: href,
      kind: 'navigation',
      group: 'primary',
      order,
      label: href,
      href: href as `/${string}`,
      match: order === 0 ? 'exact' : 'query',
    })),
  );
  const current = (searchStr: string) =>
    resolveNavigation(entries, { locale: 'ja', pathname: '/ja/search', searchStr })
      .filter((entry) => entry.current)
      .map((entry) => entry.href);
  expect(current('?condition=movies&cursor=next')).toEqual(['/ja/search?condition=movies']);
  expect(current('?condition=games')).toEqual(['/ja/search?condition=games']);
  expect(current('?condition=games&condition=movies')).toEqual(['/ja/search']);
  expect(current('?q=moon')).toEqual(['/ja/search']);
});
