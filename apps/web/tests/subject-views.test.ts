import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { createKernelClient } from '@rezics/client';
import { bundledRelease } from '@rezics/definitions/bundled';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { bookShowcasePage } from '../src/kernel/fake/book-showcase';
import { book, bookEditions, bookSource, bookSparse } from '../src/kernel/fixtures/book-showcase';
import { subjectViewHref } from '../src/subject/subject-href';
import { subjectBody } from '../src/features/pages/subject-read';
import { renderedDocument } from './support/rendered-document';
import { createFakeKernelFetch, type Fixtures } from '../src/kernel/fake.ts';
import fixtures from '../src/kernel/fixtures.json';
import { pageContext } from '../src/features/pages/page-model';
import { projectReadingDocument } from '../src/features/pages/reading-overview';
import { subjectPageMessages, viewTabLabels } from '../src/features/pages/route-support';
import { m } from '../src/paraglide/messages.js';
import {
  loadSubjectPage,
  SubjectPage,
  subjectPageTitle,
  type SubjectPageData,
} from '../src/features/pages/subject.tsx';
import { subjectTabs } from '../src/features/pages/views.ts';
import { loadViewPages } from '../src/features/pages/subject-frame.tsx';
import { renderSubject } from './helpers/subject-render';

const kokoro = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const mushishi = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e06';
const potato = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e19';
const nikujaga = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e11';
const sent: Request[] = [];
const local = createFakeKernelFetch({
  ...fixtures,
  types: bundledRelease.types,
  subjects: [
    ...fixtures.subjects,
    { id: potato, type: 'wd:Q2095', labels: { en: 'Potato' }, descriptions: {}, aliases: {}, statements: {} },
  ],
} as unknown as Fixtures);
const client = createKernelClient('https://kernel.invalid', {
  fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    sent.push(request.clone());
    return local(request);
  }) as typeof fetch,
});
const loaded = async (id: string, view?: Parameters<typeof loadSubjectPage>[2]) => {
  const result = await loadSubjectPage(client, id, view);
  if (result.kind !== 'page') throw new Error(`expected a page, got ${result.kind}`);
  return result.page;
};
async function renderPage(page: SubjectPageData) {
  const title = subjectPageTitle(page, 'en');
  const currentHref = subjectViewHref({ id: page.subject!, label: title }, 'en', 'overview');
  return renderedDocument(
    await renderSubject(
      createElement(SubjectPage, {
        page,
        locale: 'en',
        messages: subjectPageMessages('en'),
        subjectLabel: title,
        tabs: subjectTabs(page),
        tabLabels: viewTabLabels(),
        currentHref,
        invitation: m.subject_empty(),
        renderJsonLd: false,
      }),
      currentHref,
    ),
  );
}

test("each subject view is its own server-rendered URL under the subject's address, resolved from the template's per-view documents with generic fallback", async () => {
  sent.length = 0;
  const result = await loadViewPages(client, kokoro, 'details', 'zh-Hans');
  if (result.kind !== 'page') throw new Error('Expected both localized pages');
  expect(
    sent.map((request) => [request.method, new URL(request.url).pathname, request.headers.has('authorization')]),
  ).toEqual([
    ['POST', '/v1/pages:read', false],
    ['POST', '/v1/pages:read', false],
  ]);
  const languages = ['zh-Hans', 'zh', 'zh-Hant'];
  expect(await Promise.all(sent.map((request) => request.json()))).toEqual([
    { target: { subject: kokoro, view: 'details' }, languages },
    { target: { subject: kokoro }, languages },
  ]);
  const overview = await renderPage(result.overview);
  const title = subjectPageTitle(result.overview, 'en');
  expect(overview.querySelector('h1')?.textContent).toBe(title);
  const details = subjectViewHref({ id: kokoro, label: title }, 'en', 'details');
  expect(overview.querySelector(`[data-slot="view-tabs"] a[href="${details}"]`)).toBeNull();
  expect(overview.querySelector(`[data-slot="book-reading-lead"] a[href="${details}"]`)?.textContent).toBe(
    m.subject_details(),
  );
  expect(result.page.template).toEqual({ scope: 'base', key: 'schema:CreativeWork' });
  expect((await loaded(nikujaga, 'relations')).template).toEqual({ scope: 'type', key: 'schema:Recipe' });
  expect((await loaded(potato, 'relations')).template).toEqual({ scope: 'generic', key: null });
  expect(await loadSubjectPage(client, nikujaga, 'works')).toEqual({ kind: 'missing' });
});

