import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createKernelClient } from '@rezics/client';
import { slug } from '@rezics/definitions/slug';
import { createFakeKernelFetch, type Fixtures } from '../src/kernel/fake.ts';
import fixtures from '../src/kernel/fixtures.json';
import { subjectPageMessages, viewTabLabels } from '../src/features/pages/route-support';
import { formatCount } from '../src/features/count';
import { readRelationsPage, RelationsView } from '../src/features/pages/relations-view.tsx';
import { PlainLink } from '../src/features/pages/shared.tsx';
import { loadViewPages, SubjectFrame, subjectFrame, SubjectViewPage } from '../src/features/pages/subject-frame.tsx';
import { subjectBody } from '../src/features/pages/subject-read';
import { bookShowcasePage } from '../src/kernel/fake/book-showcase';
import { book, bookEditions, bookRealm } from '../src/kernel/fixtures/book-showcase';
import { loadSubjectPage, type SubjectPageData } from '../src/features/pages/subject.tsx';
import { subjectTabs } from '../src/features/pages/views.ts';
import { GREGORIAN_CALENDAR } from '../src/subject/time-presentation';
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
const overviewHref = `/en/subjects/${kokoro}/${slug('The Little Prince')}`;

/** The overview page with its subject read replaced by a subject that has an original title, a date and a cover. */
function withSubject(page: SubjectPageData): SubjectPageData {
  const reads = structuredClone(page.reads);
  const key = Object.keys(reads).find((name) => {
    const body = reads[name]?.body as { subject?: { id?: string } } | undefined;
    return body?.subject?.id === kokoro;
  })!;
  const body = reads[key]!.body as { subject: Record<string, unknown>; summary?: unknown };
  const statement = (property: string, content: unknown) => ({
    id: `${property}-1`,
    rank: 'normal',
    property: { id: property, data_type: property === 'schema:name' ? 'monolingualtext' : 'time' },
    value: { type: 'value', content },
    qualifiers: [],
    references: [],
  });
  body.subject.labels = { en: 'The Little Prince', ja: 'こころ' };
  body.subject.statements = {
    'schema:name': [statement('schema:name', { text: 'こころ', language: 'ja' })],
    'schema:datePublished': [
      statement('schema:datePublished', {
        time: '+1914-04-20T00:00:00Z',
        precision: 11,
        calendarmodel: GREGORIAN_CALENDAR,
      }),
    ],
  };
  body.summary = { id: kokoro, type: 'schema:Book', types: ['schema:Book'], cover: null };
  return { ...page, reads };
}

const overviewOf = async () => {
  const result = await loadSubjectPage(client, kokoro);
  if (result.kind !== 'page') throw new Error('Expected an admitted overview');
  return withSubject(result.page);
};

