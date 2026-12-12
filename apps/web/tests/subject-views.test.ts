import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createElement } from 'react';
import { createKernelClient } from '@rezics/client';
import { bundledRelease } from '@rezics/definitions/bundled';
import { slug } from '@rezics/definitions/slug';
import { fromMarkdown } from '@rezics/document';
import {
  definedViews,
  planReads,
  platformRegistry,
  resolveView,
  templateViews,
  VIEWS,
  type CompositionDocument,
  type PresentationProfile,
  type View,
} from '@rezics/composition';
import platformJson from '@rezics/composition/profiles/platform.json';
import { createFakeKernelFetch, type Fixtures } from '../src/kernel/fake.ts';
import fixtures from '../src/kernel/fixtures.json';
import { pageContext } from '../src/features/pages/page-model';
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

const platform = platformJson as unknown as PresentationProfile;
const kokoro = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const mushishi = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e06';
const potato = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e19';
const nikujaga = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e11';
const path = (id: string, label: string, view?: string) => `/en/subjects/${id}/${slug(label)}${view ? `/${view}` : ''}`;
const sent: string[] = [];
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
    sent.push(
      `${request.method} ${new URL(request.url).pathname} ${request.method === 'POST' ? await request.clone().text() : ''}`,
    );
    return local(request);
  }) as typeof fetch,
});
const loaded = async (id: string, view?: Parameters<typeof loadSubjectPage>[2]) => {
  const result = await loadSubjectPage(client, id, view);
  if (result.kind !== 'page') throw new Error(`expected a page, got ${result.kind}`);
  return result.page;
};
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const section = (html: string, slot: string) =>
  new RegExp(`<section[^>]*data-slot="${slot}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? '';

const navigation = (html: string) => /<nav[^>]*data-slot="view-tabs"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';

function renderPage(page: SubjectPageData, view: View = 'overview', overview = page) {
  // Named documents such as Contents can contain only relation reads. The frame owns the title.
  const title = subjectPageTitle(overview, 'en');
  const base = path(page.subject!, title);
  const currentHref = view === 'overview' ? base : path(page.subject!, title, view);
  const labels = viewTabLabels();
  return renderSubject(
    createElement(SubjectPage, {
      page,
      locale: 'en',
      messages: subjectPageMessages('en'),
      subjectLabel: title,
      view,
      tabs: subjectTabs(overview),
      tabLabels: labels,
      currentHref,
      ...(view === 'overview'
        ? { invitation: m.subject_empty() }
        : { heading: { title, label: labels.names[view], href: base } }),
      renderJsonLd: false,
    }),
    currentHref,
  );
}

test("each subject view is its own server-rendered URL under the subject's address, resolved from the template's per-view documents with generic fallback", async () => {
  // The route is a sibling of the overview route, so a view lives at /subjects/<id>/<slug>/<view>.
  const route = await Bun.file(
    join(import.meta.dir, '..', 'src', 'routes', 'subjects', '$id_.$slug_.$view.tsx'),
  ).text();
  expect(route).toContain("createFileRoute('/subjects/$id_/$slug_/$view')");
  expect(route).toContain('context.queryClient.fetchQuery(communityQuery)');
  expect(route).toContain('queryKey: communityQueryKey');

  sent.length = 0;
  const details = await loaded(kokoro, 'details');
  expect(sent).toEqual([
    `POST /v1/pages:read ${JSON.stringify({ target: { subject: kokoro, view: 'details' }, languages: ['en'] })}`,
  ]);
  const work = platform.bases.find(({ base }) => base === 'schema:CreativeWork')!;
  expect(details.template).toEqual({
    scope: 'base',
    key: 'schema:CreativeWork',
  });
  expect(details.document).toEqual(templateViews(work).details);
  expect(details.views).toEqual(
    definedViews(platform, {
      type: 'schema:Book',
      bases: ['schema:CreativeWork', 'schema:Thing'],
    }),
  );

  // Both documents used by the view route ask for the page's language chain.
  sent.length = 0;
  expect((await loadViewPages(client, kokoro, 'details', 'zh-Hans')).kind).toBe('page');
  expect(sent).toEqual([
    `POST /v1/pages:read ${JSON.stringify({ target: { subject: kokoro, view: 'details' }, languages: ['zh-Hans', 'zh', 'zh-Hant'] })}`,
    `POST /v1/pages:read ${JSON.stringify({ target: { subject: kokoro }, languages: ['zh-Hans', 'zh', 'zh-Hant'] })}`,
  ]);

  // Recipe owns Relations. A BookSeries can inherit Editions from its second base. Food uses the generic view.
  const recipe = await loaded(nikujaga, 'relations');
  expect(recipe.template).toEqual({ scope: 'type', key: 'schema:Recipe' });
  expect(recipe.document).toEqual(
    templateViews(platform.types.find(({ type }) => type === 'schema:Recipe')!).relations,
  );
  expect(
    resolveView(platform, { type: 'schema:Recipe', bases: bundledRelease.types['schema:Recipe']!.bases }, 'reviews'),
  ).toBeNull();
  expect(
    resolveView(
      platform,
      { type: 'schema:BookSeries', bases: bundledRelease.types['schema:BookSeries']!.bases },
      'editions',
    ),
  ).toMatchObject({
    scope: 'base',
    key: 'schema:CreativeWork',
  });
  const generic = await loaded(potato, 'relations');
  expect(generic.template).toEqual({ scope: 'generic', key: null });
  expect(generic.document).toEqual(templateViews(platform.generic).relations!);
  expect(resolveView(platform, { type: 'schema:Person' }, 'works')).toMatchObject({
    scope: 'type',
    key: 'schema:Person',
  });
  expect(resolveView(platform, { type: 'schema:Person' }, 'editions')).toBeNull();
  // A view no template defines is not found.
  expect(
    (
      await client.pages.$read.post({
        target: { subject: nikujaga, view: 'works' },
      })
    ).status,
  ).toBe(404);

  const overview = await loaded(kokoro);
  const tabs = subjectTabs(overview);
  expect(tabs.map(({ view }) => view)).toContain('details');
  for (const { view } of tabs) {
    if (view === 'overview') continue;
    const html = await renderPage(await loaded(kokoro, view), view, overview);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${viewTabLabels().names[view]}</h1>`));
    expect(html).toContain(`href="${path(kokoro, 'Kokoro')}"`);
    const active = navigation(html).match(/<a [^>]*aria-current="page"[^>]*>/g);
    expect(active).toHaveLength(1);
    expect(active![0]).toContain(`href="${path(kokoro, 'Kokoro', view)}"`);
    expect(navigation(html)).not.toContain('/questions');
  }
});

