import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { slug } from '@rezics/definitions/slug';
import { agentAccount, demoAgentSubjects } from '../src/kernel/agent-fixtures.ts';
import { createFakeKernelFetch, type FixtureAccount } from '../src/kernel/fake.ts';
import fixtures from '../src/kernel/fixtures.json';
import type { PageMessages } from '../src/features/pages/page-context';
import { agentPath, loadAgentPage } from '../src/features/pages/agent.tsx';
import { RelationsView } from '../src/features/pages/relations-view.tsx';
import { PlainLink } from '../src/features/pages/shared.tsx';
import { SubjectPage as SubjectPageContent, type SubjectPageData } from '../src/features/pages/subject.tsx';
import { subjectTabs } from '../src/features/pages/views.ts';
import { SPOILER_PROPERTY } from '../src/features/pages/values.tsx';
import { relationDefinitions } from '../src/subject/relations.ts';
import { defaultReader } from '../src/subject/reader.ts';
import { renderedDocument } from './support/rendered-document';
import { withPageVisitHost } from './helpers/subject-render';

const SubjectPage = withPageVisitHost(SubjectPageContent);

const subjectId = '01a1740d-7480-71e4-841f-66c04022d7d0';
const characterId = '01a1740d-7480-71e4-841f-66c04022d7c0';
const hiddenId = '01a1740d-7480-71e4-841f-66c04022d7c1';
const node = (type: string, id: string, props: Record<string, unknown> = {}) => ({ type, props: { id, ...props } });
const row = (n: number) => `01a1740d-7480-71e4-841f-${String(n).padStart(12, '0')}`;

const messages: PageMessages = {
  unknown: 'Unknown value',
  none: 'No value',
  unlabelled: 'Unlabelled',
  sources: 'Sources',
  aliases: 'Also known as',
  search: 'Search',
  spoilerShow: 'Show spoilers',
};

const cover = (n: number) => ({
  id: row(n),
  type: 'schema:Book',
  types: ['schema:Book'],
  label: { value: `Holder ${n}`, language: 'en' },
  creativeWork: true,
  cover: {
    media: row(n + 500),
    width: 800,
    height: 1200,
    placeholder: { thumbhash: '3PcNNYSFeXh/b3eQa1p4iHaQeYD3/3gAAA==', color: '#6b4a33' },
    variants: [{ format: 'webp' as const, width: 240 }],
    focalPoint: null,
    credit: { rightsHolder: 'Someone', via: { name: 'Open Library', url: 'https://openlibrary.org/' } },
  },
});
const holder = (n: number, property: string, extra: Record<string, unknown> = {}) => ({
  subject: row(n),
  property,
  statement: row(n + 1000),
  label: `Holder ${n}`,
  type: 'schema:Book',
  summary: cover(n),
  ...extra,
});
const links = (items: unknown[], count = items.length, exact = true) => ({
  status: 200,
  body: { links: items, count: { value: count, exact }, next: null },
});
const statement = (property: string, content: string, qualifiers: unknown[] = []) => ({
  id: row(Math.abs([...(property + content)].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 1e9, 7))),
  rank: 'normal',
  property: { id: property, data_type: 'wikibase-item' },
  value: { type: 'value', content },
  qualifiers,
  references: [],
  rezics: { release: 'sha256:0', revision: 1 },
});
const spoiler = {
  property: { id: SPOILER_PROPERTY, data_type: 'quantity' },
  value: { type: 'value', content: { amount: '2', unit: '1' } },
};
const characters = [
  { target: characterId, label: 'The Fox' },
  { target: hiddenId, label: 'The Snake' },
].map(({ target, label }) => ({
  target,
  label,
  type: 'wd:Q95074',
  summary: { id: target, type: 'wd:Q95074', label: { value: label, language: 'en' } },
  statement: statement('schema:character', target, target === hiddenId ? [spoiler] : []),
}));

const release = {
  properties: {
    'wdt:P155': {
      labels: { en: 'follows' },
      datatype: 'wikibase-item',
      relation: { group: 'order', order: 'date', inverse: 'wdt:P156', inverseLabels: { en: 'Sequel' } },
    },
    'wdt:P144': {
      labels: { en: 'based on' },
      datatype: 'wikibase-item',
      relation: { group: 'derivation', order: 'name', inverse: 'wdt:P4969', inverseLabels: { en: 'Adaptations' } },
    },
  },
};
const relations = relationDefinitions(release as never, ['wdt:P155', 'wdt:P144'], 'en');

const document = {
  root: { props: {} },
  content: [
    node('SubjectList', 'editions', { title: { en: 'Editions' }, property: 'schema:exampleOfWork', limit: 12 }),
    node('SubjectList', 'parts', { title: { en: 'Parts' }, property: 'schema:isPartOf', limit: 12 }),
    node('RelationGroups', 'sequels', { property: 'wdt:P155', limit: 12 }),
    node('RelationGroups', 'adaptations', { property: 'wdt:P144', limit: 12 }),
    node('Appearances', 'characters', { property: 'schema:character', direction: 'forward', limit: 12 }),
    node('Credits', 'credits', { property: 'wdt:P725', limit: 12 }),
  ],
} satisfies CompositionDocument;

