import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { installDomGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { MAX_BOOK_FILTERS, parseListSelection, selectListPage } from '@rezics/composition';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createPortal } from 'react-dom';
import { Window } from 'happy-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { previewSources } from '../src/features/zones/editor/preview-sources';
import { m } from '../src/paraglide/messages.js';
import { sessionQueryKey } from '../src/reader/lifetime/contract';
import { projectZoneSlots } from '../src/zones/slots';
import { receiveZonePage } from '../src/zones/receive';
import { disclosedZoneListReturn, parseZoneVisit, zoneVisitHref, type ZoneVisit } from '../src/zones/visit';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { ZoneComposedPage, ZoneReadBoundary } = await import('../src/zones/zone-shell');
const { default: SavedPreview } = await import('../src/features/zones/editor/preview');
const { bookPageContext } = await import('../src/zones/book-page');
const { bookFilterShareHref } = await import('../src/zones/book-filter-share');
const { mountedReadingEntries } = await import('../src/zones/reading-index');
const { restoreZoneFocus } = await import('../src/zones/reading-origin');
const { ZoneReadingPage, ZoneReadingSections, readingSections, zoneReadingLayout } =
  await import('../src/zones/reading-sections');

const zoneId = '0192f3a0-6c1e-7b2a-9d4e-000000000040';
const work = '0192f3a0-6c1e-7b2a-9d4e-000000000041';
const scheme = '0192f3a0-6c1e-7b2a-9d4e-000000000042';
const concept = '0192f3a0-6c1e-7b2a-9d4e-000000000043';
const tag = { node: 'works', property: 'schema:keywords' as const, scheme, concept };
const genre = { ...tag, property: 'schema:genre' as const, scheme: '0192f3a0-6c1e-7b2a-9d4e-000000000044' };
const book = { id: work, type: 'schema:Book', labels: { en: 'Home', 'zh-Hant': '歸途' }, summary: null };
const list = (id: string, title: string) => ({
  type: 'TypeList',
  props: { id, title: { en: title }, types: ['schema:Book'], sort: 'name', limit: 6 },
});
const locale = 'zh-Hant';
const visit: ZoneVisit = {
  locale,
  zoneId,
  target: { kind: 'route', route: '' },
  selection: { filters: [tag] },
  cursor: 'native_2',
};
const page = {
  zone: {
    id: zoneId,
    revision: '4',
    labels: { en: 'Books' },
    primaryLanguage: 'en',
    visibility: 'public',
    appearance: {},
    navigation: [{ route: '' }],
  },
  profile: 'zone',
  template: { scope: 'route', key: '' },
  document: { root: { props: {} }, content: [list('works', 'Books')] },
  reads: { r0: { status: 200, body: { subjects: [book], next: 'native_3' } } },
  classifications: [
    { ...tag, label: '家庭' },
    { ...genre, label: '家庭' },
  ],
};
function render(input: unknown, current = visit) {
  const received = receiveZonePage(input)!;
  const window = new Window({ url: 'https://example.org' + zoneVisitHref(current) });
  window.document.body.innerHTML = renderToStaticMarkup(<ZoneComposedPage page={received} visit={current} />);
  return window.document;
}

test('only a displayed, admitted Work list can offer reading controls on a configured Home', () => {
  const opening: ZoneVisit = { locale, zoneId, target: { kind: 'route', route: '' } };
  function showsNavigation(input: unknown, current = opening) {
    const received = receiveZonePage(input)!;
    return bookPageContext(received, current, projectZoneSlots(received, current))?.showNavigation ?? false;
  }
  expect(showsNavigation(page)).toBe(true);
  expect(showsNavigation(page, visit)).toBe(false);
  expect(showsNavigation({ ...page, reads: {} })).toBe(false);
  const personal = { type: 'Slot', props: { id: 'private', name: 'personal', children: page.document.content } };
  expect(showsNavigation({ ...page, document: { ...page.document, content: [personal] } })).toBe(false);
  const text = { type: 'Text', props: { id: 'intro', text: 'Reading group notes' } };
  expect(showsNavigation({ ...page, document: { ...page.document, content: [text] } })).toBe(false);
});

test('sharing a filtered list keeps only its disclosed choices and the active tab, starting on page one', () => {
  const current: ZoneVisit = {
    ...visit,
    focus: 'other',
    selection: {
      tabs: { shelf: 'works', another: 'other' },
      filters: [tag, genre, { ...tag, node: 'other' }],
      characterBands: { works: ['500k-1m'], other: ['1m-plus'] },
    },
  };
  const shelf = {
    type: 'ListTabs',
    props: { id: 'shelf', title: 'Shelf', active: 'works', children: [list('first', 'First'), list('works', 'Books')] },
  };
  const received = receiveZonePage({ ...page, document: { ...page.document, content: [shelf] } })!;
  const context = bookPageContext(received, current)!;
  const link = bookFilterShareHref(context, 'works')!;
  expect(parseZoneVisit(link)).toEqual({
    locale: visit.locale,
    zoneId,
    target: visit.target,
    focus: 'works',
    selection: { tabs: { shelf: 'works' }, filters: [genre, tag], characterBands: { works: ['500k-1m'] } },
  });
  expect(bookFilterShareHref({ ...context, page: { ...received, classifications: [] } }, 'works')).toBeUndefined();
  const inactive = { ...shelf, props: { ...shelf.props, active: 'first' } };
  const switched = { ...received, document: { ...received.document, content: [inactive] } };
  expect(bookFilterShareHref({ ...context, page: switched }, 'works')).toBeUndefined();
  for (const visibility of ['private', 'unlisted'] as const) {
    const zone = { ...received.zone, visibility };
    expect(bookFilterShareHref({ ...context, page: { ...received, zone } }, 'works')).toBeUndefined();
  }
});

test('switching from Works to games keeps one group and a precise return without book controls', () => {
  const game = { id: work, type: 'schema:VideoGame', labels: { en: 'Kite Courier' }, summary: null };
  const games = {
    type: 'TypeList',
    props: { id: 'games', title: 'Games', types: [game.type], sort: 'name', limit: 6 },
  };
  const shelf = {
    type: 'ListTabs',
    props: { id: 'shelf', title: 'Discover', active: 'works', children: [list('works', 'Books'), games] },
  };
  const selection = { tabs: { shelf: 'games' } };
  const current: ZoneVisit = { locale, zoneId, target: { kind: 'route', route: '' }, selection, focus: 'shelf' };
  const input = {
    zone: page.zone,
    profile: page.profile,
    template: page.template,
    document: selectListPage({ ...page.document, content: [shelf] }, selection),
    reads: { r0: { status: 200, body: { subjects: [game], next: null } } },
  };
  const received = receiveZonePage(input)!;
  expect(bookPageContext(received, current, projectZoneSlots(received, current))).toBeUndefined();
  const document = render(input, current);
  const root = document.body as unknown as HTMLElement;
  const { nodes } = zoneReadingLayout(received.document);
  expect(mountedReadingEntries(root, nodes, locale).map(({ id }) => id)).toEqual(['shelf']);
  const group = document.querySelector('[data-zone-group="shelf"]')!;
  expect(group.querySelector('nav a[aria-current]')?.textContent).toBe('Games');
  const card = group.querySelector('[data-zone-list="games"] a[data-slot="cover-card-title"]')!;
  const via = new URL(card.getAttribute('href')!, 'https://example.org').searchParams.get('via');
  const returning = parseZoneVisit(via!)!;
  expect(returning).toEqual({ ...current, focus: 'games.' + game.id });
  expect(restoreZoneFocus(root, returning)).toBe(false);
  expect(document.activeElement).toBe(card);
});

