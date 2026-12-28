import { curatedCollectionFields } from '../src/kernel/fixtures/collection-subject';
import { expect, test } from 'bun:test';
import { renderedDocument } from './support/rendered-document';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { locales } from '../src/paraglide/runtime.js';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { DiscoveryResults } from '../src/search/discovery-results';
import {
  discoveryKey,
  parseDiscoveryPage,
  readDiscovery,
  type DiscoveryPage,
  type DiscoveryRequest,
} from '../src/search/discovery';

const request: DiscoveryRequest = { representation: 'discovery-v1', text: 'Mira', limit: 100, languages: ['en'] };

function collectionCard(id: string, title: string, description: string | null) {
  return {
    kind: 'collection' as const,
    id,
    destination: `/collections/${id}`,
    title,
    description,
    visibility: 'public' as const,
    revision: 1,
    sourceGeneration: '1',
    curator: { state: 'unavailable' as const, reason: 'native_projection' as const },
    preview: { state: 'unavailable' as const },
    presentationKind: null,
    presentationKindSource: 'owner' as const,
    cover: null,
    coverSource: 'none' as const,
    ...curatedCollectionFields(),
    memberCount: 7,
    orderEpoch: 2,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-02T00:00:00Z',
  };
}

function mixedPage(): DiscoveryPage {
  const page = structuredClone(discoveryExample);
  const sameId = page.hits[0]!.key.id;
  const subjectId = page.hits[3]!.key.id;
  page.hits[3] = {
    ...page.hits[3]!,
    descriptions: { en: 'A current description for this release.' },
    facts: { 'schema:genre': [{ kind: 'item', id: subjectId, labels: { en: 'Fantasy' } }] },
    figure: {
      questionId: '00000000-0000-7000-8000-000000000001',
      populationId: '00000000-0000-8000-8000-000000000000',
      scale: { min: 0, max: 100, displayStep: 1 },
      count: 12,
      state: 'ready',
      mean: 8,
      score: 7.8,
    },
    listPresentation: { imageAspect: 'landscape', keyFacts: ['schema:genre'] },
  };
  page.hits.push(
    {
      key: { owner: 'library', kind: 'collection', route: 3, id: sameId },
      summary: {
        kind: 'collection',
        value: {
          id: sameId,
          title: 'Mira’s public shelf',
          description: 'A current public collection.',
          card: collectionCard(sameId, 'Mira’s public shelf', 'A current public collection.'),
        },
      },
    },
    {
      key: { owner: 'content', kind: 'review', route: 4, id: sameId },
      summary: {
        kind: 'review',
        value: {
          id: sameId,
          kind: 'review',
          title: 'Notes on the atlas',
          author: { displayName: 'Mira Reader', handle: 'mira-reader' },
          excerpt: 'A supplied current excerpt.',
          subject: { id: subjectId, title: 'Mira’s Atlas' },
        },
      },
    },
    {
      key: { owner: 'community', kind: 'realm', route: 5, id: sameId },
      summary: {
        kind: 'realm',
        value: {
          id: sameId,
          title: 'Mira Reading Room',
          address: 'mira-reading-room',
          summary: 'A supplied Realm summary.',
        },
      },
    },
  );
  page.kinds.values.push(
    {
      id: 'collection',
      labels: { en: 'Collection' },
      icon: 'collection',
      count: { kind: 'collection', value: 8, exact: true },
    },
    { id: 'review', labels: { en: 'Review' }, icon: 'review', count: { kind: 'review', value: 12, exact: false } },
    { id: 'realm', labels: { en: 'Realm' }, icon: 'realm', count: { kind: 'realm', unavailable: true } },
  );
  const subjects = page.hits.filter((hit) => hit.summary.kind === 'subject');
  page.viewerFacts = {
    state: 'current',
    question: {
      id: '00000000-0000-7000-8000-000000000001',
      revision: 1,
      grain: 'work',
      scale: { min: 0, max: 100, displayStep: 1 },
      meaning: 'Standard rating',
    },
    rows: subjects.map((hit, index) => ({
      rowKey: discoveryKey(hit),
      subjectId: hit.key.id,
      entry:
        index === 0
          ? {
              state: 'present' as const,
              incarnationId: hit.key.id,
              audience: 'private' as const,
              entryState: 'in_progress',
              revision: 1,
            }
          : { state: 'absent' as const },
      vote:
        index === 0
          ? {
              state: 'present' as const,
              questionId: '00000000-0000-7000-8000-000000000001',
              questionRevision: 1,
              audience: 'private' as const,
              units: 0,
              revision: 1,
            }
          : {
              state: 'absent' as const,
              questionId: '00000000-0000-7000-8000-000000000001',
              questionRevision: 1,
            },
    })),
  };
  return page;
}