const subjectBody = {
  subject: {
    id: kokoro,
    relationCounts: { 'schema:character': 1 },
    sourceRecords: [{ name: 'Publisher catalogue', url: 'https://publisher.example/the-little-prince' }],
    revision: 1,
    release: 'sha256:0',
    context: '00000000-0000-8000-8000-000000000000',
    resolution: {},
    labels: { en: 'The Little Prince' },
    descriptions: {},
    aliases: {},
    statements: {
      'schema:abstract': [
        {
          id: '01a1740d-7480-71e4-841f-000000000002',
          rank: 'normal',
          property: { id: 'schema:abstract', data_type: 'document' },
          value: {
            type: 'value',
            content: {
              language: 'en',
              document: '01a1740d-7480-71e4-841f-000000000003',
              digest: 'a'.repeat(64),
            },
          },
          qualifiers: [],
          references: [],
          rezics: { release: 'sha256:0', revision: 1 },
        },
      ],
      'schema:character': [
        {
          id: '01a1740d-7480-71e4-841f-000000000001',
          rank: 'normal',
          property: { id: 'schema:character', data_type: 'wikibase-item' },
          value: {
            type: 'value',
            content: '01a1740d-7480-71e4-841f-66c04022d7c0',
          },
          qualifiers: [],
          references: [],
          rezics: { release: 'sha256:0', revision: 1 },
        },
      ],
    },
  },
  related: {
    '01a1740d-7480-71e4-841f-66c04022d7c0': { labels: { en: 'The Fox' } },
  },
  documents: {
    '01a1740d-7480-71e4-841f-000000000002': {
      id: '01a1740d-7480-71e4-841f-000000000003',
      subjectId: kokoro,
      candidateId: '01a1740d-7480-71e4-841f-000000000002',
      digest: 'a'.repeat(64),
      language: 'en',
      availability: 'available',
      body: fromMarkdown('A pilot meets a prince.', 'text'),
    },
  },
};
function holder(n: number, edition: boolean) {
  const subject = `01a1740d-7480-71e4-841f-${String(n + (edition ? 3000 : 0)).padStart(12, '0')}`;
  const type = edition ? 'bf:Instance' : 'schema:Book';
  const label = edition ? `Edition ${n}` : `Side ${n}`;
  return {
    subject,
    type,
    label,
    property: edition ? 'schema:exampleOfWork' : 'rezics:sideStoryOf',
    statement: `01a1740d-7480-71e4-841f-${String(n + (edition ? 4000 : 1000)).padStart(12, '0')}`,
    summary: { id: subject, type, label: { value: label, language: 'en' } },
  };
}