test('an ordinary list keeps its exact origin alongside a filtered Work list, a shared read and prose', () => {
  const games = (id: string) => ({
    type: 'TypeList',
    props: { id, title: id, types: ['schema:VideoGame'], sort: 'name', limit: 6 },
  });
  const game = { ...book, id: '0192f3a0-6c1e-7b2a-9d4e-000000000046', type: 'schema:VideoGame' };
  const input = {
    ...page,
    document: {
      ...page.document,
      content: [
        { type: 'Heading', props: { id: 'intro', text: 'Introduction', level: 2 } },
        list('works', 'Books'),
        games('first'),
        games('second'),
        { type: 'Section', props: { id: 'notes', title: 'Questions', children: [] } },
      ],
    },
    reads: { ...page.reads, r1: { status: 200, body: { subjects: [game], next: 'native_3' } } },
  };
  const current = { ...visit, focus: 'works.' + work };
  const received = receiveZonePage(input)!;
  const context = bookPageContext(received, current)!;
  const document = render(input, current);
  const root = document.body as unknown as HTMLElement;
  const headings = readingSections(zoneReadingLayout(received.document), locale);
  expect(mountedReadingEntries(root, context.nodes, locale, headings).map(({ id }) => id)).toEqual([
    'zone-heading-intro',
    'works',
    'first',
    'second',
    'section-notes',
  ]);
  expect(document.querySelectorAll('[data-zone-filters]')).toHaveLength(1);
  const second = document.querySelector('[data-zone-list="second"]')!;
  const card = second.querySelector('a[data-slot="cover-card-title"]')!;
  const via = new URL(card.getAttribute('href')!, 'https://example.org').searchParams.get('via');
  const returning = parseZoneVisit(via!)!;
  expect(returning).toEqual({ ...visit, focus: 'second.' + game.id });
  expect(parseZoneVisit(second.querySelector('[data-slot="next-page"]')!.getAttribute('href')!)).toEqual({
    ...visit,
    cursor: 'native_3',
    focus: 'second',
  });
  expect(restoreZoneFocus(root, returning)).toBe(false);
  expect(document.activeElement).toBe(card);
  const origin = {
    section: 'second',
    row: null,
    target: new URL(card.getAttribute('href')!, 'https://example.org').pathname,
  };
  expect(restoreZoneFocus(root, current, origin)).toBe(false);
  expect(document.activeElement).toBe(card);
  card.remove();
  expect(restoreZoneFocus(root, returning)).toBe(true);
  expect(document.activeElement).toBe(second.querySelector('h2'));
});

test('Back after withdrawal can select only a current neighbor in the same admitted list', () => {
  const origin = { section: 'works', target: '/removed', row: null, neighbors: [scheme, work] };
  const document = render(page);
  const root = document.body as unknown as HTMLElement;
  const survivor = document.querySelector('a[data-slot="cover-card-title"]')!;
  expect(restoreZoneFocus(root, visit, origin)).toBe(true);
  expect(document.activeElement).toBe(survivor);
  survivor.setAttribute('inert', '');
  expect(restoreZoneFocus(root, visit, origin)).toBe(true);
  expect(document.activeElement?.getAttribute('data-book-section')).toBe('works');
  expect(document.querySelector('a[href="/removed"]')).toBeNull();
});

test('an unresolved focus cannot change the layout or claim an ordinary static route', () => {
  const input = {
    zone: { ...page.zone, navigation: [{ route: '' }, { route: 'guide' }] },
    profile: 'zone',
    template: { scope: 'route', key: 'guide' },
    document: {
      ...page.document,
      content: [
        { type: 'Heading', props: { id: 'intro', text: 'Introduction', level: 2 } },
        { type: 'Text', props: { id: 'body', text: 'Choose a place.' } },
        { type: 'Heading', props: { id: 'notes', text: 'Questions', level: 2 } },
      ],
    },
    reads: {},
  };
  const current: ZoneVisit = { locale, zoneId, target: { kind: 'route', route: 'guide' }, focus: 'missing.' + work };
  const document = render(input, current);
  expect(document.querySelectorAll('[data-zone-index]')).toHaveLength(1);
  expect(document.querySelector('a[href="#zone-heading-notes"]')).not.toBeNull();
  expect(document.querySelector('article')).not.toBeNull();
  expect(document.querySelector('a[href="/' + locale + '/zones/' + zoneId + '"]')).not.toBeNull();
  expect(bookPageContext(receiveZonePage(input)!, current)).toBeUndefined();
});

test('a localized Zone term refines its own native list, with a current-page and row return', () => {
  const document = render(page);
  const links = [...document.querySelectorAll('[data-book-section="works"] [role="group"] a')];
  const terms = links.filter((link) => link.textContent === '家庭');
  expect(terms).toHaveLength(2);
  const selected = terms.filter((link) => link.getAttribute('aria-current') === 'true');
  expect(selected).toHaveLength(1);
  const clear = document.querySelector('[data-zone-filters] > a')!;
  const cleared = parseZoneVisit(clear.getAttribute('href')!);
  expect(cleared?.zoneId).toBe(zoneId);
  expect(cleared?.cursor).toBeUndefined();
  expect(cleared?.selection?.filters).toBeUndefined();
  const next = parseZoneVisit(terms.find((term) => term !== selected[0])!.getAttribute('href')!);
  expect(next?.selection?.filters).toEqual([genre, tag]);
  expect(next?.cursor).toBeUndefined();
  const more = document.querySelector('[data-slot="next-page"]')!;
  const continuation = parseZoneVisit(more.getAttribute('href')!);
  expect(continuation).toEqual({ ...visit, focus: 'works', cursor: 'native_3' });
  const card = document.querySelector('a[data-slot="cover-card-title"]')!;
  expect(card.textContent).toContain('歸途');
  const target = new URL(card.getAttribute('href')!, 'https://example.org');
  const back = disclosedZoneListReturn(target.search, visit.locale, zoneId, page.zone.navigation)!;
  const returning = parseZoneVisit(back.href)!;
  expect(returning).toEqual({ ...visit, focus: 'works.' + work });
  const root = document.body as unknown as HTMLElement;
  expect(restoreZoneFocus(root, returning)).toBe(false);
  expect(document.activeElement).toBe(card);

  const sparse = render(
    {
      ...page,
      classifications: [page.classifications[0]],
      reads: { r0: { status: 200, body: { subjects: [], next: 'fresh_3' } } },
    },
    returning,
  );
  expect(restoreZoneFocus(sparse.body as unknown as HTMLElement, returning)).toBe(true);
  expect(sparse.activeElement?.getAttribute('data-book-section')).toBe('works');
  expect(sparse.querySelector('[data-zone-filters] a[aria-current=true]')?.textContent).toBe('家庭');
  expect(sparse.querySelectorAll('[data-zone-filters] [data-zone-terms]')).toHaveLength(1);
  expect(sparse.body.textContent).not.toContain('歸途');
  expect(sparse.querySelector('a[href*="/subjects/"]')).toBeNull();
  const onward = sparse.querySelector('[data-slot="next-page"]')!;
  expect(parseZoneVisit(onward.getAttribute('href')!)).toEqual({ ...visit, focus: 'works', cursor: 'fresh_3' });
});

