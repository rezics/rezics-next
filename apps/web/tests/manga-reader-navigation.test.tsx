import { installDomGlobals } from './support/dom-globals.ts';
import './support/ensure-document.ts';
import { expect, mock, test } from 'bun:test';
import { m } from '../src/paraglide/messages.js';
import { mangaReaderAddress, mangaSeriesOrigin } from '../src/features/catalogue/manga-reader/navigation';
import {
  subjectRouteSearchLimit,
  subjectVisitReturn,
  withSubjectVisitReturn,
} from '../src/features/pages/subject-visit-navigation';
import { subjectHref } from '../src/subject/subject-href';

const seriesId = '0192f3a0-6c1e-7b2a-9d4e-000000000901';
const volumeId = '0192f3a0-6c1e-7b2a-9d4e-000000000902';
const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000999';

test('part navigation returns to the exact localized subject, Realm, view and opaque page window', () => {
  const cursor = `opaque/${'x'.repeat(4000)}?next`;
  const returnTo = mangaReaderAddress({
    id: seriesId,
    label: 'The Harbour Atlas',
    locale: 'ja',
    view: 'contents',
    realm: realmId,
    continuation: { node: 'chapter-window', cursor },
  });
  const parsed = new URL(returnTo, 'https://rezics.test');
  expect(parsed.pathname).toBe(`/ja/subjects/${seriesId}/the-harbour-atlas/contents`);
  expect(parsed.searchParams.get('realm')).toBe(realmId);
  expect(parsed.searchParams.get('node')).toBe('chapter-window');
  expect(parsed.searchParams.get('cursor')).toBe(cursor);
  expect(parsed.hash).toBe('#manga-reader');
  expect(subjectVisitReturn(returnTo, 'ja')).toBe(returnTo);

  const destination = subjectHref({ id: volumeId, label: 'Volume 1' }, 'ja').href;
  const linked = new URL(withSubjectVisitReturn(destination, returnTo, 'ja'), 'https://rezics.test');
  expect(linked.pathname).toBe(`/ja/subjects/${volumeId}/volume-1`);
  expect(linked.searchParams.get('via')).toBe(returnTo);
  const search = `?via=${encodeURIComponent(returnTo)}`;
  expect(search.length).toBeLessThanOrEqual(subjectRouteSearchLimit(search));
});

test('return links reject foreign, mismatched, nested or malformed windows', () => {
  const valid = `/en/subjects/${seriesId}/the-harbour-atlas/editions?node=edition-window&cursor=opaque%2Fpage#connections`;
  expect(subjectVisitReturn(valid, 'en')).toBe(valid);
  for (const unsafe of [
    '//attacker.test/en/subjects/x/y',
    'https://attacker.test/en/subjects/x/y',
    `/ja/subjects/${seriesId}/title/contents`,
    `/en/subjects/${seriesId}/title/unknown-view`,
    `/en/subjects/${seriesId}/title?node=edition-window&cursor=opaque`,
    `/en/subjects/${seriesId}/title/contents?node=bad%20node&cursor=opaque`,
    `/en/subjects/${seriesId}/title/contents?node=edition-window&cursor=opaque&cursor=other`,
    `/en/subjects/${seriesId}/title/contents?node=edition-window&cursor=opaque&via=nested`,
  ])
    expect(subjectVisitReturn(unsafe, 'en')).toBeUndefined();
  expect(subjectRouteSearchLimit(`?via=${encodeURIComponent('x'.repeat(40000))}`)).toBe(2048);
});

import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Subject } from '../src/subject/read-contract';
import { defaultReader } from '../src/subject/reader';
import {
  mangaOccurrenceFragment,
  mangaOccurrenceFromFragment,
  mangaOccurrenceKey,
  mangaSelectedAddress,
  mangaRestartAddress,
} from '../src/features/catalogue/manga-reader/navigation';

