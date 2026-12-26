import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import { renderedDocument } from './support/rendered-document';
import { loadShellCommunities, SHELL_COMMUNITY_LIMIT } from '../src/shell/community-navigation';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { TopBar, ShellTopActions } = await import('../src/shell/top-bar');
const { SideNav } = await import('../src/shell/side-nav');
const { PhoneNavigationView, PhoneCreationLinks } = await import('../src/shell/phone-navigation');
const { NavigationLinks, NavigationProvider } = await import('../src/shell/navigation-view');
const exposure = await import('../src/kernel/exposure');
afterAll(() => mock.restore());
const html = (content: React.ReactNode) =>
  renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{content}</QueryClientProvider>);

test('the header offers Create to members and guests and keeps notifications private', () => {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const render = (session: 'signed-in' | 'signed-out') =>
    html(
      <RouterContextProvider router={router}>
        <TopBar
          navigation={<button>Navigation</button>}
          logo={<a href="/en">REZICS</a>}
          search={<input aria-label="Search" />}
          actions={
            <ShellTopActions
              session={session}
              pathname="/inbox"
              returnTo="/en/inbox?q=a"
              account={<button>Account controls</button>}
              unread={{
                signedIn: true,
                state: 'ready',
                count: 123,
                capped: false,
                basis: 'current-visible-unread',
                witness: { kind: 'current-disclosure', at: '2026-11-04T00:00:00.000Z' },
              }}
            />
          }
        />
      </RouterContextProvider>,
    );

  const member = render('signed-in');
  expect(member.match(/<header/g)).toHaveLength(1);
  for (const text of ['REZICS', 'Search', 'Create', 'Notifications', '99+ unread notifications', 'Account controls'])
    expect(member).toContain(text);
  expect(member).toContain('href="/en/inbox" aria-current="page"');
  const visitor = render('signed-out');
  expect(visitor).toContain('/auth/sign-in?return_to=%2Fen%2Finbox%3Fq%3Da');
  expect(visitor).toContain('/auth/sign-in?return_to=%2Fen%2Finbox%3Fq%3Da&amp;screen=signup');
  expect(visitor).toContain('Account controls');
  expect(visitor).toContain('aria-label="Create"');
  expect(visitor).not.toContain('99+ unread notifications');
  expect(
    html(
      <ShellTopActions
        session="signed-in"
        pathname="/"
        returnTo="/en"
        account={null}
        unread={{
          signedIn: true,
          state: 'ready',
          count: 0,
          capped: false,
          basis: 'current-visible-unread',
          witness: { kind: 'current-disclosure', at: '2026-11-04T00:00:00.000Z' },
        }}
      />,
    ),
  ).not.toContain('unread notifications');
});

test('the default shell rail renders outside the Library boundary with one page landmark and phone destinations', async () => {
  mock.module('@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url', () => ({
    default: '/manrope.woff2',
  }));
  const { AppShell } = await import('../src/shell/app-shell');
  const { createRootRoute, createRouter, createMemoryHistory, RouterProvider } = await import('@tanstack/react-router');
  const { InboxAmbientProvider } = await import('../src/inbox/adapters/ambient-view');
  const { SettingsAmbientProvider } = await import('../src/settings/adapters/ambient-view');
  const { createPerformanceAmbient } = await import('../src/session/performance-ambient');
  const ambient = createPerformanceAmbient();
  const session = await import('../src/session/query');
  const member = spyOn(session, 'useSession').mockReturnValue({
    state: 'signed-in',
    subject: 'viewer',
    csrfToken: 'csrf',
  });
  const root = createRootRoute({
    component: () => (
      <SettingsAmbientProvider ambient={ambient.settings}>
        <InboxAmbientProvider ambient={ambient.inbox}>
          <AppShell search={<input aria-label="Existing header search" />}>
            <h1>Page content</h1>
          </AppShell>
        </InboxAmbientProvider>
      </SettingsAmbientProvider>
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) });
  try {
    await router.load();
    const markup = html(<RouterProvider router={router} />);
    expect(markup.match(/<main\b/g)).toHaveLength(1);
    expect(markup.match(/<header\b/g)).toHaveLength(1);
    for (const text of ['Page content', 'Existing header search', 'REZICS', 'Main navigation', 'Phone navigation'])
      expect(markup).toContain(text);
  } finally {
    member.mockRestore();
  }
});