test('same-title Edition links use only current localized cues and never inherit Work shortcuts', () => {
  const ids = [work, '0192f3a0-6c1e-7b2a-9d4e-000000000045'];
  const type = 'bf:Instance';
  const editions = {
    type: 'TypeList',
    props: { ...list('editions', '版本').props, types: [type], paged: true },
  };
  const current = { locale, zoneId, target: visit.target, cursor: 'native_2', focus: 'editions.' + work };
  const show = (rows: string[], language = locale) => {
    const subjects = rows.map((id) => {
      const value = language === 'en' ? (id === work ? 'Illustrated' : 'Paperback') : id === work ? '插圖版' : '平裝版';
      return {
        id,
        type,
        labels: book.labels,
        summary: {
          id,
          type,
          types: [type],
          label: null,
          creativeWork: false,
          cover: null,
          description: { language, value },
        },
      };
    });
    return render(
      {
        ...page,
        document: { ...page.document, content: [editions] },
        classifications: [{ ...genre, node: 'editions', label: '家庭' }],
        reads: { r0: { status: 200, body: { subjects, next: null } } },
      },
      current,
    );
  };
  const titles = (doc: ReturnType<typeof render>) =>
    [...doc.querySelectorAll('a[data-slot="cover-card-title"]')].map((link) => link.textContent);
  const both = show(ids);
  expect(titles(both)).toEqual(['歸途 · 插圖版', '歸途 · 平裝版']);
  expect(both.querySelector('[data-zone-filters]')).toBeNull();
  expect(titles(show(ids, 'en'))).toEqual(ids.map((id) => '歸途 · ' + shortenIdentifier(id, ids)));
  const remaining = show(ids.slice(1));
  expect(restoreZoneFocus(remaining.body as unknown as HTMLElement, current)).toBe(true);
  expect(remaining.activeElement?.getAttribute('data-book-section')).toBe('editions');
  expect(titles(remaining)).toEqual(['歸途 · 平裝版']);
  expect(remaining.body.textContent).not.toContain('插圖版');
  expect(remaining.querySelector(`a[href*="/subjects/${work}"]`)).toBeNull();
});

test('homonyms are numbered only within one property and still toggle the exact scheme', () => {
  const other = { ...tag, scheme: genre.scheme };
  const document = render({
    ...page,
    classifications: [tag, other, genre].map((term) => ({ ...term, label: '家庭' })),
  });
  const filters = document.querySelector('[data-zone-filters]')!;
  const ids = filters.querySelectorAll('details');
  expect(ids).toHaveLength(2);
  expect(ids[0]!.textContent).toContain(shortenIdentifier(tag.scheme, [tag.scheme, other.scheme]));
  expect(ids[1]!.textContent).toContain(shortenIdentifier(other.scheme, [tag.scheme, other.scheme]));
  const choices = [...filters.querySelectorAll(':scope > [data-zone-terms] a')];
  expect(choices.map((choice) => choice.textContent)).toEqual([
    m.bd_names_choice({ label: '家庭', position: 1 }, { locale }),
    m.bd_names_choice({ label: '家庭', position: 2 }, { locale }),
    '家庭',
  ]);
  expect(parseZoneVisit(choices[0]!.getAttribute('href')!)?.selection).toBeUndefined();
  expect(parseZoneVisit(choices[1]!.getAttribute('href')!)?.selection?.filters).toEqual([tag, other]);
});

test('More transfers only the exact preview filters to a disclosed full list and starts at its first page', () => {
  const section = {
    type: 'Section',
    props: { id: 'browse', title: { en: 'Browse' }, moreRoute: 'all', children: [list('works', 'Books')] },
  };
  const hint = { section: 'browse', node: 'works', route: 'all' };
  const current = { ...visit, focus: 'works.' + work };
  function more(bookContinuation: unknown, disclosed = true, address: ZoneVisit = current) {
    const document = render(
      {
        ...page,
        zone: { ...page.zone, navigation: disclosed ? [{ route: '' }, { route: 'all' }] : [{ route: '' }] },
        document: { ...page.document, content: [section] },
        reads: { r0: { status: 200, body: { subjects: [book], next: null, bookContinuation } } },
      },
      address,
    );
    return document.querySelector('#section-browse-more')?.getAttribute('href');
  }
  expect(parseZoneVisit(more(hint)!)).toEqual({
    locale: visit.locale,
    zoneId,
    target: { kind: 'route', route: 'all' },
    selection: { filters: [tag] },
    focus: 'works',
  });
  expect(more(null)).toBeUndefined();
  expect(more({ ...hint, section: 'other' })).toBeUndefined();
  expect(more({ ...hint, node: 'elsewhere' })).toBeUndefined();
  expect(more({ ...hint, route: 'different' })).toBeUndefined();
  expect(more(hint, false)).toBeUndefined();
  expect(more(null, true, { locale: visit.locale, zoneId, target: visit.target })).toBe(
    '/zh-Hant/zones/' + zoneId + '/all',
  );
});

test('a reader can undo one filter outside the shortcut window without losing the others', () => {
  const second = { ...tag, scheme: genre.scheme };
  const current: ZoneVisit = { ...visit, selection: { filters: [genre, tag, second] }, focus: 'works.' + work };
  const document = render(
    {
      ...page,
      classifications: [{ ...second, label: '家庭' }],
      reads: { r0: { status: 200, body: { subjects: [], next: null } } },
    },
    current,
  );
  const filters = document.querySelector('[data-zone-filters]')!;
  const links = [...filters.querySelectorAll(':scope > [data-zone-terms] a')];
  expect(links.map((link) => link.textContent)).toEqual(['移除標籤篩選條件 1', '家庭', '移除類型篩選條件 1']);
  for (const value of [tag.scheme, tag.concept, second.scheme]) expect(filters.textContent).not.toContain(value);
  const remaining = links.map((link) => parseZoneVisit(link.getAttribute('href')!)!);
  expect(remaining.map(({ selection }) => selection?.filters)).toEqual([
    [genre, second],
    [genre, tag],
    [tag, second],
  ]);
  for (const target of remaining) {
    expect(target.cursor).toBeUndefined();
    expect(target.focus).toBe('works');
    expect(target.locale).toBe(visit.locale);
    expect(target.zoneId).toBe(zoneId);
  }
  expect(document.querySelector('[data-slot="next-page"]')).toBeNull();
});