/** A work overview whose reads return data for editions, one relation group, characters and lists. */
function workPage(
  options: { type?: string; editions?: number; relations?: number; lists?: number } = {},
): SubjectPageData {
  const { type = 'schema:Book', editions = 3, relations = 2, lists = 9 } = options;
  const target = { type, bases: bundledRelease.types[type]!.bases };
  const { scope, key: templateKey, document } = resolveView(platform, target, 'overview')!;
  const plan = planReads(platformRegistry, document, { subject: kokoro });
  const reads: SubjectPageData['reads'] = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'subject') {
      reads[key] = { status: 200, body: { ...subjectBody, subject: { ...subjectBody.subject, type } } };
    } else if (read.kind === 'relations') {
      const statement = subjectBody.subject.statements['schema:character'][0]!;
      const characterId = statement.value.content;
      const characters =
        read.property === 'schema:character'
          ? [
              {
                target: characterId,
                statement,
                type: 'wd:Q95074',
                label: 'The Fox',
                summary: { id: characterId, type: 'wd:Q95074', label: { value: 'The Fox', language: 'en' } },
              },
            ]
          : [];
      reads[key] = {
        status: 200,
        body: { relations: characters, count: { value: characters.length, exact: true }, next: null },
      };
    } else if (read.kind === 'links') {
      const count =
        read.property === 'rezics:sideStoryOf' ? relations : read.property === 'schema:exampleOfWork' ? editions : 0;
      reads[key] = {
        status: 200,
        body: {
          links: Array.from({ length: count }, (_, index) =>
            holder(index + 1, read.property === 'schema:exampleOfWork'),
          ),
          count: { value: count, exact: true },
          next: null,
        },
      };
    } else if (read.kind === 'collections')
      reads[key] = {
        status: 200,
        body: {
          collections: Array.from({ length: Math.min(lists, 6) }, (_, index) => ({
            id: `01a1740d-7480-71e4-841f-${String(index + 2000).padStart(12, '0')}`,
            curator: { id: 'a', handle: 'reader', displayName: null },
            title: `Shelf ${index + 1}`,
            multiplicity: 1,
          })),
          count: { value: lists, exact: true },
          next: lists > 6 ? 'more-lists' : null,
        },
      };
  }
  return {
    subject: kokoro,
    profile: 'sha256:0',
    template: { scope, key: templateKey },
    document,
    views: definedViews(platform, target),
    reads,
  };
}

