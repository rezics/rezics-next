import { expect, spyOn, test } from 'bun:test';
import { createElement } from 'react';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createKernelClient } from '@rezics/client';
import { renderedDocument } from './support/rendered-document';
import { m } from '../src/paraglide/messages.js';
import { subjectHref, subjectViewHref } from '../src/subject/subject-href';
import { createFakeKernelFetch, type Fixtures } from '../src/kernel/fake.ts';
import fixtures from '../src/kernel/fixtures.json';
import { subjectPageMessages, viewTabLabels } from '../src/features/pages/route-support';
import { formatCount } from '../src/features/count';
import { readRelationsPage, RelationsView } from '../src/features/pages/relations-view.tsx';
import { PlainLink } from '../src/features/pages/shared.tsx';
import { loadViewPages, SubjectFrame, subjectFrame, SubjectViewPage } from '../src/features/pages/subject-frame.tsx';
import { subjectBody } from '../src/features/pages/subject-read';
import { bookShowcasePage } from '../src/kernel/fake/book-showcase';
import { book, bookEditions, bookRealm, bookSubjectRead, bookId } from '../src/kernel/fixtures/book-showcase';
import { explainSubjectSources } from '../src/features/catalogue/subject-sources';
import type { SubjectPageData } from '../src/features/pages/subject.tsx';
import { subjectTabs } from '../src/features/pages/views.ts';
import { defaultReader } from '../src/subject/reader.ts';
import { renderSubject } from './helpers/subject-render';

const kokoro = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const sent: string[] = [];
const local = createFakeKernelFetch({ ...fixtures, types: bundledRelease.types } as unknown as Fixtures);
const client = createKernelClient('https://kernel.invalid', {
  fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    sent.push(`${request.method} ${new URL(request.url).pathname}`);
    return local(request);
  }) as typeof fetch,
});
const messages = subjectPageMessages('en');
const labels = viewTabLabels();
const coverLabels = { withheld: 'Withheld', reveal: 'Reveal', credit: 'Credit', via: 'via' };
const overviewHref = subjectHref(book, 'en').href;

const frameFor = (page: SubjectPageData, view: Parameters<typeof SubjectFrame>[0]['view'], activeTab?: 'questions') => {
  const frame = subjectFrame(page, 'en');
  if (!frame) throw new Error('expected a frame');
  return createElement(SubjectFrame, {
    frame,
    realm: page.context?.population.kind === 'realm' ? page.context.population.id : undefined,
    locale: 'en',
    link: PlainLink,
    reader: defaultReader,
    coverLabels,
    unlabelled: 'Unlabelled subject',
    typeLabel: 'Book',
    tabs: subjectTabs(page),
    tabLabels: labels,
    view,
    ...(activeTab ? { activeTab } : {}),
  });
};