test('an empty shortcut window keeps separate removal links for two saved tags', () => {
  const second = { ...tag, scheme: genre.scheme };
  const document = render({ ...page, classifications: [] }, { ...visit, selection: { filters: [tag, second] } });
  const links = [...document.querySelectorAll('[data-zone-filters] [data-zone-terms] a')];
  expect(links.map((link) => link.textContent)).toEqual(['移除標籤篩選條件 1', '移除標籤篩選條件 2']);
  expect(links.map((link) => parseZoneVisit(link.getAttribute('href')!)?.selection?.filters)).toEqual([
    [second],
    [tag],
  ]);
});

test('at the page limit, unselected lists lead to admitted filters and exact removal keeps the other choices', () => {
  const tabs = { shelf: 'works' };
  const other = Array.from({ length: MAX_BOOK_FILTERS - 3 }, (_, i) => ({
    ...tag,
    node: 'other',
    concept: concept.slice(0, -2) + String(50 + i),
  }));
  const second = { ...tag, scheme: genre.scheme };
  const selection = parseListSelection({ tabs, filters: [tag, second, genre, ...other] });
  const current = { ...visit, selection, focus: 'browse' };
  const group = {
    type: 'ListTabs',
    props: { id: 'shelf', title: 'Shelf', active: 'first', children: [list('first', 'First'), list('works', 'Books')] },
  };
  const configured = { ...page.document, content: [group, list('other', 'Other'), list('browse', 'Browse')] };
  const empty = { status: 200, body: { subjects: [], next: null } };
  const input = {
    ...page,
    document: selectListPage(configured, selection),
    classifications: [...page.classifications, { ...tag, node: 'browse', label: '旅行' }],
    reads: { r0: empty, r1: empty, r2: empty },
  };
  const document = render(input, current);
  const browse = document.getElementById('book-filters-browse')!;
  const message = document.getElementById(browse.getAttribute('aria-describedby')!)!;
  expect(message.textContent).toContain(String(MAX_BOOK_FILTERS));
  expect(browse.querySelector('[aria-disabled="true"]')?.textContent).toBe('旅行');
  expect(browse.querySelector('a')?.getAttribute('href')).toBe('#book-filters-works');
  expect(document.querySelector('#book-filters-works a[href="#book-filters-other"]')).not.toBeNull();
  expect(document.querySelector('#book-filters-other a[href="#book-filters-works"]')).not.toBeNull();
  expect(document.querySelector('[data-zone-filters] a[href="?"]')).toBeNull();

  const remove = document.querySelector('#book-filters-works a[aria-current="true"]')!;
  const target = parseZoneVisit(remove.getAttribute('href')!)!;
  expect(target).toEqual({
    locale: visit.locale,
    zoneId,
    target: visit.target,
    selection: parseListSelection({ tabs, filters: [second, genre, ...other] }),
    focus: 'works',
  });
  const next = render({ ...input, document: selectListPage(configured, target.selection) }, target);
  expect(next.querySelector('#book-filters-browse [aria-disabled]')).toBeNull();
  expect(next.querySelector('#book-filters-browse a')?.textContent).toBe('旅行');

  const denied = { status: 403, body: null };
  const malformed = { status: 200, body: { subjects: [{ id: work }], next: null } };
  const closed = render({ ...input, reads: { r0: denied, r1: malformed, r2: empty } }, current);
  const recovery = closed.getElementById('book-filters-browse')!;
  expect(recovery.querySelector('a')?.getAttribute('href')).toBe('?');
  expect(recovery.querySelector('a[href^="#"]')).toBeNull();
  for (const value of ['Books', 'Other', concept, scheme]) expect(recovery.textContent).not.toContain(value);
});

test('denied and unusable continuations disclose no terms, rows or onward links', () => {
  for (const result of [
    { status: 403, body: null },
    { status: 200, body: { subjects: [book], next: visit.cursor } },
    { status: 200, body: { subjects: [book], next: 'unusable frontier' } },
  ]) {
    const input = { ...page, reads: { r0: result } };
    const document = render(input);
    const context = bookPageContext(receiveZonePage(input)!, visit)!;
    expect(mountedReadingEntries(document.body as unknown as HTMLElement, context.nodes, visit.locale)).toEqual([]);
    expect(document.body.textContent).not.toContain('家庭');
    expect(document.querySelector('[data-zone-filters]')).toBeNull();
    expect(document.querySelector('a[data-slot="cover-card-title"]')).toBeNull();
    expect(document.querySelector('[data-slot="next-page"]')).toBeNull();
    expect(document.querySelector('[data-page-read-state]')).not.toBeNull();
    expect(restoreZoneFocus(document.body as unknown as HTMLElement, { ...visit, focus: 'works.' + work })).toBe(false);
    expect(document.activeElement?.getAttribute('data-book-section')).toBe('works');
  }
  expect(receiveZonePage({ ...page, classifications: [{ ...tag, label: '家庭', count: 8 }] })).toBeUndefined();
});

test('only the admitted tab list renders, preserving the other tab selection on activation', () => {
  const group = (id: string, active: string) => ({
    type: 'ListTabs',
    props: { id, title: { en: id }, active, children: [list(active, active), list(id + '-other', 'Next ' + id)] },
  });
  const current: ZoneVisit = { ...visit, selection: { tabs: { shelf: 'works', second: 'other' } } };
  const input = {
    ...page,
    document: { root: { props: {} }, content: [group('shelf', 'works'), group('second', 'other')] },
  };
  const document = render(input, current);
  const context = bookPageContext(receiveZonePage(input)!, current)!;
  const index = mountedReadingEntries(document.body as unknown as HTMLElement, context.nodes, current.locale);
  expect(index.map(({ id }) => id)).toEqual(['shelf', 'second']);
  expect(document.querySelectorAll('[data-slot="type-list"]')).toHaveLength(2);
  const shelf = document.querySelector('[data-zone-group="shelf"] nav')!;
  expect(shelf.querySelectorAll('a[aria-current="page"]')).toHaveLength(1);
  expect(shelf.querySelector('[role="tab"]')).toBeNull();
  const link = shelf.querySelector('a:last-child')!;
  expect(link.textContent).toBe('Next shelf');
  const target = parseZoneVisit(link.getAttribute('href')!)!;
  expect(target.selection).toEqual({ tabs: { shelf: 'shelf-other', second: 'other' } });
  expect(target.cursor).toBeUndefined();
});

test('only approved editorial targets and notes survive a page reread', () => {
  const summary = {
    id: work,
    type: 'schema:Book',
    types: ['schema:Book'],
    label: { value: '歸途', language: 'zh-Hant' },
    creativeWork: true,
    cover: null,
  };
  const entry = { id: 'guide', workId: work, note: { en: 'A quiet ending', 'zh-Hant': '安靜的結局' } };
  const document = {
    root: { props: {} },
    content: [{ type: 'BookEditorial', props: { id: 'editors', section: 'featured', entries: [entry] } }],
  };
  const editorial = (entries: unknown[]) =>
    render({ ...page, document, reads: { r0: { status: 200, body: { entries } } } });
  const visible = editorial([{ ...entry, summary }]);
  expect(visible.querySelector('[data-book-section="editors"]')?.getAttribute('aria-label')).toBe('精選作品');
  expect(visible.body.textContent).toContain('安靜的結局');
  expect(visible.querySelector('[data-book-row="guide"] a')?.getAttribute('href')).toContain('/subjects/' + work);
  for (const entries of [[], [{ ...entry, summary: null }], [{ ...entry, summary: { ...summary, id: concept } }]]) {
    const hidden = editorial(entries);
    expect(hidden.body.textContent).not.toContain('安靜的結局');
    expect(hidden.querySelector('[data-book-row]')).toBeNull();
  }
});