function subjectPage(): SubjectPageData {
  const plan = planReads(platformRegistry, document, { subject: subjectId });
  const reads: SubjectPageData['reads'] = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'relations') {
      reads[key] = {
        status: 200,
        body: { relations: characters, count: { value: characters.length, exact: true }, next: null },
      };
      continue;
    }
    if (read.kind !== 'links') throw new Error('Unexpected cover preview read');
    if (read.property === 'schema:exampleOfWork')
      reads[key] = links([1, 2, 3].map((n) => holder(n, read.property, { date: `${2010 + n}-05-17` })));
    else if (read.property === 'schema:isPartOf')
      reads[key] = links(
        [4, 5].map((n) => holder(n, read.property)),
        30,
      );
    else if (read.property === 'wdt:P155')
      reads[key] = links([6, 7].map((n) => holder(n, read.property, { date: '2012-05' })));
    else if (read.property === 'wdt:P144') reads[key] = links([8].map((n) => holder(n, read.property)));
    else reads[key] = links([9, 10, 11].map((n) => holder(n, read.property)));
  }
  return {
    subject: subjectId,
    profile: 'sha256:0',
    template: { scope: 'base', key: 'schema:CreativeWork' },
    views: ['overview', 'characters'],
    document: document as never,
    reads,
  };
}
function cards(root: ParentNode) {
  return Array.from(root.querySelectorAll('[data-slot="cover-card"]'));
}

function title(card: Element) {
  const links = card.querySelectorAll('a[href]');
  expect(links).toHaveLength(1);
  const link = links[0]!;
  expect(link.getAttribute('href')).toMatch(/^\/en\/subjects\//);
  expect(link.textContent?.trim()).toBeTruthy();
  return link;
}

function secondary(card: Element) {
  return card.querySelector('[data-slot="cover-card-secondary"]')?.textContent?.replace(/\s+/g, ' ').trim();
}

test('subject previews keep the complete character directory reachable and conceal spoilers', () => {
  const work = subjectPage();
  const page = renderedDocument(
    renderToString(
      createElement(SubjectPage, {
        page: work,
        tabs: subjectTabs(work),
        tabLabels: { views: 'Subject views', names: { overview: 'Overview', characters: 'Characters' } },
        base: `/en/subjects/${subjectId}/the-little-prince`,
        subjectLabel: 'The Little Prince',
        locale: 'en',
        messages,
        renderJsonLd: false,
        relations,
      } as never),
    ),
  );
  for (const slot of ['subject-list', 'relation-groups', 'credits']) {
    const previews = page.querySelectorAll(`[data-slot="${slot}"] [data-slot="cover-preview"]`);
    expect(previews.length).toBeGreaterThan(0);
    for (const preview of previews) {
      expect(preview.getAttribute('role')).toBe('list');
      expect(preview.getAttribute('aria-label')?.trim()).toBeTruthy();
      const frames = preview.querySelectorAll('[data-slot="cover"][data-ratio]');
      expect(new Set(Array.from(frames, (frame) => frame.getAttribute('data-ratio'))).size).toBe(1);
      for (const card of cards(preview)) {
        title(card);
        expect(card.querySelector('img:not([alt=""])')).toBeNull();
      }
    }
  }
  expect(page.body.textContent).not.toContain('Someone');
  expect(page.querySelector('a[href*="openlibrary.org"]')).toBeNull();
  const [editions, parts] = page.querySelectorAll('[data-slot="subject-list"]');
  const titles = cards(editions!).map((card) => title(card).getAttribute('href'));
  expect(titles).toEqual([1, 2, 3].map((n) => `/en/subjects/${row(n)}/${slug(`Holder ${n}`)}`));
  expect(editions!.querySelectorAll('img[src^="/media/"]')).toHaveLength(3);
  expect(secondary(cards(editions!)[0]!)).toBe('2011');
  expect(cards(parts!)).toHaveLength(2);
  expect(parts!.querySelector('[data-slot="count"]')?.textContent).toBe('30');
  expect(parts!.querySelector('[data-slot="see-all"]')?.getAttribute('href')).toBe(
    `/en/subjects/${subjectId}/${slug('The Little Prince')}/contents`,
  );

  const groups = page.querySelector('[data-slot="relation-groups"]')!;
  const sequel = cards(groups).find((card) => title(card).textContent === 'Holder 6')!;
  expect(secondary(sequel)).toBe('Sequel · 2012');
  expect(sequel.querySelector('[data-slot="cover-card-secondary"] [aria-hidden=true]')?.textContent).toBe('·');
  expect(groups.textContent).toContain('Adaptations');
  const cast = page.querySelector('[data-slot="work-character-preview"]')!;
  expect(cast.querySelector('h2 a')?.getAttribute('href')).toBe(
    `/en/subjects/${subjectId}/the-little-prince/characters`,
  );
  expect(cast.querySelector(`li a[href*="${characterId}"]`)?.textContent).toBe('The Fox');
  expect(cast.querySelector('[data-slot="cover"]')).toBeNull();
  expect(cast.textContent).not.toContain('The Snake');
  expect(cast.querySelector(`a[href*="${hiddenId}"]`)).toBeNull();
  expect(cast.querySelector('button[aria-expanded=false]')?.getAttribute('aria-label')).toBe(messages.spoilerShow);
});

test('the full relations view uses the responsive cover grid and keeps its continuation link', () => {
  const body = {
    links: [
      ...[1, 2, 3, 4].map((n) => holder(n, 'wdt:P155', { date: '2015' })),
      ...[5, 6, 7].map((n) => holder(n, 'wdt:P144')),
    ],
    count: { value: 250, exact: true },
    next: 'opaque-cursor',
  };
  const html = renderToString(
    createElement(RelationsView, {
      locale: 'en',
      subject: { id: subjectId, label: 'The Little Prince' },
      frame: null,
      data: { body, property: null },
      relations,
      value: {
        locale: 'en',
        link: PlainLink,
        reader: defaultReader,
        labels: {
          spoilerShow: 'Show',
          documentSpoiler: 'Reveal',
          cover: { withheld: 'w', reveal: 'r', credit: 'c', via: 'v' },
        },
        unlabelled: 'Unlabelled',
        spoilerShow: 'Show',
      },
    } as never),
  );
  const page = renderedDocument(html);
  expect(page.querySelectorAll('[data-slot="relation-group"]')).toHaveLength(2);
  const entries = cards(page);
  expect(entries).toHaveLength(7);
  expect(entries.map((card) => title(card).textContent)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `Holder ${n}`));
  expect(secondary(entries[0]!)).toBe('Sequel · 2015');
  expect(page.querySelector('[data-slot="next-page"]')?.getAttribute('href')).toBe(
    `/en/subjects/${subjectId}/${slug('The Little Prince')}/relations?cursor=opaque-cursor`,
  );
  expect(page.querySelector('[data-slot="count"]')?.textContent).toBe('250');
  expect(page.body.textContent).not.toContain('Someone');
});