test('the host keeps secondary destinations and their counts in More beside the sticky reading links', async () => {
  const page = workPage();
  const tabs = subjectTabs(page);
  // The reading layout keeps structural destinations even when the whole preview would fit.
  expect(tabs.map(({ view }) => view)).toEqual([
    'overview',
    'editions',
    'contents',
    'characters',
    'relations',
    'lists',
    'details',
  ]);
  expect(tabs.map(({ view }) => VIEWS.indexOf(view))).toEqual(
    tabs.map(({ view }) => VIEWS.indexOf(view)).sort((a, b) => a - b),
  );
  expect(tabs.find(({ view }) => view === 'editions')?.count).toEqual({ value: 3, relation: 'exact' });
  expect(tabs.find(({ view }) => view === 'lists')!.count).toEqual({
    value: 9,
    relation: 'exact',
  });
  expect(tabs.find(({ view }) => view === 'reviews')).toBeUndefined();
  expect(tabs.find(({ view }) => view === 'discussion')).toBeUndefined();

  const html = await renderPage(page);
  const bar = navigation(html);
  expect(bar).toContain('aria-label="Subject views"');
  const hrefs = [...bar.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
  expect(hrefs).toEqual([
    path(kokoro, 'The Little Prince'),
    ...['contents', 'editions', 'characters', 'relations', 'lists', 'details'].map((view) =>
      path(kokoro, 'The Little Prince', view),
    ),
  ]);
  expect(bar.match(/<a /g)).toHaveLength(tabs.length);
  expect(bar.match(/aria-current="page"/g)).toHaveLength(1);
  expect(bar).not.toContain('role="tab"');
  expect(bar).toMatch(
    /aria-current="page"[^>]*href="[^"]*\/subjects\/[^"/]+\/[^"/]+"|href="[^"]*\/subjects\/[^"/]+\/[^"/]+"[^>]*aria-current="page"/,
  );
  expect(text(bar)).toContain('Editions 3');
  expect(html).not.toContain('/questions');
  expect(html).toContain(
    `href="${path(kokoro, 'The Little Prince', 'context-review')}?context=${subjectBody.subject.context}"`,
  );
  expect(text(bar)).toContain('Lists 9');
  expect(text(bar)).toContain('Details');
  expect(text(bar)).not.toContain('Reviews');
  expect(text(bar)).not.toContain('Discussion');
  // Overview keeps a sticky handoff. Each reader link can reflow inside the available width.
  expect(bar).not.toContain('overflow-x-auto');
  expect(bar).not.toContain('whitespace-nowrap');
  expect(bar).toContain('min-w-0 flex-auto');
  expect(bar).toContain('wrap-anywhere');
  expect(bar).toContain('sticky top-[var(--shell-header-height,4rem)]');
  const more = bar.slice(bar.indexOf('data-slot="subject-other-views"'));
  expect([...more.matchAll(/data-view="([^"]+)"/g)].map((match) => match[1])).toEqual([
    'editions',
    'characters',
    'relations',
    'lists',
    'details',
  ]);
  const lead = html.indexOf('data-book-lead');
  const summary = html.indexOf('data-slot="subject-summary"');
  expect(lead).toBeGreaterThan(-1);
  expect(summary).toBeGreaterThan(lead);
  expect(html.indexOf(bar)).toBeGreaterThan(summary);

  // Hosted Contents and the full Relations reader remain reachable without membership rows.
  const bare = subjectTabs(workPage({ editions: 0, relations: 0, lists: 0 }));
  expect(bare.map(({ view }) => view)).toEqual(['overview', 'contents', 'characters', 'relations', 'details']);
  const limited = subjectTabs({
    ...page,
    views: ['overview', 'works', 'discussion', 'details'],
  });
  expect(limited.map(({ view }) => view)).toEqual(['overview', 'details']);
});

