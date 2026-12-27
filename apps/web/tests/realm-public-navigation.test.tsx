import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { realmVisit } from '../src/community/realm-community/views';
import { m } from '../src/paraglide/messages.js';
import type { RealmPageNavigation } from '../src/community/realm-community/view-navigation';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/realms/by-address/readers' });
const restoreDomGlobals = installLayoutGlobals(window, { HTMLButtonElement: window.HTMLButtonElement });

const navigate = mock((_destination: { href: string }) => undefined);
let reader: object | undefined;
mock.module('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
mock.module('../src/community/realm-community/polls-admission', () => ({
  currentPollDirectoryViewer: (_client: unknown, expected?: object) =>
    !expected || expected === reader ? reader : undefined,
}));

const { createRoot } = await import('react-dom/client');
const { RealmPageLink, RealmViewNavigation, RealmReadingLinks } =
  await import('../src/community/realm-community/view-navigation');
const named = '/en/realms/by-address/readers';
const id = '/en/realms/0192f3a0-6c1e-7b2a-9d4e-000000000001';
const host = document.createElement('main');
document.body.append(host);
let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  navigate.mockClear();
  reader = undefined;
});

afterAll(async () => {
  await window.happyDOM.abort();
  restoreDomGlobals();
});

async function render(navigation: RealmPageNavigation) {
  root ??= createRoot(host);
  await act(async () => {
    root!.render(
      <>
        <RealmViewNavigation navigation={navigation} />
        {navigation.view === 'home' ? (
          <RealmReadingLinks navigation={navigation}>Selected works</RealmReadingLinks>
        ) : (
          <RealmPageLink navigation={navigation} to="home">
            Readers
          </RealmPageLink>
        )}
      </>,
    );
  });
}

function targets(nav: HTMLElement) {
  return Array.from(nav.querySelectorAll('a'), (link) => link.getAttribute('href'));
}

for (const path of [named, id]) {
  test(`social navigation keeps Classification and the home address without a reading menu at ${path}`, async () => {
    const visit = { path, classification: true, hasCatalogue: false, polls: false, current: () => true };
    await render({ ...visit, view: 'home' });
    expect(targets(host)).toEqual([`${path}?view=classification`]);
    expect(host.textContent).not.toContain('Selected works');
    await render({ ...visit, view: 'home', classification: false });
    expect(host.querySelector('nav')).toBeNull();
    for (const view of ['classification', 'categories', 'catalogue', 'publications'] as const) {
      await render({ ...visit, view });
      expect(targets(host)).toEqual([`${path}?view=classification`, path]);
      expect(host.querySelector('button')).toBeNull();
    }
  });

  test(`discussion and reading links keep the scoped public address ${path}`, async () => {
    const visit = { path, classification: true, hasCatalogue: true, polls: false, current: () => true };
    await render({ ...visit, view: 'home' });
    const [discussion, reading] = host.querySelectorAll('nav');
    expect(targets(discussion!)).toEqual([`${path}?view=categories`, `${path}?view=classification`]);
    expect(targets(reading!)).toEqual([`${path}?view=catalogue`, `${path}?view=publications`]);
    expect(reading!.textContent).toContain(m.realm_catalogue_browse());
    expect(reading!.textContent).toContain(m.rw_realm_public_selection());
    expect(host.querySelector('button, [role="tab"], a[aria-current], a[href*="manage"]')).toBeNull();
    await render({ ...visit, view: 'home', classification: false });
    expect(targets(host)).toEqual([`${path}?view=categories`, `${path}?view=catalogue`, `${path}?view=publications`]);

    await render({ ...visit, view: 'classification' });
    expect(host.querySelector('a[aria-current="page"]')?.textContent).toBe(m.realm_view_classification());
    expect(host.querySelector('button')?.textContent).toContain(m.rw_realm_public_reading());
    expect(host.lastElementChild?.getAttribute('href')).toBe(path);

    await render({ ...visit, view: 'publications' });
    expect(host.querySelector('a[aria-current="page"]')?.textContent).toBe(m.realm_view_publications());
    expect(host.querySelector('button')?.textContent).toContain(m.board_threads_heading());
    expect(host.querySelector('a[href*="settings"]')).toBeNull();
  });
}

test('return addresses keep the selected public page and clear filters on Home', async () => {
  reader = {};
  for (const [suffix, view] of [
    ['?view=classification&type=skos%3AConcept&subject=translation', 'classification'],
    ['?view=polls&pollStatus=closed', 'polls'],
    ['#search-results', 'catalogue'],
    ['?node=publications&cursor=older', 'publications'],
    ['?node=characters&cursor=older', 'categories'],
  ] as const) {
    await render({
      ...realmVisit(named + suffix),
      classification: true,
      hasCatalogue: true,
      polls: true,
      current: () => true,
    });
    const selected = host.querySelectorAll('nav [aria-current="page"]');
    expect(selected).toHaveLength(1);
    expect(selected[0]!.getAttribute('href')).toBe(`${named}?view=${view}`);
    expect(host.lastElementChild?.getAttribute('href')).toBe(named);
  }
});

test('Polls requires the same live reader and all links recheck their visit before activation', async () => {
  let current = true;
  const visit = {
    path: named,
    view: 'home' as const,
    classification: true,
    hasCatalogue: true,
    polls: true,
    current: () => current,
  };
  const polls = () => host.querySelector<HTMLAnchorElement>('a[href$="?view=polls"]');
  await render(visit);
  expect(polls()).toBeNull();
  reader = {};
  await render({ ...visit, polls: false });
  expect(polls()).toBeNull();
  await render(visit);
  const link = polls()!;
  expect(link.textContent).toBe(m.realm_view_polls());
  link.click();
  expect(navigate).toHaveBeenCalledWith({ href: `${named}?view=polls` });
  navigate.mockClear();
  reader = {};
  link.click();
  current = false;
  const filters = host.querySelector<HTMLAnchorElement>('a[href$="?view=classification"]')!;
  filters.click();
  for (const event of ['auxclick', 'contextmenu']) {
    expect(filters.dispatchEvent(new window.MouseEvent(event, { bubbles: true, cancelable: true }))).toBe(false);
  }
  expect(navigate).not.toHaveBeenCalled();
});
