import { expect, test } from 'bun:test';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  RealmDiscoverySection,
  type RealmDiscoveryEntry,
  type RealmDiscoveryState,
} from '../src/community/realm-discovery';
import { DirectoryPresentation } from '../src/community/realm-discovery/RealmDiscoverySection';
import { m } from '../src/paraglide/messages.js';
import { ZoneDirectoryCard } from '../src/zones/directory/card';

const realm: RealmDiscoveryEntry = {
  realmId: '0192f3a0-6c1e-7b2a-a005-000000000001',
  address: 'local-gardeners',
  name: 'Local Gardeners',
  visibility: 'public',
  joinPolicy: 'open',
  description: 'Share nearby growing advice and seasonal harvests. '.repeat(2),
  avatar: {
    id: '0192f3a0-6c1e-7b2a-a005-000000000003',
    containerId: '0192f3a0-6c1e-7b2a-a005-000000000001',
    digest: 'c'.repeat(64),
    width: 240,
    height: 180,
    variants: [
      { format: 'avif', width: 96, height: 72 },
      { format: 'webp', width: 160, height: 120 },
    ],
    placeholder: { thumbhash: 'opaque-placeholder', color: '#aabbcc' },
    focalPoint: { x: 0.25, y: 0.75 },
    credit: {
      rightsHolder: 'Garden contributor',
      via: { name: 'Original photograph', url: 'https://commons.wikimedia.org/wiki/File:Garden.jpg' },
      license: 'CC BY-SA 4.0',
      obligations: ['cc:Attribution', 'cc:ShareAlike'],
    },
  },
};
const initialsRealm: RealmDiscoveryEntry = {
  realmId: '0192f3a0-6c1e-7b2a-a005-000000000004',
  address: null,
  name: 'Open Gardeners',
  description: '',
  visibility: 'public',
  joinPolicy: 'open',
  avatar: null,
};

function render(state: RealmDiscoveryState, locale = 'en') {
  return renderToStaticMarkup(
    createElement(RealmDiscoverySection, {
      sort: 'popular',
      state,
      locale,
      onNext: () => {},
      onRetry: () => {},
    }),
  );
}

test('Realm discovery rows retain native destinations and omit image credits', () => {
  const markup = render({ kind: 'ready', realms: [realm, initialsRealm], next: 'next-page' }, 'unsupported-locale');
  const rows = [...markup.matchAll(/<li\b[^>]*data-slot="list-row"[^>]*>[\s\S]*?<\/li>/gu)].map((match) => match[0]);

  expect(rows).toHaveLength(2);
  expect(rows.every((row) => row.includes('data-discovery-card="row"'))).toBe(true);
  expect(rows[0]).toContain(`<a `);
  expect(rows[0]).toContain(`href="/en/realms/${encodeURIComponent(realm.realmId)}"`);
  expect(rows[0]).not.toContain(`/realms/by-address/${realm.address}`);
  expect(rows[0]).toContain('<h3 ');
  expect(rows[0]).toContain('data-slot="realm-discovery-title"');
  expect(rows[0]).toContain('data-content-item-slot="preview"');
  expect(rows[0]).toContain('line-clamp-1');
  const titleId = rows[0]?.match(/<h3 id="([^"]+)"/u)?.[1];
  expect(titleId).toBeDefined();
  expect(rows[0]).toContain(`aria-labelledby="${titleId}"`);
  expect(rows.map((row) => (row.match(/<a\b/gu) ?? []).length)).toEqual([1, 1]);

  expect(rows[0]).toContain('width="240"');
  expect(rows[0]).toContain('height="180"');
  expect(rows[0]).toContain('sizes="44px"');
  expect(rows[0]).toContain('type="image/avif"');
  expect(rows[0]).toContain('type="image/webp"');
  expect(rows[0]).toContain('background-color:#aabbcc');
  expect(rows[0]).toContain('object-position:25% 75%');
  expect(rows[0]).toContain(`/media/${realm.avatar!.id}/webp-160`);
  expect(markup).not.toContain('Garden contributor');
  expect(markup).not.toContain('https://commons.wikimedia.org/wiki/File:Garden.jpg');
  expect(markup).not.toContain('CC BY-SA 4.0');

  expect(rows[1]).toContain(`href="/en/realms/${encodeURIComponent(initialsRealm.realmId)}"`);
  expect(rows[1]).toContain('data-slot="realm-discovery-initials"');
  expect(rows[1]).not.toContain('data-content-item-slot="preview"');
  expect(markup).toContain(m.library_window_number({ page: 2 }, { locale: 'en' }));
});