test('the book leads with its reading, keeps secondary views and counts in More, and ends with the supplied sources', async () => {
  const page = bookShowcasePage();
  const document = await renderPage(page);
  const labels = viewTabLabels();
  const nav = document.querySelector('nav[data-slot="view-tabs"]')!;
  const more = nav.querySelector('details')!;
  expect(nav.getAttribute('aria-label')).toBe(labels.views);
  expect(more.open).toBe(false);
  expect(more.querySelector('summary')?.textContent?.trim()).toBeTruthy();
  const primary = [...nav.querySelectorAll('[role="tab"]')];
  expect(primary.map((tab) => tab.getAttribute('data-view'))).toEqual([
    'overview',
    'contents',
    'classification',
    'relations',
  ]);
  expect(primary.every((tab) => !tab.hasAttribute('href'))).toBe(true);
  expect(nav.querySelectorAll('[aria-selected="true"]')).toHaveLength(1);
  expect(primary[0]?.getAttribute('aria-selected')).toBe('true');
  expect(nav.querySelector('[role="tab"] [data-slot="count"]')).toBeNull();
  expect(more.querySelector('[data-view="relations"], [data-view="details"]')).toBeNull();
  for (const view of ['editions', 'reviews', 'discussion', 'lists'] as const) {
    const destination = more.querySelector(`a[href="${subjectViewHref(book, 'en', view)}"]`)!;
    expect(destination.textContent).toContain(labels.names[view]);
  }
  expect(more.querySelector('[data-view="lists"] [data-slot="count"]')?.textContent).toBe('9');
  expect(more.querySelector('[data-view="editions"] [data-slot="count"]')?.textContent).toBe(
    String(bookEditions.length),
  );
  const header = document.querySelector('[data-slot="subject-header"]')!;
  expect(header.querySelector('h1')?.textContent).toBe(book.label);
  expect(header.querySelector('[data-slot="subject-identity"] [lang="ja"]')?.textContent).toBe('借りた日々の地図帳');
  expect(document.querySelectorAll('[data-slot="subject-summary"]')).toHaveLength(1);
  const about = header.querySelector('[data-slot="subject-summary"]')!;
  expect(about.querySelector('h2')?.textContent).toBe(m.subject_about());
  expect(about.querySelectorAll('[data-slot="document-body"]')).toHaveLength(1);
  expect(header.textContent).not.toContain(subjectBody(page)!.subject.descriptions.en!);
  expect(about.compareDocumentPosition(nav) & 4).toBeTruthy();
  const sources = document.querySelector('[data-slot="subject-sources"]')!;
  expect(nav.compareDocumentPosition(sources) & 4).toBeTruthy();
  expect(sources.querySelector(`a[href="${bookSource}"]`)).not.toBeNull();
  expect(sources.querySelector('[data-slot="source-credits"]')?.textContent).toContain(
    'Lantern Quay editorial collective',
  );
  expect(sources.querySelector('[data-slot="subject-notes"]')?.textContent).toContain('Japanese hardback');
  expect(
    sources.querySelector('[data-slot="subject-bibliography"]')?.textContent?.match(/Autumn catalogue/g),
  ).toHaveLength(1);
  expect(sources.querySelector('[data-slot="subject-further-reading"] a')?.textContent).toContain('Mapping a city');
  expect(sources.querySelector('[data-slot="subject-external-links"] a')?.getAttribute('href')).toBe(bookSource);
  expect(about.querySelector('a[href*="/sources"]')).toBeNull();
  expect(sources.querySelector(`a[href="${subjectViewHref(book, 'en', 'details')}"]`)).toBeNull();
  expect(sources.querySelector(`a[href="${subjectViewHref(book, 'en', 'sources')}#references"]`)?.textContent).toBe(
    m.subject_sources(),
  );
});