test('the platform overview follows the documented section order, ends with Sources and a Details link, and Details holds the remaining facts', async () => {
  for (const entry of [platform.generic, ...platform.bases, ...platform.types]) {
    const views = templateViews(entry);
    const overview = views.overview!.content.map((node) => node.type);
    expect(overview.at(-1)).toBe('Sources');
    expect(overview).not.toContain('MoreStatements');
    expect(views.details!.content.map((node) => node.type)).toContain('MoreStatements');
  }
  const work = templateViews(platform.bases.find(({ base }) => base === 'schema:CreativeWork')!);
  const order = work.overview!.content.map((node) => node.type);
  const sections = ['Slot', 'Summary', 'Statements', 'SubjectList', 'RelationGroups', 'Appearances', 'Credits'];
  expect([...new Set(order.filter((type) => sections.includes(type)))]).toEqual(sections);
  expect(order.slice(-5)).toEqual(['RatingSummary', 'ReviewList', 'ThreadList', 'CollectionList', 'Sources']);

  // A standard work renders the full composition. Books project the reading layout tested above.
  const html = await renderPage(workPage({ type: 'wd:Q2620972' }));
  const slots = [
    'subject-summary',
    'subject-list',
    'relation-groups',
    'appearances',
    'collection-list',
    'subject-sources',
  ].map((slot) => html.indexOf(`data-slot="${slot}"`));
  expect(slots).not.toContain(-1);
  expect(slots).toEqual([...slots].sort((a, b) => a - b));
  expect(section(html, 'relation-groups')).toContain('Side 1');
  expect(section(html, 'appearances')).toContain('The Fox');
  // Withheld reads cannot advertise a full view or creation, even when the section offers a retry.
  expect(html).not.toContain('data-slot="rating-summary"');
  for (const slot of ['review-list', 'thread-list']) {
    expect(section(html, slot)).toContain('data-state="unavailable"');
    expect(section(html, slot)).not.toContain('data-slot="see-all"');
  }
  expect(html).not.toContain('/questions');
  const sources = section(html, 'subject-sources');
  expect(sources).toContain(`href="${path(kokoro, 'The Little Prince', 'details')}"`);
  expect(sources).toContain('Publisher catalogue');
  expect(html.lastIndexOf('<section')).toBe(html.indexOf(sources));
  // Previews link to the full views of their sections.
  expect(section(html, 'collection-list')).toContain(`href="${path(kokoro, 'The Little Prince', 'lists')}"`);

  // Remaining facts keep their capitalized field labels in Details.
  const overview = await loaded(kokoro);
  const details = await loaded(kokoro, 'details');
  expect(text(await renderPage(overview))).not.toContain('Number of pages');
  expect(text(await renderPage(details, 'details', overview))).toContain('Number of pages');
});

test('a screen work keeps Relations and a verified title-only Subject gets a neutral empty state', async () => {
  const series = await loaded(mushishi);
  expect(series.subject).toBe(mushishi);
  expect(series.template).toEqual({ scope: 'base', key: 'schema:CreativeWorkSeries' });
  expect(subjectTabs(series).map(({ view }) => view)).toEqual(['overview', 'relations', 'details']);
  const screen = await renderPage(series);
  expect(screen).toMatch(/<h1[^>]*>Mushishi<\/h1>/);
  expect(screen).not.toContain('data-slot="invitation"');
  expect(screen).not.toContain('/context-review?');

  const page = await loaded(potato);
  expect(subjectTabs(page).map(({ view }) => view)).toEqual(['overview', 'details']);
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind !== 'links' && read.kind !== 'relations') continue;
    page.reads[key] = { status: 200, body: { [read.kind]: [], count: { value: 0, exact: true }, next: null } };
  }
  const html = await renderPage(page);
  expect(html).toMatch(/<h1[^>]*>Potato<\/h1>/);
  expect(html).toContain('data-slot="cover"');
  expect(html).not.toContain('<img');
  expect(text(html)).toContain(m.subject_empty());
  expect(html).toContain('data-slot="invitation"');
  expect(html).not.toContain('/context-review?');
  expect(section(html, 'thread-list')).toContain('data-state="unavailable"');
  expect(html).not.toContain(`href="${path(potato, 'Potato', 'discussion')}"`);
  expect(html).not.toContain('/questions');
  expect(html).toContain(`href="${path(potato, 'Potato', 'details')}"`);
  expect(text(html)).not.toMatch(/schema:|wdt:|rezics:|0192f3a0/);
  const [key] = Object.entries(plan.reads).find(([, read]) => read.kind === 'links')!;
  page.reads[key] = { status: 503, body: {} };
  expect(await renderPage(page)).not.toContain('data-slot="invitation"');
  expect(await renderPage(await loaded(kokoro))).not.toContain('data-slot="invitation"');
});