test('one mixed native page renders the five kinds in order with current summaries and canonical owner routes', async () => {
  const page = mixedPage();
  const calls: DiscoveryRequest[] = [];
  const { discovery } = await readDiscovery(request, async (body) => {
    calls.push(body);
    return { status: 200, data: page };
  });
  expect(discovery.status).toBe('ready');
  if (discovery.status !== 'ready') throw new Error('Mixed Search page was unavailable');

  const keys = discovery.page.hits.map(discoveryKey);
  expect(new Set(keys).size).toBe(page.hits.length);
  const html = renderToStaticMarkup(createElement(DiscoveryResults, { state: discovery, locale: 'en' }));
  const document = renderedDocument(html);
  const hits = Array.from(document.querySelectorAll('[data-slot="discovery-results"] > li'));
  expect(hits).toHaveLength(discovery.page.hits.length);

  const [collection, review, realm] = hits.slice(-3);
  const sameId = page.hits[0]!.key.id;
  const bookId = page.hits[3]!.key.id;
  expect(collection!.querySelector(`a[href="/en/collections/${sameId}"]`)).not.toBeNull();
  expect(collection!.textContent).toContain('A current public collection.');
  expect(collection!.textContent).toContain('7 items');
  expect(review!.querySelector(`a[href="/en/threads/${sameId}/notes-on-the-atlas"]`)).not.toBeNull();
  expect(review!.querySelector(`a[href^="/en/subjects/${bookId}/"]`)?.textContent).toContain('Mira’s Atlas');
  expect(review!.textContent).toContain('A supplied current excerpt.');
  expect(realm!.querySelector('a[href="/en/realms/by-address/mira-reading-room"]')).not.toBeNull();
  expect(realm!.textContent).toContain('A supplied Realm summary.');
  expect(hits[3]!.textContent).toContain('A current description for this release.');
  expect(hits[3]!.textContent).toContain('Fantasy');
  expect(hits[3]!.querySelector('[data-slot="public-rating-figure"]')).not.toBeNull();
  expect(hits[0]!.textContent).toContain('Your rating: 0');
  expect(hits[0]!.textContent).toContain('In progress');
  expect(hits[3]!.querySelector('[data-slot="discovery-viewer-facts"]')).toBeNull();
  expect(calls).toEqual([request]);
});

test('lost viewer facts keep public results and one localized notice without private rows', () => {
  const page = mixedPage();
  page.viewerFacts = { state: 'unavailable', reason: 'currentness', retryable: true };
  for (const locale of locales) {
    const html = renderToStaticMarkup(createElement(DiscoveryResults, { state: { status: 'ready', page }, locale }));
    const document = renderedDocument(html);
    const notices = Array.from(document.querySelectorAll('[role=status]'), (element) => element.textContent);
    expect(notices.filter((notice) => notice === m.discovery_viewer_unavailable({}, { locale }))).toHaveLength(1);
    expect(document.body.textContent).toContain('A current public collection.');
    expect(html).not.toContain('data-slot="discovery-viewer-facts"');
  }
});