test('incomplete edition counts, concealed community reads and a restricted template cannot advertise extra activity', async () => {
  const page = bookShowcasePage();
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'subjectThreads') page.reads[key] = { status: 403, body: {} };
    if (read.kind === 'links' && read.property === 'schema:exampleOfWork') {
      const result = page.reads[key]!;
      result.body = { ...(result.body as object), count: { value: 12, exact: false } };
    }
  }
  const document = await renderPage(page);
  const nav = document.querySelector('nav[data-slot="view-tabs"]')!;
  expect(nav.querySelector('[data-view="editions"] [data-slot="count"]')?.textContent).toBe('12+');
  const lead = document.querySelector('[data-slot="book-reading-lead"]')!;
  expect(lead.querySelector('[data-view="editions"] [data-slot="count"]')?.textContent).toBe('12+');
  expect(nav.querySelector('[data-view="reviews"], [data-view="discussion"]')).toBeNull();
  expect(nav.querySelector('[role="tab"][data-view="classification"]')?.textContent).toBe(m.subject_classification());
  expect(document.querySelector('a[href*="/questions"], a#write-review')).toBeNull();
  const closed = new Set(['RatingSummary', 'ReviewList', 'ThreadList']);
  const restricted = await renderPage({
    ...page,
    views: ['overview', 'details'],
    document: projectReadingDocument(page.document, (node) => closed.has(node.type)),
  });
  for (const slot of ['rating-summary', 'review-list', 'thread-list']) {
    expect(restricted.querySelector(`[data-slot="${slot}"]`)).toBeNull();
  }
  const facts = restricted.querySelector('[data-slot="overview-fact-links"]')!;
  const overview = subjectViewHref(book, 'en', 'overview');
  expect([...facts.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
    subjectViewHref(book, 'en', 'details'),
    `${overview}/changes?${new URLSearchParams({ via: overview })}`,
  ]);
  expect(restricted.querySelector('[data-slot="reading-overview-tools"] a[href*="/changes"]')).toBeNull();
  const links = restricted.querySelectorAll('nav[data-slot="view-tabs"] a');
  expect([...links].map((link) => link.getAttribute('href'))).toEqual(['/en/library?type=schema%3ABook']);
});

test('screen navigation retains Relations without suggesting undisclosed discussion or questions', async () => {
  const page = await loaded(mushishi);
  const document = await renderPage(page);
  expect(document.querySelector('h1')?.textContent).toBe('Mushishi');
  const tabs = subjectTabs(page).map(({ view }) => view);
  expect(tabs).not.toContain('reviews');
  expect(tabs).not.toContain('discussion');
  expect(document.querySelector('nav a[href$="/relations"]')).not.toBeNull();
  expect(
    document.querySelector(
      'a[href$="/questions"],nav a[href$="/discussion"],nav a[href$="/reviews"],[data-slot="invitation"]',
    ),
  ).toBeNull();
});

test('admitted empty review and discussion lists keep their destinations without advertising a count', () => {
  const tabs = subjectTabs(bookShowcasePage(bookSparse.id));
  for (const view of ['reviews', 'discussion']) expect(tabs).toContainEqual({ view });
});

test('an overview with no other panel offers each fact link once and can omit navigation entirely', async () => {
  const page = await loaded(potato);
  const details = await renderPage({ ...page, views: ['overview', 'details'] });
  const destination = subjectViewHref({ id: potato, label: 'Potato' }, 'en', 'details');
  const links = details.querySelectorAll(`a[data-view="details"][href="${destination}"]`);
  expect(links).toHaveLength(1);
  expect(links[0]!.closest('details')).toBeNull();
  expect(details.querySelector('[data-slot="view-tabs"] [role="tab"], [role="tabpanel"]')).toBeNull();

  const overview = await renderPage({ ...page, views: ['overview'] });
  expect(overview.querySelector('[data-slot="view-tabs"], [role="tabpanel"]')).toBeNull();
});

test('a generic subject discloses alternate names in their own language without repeating either title', async () => {
  const page = await loaded(potato);
  const subject = subjectBody(page)!.subject;
  subject.labels.ja = 'ジャガイモ';
  subject.statements = {
    ...subject.statements,
    'schema:inLanguage': [
      {
        id: 'language',
        rank: 'normal',
        property: { id: 'schema:inLanguage', data_type: 'string' },
        value: { type: 'value', content: 'ja' },
        qualifiers: [],
        references: [],
      },
    ],
  } as typeof subject.statements;
  subject.aliases = { en: [' potato ', 'ジャガイモ'], ja: ['馬鈴薯', ' 馬鈴薯 '] };
  const document = await renderPage(page);
  const header = document.querySelector('[data-slot="subject-header"]')!;
  expect(header.querySelector('h1')?.textContent).toBe('Potato');
  const facts = document.querySelector('[data-slot="overview-fact-links"]')!;
  expect(facts.querySelector('a')?.getAttribute('href')).toBe(
    subjectViewHref({ id: potato, label: 'Potato' }, 'en', 'details'),
  );
  expect(header.querySelector('[data-slot="subject-identity"] [lang="ja"]')?.textContent).toContain('ジャガイモ');
  const aliases = header.querySelector('details[data-slot="subject-aliases"]')!;
  expect(aliases.open).toBe(false);
  expect(aliases.querySelector('summary')?.textContent).toContain(m.subject_aliases());
  expect([...aliases.querySelectorAll('[lang="ja"] bdi')].map((item) => item.textContent)).toEqual(['馬鈴薯']);
  subject.aliases = { en: ['Potato'], ja: ['ジャガイモ'] };
  expect((await renderPage(page)).querySelector('[data-slot="subject-aliases"]')).toBeNull();
});