test('saved preview identifies active feed and editorial blocks without copying their response bodies', () => {
  const feed = {
    type: 'BookFeed',
    props: { id: 'latest', title: 'Latest', order: 'latestChapters', source: 'works', limit: 3 },
  };
  const sources = previewSources(
    {
      root: { props: {} },
      content: [
        list('works', 'Works'),
        {
          type: 'ListTabs',
          props: { id: 'tabs', title: 'Chapters', active: 'latest', children: [list('hidden', 'Other'), feed] },
        },
        {
          type: 'BookEditorial',
          props: {
            id: 'picks',
            section: 'featured',
            entries: [{ id: 'pick', workId: work, note: { en: 'Private note' } }],
          },
        },
      ],
    },
    { r0: { status: 200 }, r1: { status: 404 }, r2: { status: 200, body: { entries: ['Private body'] } } },
  );
  expect(sources.map(({ id, available }) => [id, available])).toEqual([
    ['works', true],
    ['latest', false],
    ['picks', true],
  ]);
  expect(sources[1]?.feed).toEqual({ order: 'latestChapters', source: 'works' });
  expect(sources[2]?.section).toBe('featured');
  expect(JSON.stringify(sources)).not.toContain('Private');
});

test('the saved Books preview uses the reader’s approved picks and scoped links', () => {
  const entry = { id: 'first', workId: work, note: { en: 'The long way home' } };
  const document = {
    root: { props: {} },
    content: [{ type: 'BookEditorial', props: { id: 'featured', section: 'featured', entries: [entry] } }],
  };
  const summary = {
    id: work,
    type: 'schema:Book',
    types: ['schema:Book'],
    creativeWork: true,
    cover: null,
    label: { value: 'Home', language: 'en' },
  };
  const preview = (entries: unknown[]) => {
    const received = receiveZonePage({
      ...page,
      classifications: undefined,
      document,
      reads: { r0: { status: 200, body: { entries } } },
    })!;
    const window = new Window({ url: 'https://example.org' });
    window.document.body.innerHTML = renderToStaticMarkup(
      <SavedPreview page={received} route="" locale="en" scope={[]} collections={[]} onEdit={undefined} />,
    );
    return window.document;
  };
  const shown = preview([{ ...entry, summary }]);
  const section = shown.querySelector('[data-book-section="featured"]')!;
  expect(section.textContent).toContain('The long way home');
  expect(section.querySelector('a')?.getAttribute('href')).toContain('/en/zones/' + zoneId + '/subjects/' + work);
  const missing = preview([]);
  expect(missing.querySelector('[data-book-section="featured"]')).toBeNull();
  expect(missing.body.textContent).not.toContain('The long way home');
});

test('the featured carousel positions only admitted rows and restores the exact Work or Collection', () => {
  const first = { id: 'first', workId: work, note: { en: 'First pick' } };
  const second = { id: 'second', workId: concept, collectionId: scheme, note: { en: 'Second pick' } };
  const summary = (id: string) => ({
    id,
    type: 'schema:Book',
    types: ['schema:Book'],
    label: { value: 'Home', language: 'en' },
    creativeWork: true,
    cover: null,
  });
  const document = {
    root: { props: {} },
    content: [{ type: 'BookEditorial', props: { id: 'editors', section: 'featured', entries: [first, second] } }],
  };
  const featured = (collection: unknown) =>
    render({
      ...page,
      document,
      reads: {
        r0: {
          status: 200,
          body: {
            entries: [
              { ...first, summary: summary(work) },
              { ...second, summary: summary(concept), collection },
            ],
          },
        },
      },
    });
  const both = featured({ id: scheme, title: 'Shelf' });
  const slides = [...both.querySelectorAll('[data-slot="carousel-item"]')];
  expect(slides.map((slide) => slide.querySelector('[data-book-row]')?.getAttribute('data-book-row'))).toEqual([
    'first',
    'second',
  ]);
  expect(slides[1]!.getAttribute('aria-label')).toBe(m.bd_feature_position({ position: '2', total: '2' }, { locale }));
  const link = slides[1]!.querySelector('a[data-slot="cover-card-title"]')!;
  const target = new URL(link.getAttribute('href')!, 'https://example.org');
  const back = parseZoneVisit(target.searchParams.get('via')!)!;
  const root = both.body as unknown as HTMLElement;
  expect(restoreZoneFocus(root, back)).toBe(false);
  expect(both.activeElement).toBe(link);
  const collection = slides[1]!.querySelector('a[data-book-target]')!;
  const origin = { section: 'editors', row: 'second', target: '/zh-Hant/collections/' + scheme };
  expect(restoreZoneFocus(root, visit, origin)).toBe(false);
  expect(both.activeElement).toBe(collection);

  const remaining = featured(null);
  expect(remaining.querySelector('[data-slot="carousel"]')).toBeNull();
  expect(remaining.body.textContent).not.toContain('Second pick');
  expect(restoreZoneFocus(remaining.body as unknown as HTMLElement, back)).toBe(true);
  expect(remaining.activeElement).toBe(remaining.querySelector('[data-book-section="editors"]'));
});

test('the guide binds a manuscript chapter to its declared catalogue and preserves the scoped Work return', () => {
  const entry = {
    id: 'opening-night',
    workId: work,
    chapterId: concept,
    catalogueId: scheme,
    note: { en: 'A turning point' },
  };
  const summary = {
    id: work,
    type: 'schema:Book',
    types: ['schema:Book'],
    label: { value: '歸途', language: 'zh-Hant' },
    creativeWork: true,
    cover: null,
  };
  const chapter = {
    ...entry,
    summary,
    title: 'The crossing',
    releaseRevisionId: zoneId,
    occurrenceId: concept,
    language: 'fr',
    targetRevisionId: genre.scheme,
    targetSha256: 'b'.repeat(64),
  };
  const guide = (source: Record<string, unknown>) =>
    render({
      ...page,
      document: {
        root: { props: {} },
        content: [{ type: 'BookEditorial', props: { id: 'editors', section: 'guide', entries: [entry] } }],
      },
      reads: { r0: { status: 200, body: { entries: [{ ...chapter, ...source }] } } },
    });
  const document = guide({ targetDocumentId: work });
  const links = document.querySelectorAll('[data-book-row="opening-night"] a');
  expect(links).toHaveLength(2);
  const href = new URL(links[0]!.getAttribute('href')!, 'https://example.org');
  expect(href.pathname).toBe('/zh-Hant/books/' + scheme + '/read');
  expect(Object.fromEntries(href.searchParams)).toEqual({
    subject: work,
    view: 'chapter',
    release: zoneId,
    occurrence: concept,
    bodyLanguage: 'fr',
    bodyDocument: work,
    bodyRevision: genre.scheme,
    bodySha256: chapter.targetSha256,
  });
  const origin = new URL(links[1]!.getAttribute('href')!, 'https://example.org');
  expect(parseZoneVisit(origin.searchParams.get('via')!)?.focus).toBe('editors.' + work + '.' + entry.id);
  for (const invalid of [
    {},
    { targetDocumentId: work, targetPostId: work },
    { targetDocumentId: scheme },
    { targetDocumentId: work, catalogueId: concept },
    { targetDocumentId: work, occurrenceId: zoneId },
    { targetDocumentId: work, targetRevisionId: undefined },
    { targetDocumentId: work, targetSha256: '' },
  ]) {
    const hidden = guide(invalid);
    expect(hidden.body.textContent).not.toContain(chapter.title);
    expect(hidden.querySelector('[data-book-row] a')).toBeNull();
  }
});