test('the rail keeps All first even with empty or unavailable subscriptions', () => {
  const hydration = spyOn(React, 'useSyncExternalStore').mockImplementation((_, client) => client());
  const operation = spyOn(exposure, 'useOperation').mockReturnValue(true);
  try {
    const rail = html(
      <NavigationProvider>
        <NavigationLinks
          context={{ locale: 'en', pathname: '/library/collections' }}
          session="signed-in"
          desktop
          placement="global-sidebar"
          label="Main navigation"
        />
      </NavigationProvider>,
    );
    for (const label of ['Home', 'Library']) expect(rail).toContain(label);
    expect(rail).toContain('href="/en/feeds"');
    for (const label of [
      'href="/en/books"',
      'Film &amp; TV',
      'Games',
      'Search',
      'Collections',
      'Orders',
      'Drafts',
      'Inbox',
    ])
      expect(rail).not.toContain(label);
    expect(rail).toContain('href="/en/library" aria-current="page"');
    const tools = html(
      <NavigationLinks
        context={{ locale: 'en', pathname: '/settings' }}
        session="signed-in"
        placement="account-tools"
        label="Account tools"
      />,
    );
    for (const destination of ['/orders', '/moderation/workbench']) expect(tools).toContain(`href="/en${destination}"`);
    for (const path of ['/library/collections', '/inbox', '/studio', '/drafts', '/knowledge'])
      expect(tools).not.toContain(`href="/en${path}"`);
    const visitor = html(
      <NavigationProvider>
        <NavigationLinks
          context={{ locale: 'en', pathname: '/' }}
          session="signed-out"
          placement="global-sidebar"
          label="Main navigation"
        />
      </NavigationProvider>,
    );
    expect(visitor).toContain('Home');
    expect(visitor).toContain('href="/en/discover"');
    expect(visitor).toContain('href="/en/discussions"');
    for (const destination of [
      '/books',
      '/search',
      '/feeds',
      '/zones',
      '/realms/directory',
      '/library',
      '/library/collections',
    ])
      expect(visitor).not.toContain(`href="/en${destination}"`);
    for (const session of ['unknown', 'signed-out', 'signed-in', 'unavailable'] as const) {
      const discover = html(
        <NavigationLinks
          context={{ locale: 'en', pathname: '/en/catalogue' }}
          session={session}
          placement="utilities"
          label="More"
        />,
      );
      expect(discover.match(/href="[^"]+"/g)).toEqual([
        'href="/en/atlases"',
        'href="/en/benchmarks"',
        'href="/en/catalogue"',
      ]);
      expect(discover).toContain('href="/en/catalogue" aria-current="page"');
      expect(discover.match(/aria-current/g)).toHaveLength(1);
    }
    for (const destination of ['/discussions', '/catalogue', '/realms/directory', '/zones'])
      expect(tools).not.toContain(`href="/en${destination}"`);
    const communities = html(
      <SideNav
        pathname="/en/realms/reading/claims"
        items={[
          {
            id: 'r',
            kind: 'realm',
            title: 'Reading together',
            path: '/realms/reading',
          },
          { id: 'z', kind: 'zone', title: 'Field Notes', path: '/zones/field-notes' },
          { id: 'd', kind: 'zone', title: 'Realm directory Zone', path: '/zones/realm-directory' },
        ]}
      />,
    );
    const activeRealm = renderedDocument(communities).querySelector(
      'a[href="/en/realms/reading"][aria-current="page"]',
    );
    expect(activeRealm?.textContent).toContain('Reading together');
    expect(communities.match(/data-slot="avatar"/g)).toHaveLength(3);
    const sidebar = renderedDocument(communities);
    const zones = sidebar.querySelector('[data-shell-navigation-group="zones"]')!.outerHTML;
    const realms = sidebar.querySelector('[data-shell-navigation-group="realms"]')!.outerHTML;
    expect(zones).not.toContain('href="/en/zones"');
    expect(zones).toContain('href="/en/zones/field-notes"');
    expect(zones).not.toContain('Reading together');
    expect(zones).toContain('href="/en/zones/realm-directory"');
    expect(realms).not.toContain('href="/en/realms/directory"');
    expect(realms).toContain('Reading together');
    expect(zones.match(/href="[^"]+"/g)?.at(-1)).toBe('href="/en/library/following?kind=zone"');
    expect(realms.match(/href="[^"]+"/g)?.at(-1)).toBe('href="/en/library/following?kind=realm"');
    expect(realms).toContain('href="/en/feeds/realms"');
    expect(zones).not.toContain('href="/en/feeds/zones"');
    const empty = html(<SideNav pathname="/en" items={[]} />);
    expect(empty).toContain('href="/en/feeds/channels"');
    expect(empty).toContain('href="/en/library/following?kind=zone"');
    expect(empty).toContain('href="/en/library/following?kind=realm"');
    expect(empty).not.toContain('role="status"');
    expect(renderedDocument(empty).querySelector('[data-shell-navigation-group="zones"] button')).toBeNull();
    const partial = html(
      <SideNav pathname="/en" unavailable items={[{ id: 'z', kind: 'zone', title: 'Atlas', path: '/zones/z' }]} />,
    );
    expect(partial).toContain('href="/en/zones/z"');
    expect(partial).toContain('role="status"');
    expect(partial).toContain('href="/en/library/following?kind=realm"');
    const onlyZones = html(
      <SideNav
        showFollowing={false}
        pathname="/en"
        items={[{ id: 'z', kind: 'zone', title: 'Atlas', path: '/zones/z' }]}
      />,
    );
    expect(onlyZones).toContain('href="/en/zones/z"');
    expect(onlyZones).not.toContain('All Zones');
    expect(onlyZones).not.toContain('All Realms');
    expect(onlyZones).not.toContain('href="/en/feeds/');
    expect(onlyZones).not.toContain('href="/en/library/following');
    const phone = html(
      <PhoneNavigationView
        pathname="/library"
        library
        session="signed-in"

        account={<button>You</button>}
      />,
    );
    expect(phone).toContain('aria-label="Phone navigation"');
    expect(phone).toContain('href="/en/library" aria-current="page"');
  } finally {
    hydration.mockRestore();
    operation.mockRestore();
  }
});

test('the phone You fallback is a settings link, not serialized markup', () => {
  const phone = html(
    <PhoneNavigationView pathname="/library" library session="signed-in" account={<button>You</button>} />,
  );
  expect(phone).toMatch(/<a[^>]*href="\/en\/settings"[^>]*>You<\/a>/);
  expect(phone).not.toMatch(/contents">[^<]*href="\/en\/settings"/);
});

test('the pending top bar gives script-free desktop and standalone readers a settings link', () => {
  const pending = html(<ShellTopActions session="unknown" pathname="/" returnTo="/en" account={null} />);
  const fallback = pending.match(/<noscript>(<a[^>]*href="\/en\/settings"[^>]*>Account<\/a>)<\/noscript>/)?.[1];

  expect(fallback).toContain('hidden md:inline-flex');
  expect(fallback).toContain('[@media(display-mode:standalone)]:inline-flex');
  expect(pending).toMatch(/data-session-pending[^>]*\[@media\(scripting:none\)\]:hidden/);
  const visitor = html(<ShellTopActions session="signed-out" pathname="/" returnTo="/en" account={null} />);
  expect(visitor).not.toContain('href="/en/settings"');
});

test('Create gives the same session feedback on phone and desktop and preserves the admitted localized return', () => {
  const destination = '/en/books?q=The%20Prince&cursor=next%2Fpage';
  const signIn = `/auth/sign-in?return_to=${encodeURIComponent(destination)}`;
  for (const session of ['unknown', 'signed-out', 'unavailable', 'signed-in'] as const) {
    const panel = html(<PhoneCreationLinks pathname="/en/books" session={session} returnTo={destination} />);
    if (session === 'signed-in') expect(panel).not.toContain('/auth/sign-in');
    if (session === 'unknown') {
      expect(panel).toContain('role="status" aria-busy="true"');
      expect(panel).not.toContain('/auth/sign-in');
    } else if (session === 'unavailable') expect(panel).toContain(`href="${signIn}"`);
    if (session === 'unavailable') expect(panel).toContain('Account status unavailable');
    const phone = html(
      <PhoneNavigationView pathname="/en/books" session={session} returnTo={destination} library account={null} />,
    );
    if (session !== 'signed-in') {
      expect(phone).toContain('href="/en/discover"');
      expect(phone).toContain('href="/en/discussions"');
      expect(phone).not.toContain('href="/en/library"');
    }
  }
  const home = html(<PhoneNavigationView pathname="/en" session="signed-out" library={false} account={null} />);
  expect(home).toContain('href="/en" aria-current="page"');
});

test('separate native FULL pages supply only Zone and Realm navigation without point reads', async () => {
  const paths: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      const targetType = url.searchParams.get('targetType');
      paths.push(`${url.pathname}?${targetType}`);
      expect(url.pathname).toBe('/v1/follows');
      expect(targetType === 'realm' || targetType === 'zone').toBe(true);
      expect(url.searchParams.get('view')).toBe('FULL');
      expect(url.searchParams.get('limit')).toBe(String(SHELL_COMMUNITY_LIMIT));
      expect(request.headers.get('authorization')).toBe('Bearer viewer');
      expect(request.cache).toBe('no-store');
      const row = (targetId: string, label: unknown, destination: unknown, state = 'following', type = targetType) => ({
        targetId,
        targetType: type,
        state,
        reason: 'explicit',
        target: label === null ? null : { id: targetId, type, label },
        destination,
      });
      if (targetType === 'zone') {
        return Response.json({
          follows: [
            row('native-zone', 'Independent Zone', { kind: 'zone', zoneId: 'native-zone' }),
            row('wrong-zone', 'Wrong Zone destination', { kind: 'zone', zoneId: 'another-zone' }),
            row('invalid-zone', 'Space disguised as Zone', { kind: 'space', spaceId: 'space', address: 'space' }),
          ],
        });
      }
      return Response.json({
        follows: [
          row('native-realm', { value: '読書会', language: 'ja' }, { kind: 'realm', realmId: 'native-realm' }),
          row('wrong-realm', 'Wrong destination', { kind: 'realm', realmId: 'another-realm' }),
          {
            ...row('missing-realm', 'Mismatched target', { kind: 'realm', realmId: 'missing-realm' }),
            target: { id: 'another-realm', type: 'realm', label: 'Mismatched target' },
          },
          row('ordinary', 'Quiet space', { kind: 'space', spaceId: 'ordinary', address: 'quiet room' }),
          row('misplaced-zone', 'Misplaced Zone', { kind: 'zone', zoneId: 'misplaced-zone' }, 'following', 'zone'),
          row('hidden', null, { kind: 'unavailable' }),
          row('withheld', 'Withheld destination', { kind: 'unavailable' }),
          row('missing-destination', 'No address', undefined),
          row('removed', 'Removed', { kind: 'realm', realmId: 'removed' }, 'unfollowed'),
        ],
        next: 'next-realms',
      });
    },
  });
  const result = await loadShellCommunities(client, 'Bearer viewer');
  expect(paths.toSorted()).toEqual(['/v1/follows?realm', '/v1/follows?zone']);
  expect(result).toEqual({
    items: [
      { id: 'native-realm', kind: 'realm', title: '読書会', titleLanguage: 'ja', path: '/realms/native-realm' },
      { id: 'native-zone', kind: 'zone', title: 'Independent Zone', path: '/zones/native-zone' },
    ],
    more: true,
  });
});