const occurrence = {
  node: 'chapter-window',
  direction: 'inverse' as const,
  property: 'schema:isPartOf',
  holder: volumeId,
  statement: 'original-assertion',
  target: volumeId,
};

mock.module('cloudflare:workers', () => ({ env: {} }));
const { MangaReaderEntry } = await import('../src/features/catalogue/manga-reader/entry');
const { isolatedWorkReading } = await import('../src/features/catalogue/work-reading-port');

test('an occurrence opener remains a finite single-hop intent through actual part and holder destinations', () => {
  const address = mangaReaderAddress({
    id: seriesId,
    label: 'The Harbour Atlas',
    locale: 'ja',
    view: 'contents',
    realm: realmId,
    continuation: { node: 'chapter-window', cursor: 'opaque/first?native' },
  });
  const origin = mangaSelectedAddress(address, occurrence);
  expect(subjectVisitReturn(origin, 'ja')).toBe(origin);
  expect(mangaSeriesOrigin(origin, volumeId, realmId)).toEqual({ id: seriesId, href: origin });
  expect(mangaSeriesOrigin(origin, realmId, realmId)).toBeUndefined();
  expect(mangaSeriesOrigin(origin, volumeId)).toBeUndefined();
  expect(mangaSeriesOrigin(address, volumeId, realmId)).toBeUndefined();
  expect(mangaOccurrenceFromFragment(new URL(origin, 'https://rezics.test').hash)).toEqual(occurrence);
  for (const destination of [
    `/ja/subjects/${volumeId}/volume-1`,
    `/ja/subjects/${volumeId}/volume-1/relation-edit?realm=${realmId}`,
  ]) {
    const href = withSubjectVisitReturn(destination, origin, 'ja');
    const receiving = new URL(href, 'https://rezics.test');
    const returned = subjectVisitReturn(receiving.searchParams.get('via'), 'ja');
    expect(returned).toBe(origin);
    expect(withSubjectVisitReturn(href, address, 'ja')).toBe(href);
    const url = new URL(returned!, receiving);
    expect(url.searchParams.get('realm')).toBe(realmId);
    expect(url.searchParams.get('node')).toBe('chapter-window');
    expect(url.searchParams.get('cursor')).toBe('opaque/first?native');
    expect(mangaOccurrenceKey(mangaOccurrenceFromFragment(url.hash)!)).toBe(mangaOccurrenceKey(occurrence));
  }
  const restart = new URL(mangaRestartAddress(origin), 'https://rezics.test');
  expect(restart.searchParams.has('cursor')).toBe(false);
  expect(restart.searchParams.get('node')).toBe('chapter-window');
  expect(restart.searchParams.get('realm')).toBe(realmId);
  for (const bad of [
    `${mangaOccurrenceFragment(occurrence)}&statement=other`,
    mangaOccurrenceFragment(occurrence).replace('direction=inverse', 'direction=sideways'),
    '#manga-reader?holder=only-a-holder',
    '#manga-reader?' + 'x'.repeat(2048),
  ]) {
    expect(mangaOccurrenceFromFragment(bad)).toBeUndefined();
    expect(subjectVisitReturn(`${address.split('#')[0]}${bad}`, 'ja')).toBeUndefined();
  }
});