test('an empty feed points to its own filters and clearing them returns to that feed without the cursor', () => {
  const feed = {
    type: 'BookFeed',
    props: { id: 'updates', title: 'Updates', order: 'latestChapters', limit: 3, source: 'works' },
  };
  const group = {
    type: 'ListTabs',
    props: { id: 'activity', title: 'Activity', active: 'more', children: [list('more', 'More'), feed] },
  };
  const tabs = { activity: 'updates' };
  const other = { ...genre, node: 'other' };
  const current = { ...visit, selection: { tabs, filters: [other, tag] }, focus: 'works.' + work };
  const configured = { ...page.document, content: [group, list('other', 'Other'), list('works', 'Books')] };
  const empty = { status: 200, body: { subjects: [], next: null } };
  const input = {
    ...page,
    document: selectListPage(configured, current.selection),
    classifications: [],
    reads: { r0: { status: 200, body: { entries: [] } }, r1: empty, r2: empty },
  };
  const document = render(input, current);
  const section = document.querySelector('[data-book-section="updates"]')!;
  const [source, clear] = section.querySelectorAll('a');
  expect(source!.textContent).toBe(m.bd_scope_applied({ title: 'Books' }, { locale }));
  const controls = document.getElementById(source!.getAttribute('href')!.slice(1))!;
  expect(controls.hasAttribute('data-zone-filters')).toBe(true);
  expect(controls.getAttribute('tabindex')).toBe('-1');
  expect(controls.closest('[data-book-section]')?.getAttribute('data-book-section')).toBe('works');
  expect(clear!.getAttribute('aria-describedby')).toBe(source!.id);
  const cleared = parseZoneVisit(clear!.getAttribute('href')!)!;
  expect(cleared).toEqual({
    locale: visit.locale,
    zoneId,
    target: visit.target,
    selection: { tabs, filters: [other] },
    focus: 'updates',
  });
  const next = render({ ...input, document: selectListPage(configured, cleared.selection) }, cleared);
  expect(restoreZoneFocus(next.body as unknown as HTMLElement, cleared)).toBe(false);
  expect(next.activeElement?.getAttribute('data-book-section')).toBe('updates');
  expect(next.querySelector('[data-book-section="updates"] a')).toBeNull();
});

test('a stale visit, unavailable list or invalid feed row cannot claim a filtered source', () => {
  const feed = {
    type: 'BookFeed',
    props: { id: 'chart', title: 'Chart', order: 'new', limit: 3, source: 'works' },
  };
  const configured = { ...page.document, content: [...page.document.content, feed] };
  const document = selectListPage(configured, visit.selection);
  const reads = { ...page.reads, r1: { status: 200, body: { entries: [] } } };
  for (const input of [
    { document: configured, reads },
    { document, reads: { ...reads, r0: { status: 403, body: null } } },
    { document, reads: { ...reads, r0: { status: 200, body: { subjects: [{ id: work }], next: null } } } },
    { document, reads: { ...reads, r1: { status: 200, body: { entries: [{}] } } } },
  ]) {
    expect(render({ ...page, ...input }).querySelector('[data-book-section="chart"] a[href^="#"]')).toBeNull();
  }
});

test('a BookFeed tab renders the exact review alongside its independent scoped Work destination', () => {
  const feed = {
    type: 'BookFeed',
    props: { id: 'reviews', title: { en: 'Reviews' }, order: 'recentReviews', limit: 3, source: 'works' },
  };
  const group = {
    type: 'ListTabs',
    props: { id: 'activity', title: { en: 'Activity' }, active: 'reviews', children: [feed, list('more', 'More')] },
  };
  const entry = {
    threadId: concept,
    workId: work,
    workTitle: '歸途',
    author: 'Alice',
    excerpt: 'A quiet ending',
    publishedAt: '2026-05-01T13:00:00Z',
  };
  const document = render({
    ...page,
    document: selectListPage({ ...page.document, content: [...page.document.content, group] }, visit.selection),
    reads: { ...page.reads, r1: { status: 200, body: { entries: [entry] } } },
  });
  expect(document.querySelector('[data-book-section="reviews"] a[href="#book-filters-works"]')).not.toBeNull();
  const row = document.querySelector('[data-book-row="' + concept + '"]')!;
  expect(row.textContent).toContain(entry.excerpt);
  const links = row.querySelectorAll('a');
  expect(links[0]?.getAttribute('href')).toContain(concept);
  const origin = new URL(links[1]!.getAttribute('href')!, 'https://example.org');
  expect(origin.pathname).toBe('/zh-Hant/zones/' + zoneId + '/subjects/' + work);
  expect(parseZoneVisit(origin.searchParams.get('via')!)?.focus).toBe('reviews.' + work + '.' + concept);
});

function feedCard(order: string, facts: Record<string, unknown>[], locale = 'zh-Hant') {
  const feed = {
    type: 'BookFeed',
    props: { id: 'chart', title: { en: 'Book chart' }, order, limit: 4, source: 'works' },
  };
  const entries = facts.map((fact, index) => {
    const id = index === 0 ? work : concept;
    const summary = {
      id,
      type: 'schema:Book',
      types: ['schema:Book'],
      label: { value: index === 0 ? '歸途' : '春曉', language: 'zh-Hant' },
      creativeWork: true,
      cover: null,
    };
    return { id, summary, ...fact };
  });
  const document = render(
    {
      ...page,
      document: { ...page.document, content: [...page.document.content, feed] },
      reads: { ...page.reads, r1: { status: 200, body: { entries } } },
    },
    { ...visit, locale },
  );
  return document.querySelector('[data-book-section="chart"]')!;
}

function serialStart(workId: string, startedAt: string) {
  return {
    startedAt,
    startChapter: {
      workId,
      editionId: null,
      catalogueId: scheme,
      occurrenceId: workId === work ? concept : work,
      chapterRole: 'main',
      releasedAt: startedAt,
      title: 'The crossing',
      releaseRevisionId: zoneId,
      language: 'fr',
      ...(workId === work ? { targetDocumentId: work } : { targetPostId: concept }),
      targetRevisionId: genre.scheme,
      targetSha256: 'b'.repeat(64),
    },
  };
}

