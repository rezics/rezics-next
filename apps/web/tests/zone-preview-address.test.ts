import { expect, test } from 'bun:test';
import { m } from '../src/paraglide/messages.js';
import { distinctWorks, previewStatistic } from '../src/zones/previews/catalogue-population';
import type { SamplePage } from '../src/zones/previews/sample-page';
import { sampleHomeLink, sampleMenu, sampleVisit, shelfDestinationHref } from '../src/zones/previews/address';

const software = {
  slug: 'software',
  home: { tabs: [{ id: 'popular' }], collection: { tabs: [{ id: 'emulators' }] } },
} as const;
const desktop = { path: 'tools', label: 'Desktop', search: { platform: 'desktop' } };

test('a local preview shelf survives narrowing and paging without importing the destination filters', () => {
  const state = 'tab=popular&collection=emulators&tabPage=2&collectionPage=3';
  const home = sampleVisit('zh-Hant', software, '', state);
  const target = shelfDestinationHref(home, desktop, 'entry-section-platform');
  expect(target).toBe(`/zh-Hant/zones/preview/software/tools?${state}&shelf=entry-section-platform&platform=desktop`);
  const visit = sampleVisit(
    'zh-Hant',
    software,
    'tools',
    new URL(target, 'https://example.test').search + '&page=9&q=song',
  );
  expect(sampleHomeLink(visit).href).toBe(`/zh-Hant/zones/preview/software?${state}#entry-section-platform`);
});

test('a link into another Zone carries its own query only and never shares a current marker', () => {
  const games = { zone: 'games', path: 'tools', label: 'Games', search: { platform: 'desktop' } };
  const visit = sampleVisit('fr', software, 'tools', 'tab=popular&tabPage=2&platform=desktop');
  expect(shelfDestinationHref(visit, games, 'entry-section-collection')).toBe(
    '/fr/zones/preview/games/tools?platform=desktop',
  );
  const menu = sampleMenu([{ label: 'Browse', links: [{ label: 'Tools', path: 'tools' }, games, desktop] }], visit);
  expect(menu.flatMap((group) => group.children.filter((link) => link.current).map((link) => link.label))).toEqual([
    'Desktop',
  ]);
});

test('return links reject foreign controls, arbitrary fragments and ambiguous shelf values', () => {
  for (const shelf of [
    'https://example.test',
    'entry-work-outside',
    'entry-section-../',
    'entry-section-tab&shelf=second',
  ]) {
    const visit = sampleVisit(
      'de',
      software,
      'tools',
      `tab=other&tabPage=0&collectionPage=1.2&serial=chapters&completed=top-rated&shelf=${shelf}`,
    );
    expect(sampleHomeLink(visit).href).toBe('/de/zones/preview/software');
  }
  const visit = sampleVisit(
    'de',
    { slug: 'books', home: { tabs: [] } },
    'works',
    'serial=chapters&completed=top-rated&tabPage=9&collection=emulators',
  );
  expect(sampleHomeLink(visit).href).toBe('/de/zones/preview/books?serial=chapters&completed=top-rated');
});

test('repeated menu destinations have one current marker and keep only the local home selection', () => {
  const visit = sampleVisit('ja', software, 'tools', 'tab=popular&platform=desktop&q=Framecast');
  const menu = sampleMenu(
    [
      { label: 'Browse', links: [desktop] },
      { label: 'By device', links: [desktop] },
    ],
    visit,
  );
  const links = menu.flatMap((group) => group.children);
  expect(links.map((link) => link.current)).toEqual([true, false]);
  expect(links[0]?.href).toBe('/ja/zones/preview/software/tools?tab=popular&platform=desktop');
});

test('one book can have multiple route keys and separate books can have identical titles', () => {
  const work = { id: 'first', subjectId: 'canonical', title: 'The same title' };
  const another = { ...work, subjectId: 'second', id: 'another' };
  expect(distinctWorks([work, { ...work, id: 'alias' }, another])).toEqual([work, another]);
});

test('the preview count opens only its complete local catalogue without retaining a page, filters or tab', () => {
  const primary = { id: 'tool', title: 'Editor', creator: '', category: '', summary: '', intent: '', modes: [] };
  const works = distinctWorks([primary, primary, { ...primary, id: 'other' }]);
  const catalogue = {
    path: 'tools',
    title: 'All Applications',
    works,
    description: '',
    intent: { label: '', options: [] },
  };
  const page = { title: catalogue.title, catalogue, render: () => null };
  const pages = new Map<string, SamplePage>([['tools', page]]);
  const zone = { ...software, pages, home: { ...software.home, catalogue: 'tools' } };
  const visit = sampleVisit('zh-Hant', zone, 'tasks/edit-audio', 'tab=popular&q=editor&platform=mobile&page=2');
  expect(previewStatistic(zone, visit)).toEqual({
    count: 2,
    label: m.zone_statistic_applications({}, { locale: 'zh-Hant' }),
    href: '/zh-Hant/zones/preview/software/tools',
    locale: 'zh-Hant',
    lang: 'zh-Hant',
  });
  pages.set('tools', { ...page, catalogue: { ...catalogue, works: [] } });
  expect(previewStatistic(zone, visit)?.count).toBe(0);
  pages.set('tools', { ...page, catalogue: { ...catalogue, fixedFilters: { mode: 'stream' } } });
  expect(previewStatistic(zone, visit)).toBeUndefined();
  pages.set('tools', { ...page, catalogue: { ...catalogue, path: 'other' } });
  expect(previewStatistic(zone, visit)).toBeUndefined();
  pages.clear();
  expect(previewStatistic(zone, visit)).toBeUndefined();
});
