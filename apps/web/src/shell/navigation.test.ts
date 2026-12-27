import { expect, test } from 'bun:test';
import { productForPath } from './product-navigation';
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

test('a localized deep link retains the product that owns its content', () => {
  const product = (pathname: string) => productForPath({ locale: 'zh-Hant', pathname });
  expect(product('/zh-Hant/knowledge/notebooks/n/documents/d')).toBe('notes');
  expect(product('/zh-Hant/knowledge/documents/d?from=notes')).toBe('research');
  expect(product('/zh-Hant/studio/conversations/thread')).toBe('dialogue');
  expect(product('/zh-Hant/zones/studio')).toBeUndefined();
});

test('global placement keeps Feeds and Library private without changing contextual navigation', () => {
  const entries = createNavigation([
    ...[
      'shell.home',
      'shell.products',
      'shell.library',
      'shell.browse',
      'content.discussions',
      'library.discover-collections',
      'shell.studio',
      'shell.feeds',
      'shell.orders',
      'shell.inbox',
      'library.import',
      'zone.editor',
    ].map((id, order) => ({
      id,
      order,
      kind: 'navigation' as const,
      group: id === 'library.discover-collections' ? ('primary' as const) : ('personal' as const),
      href: id === 'library.import' ? ('/library/import' as const) : (`/${id}` as const),
      label: id,
      signedIn: id === 'shell.library' || id === 'shell.feeds',
    })),
    { id: 'create.post', order: 0, kind: 'creation', group: 'create', href: '/new', label: 'Create' },
  ]);
  expect(navigationForPlacement(entries, 'global-sidebar', 'signed-in').map(({ id }) => id)).toEqual([
    'shell.home',
    'shell.products',
    'shell.browse',
    'content.discussions',
    'shell.feeds',
    'shell.library',
  ]);
  for (const session of ['unknown', 'signed-out', 'unavailable'] as const)
    expect(navigationForPlacement(entries, 'global-sidebar', session).map(({ id }) => id)).toEqual([
      'shell.home',
      'shell.products',
      'shell.browse',
      'content.discussions',
    ]);
  expect(navigationForPlacement(entries, 'utilities', 'signed-out').map(({ id }) => id)).toEqual([
    'library.discover-collections',
  ]);
  expect(navigationForPlacement(entries, 'account-work', 'signed-in').map(({ id }) => id)).toEqual(['shell.studio']);
  expect(navigationForPlacement(entries, 'library-tools', 'signed-in').map(({ id }) => id)).toEqual(['library.import']);
  expect(navigationForPlacement(entries, 'contextual', 'signed-in')).toBe(entries);
  expect(navigationForPlacement(entries, 'account-tools', 'signed-in').map(({ id }) => id)).toEqual([
    'shell.orders',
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
