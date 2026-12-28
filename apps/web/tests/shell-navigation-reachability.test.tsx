import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import * as start from '../.storybook/react-start';
import {
  createNavigation,
  navigationForPlacement,
  resolveNavigation,
  type NavigationSession,
} from '../src/shell/navigation';
import { threadsNavigation } from '../src/threads/navigation';
import { siteNavigation as contributions } from '../src/shell/site-navigation';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const viewer = await import('../src/session/query');
const exposure = await import('../src/kernel/exposure');
const { NavigationLinks, NavigationProvider, defaultNavigation } = await import('../src/shell/navigation-view');
const { PhoneCreationLinks } = await import('../src/shell/phone-navigation');
afterAll(() => mock.restore());
const context = { locale: 'en' as const, pathname: '/en/discussions/new' };
const targets = [
  '/discussions',
  '/my/contexts',
  '/imports/review',
  '/my/zones',
  '/catalogue/new',
  '/realms/new',
  '/collections/new',
  '/my/contexts/new',
  '/my/zones/new',
];
const creationPaths = targets.slice(4);
const memberPaths = ['/my/contexts', '/my/zones', '/my/contexts/new', '/my/zones/new'];
const gates = {
  'provider_review.list': '/imports/review',
  'subject.create': '/catalogue/new',
  'realm.create': '/realms/new',
  collections: '/collections/new',
};

test('the site navigation resolves each journey once and matches whole path segments', () => {
  expect(defaultNavigation.filter((entry) => entry.id === 'content.discussions')).toHaveLength(1);
  const resolved = resolveNavigation(createNavigation([...defaultNavigation, ...contributions]), context);
  expect(resolved.filter(({ path }) => targets.includes(path)).map(({ path }) => path)).toEqual(targets);
  expect(resolved.find(({ path }) => path === '/discussions')?.current).toBe(true);
  expect(resolveNavigation(threadsNavigation, { ...context, pathname: '/en/discussions-other' })[0]?.current).toBe(
    false,
  );
});

test('Atlas browsing lives in More while creation has its own localized destination', () => {
  const visit = { locale: 'fr' as const, pathname: '/fr/atlases/new' };
  const discover = navigationForPlacement(defaultNavigation, 'utilities', 'signed-out');
  const tools = navigationForPlacement(defaultNavigation, 'account-tools', 'signed-in');
  expect(resolveNavigation(discover, visit).filter((entry) => entry.href.startsWith('/fr/atlases'))).toMatchObject([
    { href: '/fr/atlases', current: false },
  ]);
  expect(tools.some((entry) => entry.id === 'atlas.gallery')).toBe(false);
  expect(resolveNavigation(defaultNavigation, visit).filter((entry) => entry.current)).toMatchObject([
    { href: '/fr/atlases/new', kind: 'creation', signedIn: true },
  ]);
});

test('desktop and phone share the Create menu and Global discussions render without JavaScript', () => {
  let hydrated = false;
  let admitted: string[] | undefined;
  const hydration = spyOn(React, 'useSyncExternalStore').mockImplementation((_, client, server) =>
    hydrated ? client() : server!(),
  );
  const operation = spyOn(exposure, 'useOperation').mockImplementation((id) =>
    exposure.operationIsAdmitted(id, admitted),
  );
  const access = spyOn(viewer, 'useSession').mockReturnValue({ state: 'signed-in', subject: 'reader', csrfToken: null });
  const navigation = (session: NavigationSession) =>
    renderToString(
      <NavigationProvider contributions={contributions}>
        <NavigationLinks context={context} session={session} placement="global-sidebar" desktop label="Navigation" />
        {session === 'signed-in' && (
          <NavigationLinks context={context} session={session} placement="account-tools" label="Account tools" />
        )}
      </NavigationProvider>,
    );
  const creation = (session: NavigationSession, returnTo = context.pathname) =>
    renderToString(
      <NavigationProvider contributions={contributions}>
        <PhoneCreationLinks pathname={returnTo.split('?')[0]!} session={session} returnTo={returnTo} />
      </NavigationProvider>,
    );
  const paths = (markup: string) =>
    [...markup.matchAll(/href="\/en([^"?]*)"/g)]
      .map((match) => match[1]!)
      .filter((path) => targets.includes(path));
  const assert = (session: NavigationSession, expected: string[]) => {
    const menu = creation(session);
    expect(menu.includes('href="/en/atlases/new"')).toBe(hydrated && session === 'signed-in');
    expect(paths(navigation(session))).toEqual(expected.filter((path) => !creationPaths.includes(path)));
    expect(paths(menu)).toEqual(expected.filter((path) => creationPaths.includes(path)));
    return menu;
  };
  try {
    const guest = assert('signed-out', ['/discussions']);
    expect(guest).toContain('href="/auth/sign-in?return_to=%2Fen%2Fstudio"');
    expect(guest).toContain('href="/auth/sign-in?return_to=%2Fen%2Fstudio%3Fsection%3Dcreate"');
    expect(guest).toContain('href="/auth/sign-in?return_to=%2Fen%2Fstudio%3Fbooks%3Dnew"');
    expect(guest).not.toContain('href="/en/studio');
    // Guests can pick a Zone starter before login. Create only offers explicit sign-in destinations.
    expect(guest).not.toContain('%2Fen%2Fmy%2Fzones%2Fnew');
    expect(access).not.toHaveBeenCalled();
    expect(operation).not.toHaveBeenCalled();
    assert('unknown', ['/discussions']);
    assert('signed-in', ['/discussions', '/my/zones/new']);
    expect(navigation('unknown')).toContain('href="/en/discussions" aria-current="page"');
    hydrated = true;
    admitted = ['provider_review.list', 'subject.create', 'realm.create', 'collections'];
    for (const session of ['unknown', 'signed-out', 'unavailable'] as const) assert(session, ['/discussions']);
    admitted = undefined;
    assert('signed-in', ['/discussions', ...memberPaths]);
    admitted = [];
    assert('signed-in', ['/discussions', ...memberPaths]);
    for (const [id, destination] of Object.entries(gates)) {
      admitted = [id];
      assert(
        'signed-in',
        targets.filter((path) => path === '/discussions' || memberPaths.includes(path) || path === destination),
      );
    }
    admitted = Object.keys(gates);
    assert('signed-in', targets);

    const menu = (returnTo: string) => creation('signed-in', returnTo);
    const discussion = `/en/discussions/new/${PAGE_GLOBAL_CONTEXT}?returnTo=`;
    const listing = '/en/discussions?sort=hot&cursor=next%2Fpage';
    expect(menu(listing)).toContain(discussion + encodeURIComponent(listing));
    expect(menu('/en/realms/example')).toContain(discussion + '%2Fen%2Fdiscussions');
    expect(menu(listing)).not.toContain('/en/studio?section=create');
    expect(menu(listing)).not.toContain('/en/studio?books=new');
    access.mockReturnValue({ state: 'signed-in', subject: 'reader', csrfToken: 'current' });
    expect(menu('/en/studio?books=new')).toContain('href="/en/studio?books=new" aria-current="page"');
    expect(menu('/en/studio?section=create')).toContain('href="/en/studio?section=create" aria-current="page"');
  } finally {
    access.mockRestore();
    hydration.mockRestore();
    operation.mockRestore();
  }
});
