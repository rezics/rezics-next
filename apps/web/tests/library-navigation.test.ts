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
} from '../src/library/library-nav';
import type { BuiltinCollectionRecord } from '../src/library/builtin-collections';
import type { LibraryPin, LibraryPinsRead } from '../src/library/pins-read';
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

test('desktop rail shows eight shortcuts, keeps unavailable identities and offers one All Collections link', () => {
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
    expect(html.match(/data-library-pin=/g)).toHaveLength(8);
    expect(html.match(/href="\/en\/library\/collections"/g)).toHaveLength(1);
    expectSelectorName(html, m.library_more());
    expect(html).toContain(m.library_nav_all_collections());
    expect(html).not.toContain(`href="/en/collections/collection-${unavailableIndex}"`);
  }
});

test('a deep active location stays on that one personal link and never crosses to another destination', () => {
  for (const [current, currentHref] of [
    ['tracked', '/en/library?state=planned&layout=list&cursor=private'],
    ['continue', '/en/library/continue?cursor=private#book'],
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
    expect(html.match(/cursor=private/g)).toHaveLength(1);
    expect(html).toContain(`href="${currentHref.replaceAll('&', '&amp;')}"`);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  }
});

test('only an explicit pin promotes a state Collection, and an unavailable pin cannot regain a link from the directory', () => {
  const reading = { id: 'reading', membershipKind: 'dynamic', builtinKind: 'state', builtinLabels: { en: 'Reading' } };
  const liked = { id: 'liked', membershipKind: 'dynamic', builtinKind: 'liked' };
  const collections = [reading, liked, reading];
  const initial = libraryNavigationEntries('tracked', { state: 'closed' }, collections, 'en');
  expect(initial.primary.map((entry) => entry.id)).toEqual(['tracked', 'continue', 'collections', 'liked']);
  expect(initial.overflow.map((entry) => entry.id)).toEqual(['reading']);
  expect(initial.tools.map((entry) => entry.id)).toEqual(['exploration', 'insights', 'goals', 'logs', 'follow-counts']);
  const pins: LibraryPinsRead = {
    state: 'loaded',
    revision: 2,
    next: null,
    pins: [
      { collectionId: reading.id, target: { ...reading, membershipKind: 'dynamic' } },
      { collectionId: liked.id, target: null },
    ],
  };
  const model = libraryNavigationEntries({ collectionId: reading.id }, pins, collections, 'en', true);
  expect(model.pinned.map((entry) => entry.id)).toEqual(['reading', 'liked']);
  expect(model.pinned[0]).toMatchObject({ current: true, href: '/en/collections/reading' });
  expect(model.pinned[1]?.href).toBeUndefined();
  expect(model.primary.map((entry) => entry.id)).toEqual(['tracked', 'continue', 'collections']);
  expect(model.overflow).toEqual([]);
  expect(model.tools.map((entry) => entry.id)).toContain('progress');
  expect(model.tools.find((entry) => entry.id === 'history')?.href).toBe('/en/library/history?returnTo=%2Fen%2Flibrary');
});

test('exploration stays reachable independently of reading sessions and collection availability', () => {
  for (const progressAvailable of [true, false]) {
    const tools = libraryNavigationMenuEntries('exploration', { state: 'denied' }, [], 'ja', progressAvailable);
    expect(tools.filter((entry) => entry.type === 'link' && entry.current)).toEqual([
      { type: 'link', label: m.atlas_entry_exploration(), href: '/ja/library/exploration', current: true },
    ]);
  }
});

test('Shared Library selector accessible name includes actual selected visible title without losing navigation focus or private pin semantics', () => {
  const previousLocale = getLocale;
  try {
    for (const locale of locales) {
      overwriteGetLocale(() => locale);
      const collection = collectionRecording.collection;
      const cases: { current: LibraryDestination; collections: BuiltinCollectionRecord[]; title: string }[] = [
        { current: 'tracked', collections: [], title: m.library_nav_tracked_entries() },
        { current: 'continue', collections: [], title: m.library_continue() },
        { current: 'collections', collections: [], title: m.library_nav_all_collections() },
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
        expectSelectorName(html, typeof current === 'object' ? title : m.library_more());
        if (typeof current === 'string') expect(html).toContain(renderToStaticMarkup(title));
      }
    }
  } finally {
    overwriteGetLocale(previousLocale);
  }
});

test('selected overflow and unavailable pins retain actual titles, current destinations and one shared selector label', () => {
  const collection = collectionRecording.collection;
  const pins: LibraryPinsRead = {
    state: 'loaded',
    revision: 17,
    next: 'signed-next-page',
    pins: [
      { collectionId: 'unavailable', target: null },
      ...Array.from({ length: 7 }, (_, index): LibraryPin => ({
        collectionId: `pin-${index}`,
        target: { id: `pin-${index}`, title: `Reading list ${index}`, membershipKind: 'curated' },
      })),
      { collectionId: collection.id, target: collection },
    ],
  };
  const before = structuredClone(pins);
  for (const [collectionId, title] of [
    [collection.id, collection.title],
    ['unavailable', m.library_pin_unavailable()],
  ] as const) {
    const current = { collectionId };
    const html = renderToStaticMarkup(
      createElement(LibraryNavigation, { current, pins, collections: [], locale: 'en' }),
    );
    expect(html).not.toContain('data-shell-context-navigation');
    expectSelectorName(html, title);
    const { primary, pinned, tools, overflow } = libraryNavigationEntries(current, pins, [], 'en');
    const selected = [...primary, ...pinned, ...tools, ...overflow].filter((entry) => entry.current);
    expect(selected).toHaveLength(1);
    expect(selected[0]).toMatchObject({ id: collectionId, label: title });
    expect(selected[0]!.href).toBe(
      collectionId === 'unavailable' ? undefined : `/en/collections/${encodeURIComponent(collectionId)}`,
    );
    expect(html).not.toContain('href="/en/collections/unavailable"');
    expect(pins).toEqual(before);
  }
});

test('Collection overflow keeps every real Library destination and unavailable pin without adding a mutation', () => {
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
      const { primary, pinned, tools, overflow } = libraryNavigationEntries(current, pins, collections, locale);
      const entries = libraryNavigationMenuEntries(current, pins, collections, locale);
      const links = entries.filter((entry) => entry.type === 'link');
      const expected = [...primary, ...pinned, ...tools, ...overflow].filter((entry) => entry.href);
      expect(links).toHaveLength(expected.length);
      for (const entry of expected)
        expect(links).toContainEqual({ type: 'link', label: entry.label, href: entry.href, current: entry.current });
      expect(links.filter((entry) => entry.current)).toEqual([
        {
          type: 'link',
          label: collectionRecording.collection.title,
          href: `/${locale}/collections/${collectionRecording.collection.id}`,
          current: true,
        },
      ]);
      expect(links.map((entry) => entry.href)).toContain(`/${locale}/library/logs`);
      expect(links.map((entry) => entry.href)).toContain(`/${locale}/library/follow-counts`);
      expect(entries.filter((entry) => entry.type !== 'link')).toEqual([
        {
          type: 'item',
          label: m.library_pin_unavailable(),
          disabled: true,
          current: false,
          onSelect: expect.any(Function),
        },
      ]);
      expect(
        renderToStaticMarkup(createElement(LibraryNavigationNotice, { pins: { state: 'unavailable' } })),
      ).toContain(renderToStaticMarkup(m.library_pin_read_failed()));
      expect(renderToStaticMarkup(createElement(LibraryNavigationNotice, { pins: { state: 'preparing' } }))).toContain(
        renderToStaticMarkup(m.library_navigation_loading()),
      );
      expect(renderToStaticMarkup(createElement(LibraryNavigationNotice, { pins: { state: 'denied' } }))).toContain(
        renderToStaticMarkup(m.library_pin_denied()),
      );
      expect(
        renderToStaticMarkup(
          createElement(LibraryNavigationNotice, { pins: { state: 'closed', platformClosed: true } }),
        ),
      ).toContain(renderToStaticMarkup(m.library_subject_closed()));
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