test('the mounted Entry re-admits an exact return and recovery never revives a retired page on click', async () => {
  const { Window } = await import('happy-dom');
  const browser = new Window({ url: 'https://rezics.test/' });
  const globals = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    fetch: mock(() => Promise.reject(new Error('Manga preparation must use supplied evidence'))),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const restoreDomGlobals = installDomGlobals(globals);
  const host = browser.document.createElement('div');
  browser.document.body.append(host);
  const root = createRoot(host);
  const address = mangaReaderAddress({
    id: seriesId,
    label: 'The Harbour Atlas',
    locale: 'ja',
    view: 'contents',
    realm: realmId,
    continuation: { node: 'chapter-window', cursor: 'opaque/first?native' },
  });
  const origin = mangaSelectedAddress(address, occurrence);
  const nativeRow = {
    subject: volumeId,
    property: 'schema:isPartOf',
    statement: 'original-assertion',
    label: 'Volume 1',
    summary: { id: volumeId, type: 'schema:PublicationVolume', label: { value: 'Volume 1', language: 'en' } },
    assertion: {
      id: 'original-assertion',
      rank: 'normal',
      property: { id: 'schema:isPartOf', data_type: 'wikibase-item' },
      value: { type: 'value', content: seriesId },
      qualifiers: [],
      references: [],
      rezics: { release: 'release-a', revision: 1 },
    },
  };
  const source = {};
  const props = {
    source,
    subject: {
      id: seriesId,
      type: 'schema:ComicSeries',
      labels: { en: 'The Harbour Atlas' },
      statements: {},
      context: realmId,
    } as unknown as Subject,
    label: 'The Harbour Atlas',
    locale: 'ja',
    view: 'contents',
    realm: realmId,
    context: realmId,
    continuation: { node: 'chapter-window', cursor: 'opaque/first?native' },
    viewer: 'viewer-a',
    admission: 'credential-a',
    definitions: {
      'schema:isPartOf': { label: 'Volumes', forwardLabel: 'Part of', group: 'membership' as const, symmetric: false },
    },
    windows: [
      {
        node: 'chapter-window',
        property: 'schema:isPartOf',
        direction: 'inverse' as const,
        rows: [nativeRow],
        status: 200,
        valid: true,
        complete: true,
      },
    ],
    reader: { ...defaultReader, spoilerLevel: 2 as const, suitability: 'show' as const },
    currentHref: origin,
    reading: isolatedWorkReading,
  };
  try {
    await act(async () => root.render(createElement(MangaReaderEntry, { ...props, reader: defaultReader })));
    const selectedControl = host.querySelector('button');
    await act(async () => root.render(createElement(MangaReaderEntry, props)));
    expect(host.querySelector('[data-selected="true"]')?.getAttribute('data-statement-id')).toBe('original-assertion');
    expect(browser.document.activeElement).toBe(selectedControl);
    expect(host.querySelector('button')).toBe(selectedControl);
    expect(globals.fetch).not.toHaveBeenCalled();
    const part = host.querySelector(`a[href*="${volumeId}"]`)!;
    const partUrl = new URL(part.getAttribute('href')!, 'https://rezics.test');
    expect(partUrl.searchParams.get('via')).toBe(origin);
    expect(part.getAttribute('data-slot')).toBe('volume-cover');
    expect(part.textContent).toBe('Volume 1');
    expect(partUrl.searchParams.get('realm')).toBe(realmId);
    expect(selectedControl?.getAttribute('aria-label')).toBe(
      m.book_contents_chapters({}, { locale: 'ja' }) + ' · Volume 1',
    );
    expect(selectedControl?.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('a[href*="relation-edit"]')).toBeNull();

    // An equal successful source replacement retires this instance, even with the same row object.
    await act(async () => root.render(createElement(MangaReaderEntry, { ...props, source: {} })));
    expect(host.querySelector('[data-state="stale"]')).not.toBeNull();
    expect(host.querySelector('button')).toBeNull();
    expect(browser.document.activeElement).toBe(host.querySelector('h2'));
    const recovery = host.querySelector('a')!;
    expect(recovery.getAttribute('href')).toBe(address);
    recovery.addEventListener('click', (event) => event.preventDefault());
    await act(async () => recovery.click());
    expect(host.querySelector('[data-state="stale"]')).not.toBeNull();
    expect(host.querySelector('button')).toBeNull();
    await act(async () => root.render(createElement(MangaReaderEntry, props)));
    expect(host.querySelector('[data-state="stale"]')).not.toBeNull();

    // A newly admitted document mounts a new reader; no old observation is reset in place.
    await act(async () =>
      root.render(createElement(MangaReaderEntry, { ...props, key: 'fresh-document', source: {} })),
    );
    expect(host.querySelector('[data-selected="true"]')).not.toBeNull();
    await act(async () => browser.dispatchEvent(new browser.Event('pagehide')));
    await act(async () => browser.dispatchEvent(new browser.Event('pageshow')));
    expect(host.querySelector('[data-state="stale"]')).not.toBeNull();
    expect(host.querySelector('button')).toBeNull();

    // The same target occurs on both sides of the fold. Only the requested statement may claim focus.
    const repeated = Array.from({ length: 8 }, (_, index) => {
      const statement = `other-${index}`;
      return { ...nativeRow, statement, assertion: { ...nativeRow.assertion, id: statement } };
    });
    await act(async () =>
      root.render(
        createElement(MangaReaderEntry, {
          ...props,
          key: 'later-volume',
          windows: [{ ...props.windows[0]!, rows: [...repeated, nativeRow] }],
        }),
      ),
    );
    const returned = host.querySelector('[data-statement-id="original-assertion"] button');
    expect(returned).not.toBeNull();
    expect(browser.document.activeElement).toBe(returned);
    expect(host.querySelectorAll('[data-slot="volume-cover"]')).toHaveLength(9);

    const unrelated = browser.document.createElement('button');
    browser.document.body.append(unrelated);
    unrelated.focus();
    await act(async () =>
      root.render(
        createElement(MangaReaderEntry, {
          ...props,
          key: 'removed-occurrence',
          source: {},
          windows: [{ ...props.windows[0]!, rows: [] }],
        }),
      ),
    );
    expect(host.querySelector('[data-selected="true"]')).toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      m.manga_reader_origin_missing({}, { locale: 'ja' }),
    );
    expect(browser.document.activeElement).toBe(unrelated);
    unrelated.remove();

    await act(async () =>
      root.render(createElement(MangaReaderEntry, { ...props, key: 'unselected-focus', currentHref: address })),
    );
    const unselected = host.querySelector('button')!;
    unselected.focus();
    await act(async () =>
      root.render(createElement(MangaReaderEntry, { ...props, key: 'unselected-focus', source: {} })),
    );
    expect(browser.document.activeElement).not.toBe(host.querySelector('h2'));

    const spoiler = {
      ...nativeRow,
      assertion: {
        ...nativeRow.assertion,
        qualifiers: [
          {
            property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
            value: { type: 'value', content: { amount: '2', unit: '1' } },
          },
        ],
      },
    };
    for (const [index, reader] of [{ ...defaultReader }, props.reader, props.reader].entries()) {
      const pending = {
        ...props,
        key: `pending-${index}`,
        reader: defaultReader,
        windows: [{ ...props.windows[0]!, rows: [spoiler] }],
      };
      await act(async () => root.render(createElement(MangaReaderEntry, pending)));
      expect(host.querySelector('[data-slot="manga-occurrence-evidence"]')).toBeNull();
      const claimed = browser.document.createElement('button');
      if (index === 2) {
        browser.document.body.append(claimed);
        claimed.focus();
      }
      await act(async () => root.render(createElement(MangaReaderEntry, { ...pending, reader })));
      expect(host.querySelectorAll('[data-selected="true"]')).toHaveLength(index ? 1 : 0);
      expect(host.querySelector('[data-slot="manga-occurrence-evidence"]')).toBeNull();
      expect(host.querySelectorAll('[data-slot="volume-cover"]')).toHaveLength(index ? 1 : 0);
      expect(browser.document.activeElement).toBe(index === 2 ? claimed : host.querySelector(index ? 'button' : 'h2'));
      claimed.remove();
    }
    expect(globals.fetch).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    restoreDomGlobals();
    await browser.happyDOM.close();
  }
});