const frameFor = (page: SubjectPageData, view: Parameters<typeof SubjectFrame>[0]['view'], activeTab?: 'questions') => {
  const frame = subjectFrame(page, 'en');
  if (!frame) throw new Error('expected a frame');
  return createElement(SubjectFrame, {
    frame,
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

const linksBody = {
  links: [
    {
      subject: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02',
      property: 'wdt:P155',
      statement: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e22',
      label: 'Sequel to Kokoro',
      type: 'schema:Book',
      summary: null,
    },
  ],
  count: { value: 5, exact: true },
  next: null,
};

const relationsHtml = (page: SubjectPageData) =>
  renderSubject(
    createElement(RelationsView, {
      locale: 'en',
      subject: { id: kokoro, label: 'The Little Prince' },
      frame: frameFor(page, 'relations'),
      data: { body: linksBody, property: null },
      relations: { 'wdt:P155': { label: 'Sequel', group: 'order', symmetric: false } },
      value: {
        locale: 'en',
        link: PlainLink,
        reader: defaultReader,
        labels: { spoilerShow: 'Show', documentSpoiler: 'Reveal', cover: coverLabels },
        unlabelled: 'Unlabelled subject',
        spoilerShow: 'Show',
      },
    }),
    `${overviewHref}/relations`,
  );

async function viewHtml(overview: SubjectPageData, view: Parameters<typeof SubjectFrame>[0]['view']) {
  const loaded = await loadSubjectPage(client, kokoro, view);
  if (loaded.kind !== 'page') throw new Error(`Expected an admitted ${view} page`);
  const currentHref = `${overviewHref}/${view}`;
  return renderSubject(
    createElement(SubjectViewPage, {
      page: loaded.page,
      detailIdentity: subjectBody(overview),
      subjectLabel: 'The Little Prince',
      currentHref,
      locale: 'en',
      messages,
      view,
      frame: frameFor(overview, view),
      label: labels.names[view],
      renderJsonLd: false,
    }),
    currentHref,
  );
}

const header = (html: string) => /<header[^>]*data-slot="subject-header"[\s\S]*?<\/header>/.exec(html)?.[0] ?? '';
const tools = (html: string) => /<details[^>]*data-slot="subject-tools"[\s\S]*?<\/details>/.exec(html)?.[0] ?? '';
const workLink = (source: string) =>
  [...source.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].filter(
    ([, href, content]) => href === overviewHref && content!.replace(/<[^>]*>/g, '') === 'The Little Prince',
  );
const tabLinks = (html: string) =>
  [...(/<nav[^>]*data-slot="view-tabs"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '').matchAll(/href="([^"]+)"/g)].map(
    (match) => match[1],
  );

test('every subject view URL renders the compact subject header: xs cover, title linking to the overview, original title, type and date', async () => {
  const overview = await overviewOf();
  const views = subjectTabs(overview)
    .map((tab) => tab.view)
    .filter((view) => view !== 'overview' && view !== 'relations');
  expect(views.length).toBeGreaterThan(0);
  const pages = [...(await Promise.all(views.map((view) => viewHtml(overview, view)))), await relationsHtml(overview)];
  for (const html of pages) {
    const head = header(html);
    expect(head).not.toBe('');
    expect(head).toMatch(/data-slot="cover"[^>]*data-size="xs"|data-size="xs"[^>]*data-slot="cover"/);
    expect(workLink(head)).toHaveLength(1);
    expect(tools(html)).toMatch(/<[a-z]+[^>]*lang="ja"[^>]*>こころ</);
    expect(tools(html)).toContain('Book');
    expect(tools(html)).toContain('+1914-04-20 · day · Gregorian calendar');
    // The reader can return without opening the auxiliary actions.
    expect(head).not.toContain('<button');
    // The view's own heading follows the frame, and the bare back link is gone.
    expect(html.indexOf('data-slot="subject-header"')).toBeLessThan(html.search(/<h[12][^>]*>/));
    expect(workLink(html)).toHaveLength(1);
  }
  expect(pages.at(-1)).toMatch(/<h1[^>]*>Relations<\/h1>/);
  expect(pages.at(-1)).toContain('>5</span>');
});

test('a Realm Book editions view owns its page heading and retains the native edition link', async () => {
  const overview = bookShowcasePage(book.id, 'overview', { realm: bookRealm });
  const page = bookShowcasePage(book.id, 'editions', { realm: bookRealm });
  const html = await renderSubject(
    createElement(SubjectViewPage, {
      page,
      detailIdentity: subjectBody(overview),
      locale: 'en',
      messages,
      view: 'editions',
      frame: frameFor(overview, 'editions'),
      label: labels.names.editions,
      renderJsonLd: false,
    }),
    `/en/subjects/${book.id}/${slug(book.label)}/editions?realm=${bookRealm}`,
  );
  expect(html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/g)).toEqual([expect.stringMatching(/>Editions<\/h1>/)]);
  expect(html).toContain(bookEditions[2]!.id);
  expect(html).toContain(`realm=${bookRealm}`);
});

test('Questions has visible parent links and no self-link, even in a continued Realm authoring window', async () => {
  const overview = await overviewOf();
  const visit = `${overviewHref}/questions?realm=${bookRealm}&communityCursor=next`;
  const html = await renderSubject(frameFor(overview, 'discussion', 'questions'), visit);
  const head = header(html);
  expect([...head.matchAll(/href="([^"]+)"/g)].map((match) => match[1])).toEqual([
    overviewHref,
    `${overviewHref}/discussion`,
  ]);
  expect(head).toContain('data-slot="subject-discussion-return"');
  expect(head).toContain('Discussion</a>');
  expect(tools(html)).not.toContain('aria-current="page"');
  expect(tabLinks(html)).toContain(`${overviewHref}/discussion`);
  expect(html).not.toContain(`href="${overviewHref}/questions`);
});

test('named views keep the overview destinations, current view and counts under one native disclosure', async () => {
  const overview = await overviewOf();
  const tabs = subjectTabs(overview);
  const reference = tabLinks(await renderSubject(frameFor(overview, 'overview'), overviewHref));
  expect(reference.length).toBe(tabs.length);
  for (const { view } of tabs.filter((tab) => tab.view !== 'overview')) {
    const html = view === 'relations' ? await relationsHtml(overview) : await viewHtml(overview, view);
    const nav = /<nav[^>]*data-slot="view-tabs"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';
    expect(tools(html)).toContain(nav);
    expect(tools(html)).toContain('<summary');
    // Tailwind open: variants belong to the class, not the native disclosure state.
    expect(tools(html)).not.toMatch(/<details\b[^>]*\sopen(?=[\s=>])/);
    expect(nav).not.toContain('sticky');
    expect(nav).not.toContain('overflow-x-auto');
    expect(tabLinks(html)).toEqual(reference);
    const current = [...nav.matchAll(/<a[^>]*aria-current="page"[^>]*>/g)];
    expect(current).toHaveLength(1);
    expect(current[0]![0]).toContain(`href="${overviewHref}/${view}"`);
    const count = tabs.find((tab) => tab.view === view)?.count;
    if (count) {
      const link = nav.match(
        new RegExp(`<a[^>]*data-view="${view}"[^>]*>[^<]*<span[^>]*data-slot="count"[^>]*>([^<]+)</span>`),
      );
      expect(link?.[1]).toBe(formatCount(count, 'en'));
    }
  }
});

test('the compact header and tabs render without JavaScript and add no kernel read beyond what the view already makes', async () => {
  // A view page reads the view and the overview, as before; the frame is built from the overview it already holds.
  sent.length = 0;
  const loaded = await loadViewPages(client, kokoro, 'details');
  expect(loaded.kind).toBe('page');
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

  // Building the frame and drawing it reads nothing more, and the server-rendered markup holds all of it.
  sent.length = 0;
  const overview = await overviewOf();
  const before = sent.length;
  const html = await renderSubject(frameFor(overview, 'details'), `${overviewHref}/details`);
  expect(sent).toHaveLength(before);
  expect(html).toContain('data-slot="subject-header"');
  expect(html).toContain('data-slot="view-tabs"');
  expect(html).not.toContain('<script');
});
