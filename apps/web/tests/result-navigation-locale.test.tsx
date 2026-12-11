import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { getLocale, setLocale } from '../src/paraglide/runtime.js';
import { ResultKindNavigation } from '../src/search/result-kind-navigation';
import type { SearchLoaderDeps } from '../src/search/search-params';
import { SearchSort } from '../src/search/sort';

const state: SearchLoaderDeps = {
  query: 'Reader',
  type: 'schema:Book',
  facets: { 'schema:genre': ['mystery'] },
  cursor: 'old-hit-cursor',
  sort: 'rating',
  kinds: ['schema:Book', 'catalogue:Manga'],
  languages: ['ja', 'en'],
};

test('search controls use their supplied locale for interface copy and preserve reader inputs', () => {
  const previousLocale = getLocale();
  const locale = 'zh-Hant';
  const messageLocale = { locale: locale as never };
  setLocale('en');
  try {
    const sortHtml = renderToStaticMarkup(
      createElement(SearchSort, {
        sort: 'rating',
        locale,
        query: state.query,
        type: state.type,
        facets: state.facets,
        state,
      }),
    );
    const sortLabel = m.search_sort_label({}, messageLocale);
    expect(m.search_sort_label()).not.toBe(sortLabel);
    expect(sortHtml).toContain(sortLabel);
    expect(sortHtml).toContain(m.search_sort_relevance({}, messageLocale));
    expect(sortHtml).toContain(m.search_sort_rating({}, messageLocale));
    expect(sortHtml).toContain(m.search_reader_rating_help_title({}, messageLocale));
    expect(sortHtml).toContain(m.rating_public_ordering({}, messageLocale));
    expect(sortHtml).toContain(m.search_sort_submit_button({}, messageLocale));
    expect(sortHtml).toContain('action="/zh-Hant/search"');
    expect(sortHtml).toContain(`for="${sortHtml.match(/<select\b[^>]*\bid="([^"]+)"/)![1]}"`);
    expect(
      [...sortHtml.matchAll(/<input\b([^>]*type="hidden"[^>]*)>/g)].map(([, attrs]) => [
        attrs!.match(/\bname="([^"]+)"/)![1],
        attrs!.match(/\bvalue="([^"]*)"/)![1],
      ]),
    ).toEqual([
      ['kinds', 'schema:Book'],
      ['kinds', 'catalogue:Manga'],
      ['language', 'ja'],
      ['language', 'en'],
      ['q', 'Reader'],
      ['type', 'schema:Book'],
      ['f.schema:genre', 'mystery'],
    ]);

    const navigationHtml = renderToStaticMarkup(
      createElement(ResultKindNavigation, {
        state,
        locale,
        kinds: {
          values: [
            { id: 'schema:Book', labels: { en: 'Book' }, icon: 'book' },
            { id: 'catalogue:Manga', labels: { en: 'Manga' }, icon: 'book' },
          ],
          next: null,
        },
      }),
    );
    const labelId = navigationHtml.match(/<nav\b[^>]*aria-labelledby="([^"]+)"/)![1];
    expect(navigationHtml).toContain(`id="${labelId}"`);
    expect(navigationHtml).toContain(m.search_result_kinds({}, messageLocale));
    expect(navigationHtml).not.toContain('aria-current=');
    expect(navigationHtml).not.toContain('<details');
    const localizedLabels = [...navigationHtml.matchAll(/<span\b[^>]*\blang="([^"]+)"[^>]*>([^<]*)<\/span>/g)].map(
      ([, language, label]) => [language, label],
    );
    expect(localizedLabels).toEqual([
      [locale, m.search_kind_navigation_all({}, messageLocale)],
      ['en', 'Book'],
      ['en', 'Manga'],
    ]);
    expect(navigationHtml).toContain(m.search_kind_navigation_selected({ kinds: 'Book, Manga' }, messageLocale));
    expect(navigationHtml).toContain(m.search_kind_navigation_more({}, messageLocale));
    expect(
      [...navigationHtml.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(([, href]) => href!.replaceAll('&amp;', '&')),
    ).toEqual([
      '/zh-Hant/search?type=schema%3ABook&sort=rating&language=ja&language=en&f.schema%3Agenre=mystery&q=Reader',
      '/zh-Hant/search?type=schema%3ABook&sort=rating&kinds=schema%3ABook&language=ja&language=en&f.schema%3Agenre=mystery&q=Reader',
      '/zh-Hant/search?type=schema%3ABook&sort=rating&kinds=catalogue%3AManga&language=ja&language=en&f.schema%3Agenre=mystery&q=Reader',
    ]);
  } finally {
    setLocale(previousLocale);
  }
});

test('SSR keeps admitted shortcuts and the current type visible, with other exact links in one disclosure', () => {
  const locale = 'fr';
  const longLabel = 'Édition illustrée pour la jeunesse et les jeunes adultes';
  const kinds = {
    values: [
      { id: 'schema:Event', labels: { fr: 'Événement' }, icon: 'calendar' },
      { id: 'schema:Person', labels: { fr: 'Personne' }, icon: 'person' },
      { id: 'account', labels: { fr: 'Compte' }, icon: 'account' },
      { id: 'schema:Book', labels: { fr: 'Livre' }, icon: 'book' },
      { id: 'catalogue:Edition', labels: { fr: longLabel }, icon: 'book' },
    ],
    omitted: [{ id: 'review', labels: { fr: 'Avis' }, state: 'unavailable' as const }],
    next: 'private-kind-cursor',
  };
  const render = (selected?: string[]) =>
    renderToStaticMarkup(<ResultKindNavigation state={{ ...state, kinds: selected }} locale={locale} kinds={kinds} />);
  const html = render();
  const [direct, other] = html.split('<details');
  expect(direct!.match(/<a\b/g)).toHaveLength(4);
  for (const text of ['Livre', 'Compte', 'Personne']) expect(direct).toContain(text);
  expect(other).toContain(m.rw_search_other_types({}, { locale }));
  expect(other).toContain(longLabel);
  expect(other).toContain('kinds=catalogue%3AEdition');
  expect(other).toContain('Événement');
  for (const text of ['Avis', 'private-kind-cursor', 'old-hit-cursor', 'role="tab', '<button', '<input'])
    expect(html).not.toContain(text);

  const promoted = render(['catalogue:Edition']);
  const active = promoted.split('<details')[0]!.match(/<a\b[^>]*aria-current="page"[^>]*>.*?<\/a>/g);
  expect(active).toHaveLength(1);
  expect(active![0]).toContain(longLabel);
  expect(promoted.match(/kinds=catalogue%3AEdition/g)).toHaveLength(1);
});

test('missing metadata offers no invented types and still permits clearing an exact selection', () => {
  const render = (kinds?: string[]) =>
    renderToStaticMarkup(<ResultKindNavigation state={{ ...state, kinds }} locale="en" />);
  expect(render()).toBe('');
  const html = render(['catalogue:Atlas']);
  expect(html.match(/<a\b/g)).toHaveLength(2);
  expect(html).toContain('kinds=catalogue%3AAtlas');
  expect(html).toContain('aria-current="page"');
  expect(html).not.toContain('<details');
});
