import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderedDocument } from './support/rendered-document';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  LibraryNavigation,
  LibraryNavigationNotice,
  libraryNavigationEntries,
  libraryNavigationMenuEntries,
  type LibraryDestination,
} from '../src/library/workspace/library-nav';
import type { BuiltinCollectionRecord } from '../src/library/workspace/builtin-collections';
import type { LibraryPin, LibraryPinsRead } from '../src/library/workspace/pins-read';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, overwriteGetLocale } from '../src/paraglide/runtime.js';
import collectionRecording from '../src/kernel/recorded/library-collection.json';
import { libraryNavigation } from '../src/library/navigation';

test('My ratings has one signed-in Library navigation contribution in every locale', () => {
  const entries = libraryNavigation.filter((entry) => entry.id === 'library.own-ratings');
  expect(entries).toHaveLength(1);
  const entry = entries[0]!;
  expect(entry).toMatchObject({
    href: '/library/ratings',
    group: 'personal',
    match: 'exact',
    signedIn: true,
    operation: 'rating.own_votes_page',
  });
  if (typeof entry.label !== 'function') throw new Error('My ratings label must follow the current locale');
  for (const locale of locales) expect(entry.label({ locale, pathname: '/library/ratings' })).toBeTruthy();
});

function expectSelectorName(navigation: string, visibleTitle: string) {
  const document = renderedDocument(navigation);
  const buttons = document.querySelectorAll('button');
  expect(buttons).toHaveLength(1);
  const selector = buttons[0]!;
  const labelIds = selector.getAttribute('aria-labelledby')!.split(/\s+/);
  expect(new Set(labelIds).size).toBe(2);
  const [title, purpose] = labelIds.map((id) => document.getElementById(id)!);
  expect(title!.textContent).toBe(visibleTitle);
  expect(title!.closest('[hidden], [aria-hidden="true"], .sr-only')).toBeNull();
  expect(purpose!.textContent).toBe(m.library_nav_selector());
}

test('the rail keeps the supplied order and unavailable identities across the eight-pin disclosure', () => {
  for (const unavailableIndex of [0, 3, 8]) {
    const pins: LibraryPinsRead = {
      state: 'loaded',
      revision: 17,
      next: 'signed-next-page',
      pins: Array.from({ length: 9 }, (_, index): LibraryPin => ({
        collectionId: `collection-${index}`,
        target:
          index === unavailableIndex
            ? null
            : index === 7
              ? { id: `collection-${index}`, title: null, membershipKind: 'dynamic', builtinKind: 'unknown' }
              : { id: `collection-${index}`, title: `Collection ${index}`, membershipKind: 'curated' },
      })),
    };
    const before = structuredClone(pins);
    const { primary, pinned: pinEntries } = libraryNavigationEntries('collections', pins, [], 'en');
    expect(pinEntries.map((entry) => entry.id)).toEqual(pins.pins.map((pin) => pin.collectionId));
    expect(pinEntries[unavailableIndex]).toMatchObject({
      label: m.library_pin_unavailable(),
      pin: { available: false },
    });
    expect(pinEntries[unavailableIndex]!.href).toBeUndefined();
    expect(pinEntries[7]).toMatchObject({
      label: m.library_other(),
      href: '/en/collections/collection-7',
      pin: { available: true },
    });
    expect(primary.filter((entry) => entry.id === 'collections')).toEqual([
      {
        id: 'collections',
        label: m.library_nav_all_collections(),
        href: '/en/library/collections',
        current: true,
      },
    ]);
    expect(pins).toEqual(before);

    const html = renderToStaticMarkup(
      createElement(LibraryNavigation, { current: 'collections', pins, collections: [], locale: 'en' }),
    );
    const rail = renderedDocument(html);
    const rows = [...rail.querySelectorAll<HTMLElement>('[data-library-pin]')];
    expect(rows.map((row) => row.dataset.libraryPin)).toEqual(pins.pins.map((pin) => pin.collectionId));
    expect(rows.filter((row) => !row.closest('details'))).toHaveLength(8);
    expect(rows[8]!.closest('details')?.querySelector('summary')?.textContent).toContain(
      m.library_workspace_more_pins(),
    );
    expect(rows[unavailableIndex]!.querySelector('a, button, [tabindex]')).toBeNull();
    expect(rail.querySelectorAll('a[href="/en/library/collections"]')).toHaveLength(1);
  }
});