test('unknown kinds, owner or summary mismatches, malformed pages and missing hydration fail the whole page', async () => {
  const page = mixedPage();
  const collection = page.hits.find((hit) => hit.summary.kind === 'collection');
  if (!collection || collection.summary.kind !== 'collection') throw new Error('Expected a Collection hit');
  const invalidPages: unknown[] = [
    {
      ...page,
      hits: [
        ...page.hits.slice(0, 4),
        { ...collection, summary: { kind: 'future-kind', value: {} } },
        ...page.hits.slice(5),
      ],
    },
    {
      ...page,
      hits: [
        ...page.hits.slice(0, 4),
        { ...collection, key: { ...collection.key, owner: 'content' } },
        ...page.hits.slice(5),
      ],
    },
    { hits: 'not-a-page', kinds: page.kinds, next: page.next, as_of: page.as_of },
    { ...page, hits: [...page.hits.slice(0, 4), { ...collection, summary: null }, ...page.hits.slice(5)] },
    {
      ...page,
      hits: [
        ...page.hits.slice(0, 4),
        {
          ...collection,
          summary: { ...collection.summary, value: { ...collection.summary.value, rule: { private: true } } },
        },
        ...page.hits.slice(5),
      ],
    },
  ];
  for (const malformed of invalidPages) {
    expect(parseDiscoveryPage(malformed)).toBeUndefined();
    const { discovery } = await readDiscovery(request, async () => ({ status: 200, data: malformed }));
    expect(discovery.status).toBe('unavailable');
    const html = renderToStaticMarkup(createElement(DiscoveryResults, { state: discovery, locale: 'en' }));
    expect(html).not.toContain('Mira’s public shelf');
    expect(html).not.toContain('A supplied current excerpt.');
  }
  const failedHydration = await readDiscovery(request, async () => ({ status: 503, error: { code: 'unavailable' } }));
  expect(failedHydration.discovery.status).toBe('unavailable');
});

test('sparse and empty pages retain native continuation and supplied kind-count evidence', async () => {
  const page = mixedPage();
  const sparse = {
    ...page,
    hits: [page.hits[4]!],
    viewerFacts: { state: 'current' as const, question: null, rows: [] },
    next: 'native-next-page',
  };
  const sparseRead = await readDiscovery(request, async () => ({ status: 200, data: sparse }));
  expect(sparseRead.discovery.status).toBe('ready');
  if (sparseRead.discovery.status !== 'ready') throw new Error('Sparse Search page was unavailable');
  expect(sparseRead.discovery.page.next).toBe('native-next-page');
  expect(sparseRead.discovery.page.kinds.values.map(({ id, count }) => [id, count])).toEqual(
    page.kinds.values.map(({ id, count }) => [id, count]),
  );

  const empty = { ...sparse, hits: [], next: 'native-empty-continuation' };
  const emptyRead = await readDiscovery(request, async () => ({ status: 200, data: empty }));
  expect(emptyRead.discovery.status).toBe('ready');
  if (emptyRead.discovery.status !== 'ready') throw new Error('Empty Search page was unavailable');
  expect(emptyRead.discovery.page.hits).toEqual([]);
  expect(emptyRead.discovery.page.next).toBe('native-empty-continuation');
  expect(emptyRead.discovery.page.kinds.values[3]?.count).toEqual({ kind: 'collection', value: 8, exact: true });
});

test('a template keeps its own identity and locale destination without exposing a draft or loading details', () => {
  const page = structuredClone(discoveryExample);
  const { route, id } = page.hits[0]!.key;
  const value = {
    id,
    title: 'Game night tier list',
    description: 'Rank the cast together',
    templateKind: 'board' as const,
    language: 'en',
    tags: ['party', 'characters'],
  };
  const template = {
    key: { owner: 'templates' as const, kind: 'template' as const, route, id },
    summary: { kind: 'template' as const, value },
  };
  const wire = { ...page, hits: [template, ...page.hits] };
  const parsed = parseDiscoveryPage(wire)!;
  expect(parsed.hits[0]!.summary).toEqual(template.summary);
  expect(discoveryKey(parsed.hits[0]!)).not.toBe(discoveryKey(parsed.hits[1]!));
  const html = renderToStaticMarkup(
    createElement(DiscoveryResults, { state: { status: 'ready', page: parsed }, locale: 'zh-Hant' }),
  );
  const row = renderedDocument(html).querySelector('[data-discovery-template]');
  expect(row?.querySelector('a')?.getAttribute('href')).toBe('/zh-Hant/templates/' + id);
  expect(row?.textContent).toContain('#characters');
  expect(row?.textContent).toContain(value.title);
  for (const malformed of [
    { ...value, definition: {} },
    { ...value, templateKind: 'post' },
    { ...value, tags: Array(13).fill('overflow') },
  ]) {
    expect(
      parseDiscoveryPage({ ...wire, hits: [{ ...template, summary: { kind: 'template', value: malformed } }] }),
    ).toBeUndefined();
  }
});