test('Book cards keep first listing, main-story start and completion dates distinct across locales', () => {
  const listedAt = '2026-10-02T00:00:00.000001Z';
  const startedAt = '2026-10-01T23:59:59Z';
  const completionDay = { year: 2024, month: 2, day: 29 };
  const listed = feedCard('new', [{ listedAt, startedAt }]);
  expect(listed.textContent).toContain('首次上架');
  expect(listed.querySelector('time')?.getAttribute('datetime')).toBe(listedAt);
  expect(listed.textContent).not.toContain(m.book_feed_started({}, { locale }));
  const serial = feedCard('newSerials', [
    { ...serialStart(work, startedAt), chapterCount: 1234 },
    serialStart(concept, startedAt),
  ]);
  const cards = serial.querySelectorAll('[data-slot="cover-card-secondary"]');
  expect(cards).toHaveLength(2);
  for (const [index, card] of [...cards].entries()) {
    const row = card.closest('[data-book-row]')!;
    const occurrence = index === 0 ? concept : work;
    expect(row.getAttribute('data-book-row')).toBe(occurrence);
    expect(row.querySelectorAll('a[data-slot="cover-card-title"]')).toHaveLength(1);
    expect(card.querySelectorAll('a')).toHaveLength(1);
    expect(card.querySelectorAll('button')).toHaveLength(1);
    expect(card.querySelector('button')?.textContent).toContain('The crossing');
    expect(card.querySelector('a button, button a')).toBeNull();
    const link = card.querySelector('a[data-book-target]')!;
    const origin = { section: 'chart', row: occurrence, target: link.getAttribute('data-book-target')! };
    expect(restoreZoneFocus(serial.ownerDocument.body as unknown as HTMLElement, visit, origin)).toBe(false);
    expect(serial.ownerDocument.activeElement).toBe(link);
  }
  expect(cards[0]!.textContent).toContain(m.book_feed_started({}, { locale }));
  expect(cards[0]!.querySelector('time')?.getAttribute('datetime')).toBe(startedAt);
  expect(cards[0]!.textContent).toContain('1,234 章');
  expect(cards[1]!.textContent).not.toMatch(/\d+ 章/u);
  const opening = new URL(cards[0]!.querySelector('a[data-book-target]')!.getAttribute('href')!, 'https://example.org');
  expect(opening.pathname).toBe('/zh-Hant/books/' + scheme + '/read');
  expect(opening.searchParams.get('occurrence')).toBe(concept);
  expect(opening.searchParams.get('release')).toBe(zoneId);
  expect(opening.searchParams.get('bodyDocument')).toBe(work);
  expect(opening.searchParams.get('bodyRevision')).toBe(genre.scheme);
  expect(cards[1]!.querySelector('a[data-book-target]')?.getAttribute('href')).toContain('bodyPost=' + concept);
  expect(feedCard('newSerials', [{ ...serialStart(work, startedAt), chapterCount: 1 }], 'en').textContent).toContain(
    '1 chapter',
  );
  const complete = feedCard('recentlyCompleted', [{ completionDay, startedAt }], 'en');
  expect(complete.querySelector('time')?.getAttribute('datetime')).toBe('2024-02-29');
  expect(complete.textContent).toContain('February 29, 2024');
  expect(complete.textContent).toContain(m.book_feed_completed({}, { locale: 'en' }));
});

test('Top-Rated Completed shows the published Global mean and count, including a real zero, without rescaling votes', () => {
  const scale = { min: 0, max: 20, displayStep: 1 };
  const chart = feedCard('topRatedCompleted', [
    { rating: { mean: 0, count: 5, scale } },
    { rating: { mean: 8.375, count: 1203, scale } },
  ]);
  const cards = chart.querySelectorAll('[data-slot="cover-card-secondary"]');
  expect(cards).toHaveLength(2);
  expect(cards[0]?.textContent).toContain('0 分（滿分 10 分）');
  expect(cards[0]?.textContent).toContain('Global · 5 個評分');
  expect(cards[1]?.textContent).toContain('8.375 分（滿分 10 分）');
  expect(cards[1]?.textContent).toContain('Global · 1,203 個評分');
  const target = new URL(chart.querySelector('a')!.getAttribute('href')!, 'https://example.org');
  expect(parseZoneVisit(target.searchParams.get('via')!)?.focus).toBe('chart.' + work);
});

test('invalid evidence cannot turn a partial Book order into a successful chart or an empty result', () => {
  const listedAt = '2026-10-01T00:00:00Z';
  const scale = { min: 0, max: 20, displayStep: 1 };
  const rating = { mean: 9, count: 5, scale };
  for (const chart of [
    feedCard('new', [{ listedAt }, { listedAt: '2026-02-30T00:00:00Z' }]),
    feedCard('newSerials', [{ ...serialStart(work, listedAt), chapterCount: 0 }]),
    feedCard('newSerials', [{ startedAt: listedAt }]),
    feedCard('newSerials', [serialStart(concept, listedAt)]),
    feedCard('newSerials', [
      { startedAt: listedAt, startChapter: { ...serialStart(work, listedAt).startChapter, chapterRole: 'bonus' } },
    ]),
    feedCard('recentlyCompleted', [{ completionDay: { year: 2026, month: 2 } }]),
    feedCard('topRatedCompleted', [{ rating }, { rating: { ...rating, mean: null, score: 9 } }]),
    feedCard('topRatedCompleted', [{ rating: { ...rating, count: 4 } }]),
    feedCard('topRatedCompleted', [{ rating: { ...rating, mean: 11 } }]),
    feedCard('topRatedCompleted', [{ rating: { ...rating, scale: null } }]),
  ]) {
    expect(chart.querySelector('[data-page-read-state="unavailable"]')).not.toBeNull();
    expect(chart.querySelector('[data-slot="cover-card-title"]')).toBeNull();
    expect(chart.querySelector('[data-slot="retry"]')?.getAttribute('href')).toBe(zoneVisitHref(visit));
  }
  const empty = feedCard('new', []);
  expect(empty.querySelector('[data-page-read-state]')).toBeNull();
  expect(empty.querySelector('p')?.textContent).toBeTruthy();
});