test('a deep active location stays on that one personal link and never crosses to another destination', () => {
  for (const [current, currentHref] of [
    ['tracked', '/en/library?state=planned&layout=list&cursor=private'],
    ['continue', '/en/library/continue?cursor=private#book'],
    ['resources', '/en/library/resources?scope=personal&resourceId=019aba00-0000-7000-8000-000000000001&revision=4'],
    ['collections', '/en/library/collections?layout=previews&cursor=private'],
  ] as const) {
    const html = renderToStaticMarkup(
      createElement(LibraryNavigation, {
        current,
        currentHref,
        pins: { state: 'closed' },
        collections: [],
        locale: 'en',
      }),
    );
    const privateField = current === 'resources' ? /resourceId=/g : /cursor=private/g;
    expect(html.match(privateField)).toHaveLength(1);
    expect(html).toContain(`href="${currentHref.replaceAll('&', '&amp;')}"`);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  }
});

test('only an explicit pin promotes a state Collection, and an unavailable pin cannot regain a link from the directory', () => {
  const reading = { id: 'reading', membershipKind: 'dynamic', builtinKind: 'state', builtinLabels: { en: 'Reading' } };
  const liked = { id: 'liked', membershipKind: 'dynamic', builtinKind: 'liked' };
  const collections = [reading, liked, reading];
  const initial = libraryNavigationEntries('tracked', { state: 'closed' }, collections, 'en');
  expect(initial.primary.map((entry) => entry.id)).toEqual([
    'tracked',
    'books',
    'visual-novels',
    'continue',
    'resources',
    'collections',
    'liked',
  ]);
  expect(initial.overflow.map((entry) => entry.id)).toEqual(['reading']);
  const pins: LibraryPinsRead = {
    state: 'loaded',
    revision: 2,
    next: null,
    pins: [
      { collectionId: reading.id, target: { ...reading, membershipKind: 'dynamic' } },
      { collectionId: liked.id, target: null },
    ],
  };
  const model = libraryNavigationEntries({ collectionId: reading.id }, pins, collections, 'en');
  expect(model.pinned.map((entry) => entry.id)).toEqual(['reading', 'liked']);
  expect(model.pinned[0]).toMatchObject({ current: true, href: '/en/collections/reading' });
  expect(model.pinned[1]?.href).toBeUndefined();
  expect(model.primary.map((entry) => entry.id)).toEqual([
    'tracked',
    'books',
    'visual-novels',
    'continue',
    'resources',
    'collections',
  ]);
  expect(model.overflow).toEqual([]);
});

test('the public Collection selector exposes the selected title and purpose in every locale', () => {
  const previousLocale = getLocale;
  try {
    for (const locale of locales) {
      overwriteGetLocale(() => locale);
      const collection = collectionRecording.collection;
      const cases: { current: LibraryDestination; collections: BuiltinCollectionRecord[]; title: string }[] = [
        { current: { collectionId: collection.id }, collections: [collection], title: collection.title },
        {
          current: { collectionId: 'liked' },
          collections: [{ id: 'liked', title: null, membershipKind: 'dynamic', builtinKind: 'liked' }],
          title: m.library_dynamic_liked(),
        },
        { current: { collectionId: 'missing' }, collections: [], title: m.library_more() },
      ];
      for (const { current, collections, title } of cases) {
        const html = renderToStaticMarkup(
          createElement(LibraryNavigation, { current, collections, locale, pins: { state: 'closed' } }),
        );
        expectSelectorName(html, title);
      }
    }
  } finally {
    overwriteGetLocale(previousLocale);
  }
});