test('a failed native Follow page keeps the other group available and identifies the unavailable type', async () => {
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const url = new URL(new Request(input, init).url);
      return url.searchParams.get('targetType') === 'zone'
        ? Response.json({ code: 'unavailable' }, { status: 503 })
        : Response.json({ follows: [], next: null });
    },
  });
  expect(await loadShellCommunities(client, 'Bearer viewer')).toEqual({
    items: [],
    more: false,
    unavailable: ['zone'],
  });
});

test('failure of both native Follow pages reports unavailable', async () => {
  const client = createKernelClient('https://kernel.test', {
    fetch: async () => Response.json({ code: 'unavailable' }, { status: 503 }),
  });
  await expect(loadShellCommunities(client, 'Bearer viewer')).rejects.toThrow('Community navigation unavailable');
});

test('mixed sections keep named links but drop withdrawn follow references and unsafe destinations', async () => {
  const { defaultSidebar, linkKey, sectionItems } = await import('../src/shell/sidebar-model');
  const link = linkKey('Studio notes', '/studio')!;
  const section = {
    id: 'custom:writing',
    title: 'Writing',
    collapsed: false,
    visible: true,
    limit: 6,
    items: ['zone:z', link, 'link:External://outside.test', 'link:Query:/search?private=1'],
  };
  const zone = { id: 'z', kind: 'zone' as const, path: '/zones/z' as const, title: 'Reading' };
  expect(sectionItems(section, defaultSidebar, [zone], []).map((row) => row.path)).toEqual(['/zones/z', '/studio']);
  expect(sectionItems(section, defaultSidebar, [], []).map((row) => row.path)).toEqual(['/studio']);
});