const sequel = { id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02', label: 'The second atlas' };
function viewDocument(overview: SubjectPageData, view: Parameters<typeof SubjectFrame>[0]['view']) {
  const currentHref = subjectViewHref(book, 'en', view);
  const frame = frameFor(overview, view);
  const content =
    view === 'relations'
      ? createElement(RelationsView, {
          locale: 'en',
          subject: book,
          frame,
          currentHref,
          data: {
            property: null,
            body: {
              links: [
                {
                  subject: sequel.id,
                  label: sequel.label,
                  property: 'wdt:P155',
                  statement: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e22',
                  type: 'schema:Book',
                  summary: { id: sequel.id, type: 'schema:Book', label: { value: sequel.label, language: 'en' } },
                },
              ],
              count: { value: 5, exact: true },
              next: 'more-sequels',
            },
          },
          relations: { 'wdt:P155': { label: 'Sequel', group: 'order', symmetric: false } },
          value: {
            locale: 'en',
            link: PlainLink,
            reader: defaultReader,
            labels: { spoilerShow: 'Show', documentSpoiler: 'Reveal', cover: coverLabels },
            unlabelled: messages.unlabelled,
            spoilerShow: 'Show',
          },
        })
      : createElement(SubjectViewPage, {
          page: bookShowcasePage(book.id, view),
          detailIdentity: subjectBody(overview),
          subjectLabel: book.label,
          currentHref,
          locale: 'en',
          messages,
          view,
          frame,
          label: labels.names[view],
          renderJsonLd: false,
        });
  return renderSubject(content, currentHref).then(renderedDocument);
}

test('publication history keeps editing out of the text and only its selected candidate in Sources', async () => {
  const page = await viewDocument(bookShowcasePage(), 'details');
  const history = page.querySelector('#detail-history')!;
  expect(history.textContent).toContain('new foldout map of the harbour');
  expect(page.querySelectorAll('[data-slot="subject-contribute"]')).toHaveLength(1);
  expect(page.querySelector('[data-slot="subject-encyclopedia"] a[href*="/authored"]')).toBeNull();
  const read = bookSubjectRead(book.id);
  const selected = read.subject.statements['rezics:history']![0]!;
  const other = { ...selected, id: bookId(999999) };
  const statements = { ...read.subject.statements, 'rezics:history': [other, selected] };
  const sources = explainSubjectSources({ ...read, subject: { ...read.subject, statements } }, 'en');
  expect(
    sources.fields.find(({ property }) => property === 'rezics:history')?.facts.map((fact) => fact.statement),
  ).toEqual([selected.id]);
});

test('Details offers one authored chooser and preserves the reading section through a Realm visit', async () => {
  const menu = spyOn(await import('@rezics/ui/menu'), 'Menu');
  try {
    for (const realm of [undefined, bookRealm]) {
      const overview = bookShowcasePage(book.id, 'overview', realm ? { realm } : {});
      const returnHref = `${overviewHref}/details${realm ? `?realm=${realm}` : ''}#detail-history`;
      menu.mockClear();
      await renderSubject(frameFor(overview, 'details'), returnHref);
      const contributions = menu.mock.calls.filter(([props]) => props.title === m.contribute_title());
      expect(contributions).toHaveLength(1);
      const entries = contributions[0]![0].entries!;
      const edits = entries.flatMap((item) =>
        item.type === 'submenu' && item.label === m.contribute_edit() ? item.entries : [],
      );
      const links = edits.flatMap((item) =>
        item.type === 'link' && item.label === m.authored_title() ? [item.href] : [],
      );
      expect(links).toHaveLength(1);
      const target = new URL(links[0]!, 'https://site.test');
      expect(target.pathname).toBe(`${overviewHref}/authored`);
      expect([...target.searchParams.keys()]).toEqual(['origin']);
      expect(JSON.parse(target.searchParams.get('origin')!)).toEqual({
        subject: book.id,
        context: overview.context!.id,
        ...(realm ? { realm } : {}),
        locale: 'en',
        returnHref,
      });
      if (realm) {
        expect(entries).toHaveLength(1);
        expect(edits).toHaveLength(1);
      }
    }
  } finally {
    menu.mockRestore();
  }
});

test('named book views keep a linked identity without a second directory for the overview tabs', async () => {
  const overview = bookShowcasePage();
  const tabs = subjectTabs(overview);
  expect(tabs.some((tab) => tab.view === 'relations')).toBe(true);
  for (const { view } of tabs) {
    if (view === 'overview') continue;
    const document = await viewDocument(overview, view);
    const header = document.querySelector('[data-slot="subject-frame"] header')!;
    const titles = [...document.querySelectorAll('a')].filter(
      (link) => link.textContent?.trim() === book.label && link.getAttribute('href') === overviewHref,
    );
    expect(titles).toHaveLength(1);
    expect(header.contains(titles[0]!)).toBe(true);
    expect(titles[0]!.closest('details')).toBeNull();
    expect(header.querySelector('[data-slot="cover"]')).not.toBeNull();
    const headings = document.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(headings[0]!.textContent?.trim()).toBeTruthy();
    expect(header.compareDocumentPosition(headings[0]!) & 4).toBeTruthy();
    const tools = document.querySelector<HTMLDetailsElement>('details[data-slot="subject-tools"]')!;
    expect(tools.open).toBe(false);
    expect(tools.querySelector('summary')?.textContent).toContain(m.rw_subject_nav_tools());
    expect(tools.querySelector('[lang="ja"]')?.textContent).toBe('借りた日々の地図帳');
    expect(tools.textContent).toContain('Book');
    expect(tools.textContent).toContain('2014-09-18');
    if (view === 'relations') {
      expect(headings[0]!.textContent).toBe(m.subject_relations());
      expect(document.querySelector('[data-slot="view-heading"] [data-slot="count"]')?.textContent).toBe('5');
      const link = document.querySelector('[data-group="order"] a')!;
      expect(link.textContent).toContain(sequel.label);
      expect(link.getAttribute('href')).toStartWith(subjectHref(sequel, 'en').href);
      expect(document.querySelector('[data-slot="next-page"]')?.getAttribute('href')).toBe(
        `${overviewHref}/relations?cursor=more-sequels`,
      );
    }
    if (view === 'contents' || view === 'reviews' || view === 'relations') {
      expect(tools.querySelector('[data-slot="view-tabs"]')).toBeNull();
      continue;
    }
    const nav = tools.querySelector('nav[data-slot="view-tabs"]')!;
    expect(nav.getAttribute('aria-label')).toBe(labels.views);
    expect(nav.querySelectorAll('a')).toHaveLength(tabs.length);
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    for (const tab of tabs) {
      const link = nav.querySelector(`a[href="${subjectViewHref(book, 'en', tab.view)}"]`)!;
      expect(link.textContent).toContain(labels.names[tab.view]);
      expect(link.getAttribute('aria-current')).toBe(view === tab.view ? 'page' : null);
      if (tab.count) expect(link.querySelector('[data-slot="count"]')?.textContent).toBe(formatCount(tab.count, 'en'));
    }
  }
});

test('a Realm Book editions view owns its page heading and retains the native edition link', async () => {
  const overview = bookShowcasePage(book.id, 'overview', { realm: bookRealm });
  const page = bookShowcasePage(book.id, 'editions', { realm: bookRealm });
  const currentHref = subjectViewHref(book, 'en', 'editions', `realm=${bookRealm}`);
  const document = renderedDocument(
    await renderSubject(
      createElement(SubjectViewPage, {
        page,
        detailIdentity: subjectBody(overview),
        subjectLabel: book.label,
        currentHref,
        locale: 'en',
        messages,
        view: 'editions',
        frame: frameFor(overview, 'editions'),
        label: labels.names.editions,
        renderJsonLd: false,
      }),
      currentHref,
    ),
  );
  expect([...document.querySelectorAll('h1')].map((h) => h.textContent)).toEqual([labels.names.editions]);
  const edition = bookEditions.find((item) => item.labels.en?.includes('English translation · hardback'))!;
  const link = document.querySelector(`a[href*="/subjects/${edition.id}/"]`)!;
  expect(new URL(link.getAttribute('href')!, 'https://site.test').searchParams.get('realm')).toBe(bookRealm);
  expect(document.querySelector('[data-slot="subject-frame"] [data-slot="subject-contribute"]')).toBeNull();
});

test('Questions links to both parents in the selected Realm, without borrowing the continued authoring window', async () => {
  const overview = bookShowcasePage(book.id, 'overview', { realm: bookRealm });
  const visit = `${overviewHref}/questions?realm=${bookRealm}&communityCursor=next`;
  const document = renderedDocument(await renderSubject(frameFor(overview, 'discussion', 'questions'), visit));
  const parent = `${overviewHref}/discussion?realm=${bookRealm}`;
  const links = [...document.querySelectorAll('header a')];
  expect(links.map((link) => link.getAttribute('href'))).toEqual([`${overviewHref}?realm=${bookRealm}`, parent]);
  expect(links[1]?.textContent).toBe(labels.names.discussion);
  expect(document.querySelector(`nav a[href="${parent}"]`)).not.toBeNull();
  expect(document.querySelector('nav [aria-current="page"], a[href*="/questions"]')).toBeNull();
});

test('the compact header and tabs render without JavaScript and add no kernel read beyond what the view already makes', async () => {
  // A view page reads the view and the overview, as before; the frame is built from the overview it already holds.
  sent.length = 0;
  const loaded = await loadViewPages(client, kokoro, 'details');
  if (loaded.kind !== 'page') throw new Error('Expected an admitted details page');
  expect(sent).toEqual(['POST /v1/pages:read', 'POST /v1/pages:read']);

  // The relations view swaps its subject read for the overview page read: the same two requests as before.
  sent.length = 0;
  const relations = await readRelationsPage(client, { id: kokoro });
  expect(relations.overview.kind).toBe('page');
  expect(sent).toHaveLength(2);
  expect(sent.filter((request) => request.startsWith('GET /v1/subjects/') && request.endsWith('/links'))).toHaveLength(
    1,
  );
  expect(sent.filter((request) => request.startsWith('POST /v1/pages:read'))).toHaveLength(1);

  sent.length = 0;
  const href = subjectHref({ id: kokoro, label: 'Kokoro' }, 'en').href;
  const document = renderedDocument(await renderSubject(frameFor(loaded.overview, 'details'), `${href}/details`));
  expect(sent).toEqual([]);
  expect(document.querySelector('header a')?.getAttribute('href')).toBe(href);
  expect(document.querySelector('nav [aria-current="page"]')?.getAttribute('href')).toBe(`${href}/details`);
  expect(document.querySelector('script')).toBeNull();
});