test('agent pages show works and characters as cover cards', async () => {
  const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${n.toString(16).padStart(12, '0')}`;
  const novelist = demoAgentSubjects[0]!.id;
  const item = (n: number, type: string, label: string, statements: Record<string, unknown[]> = {}) => ({
    id: id(n),
    type,
    labels: { en: label },
    descriptions: {},
    aliases: {},
    statements,
  });
  const authored = (property: string) => [
    {
      id: id(0x5000),
      rank: 'normal',
      property: { id: property, data_type: 'wikibase-item' },
      value: { type: 'value', content: novelist },
      qualifiers: [],
      references: [],
    },
  ];
  const subjects = [
    ...fixtures.subjects,
    ...demoAgentSubjects,
    item(0x6001, 'schema:Book', 'River Atlas', { 'schema:author': authored('schema:author') }),
    item(0x6002, 'schema:Book', 'Salt Roads', { 'schema:author': authored('schema:author') }),
    item(0x6003, 'wd:Q95074', 'Captain Ume', { 'wdt:P725': authored('wdt:P725') }),
  ];
  const accounts: FixtureAccount[] = [
    agentAccount({ id: id(0x7003), handle: 'haruka', displayName: 'Haruka Aizawa', subject: novelist }, { posts: 1 }),
  ];
  const local = createFakeKernelFetch({ ...fixtures, subjects, accounts } as never);
  const client = createKernelClient('https://kernel.invalid', { fetch: local as never });
  const result = await loadAgentPage(client, 'haruka');
  if (result.kind !== 'page') throw new Error('expected the agent page');
  const names = Object.fromEntries(
    [
      'overview',
      'editions',
      'contents',
      'characters',
      'appearances',
      'credits',
      'works',
      'relations',
      'posts',
      'reviews',
      'discussion',
      'lists',
      'collections',
      'details',
    ].map((view) => [view, view]),
  );
  const html = renderToString(
    createElement(SubjectPage, {
      page: result.page,
      locale: 'en',
      messages,
      tabs: subjectTabs(result.page),
      tabLabels: { views: 'Agent views', names },
      base: agentPath('en', 'haruka'),
      view: 'overview',
      renderJsonLd: false,
    } as never),
  );
  const works = [...renderedDocument(html).querySelectorAll('[data-slot="cover-card"] a[href^="/en/subjects/"]')].map(
    (link) => link.textContent,
  );
  for (const name of ['River Atlas', 'Salt Roads', 'Captain Ume']) {
    expect(works.filter((label) => label === name)).toHaveLength(1);
  }
});