test('a changed account cannot inherit a mounted Books window, even on return to the original account', async () => {
  const window = new Window({ url: 'https://example.org' + zoneVisitHref(visit) });
  const restore = installDomGlobals({ window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const client = new QueryClient();
  const signIn = (subject: string) =>
    client.setQueryData(sessionQueryKey, { state: 'signed-in', subject, csrfToken: null });
  const open = (reader: string) =>
    root.render(
      <QueryClientProvider client={client}>
        <ZoneReadBoundary
          initial={{ kind: 'page', page: receiveZonePage(page)!, reader }}
          request={{ id: zoneId, locale, target: { route: '' }, credentialMode: 'session' }}
        >
          {() => <a href={zoneVisitHref(visit)}>Current books</a>}
        </ZoneReadBoundary>
      </QueryClientProvider>,
    );
  try {
    signIn('alice');
    await act(async () => open('alice'));
    expect(host.textContent).toContain('Current books');
    await act(async () => {
      signIn('bob');
      signIn('alice');
    });
    expect(host.textContent).not.toContain('Current books');
    expect(host.querySelector('[data-route-retry]')).not.toBeNull();
    await act(async () => open('bob'));
    expect(host.textContent).not.toContain('Current books');
    await act(async () => open('alice'));
    expect(host.textContent).toContain('Current books');
    await act(async () => {
      client.setQueryData(sessionQueryKey, { state: 'signed-out', subject: null, csrfToken: null });
    });
    expect(host.textContent).not.toContain('Current books');
  } finally {
    await act(async () => root.unmount());
    client.clear();
    restore();
    await window.happyDOM.close();
  }
});

test('a Books page with no eligible terms retires links and sample portals before a persisted return', async () => {
  const scoped = receiveZonePage({
    ...page,
    document: { ...page.document, content: [list('works', 'Books'), list('later', 'Read later')] },
    classifications: [],
  })!;
  const first: ZoneVisit = { locale: 'zh-Hant', zoneId, target: { kind: 'route', route: '' } };
  expect(bookPageContext(scoped, first)).toBeDefined();
  const current = { ...visit, focus: 'works.' + work };
  const context = bookPageContext(scoped, current)!;
  const window = new Window({ url: 'https://example.org' + zoneVisitHref(current) });
  const restoreDomGlobals = installDomGlobals({ window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.body.appendChild(document.createElement('div'));
  const portal = document.body.appendChild(document.createElement('div'));
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(host);
  let reloads = 0;
  Object.defineProperty(window.location, 'reload', { configurable: true, value: () => reloads++ });
  // Happy-dom supplies the transition inputs. This covers the handler, not Chromium's cache eligibility.
  const dispatch = (type: 'pagehide' | 'pageshow', persisted: boolean, isTrusted: boolean) => {
    const event = new window.Event(type);
    Object.defineProperties(event, { persisted: { value: persisted }, isTrusted: { value: isTrusted } });
    window.dispatchEvent(event);
  };
  try {
    await act(async () => {
      root.render(
        <ZoneReadingPage page={scoped} visit={current}>
          <ZoneReadingSections
            page={scoped}
            visit={current}
            nodes={context.nodes}
            sections={[]}
            multipleLists
            readableLists={new Set(['works', 'later'])}
          >
            <div data-book-section="works" tabIndex={-1}>
              <a href="/old-review">Old review</a>
            </div>
            <div data-book-section="later" tabIndex={-1}>
              Read later
            </div>
            {createPortal(<p>Old sample</p>, portal)}
          </ZoneReadingSections>
        </ZoneReadingPage>,
      );
    });
    const menu = host.querySelector<HTMLDetailsElement>('[data-zone-index] details')!;
    const jump = menu.querySelectorAll('a')[1]!;
    expect(parseZoneVisit(jump.getAttribute('href')!)).toEqual({ ...current, focus: 'later' });
    menu.open = true;
    act(() => jump.click());
    expect(menu.open).toBe(false);
    expect(document.activeElement?.getAttribute('data-book-section')).toBe('later');
    expect(window.location.pathname + window.location.search).toBe(zoneVisitHref(current));
    act(() => {
      dispatch('pagehide', false, true);
      dispatch('pageshow', false, true);
      dispatch('pagehide', true, false);
      dispatch('pageshow', true, false);
    });
    expect(host.textContent).toContain('Old review');
    expect(portal.textContent).toContain('Old sample');
    expect(reloads).toBe(0);
    act(() => {
      dispatch('pagehide', true, true);
      expect(host.querySelector('[data-zone-index]')).toBeNull();
      expect(host.querySelector('a[href="/old-review"]')).toBeNull();
      expect(portal.textContent).toBe('');
    });
    expect(reloads).toBe(0);
    act(() => dispatch('pageshow', true, true));
    expect(reloads).toBe(1);
    expect(host.textContent).not.toContain('Old review');
    expect(portal.textContent).toBe('');
    expect(host.querySelector('[data-slot="retry"]')?.getAttribute('href')).toBe(zoneVisitHref(current));

    // A newly admitted page may show its own rows. The previously frozen children never reappear.
    const fresh = bookPageContext(receiveZonePage({ ...page, classifications: [] })!, first)!;
    await act(async () =>
      root.render(
        <ZoneReadingPage page={fresh.page} visit={first}>
          Current books
        </ZoneReadingPage>,
      ),
    );
    expect(host.textContent).toContain('Current books');
    expect(portal.textContent).toBe('');
  } finally {
    await act(async () => root.unmount());
    restoreDomGlobals();
    await window.happyDOM.close();
  }
});

test('the Hero count follows the exact filtered list across different page sizes, without forwarding a cursor', () => {
  const works = list('works', 'All books');
  const unit = { en: 'Books', 'zh-Hant': '書籍' };
  const section = {
    type: 'Section',
    props: {
      id: 'browse',
      title: 'Browse',
      moreRoute: 'all',
      children: [{ ...works, props: { ...works.props, statisticLabel: unit } }],
    },
  };
  const input = {
    ...page,
    zone: { ...page.zone, navigation: [{ route: '' }, { route: 'all' }] },
    document: { ...page.document, content: [section] },
  };
  const visible = {
    ...book,
    summary: { id: book.id, type: book.type, types: [book.type], label: null, creativeWork: true, cover: null },
  };
  const hint = { section: 'browse', node: 'works', route: 'all' };
  const exact = { count: 7, relation: 'exact' };
  const body = { subjects: [visible], next: 'later', bookContinuation: hint, zoneStatistic: exact };
  const statistic = (data: unknown, status = 200) =>
    render({ ...input, reads: { r0: { status, body: data } } }).querySelector('[data-zone-statistic]');
  const count = statistic(body)!;
  expect(count.getAttribute('aria-label')).toBe('7 書籍');
  expect(parseZoneVisit(count.getAttribute('href')!)).toEqual({
    locale,
    zoneId,
    target: { kind: 'route', route: 'all' },
    selection: { filters: [tag] },
    focus: 'works',
  });
  const local = statistic({ ...body, bookContinuation: { ...hint, route: 'unrelated' } })!;
  const address = new URL(local.getAttribute('href')!, 'https://example.org');
  expect(address.pathname).toBe('/zh-Hant/zones/' + zoneId);
  expect(address.searchParams.get('cursor')).toBeNull();
  expect(address.hash).toBe('#works-title');
  expect(
    statistic({ ...body, next: null, subjects: [], zoneStatistic: { ...exact, count: 0 } })?.getAttribute('aria-label'),
  ).toBe('0 書籍');
  for (const zoneStatistic of [
    undefined,
    { ...exact, relation: 'lower_bound' },
    { ...exact, count: -1 },
    { ...exact, count: 0 },
    { ...exact, count: 2.5 },
  ])
    expect(statistic({ ...body, zoneStatistic })).toBeNull();
  expect(statistic({ ...body, subjects: [book] })).toBeNull();
  expect(statistic(body, 403)).toBeNull();
  expect(statistic({ ...body, next: visit.cursor })).toBeNull();
  expect(render({ ...page, reads: { r0: { status: 200, body } } }).querySelector('[data-zone-statistic]')).toBeNull();
});
