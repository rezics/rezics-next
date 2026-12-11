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
  const next = parseZoneVisit(terms[1]!.getAttribute('href')!);
  expect(next?.selection?.filters).toEqual([tag, genre]);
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
  const link = document.querySelector('[data-book-section="shelf"] nav a:last-child')!;
  expect(link.textContent).toBe('Next shelf');
  const target = parseZoneVisit(link.getAttribute('href')!)!;
  expect(target.selection).toEqual({ tabs: { shelf: 'shelf-other', second: 'other' } });
  expect(target.cursor).toBeUndefined();
});