test('the Zone directory uses the shared discovery tile with its localized destination and disclosed section', async () => {
  const id = '0193c900-0000-7000-8000-000000000001';
  const root = createRootRoute();
  const zone = createRoute({ getParentRoute: () => root, path: '/zones/$id' });
  const router = createRouter({
    routeTree: root.addChildren([zone]),
    history: createMemoryHistory(),
    rewrite: { output: ({ url }) => new URL(`/zh-Hant${url.pathname}`, url) },
  });
  await router.load();
  const markup = renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <ZoneDirectoryCard
        locale="zh-Hant"
        zone={{
          id,
          labels: { en: 'Field Notes', 'zh-Hant': '田野筆記' },
          primaryLanguage: 'en',
          introductions: { en: 'Notes on local habitats.' },
          sections: [{ route: 'guide', title: { 'zh-Hant': '導覽' } }],
        }}
      />
    </RouterContextProvider>,
  );

  expect(markup).toContain('data-discovery-card="tile"');
  expect(markup).toContain('role="article"');
  expect(markup).toMatch(/<h2[^>]+lang="zh-Hant"[^>]*>田野筆記<\/h2>/u);
  expect(markup).toContain('lang="en" data-slot="card-description"');
  expect(markup).toContain('Notes on local habitats.');
  expect(markup.match(/<a\b/gu)).toHaveLength(2);
  expect(markup).toContain(`href="/zh-Hant/zones/${id}"`);
  expect(markup).toContain(`href="/zh-Hant/zones/${id}/guide"`);
});

test('sparse and final empty pages, and unavailable state keep their distinct messages and controls', () => {
  const sparse = render({ kind: 'ready', realms: [], next: 'next-page' });
  expect(sparse).toContain(m.realm_discovery_page_empty({}, { locale: 'en' }));
  expect(sparse).toContain(m.library_window_number({ page: 2 }, { locale: 'en' }));
  expect(sparse).not.toContain(m.realm_discovery_empty({}, { locale: 'en' }));

  const empty = render({ kind: 'ready', realms: [], next: null });
  expect(empty).toContain(m.realm_discovery_empty({}, { locale: 'en' }));
  expect(empty).not.toContain(m.library_window_number({ page: 2 }, { locale: 'en' }));

  const unavailable = render({ kind: 'unavailable' });
  expect(unavailable).toContain(m.realm_discovery_unavailable({}, { locale: 'en' }));
  expect(unavailable).toContain(m.realm_discovery_retry({}, { locale: 'en' }));
});

test('the directory names the applied period and keeps public actions separate through recovery', () => {
  for (const sort of ['popular', 'trending'] as const) {
    const section = (state: RealmDiscoveryState, pending = false) =>
      renderToStaticMarkup(
        <DirectoryPresentation value={{ kind: 'catalogue' }}>
          <RealmDiscoverySection
            locale="en"
            sort={sort}
            state={state}
            pending={pending}
            onNext={() => {}}
            renderActions={(entry) => <button type="button">{entry.name} actions</button>}
          />
        </DirectoryPresentation>,
      );
    const options = { locale: 'en' } as const;
    const period = sort === 'popular' ? m.realm_discovery_popular_window : m.realm_discovery_trending_window;
    const loading = section({ kind: 'loading' });
    expect(loading).toContain('data-slot="skeleton"');
    expect(loading).toContain(m.realm_discovery_loading({}, options));
    const pending = section({ kind: 'ready', realms: [realm], next: 'private-frontier' }, true);
    expect(pending).toContain(period({}, options));
    expect(pending).toContain(`href="/en/realms/${realm.realmId}"`);
    expect(pending).toContain(`${realm.name} actions`);
    expect(pending).toContain('aria-busy="true"');
    expect(pending).toContain('disabled=""');
    expect(pending).not.toContain('private-frontier');
    expect(pending).not.toContain('Garden contributor');
    expect(pending).not.toContain('<time');
    expect(pending).not.toContain('data-slot="skeleton"');
    const closed = section({ kind: 'closed' });
    expect(closed).toContain(m.realm_discovery_closed({}, options));
    expect(closed).not.toContain(realm.name);
    expect(closed).not.toContain('Garden contributor');
    expect(closed).not.toContain(m.library_window_number({ page: 2 }, options));
  }
});