test('the public reader menu keeps canonical Collection links and unavailable pins separate from private activity', () => {
  const previousLocale = getLocale;
  const pins: LibraryPinsRead = {
    state: 'loaded',
    revision: 17,
    next: 'signed-next-page',
    pins: [
      { collectionId: 'unavailable', target: null },
      ...Array.from({ length: 9 }, (_, index): LibraryPin => ({
        collectionId: `pin-${index}`,
        target: { id: `pin-${index}`, title: `Reading list ${index}`, membershipKind: 'curated' },
      })),
    ],
  };
  const collections: BuiltinCollectionRecord[] = [
    collectionRecording.collection,
    { id: 'liked', title: null, membershipKind: 'dynamic', builtinKind: 'liked' },
  ];
  const before = structuredClone({ pins, collections });
  try {
    for (const locale of locales) {
      overwriteGetLocale(() => locale);
      const current = { collectionId: collectionRecording.collection.id };
      const entries = libraryNavigationMenuEntries(current, pins, collections, locale);
      const links = entries.filter((entry) => entry.type === 'link');
      const collectionLink = (id: string) => `/${locale}/collections/${encodeURIComponent(id)}`;
      expect(links.map((entry) => entry.href)).toEqual([
        `/${locale}/library`,
        `/${locale}/library/continue`,
        `/${locale}/library/collections`,
        collectionLink('liked'),
        ...pins.pins.filter((pin) => pin.target).map((pin) => collectionLink(pin.collectionId)),
        collectionLink(current.collectionId),
      ]);
      expect(links.filter((entry) => entry.current)).toEqual([
        {
          type: 'link',
          label: collectionRecording.collection.title,
          href: `/${locale}/collections/${collectionRecording.collection.id}`,
          current: true,
        },
      ]);
      expect(entries.filter((entry) => entry.type !== 'link')).toEqual([
        {
          type: 'item',
          label: m.library_pin_unavailable(),
          disabled: true,
          current: false,
          onSelect: expect.any(Function),
        },
      ]);
    }
    expect({ pins, collections }).toEqual(before);
  } finally {
    overwriteGetLocale(previousLocale);
  }
});

test('navigation notices keep pin precedence and distinguish empty, preparing and unavailable reads in every locale', () => {
  const previousLocale = getLocale;
  const empty: LibraryPinsRead = { state: 'loaded', revision: 0, next: null, pins: [] };
  try {
    for (const locale of locales) {
      overwriteGetLocale(() => locale);
      const cases: [Parameters<typeof LibraryNavigationNotice>[0], string | null][] = [
        [{ pins: empty }, null],
        [{ pins: { state: 'closed' } }, null],
        [{ pins: { state: 'preparing' } }, m.library_navigation_loading()],
        [{ pins: { state: 'unavailable' } }, m.library_pin_read_failed()],
        [{ pins: { state: 'closed', platformClosed: true } }, m.library_subject_closed()],
        [{ pins: empty, collectionsState: 'preparing' }, m.library_navigation_loading()],
        [{ pins: empty, collectionsState: 'unavailable' }, m.library_collections_unavailable()],
        [{ pins: empty, collectionsState: 'error' }, m.library_collections_unavailable()],
        [{ pins: { state: 'preparing' }, collectionsState: 'denied' }, m.library_collections_denied()],
        [{ pins: { state: 'unavailable' }, collectionsState: 'denied' }, m.library_pin_read_failed()],
        [{ pins: { state: 'denied' }, collectionsState: 'error' }, m.library_pin_denied()],
        [{ pins: { state: 'closed', platformClosed: true }, collectionsState: 'error' }, m.library_subject_closed()],
        [{ pins: empty, collectionsState: 'denied', showCollectionsNotice: false }, null],
        [{ pins: empty, collectionsState: 'preparing', showCollectionsNotice: false }, null],
        [{ pins: { state: 'denied' }, showCollectionsNotice: false }, m.library_pin_denied()],
      ];
      for (const [props, text] of cases) {
        const html = renderToStaticMarkup(createElement(LibraryNavigationNotice, props));
        if (text === null) expect(html).toBe('');
        else expect(renderedDocument(html).querySelector('[role="status"]')?.textContent).toBe(text);
      }
    }
  } finally {
    overwriteGetLocale(previousLocale);
  }
});
