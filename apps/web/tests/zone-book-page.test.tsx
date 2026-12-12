import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { receiveZonePage } from '../src/zones/receive';
import { disclosedZoneListReturn, parseZoneVisit, zoneVisitHref, type ZoneVisit } from '../src/zones/visit';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { ZoneComposedPage } = await import('../src/zones/page');
const { restoreBookFocus } = await import('../src/zones/book-page');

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
const visit: ZoneVisit = {
  locale: 'zh-Hant',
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

test('a localized Zone term refines its own native list, with a current-page and row return', () => {
  const document = render(page);
  const links = [...document.querySelectorAll('[data-book-section="works"] [role="group"] a')];
  const terms = links.filter((link) => link.textContent === '家庭');
  expect(terms).toHaveLength(2);
  expect(terms[0]!.getAttribute('aria-current')).toBe('true');
  const clear = document.querySelector('[data-zone-filters] > a')!;
  const cleared = parseZoneVisit(clear.getAttribute('href')!);
  expect(cleared?.zoneId).toBe(zoneId);
  expect(cleared?.cursor).toBeUndefined();
  expect(cleared?.selection?.filters).toBeUndefined();
  const next = parseZoneVisit(terms[1]!.getAttribute('href')!);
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
  expect(restoreBookFocus(root, returning)).toBe(false);
  expect(document.activeElement).toBe(card);
  card.remove();
  expect(restoreBookFocus(root, returning)).toBe(true);
  expect(document.activeElement?.getAttribute('data-book-section')).toBe('works');
});

test('a denied slot cannot advertise terms, row destinations or navigation from an old window', () => {
  const document = render({ ...page, reads: { r0: { status: 403, body: null } } });
  expect(document.body.textContent).not.toContain('家庭');
  expect(document.querySelector('[data-zone-filters]')).toBeNull();
  expect(document.querySelector('a[data-slot="cover-card-title"]')).toBeNull();
  expect(document.querySelector('[data-slot="next-page"]')).toBeNull();
  expect(receiveZonePage({ ...page, classifications: [{ ...tag, label: '家庭', count: 8 }] })).toBeUndefined();
});

test('only the admitted tab list renders, preserving the other tab selection on activation', () => {
  const group = (id: string, active: string) => ({
    type: 'BookTabs',
    props: { id, title: { en: id }, active, children: [list(active, active), list(id + '-other', 'Next ' + id)] },
  });
  const current: ZoneVisit = { ...visit, selection: { tabs: { shelf: 'works', second: 'other' } } };
  const document = render(
    { ...page, document: { root: { props: {} }, content: [group('shelf', 'works'), group('second', 'other')] } },
    current,
  );
  expect(document.querySelectorAll('[data-slot="type-list"]')).toHaveLength(2);
  const shelf = document.querySelector('[data-book-section="shelf"] nav')!;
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
  expect(visible.body.textContent).toContain('安靜的結局');
  expect(visible.querySelector('[data-book-row="guide"] a')?.getAttribute('href')).toContain('/subjects/' + work);
  for (const entries of [[], [{ ...entry, summary: null }], [{ ...entry, summary: { ...summary, id: concept } }]]) {
    const hidden = editorial(entries);
    expect(hidden.body.textContent).not.toContain('安靜的結局');
    expect(hidden.querySelector('[data-book-row]')).toBeNull();
  }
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

test('a BookFeed tab renders the exact review alongside its independent scoped Work destination', () => {
  const feed = {
    type: 'BookFeed',
    props: { id: 'reviews', title: { en: 'Reviews' }, order: 'recentReviews', limit: 3, source: 'works' },
  };
  const group = {
    type: 'BookTabs',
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
    document: { ...page.document, content: [...page.document.content, group] },
    reads: { ...page.reads, r1: { status: 200, body: { entries: [entry] } } },
  });
  const row = document.querySelector('[data-book-row="' + concept + '"]')!;
  expect(row.textContent).toContain(entry.excerpt);
  const links = row.querySelectorAll('a');
  expect(links[0]?.getAttribute('href')).toContain(concept);
  const origin = new URL(links[1]!.getAttribute('href')!, 'https://example.org');
  expect(origin.pathname).toBe('/zh-Hant/zones/' + zoneId + '/subjects/' + work);
  expect(parseZoneVisit(origin.searchParams.get('via')!)?.focus).toBe('reviews.' + work + '.' + concept);
});
