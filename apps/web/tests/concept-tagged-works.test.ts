import type { Release } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FilterDocument } from '@rezics/filter';
import type { Related, Subject } from '../src/subject/read-contract';
import recording from '../src/kernel/recorded/definitions-release.json';
import { locales } from '../src/paraglide/runtime.js';
import {
  conceptWorksAdmission,
  projectConceptWorks,
  expandConceptWorks,
} from '../src/features/catalogue/source-concept-explorer';
import {
  boundedConceptWorksState,
  conceptWorksExactEmpty,
  conceptWorksKindOptions,
  conceptWorksNativeKindLabels,
  conceptWorksRequest,
  conceptWorksTypeLabel,
  readConceptWorksPage,
  receiveConceptWorksPage,
} from '../src/features/catalogue/concept-works';
import type { DiscoveryState } from '../src/search/discovery';
import { ConceptWeightRange } from '../src/search/condition-weight';
import { DiscoveryResults } from '../src/search/discovery-results';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { parseDiscoveryPage } from '../src/search/discovery';

const conceptId = '00000000-0000-4000-8000-000000000041';
const schemeId = '00000000-0000-4000-8000-000000000042';
const otherConceptId = '00000000-0000-4000-8000-000000000043';
const workId = '00000000-0000-4000-8000-000000000044';
const released = recording.release as unknown as Release;
const admission = conceptWorksAdmission(released, true);
const schemes = [{ id: schemeId, label: 'Genre', lang: 'en', readable: true, conceptPage: true }];

test('current Book filters fit the visit in every locale and admit Concept lookup separately from work kinds', () => {
  const release = { ...released, digest: recording.digest };
  for (const locale of locales) {
    const works = conceptWorksAdmission(release, true, locale);
    if (works.state !== 'available') throw new Error('Missing work filters for ' + locale);
    const wire = JSON.stringify(projectConceptWorks(works));
    expect(new TextEncoder().encode(wire).length).toBeLessThanOrEqual(65_536);
    expect(expandConceptWorks(JSON.parse(wire))).toEqual(works);
    expect(works.metadata.digest).toBe(recording.digest);
    expect(JSON.parse(works.conceptFilter!).type.in).toContain('skos:Concept');
    expect(works.metadata.types['skos:Concept']).toBeUndefined();
    expect(works.metadata.types['schema:Book']?.labels?.[locale]).toBe(released.types['schema:Book']!.labels?.[locale]);
    expect(works.metadata.properties['rezics:sourceTagWeightMetric']?.value).toEqual(
      released.properties['rezics:sourceTagWeightMetric']!.value,
    );
  }
  expect(admission).not.toHaveProperty('conceptFilter');
  expect(conceptWorksAdmission(release, false).state).toBe('unsupported');
});

test('the mounted weight control and committed request preserve the fixed tag, metric, spoiler and sort', () => {
  const current = conceptWorksAdmission(bundledRelease, true);
  if (current.state !== 'available') throw new Error('Bundled release must admit classified works');
  const qualifiers = [
    { property: 'rezics:sourceTagWeight', range: { gte: 2, lte: 3, unit: '1' } },
    { property: 'rezics:sourceTagWeightMetric', in: ['vndbTagsRating'] },
    { property: 'rezics:spoilerLevel', in: ['0'] },
  ];
  const request = conceptWorksRequest(
    {
      conceptId,
      property: 'schema:genre',
      scheme: schemeId,
      type: 'schema:Book',
      includeChildren: true,
      sort: 'rating',
      qualifiers,
      cursor: 'retained-page',
    },
    current,
    schemes,
    'en',
  );
  expect(request?.sort).toBe('rating');
  expect(request?.cursor).toBe('retained-page');
  expect(request?.kindCountLeaf).toBe(1);
  expect(request?.filter).toMatchObject({
    and: [
      { statement: { property: 'schema:genre', concept: { scheme: schemeId, includeChildren: true } } },
      { kind: { in: ['schema:Book'] } },
    ],
  });
  expect(conceptLeaf(request!.filter as FilterDocument)?.statement).toEqual({
    property: 'schema:genre',
    in: [conceptId],
    concept: { scheme: schemeId, includeChildren: true },
    qualifiers,
  });
  const markup = renderToStaticMarkup(
    createElement(ConceptWeightRange, {
      metadata: current.metadata,
      property: 'schema:genre',
      qualifiers,
      locale: 'en',
      onChange() {},
    }),
  );
  expect(markup).toContain('source tag weight');
  expect(markup).toContain('name="gte"');
  expect(markup).toContain('value="2"');
  expect(markup).toContain('value="3"');
  expect(markup).toContain('name="unit"');
});

function conceptLeaf(filter: FilterDocument): Extract<FilterDocument, { statement: unknown }> | undefined {
  if ('statement' in filter)
    return filter.statement.concept ? (filter as Extract<FilterDocument, { statement: unknown }>) : undefined;
  if ('and' in filter || 'or' in filter) {
    for (const child of 'and' in filter ? filter.and : filter.or) {
      const found = conceptLeaf(child);
      if (found) return found;
    }
  }
  return 'not' in filter ? conceptLeaf(filter.not) : undefined;
}

const additional: FilterDocument = {
  and: [
    { not: { statement: { property: 'schema:wordCount', range: { gte: 100, unit: '1' } } } },
    {
      statement: {
        property: 'schema:keywords',
        in: [otherConceptId],
        qualifiers: [{ property: 'rezics:spoilerLevel', in: ['1'] }],
      },
    },
  ],
};

mock.module('cloudflare:workers', () => ({ env: {} }));

test('a disclosed work tag opens the mounted Concept host with its released role, same-statement spoiler and work return', async () => {
  const { SubjectConceptTags } = await import('../src/features/pages/subject-slots');
  const subject = {
    id: workId,
    type: 'schema:Book',
    revision: 1,
    release: 'sha256:recorded',
    context: workId,
    labels: { en: 'A novel' },
    aliases: {},
    descriptions: {},
    statements: {
      'schema:genre': [
        {
          id: 'genre-statement',
          rank: 'normal',
          property: { id: 'schema:genre', data_type: 'wikibase-item' },
          value: { type: 'value', content: conceptId },
          qualifiers: [
            {
              property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
              value: { type: 'value', content: { amount: '+1', unit: '1' } },
            },
          ],
          references: [],
        },
      ],
    },
  } as unknown as Subject;
  const related = {
    [conceptId]: { id: conceptId, type: 'skos:Concept', labels: { en: 'Fantasy' } },
  } as unknown as Related;
  const markup = renderToStaticMarkup(
    createElement(SubjectConceptTags, {
      subject,
      related,
      definitions: released,
      locale: 'en',
      spoilerThreshold: 1,
    }),
  );
  const href = /href="([^"]+)"/.exec(markup)?.[1]?.replaceAll('&amp;', '&');
  if (!href) throw new Error('Expected a readable Concept tag link');
  const address = new URL(href, 'https://rezics.test');
  expect(address.pathname).toContain(`/subjects/${conceptId}/`);
  expect(address.pathname).toEndWith('/concepts');
  expect(address.searchParams.get('role')).toBe('schema:genre');
  expect(address.searchParams.get('returnTo')).toContain(`/subjects/${workId}/`);
  expect(address.searchParams.get('tagQualifiers')).toBe(
    JSON.stringify([{ property: 'rezics:spoilerLevel', in: ['1'] }]),
  );
});

test('builds one admitted Concept statement with released work kinds and the designated count leaf', () => {
  expect(admission.state).toBe('available');
  if (admission.state !== 'available') return;
  expect(
    admission.properties.some((property) => property.id === 'schema:genre' && property.types.includes('schema:Book')),
  ).toBe(true);

  const request = conceptWorksRequest(
    {
      conceptId,
      property: 'schema:genre',
      scheme: schemeId,
      type: 'schema:Book',
      spoilerThreshold: 2,
      qualifiers: [{ property: 'rezics:spoilerLevel', in: ['1'] }],
      condition: additional,
    },
    admission,
    schemes,
    'en',
  );
  expect(request?.limit).toBe(24);
  expect(request?.spoilerThreshold).toBe(2);
  expect(request?.filter).toEqual({
    and: [
      {
        and: [
          {
            statement: {
              property: 'schema:genre',
              in: [conceptId],
              concept: { scheme: schemeId },
              qualifiers: [{ property: 'rezics:spoilerLevel', in: ['1'] }],
            },
          },
          additional,
        ],
      },
      { kind: { in: ['schema:Book'] } },
    ],
  });
  expect(request?.kindCountLeaf).toBe(1);

  const descendants = conceptWorksRequest(
    { conceptId, property: 'schema:genre', scheme: schemeId, includeChildren: true },
    admission,
    schemes,
    'en',
  );
  const leaf = descendants?.filter ? conceptLeaf(descendants.filter as FilterDocument) : undefined;
  expect(leaf?.statement.concept).toEqual({ scheme: schemeId, includeChildren: true });
  expect(descendants?.filter).toMatchObject({
    and: [
      { statement: { concept: { scheme: schemeId } } },
      { kind: { in: admission.properties.find((property) => property.id === 'schema:genre')?.types } },
    ],
  });
  expect(
    conceptWorksRequest({ conceptId, property: 'schema:genre', scheme: schemeId }, admission, [], 'en'),
  ).toBeUndefined();
  expect(
    conceptWorksRequest({ conceptId, property: 'schema:unsupported', scheme: schemeId }, admission, schemes, 'en'),
  ).toBeUndefined();
});

test('retains at most 24 rows and issues one bounded Search dispatch without detail reads', async () => {
  const request = conceptWorksRequest(
    { conceptId, property: 'schema:genre', scheme: schemeId, type: 'schema:Book', sort: 'rating' },
    admission,
    schemes,
    'en',
  );
  if (!request) throw new Error('Recorded release must admit Book genre tags');
  expect(request.sort).toBe('rating');

  const retained = boundedConceptWorksState({
    status: 'ready',
    page: { hits: Array.from({ length: 24 }, () => ({})), next: null, freshness: { state: 'current' } },
  } as unknown as DiscoveryState);
  expect(retained.status).toBe('ready');
  for (const size of [64, 512, 4096]) {
    expect(
      boundedConceptWorksState({
        status: 'ready',
        page: { hits: Array.from({ length: size }, () => ({})), next: null, freshness: { state: 'current' } },
      } as unknown as DiscoveryState).status,
    ).toBe('unavailable');
  }

  const dispatches: unknown[] = [];
  const state = await readConceptWorksPage(request, async (body) => {
    dispatches.push(body);
    return { status: 503, data: { code: 'semantic_not_ready' } } as never;
  });
  expect(dispatches).toEqual([request]);
  expect(JSON.stringify(request).length).toBeLessThanOrEqual(65_536);
  expect(state.status).toBe('not-ready');
});

test('distinguishes exact empty from lagging empty and offers restart for an invalid cursor without scanning', async () => {
  const exact = {
    status: 'ready',
    page: { hits: [], next: null, freshness: { state: 'current' } },
  } as unknown as DiscoveryState;
  const lagging = {
    status: 'ready',
    page: { hits: [], next: 'opaque-next', freshness: { state: 'catching-up' } },
  } as unknown as DiscoveryState;
  expect(conceptWorksExactEmpty(exact)).toBe(true);
  expect(conceptWorksExactEmpty(lagging)).toBe(false);

  const request = conceptWorksRequest(
    { conceptId, property: 'schema:genre', scheme: schemeId, type: 'schema:Book', cursor: 'opaque-current' },
    admission,
    schemes,
    'en',
  );
  if (!request) throw new Error('Recorded release must admit Book genre tags');
  for (const window of [request, { ...request, sort: 'rating' as const }]) {
    const dispatches: unknown[] = [];
    const state = await readConceptWorksPage(window, async (body) => {
      dispatches.push(body);
      return body.cursor
        ? { status: 409, error: { code: 'search_restart_required' } }
        : { status: 200, data: discoveryExample };
    });
    expect(dispatches).toEqual([window]);
    expect(state.status).toBe('restart');
  }
});

test('work-tag visits keep the supported original window and focus while the destination consumes only its native role and qualifiers', async () => {
  const { workTagReturnHref, workTagReturn, workTagOriginatingReturn, subjectVisitReturn } =
    await import('../src/features/pages/subject-visit-navigation');
  const { originatingConceptReturn, originatingReturn } =
    await import('../src/features/pages/source-concept-reading/origin');
  const { SubjectConceptTags } = await import('../src/features/pages/subject-slots');
  const source = `/en/subjects/${workId}/novel/relations?realm=${schemeId}&node=tags&cursor=opaque%2Fpage&property=schema%3Agenre#connections`;
  const selection = {
    statement: otherConceptId,
    property: 'schema:genre',
    spoiler: 1 as const,
  };
  const returned = workTagReturnHref(source, `/en/subjects/${workId}/novel`, 'en', selection);
  expect(returned.split('#')[0]).toBe(source.split('#')[0]);
  expect(workTagReturn(new URL(returned, 'https://site.test').hash)).toEqual(selection);
  expect(originatingConceptReturn(returned, 'en')).toBe(returned);
  const later = { ...selection, window: 'sealed.' + 'a'.repeat(4089) };
  const resumed = workTagReturnHref(source, `/en/subjects/${workId}/novel`, 'en', later);
  expect(originatingConceptReturn(resumed, 'en')).toBe(resumed);
  expect(workTagReturn(new URL(resumed, 'https://site.test').hash)).toEqual(later);
  expect(originatingConceptReturn(resumed + 'a', 'en')).toBeUndefined();
  expect(originatingConceptReturn(resumed + '&window=duplicate', 'en')).toBeUndefined();
  expect(subjectVisitReturn(returned, 'en')).toBe(returned);
  expect(originatingReturn(returned)).toBeUndefined();
  expect(workTagOriginatingReturn(returned, 'ja')).toBeUndefined();
  expect(originatingConceptReturn('https://elsewhere.test/work', 'en')).toBeUndefined();
  expect(originatingConceptReturn(returned + '&focus=browse', 'en')).toBeUndefined();
  const restart = workTagReturnHref(
    '/en/subjects/invalid/name?cursor=lost',
    `/en/subjects/${workId}/novel`,
    'en',
    selection,
  );
  expect(restart).toBe(`/en/subjects/${workId}/novel#work-tags?${new URLSearchParams({ ...selection, spoiler: '1' })}`);

  const subject = {
    id: workId,
    type: 'schema:Book',
    labels: { en: 'A novel' },
    statements: {
      'schema:genre': [
        {
          id: otherConceptId,
          property: { id: 'schema:genre', data_type: 'wikibase-item' },
          rank: 'normal',
          value: { type: 'value', content: conceptId },
          qualifiers: [
            {
              property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
              value: { type: 'value', content: { amount: '+1', unit: '1' } },
            },
          ],
          references: [],
        },
      ],
    },
  } as unknown as Subject;
  const html = renderToStaticMarkup(
    createElement(SubjectConceptTags, {
      subject,
      related: {
        [conceptId]: { type: 'skos:Concept', labels: { en: 'Fantasy' }, redirect: schemeId },
      } as unknown as Related,
      locale: 'en',
      definitions: released,
      spoilerThreshold: 1,
      currentHref: source,
    }),
  );
  const href = /href="([^"]+)"/.exec(html)![1]!.replaceAll('&amp;', '&');
  const address = new URL(href, 'https://site.test');
  expect(address.pathname).toContain(conceptId);
  expect(address.pathname).not.toContain(schemeId);
  expect([...address.searchParams.keys()]).toEqual(['role', 'returnTo', 'tagQualifiers', 'spoiler']);
  const query = address.searchParams;
  const request = conceptWorksRequest(
    {
      conceptId,
      property: query.get('role')!,
      scheme: schemeId,
      qualifiers: JSON.parse(query.get('tagQualifiers')!),
      spoilerThreshold: 1,
    },
    admission,
    schemes,
    'en',
  );
  expect(request?.spoilerThreshold).toBe(1);
  expect(conceptLeaf(request!.filter as FilterDocument)?.statement).toMatchObject({
    property: 'schema:genre',
    in: [conceptId],
    qualifiers: [{ property: 'rezics:spoilerLevel', in: ['1'] }],
  });
  expect(originatingConceptReturn(query.get('returnTo'), 'en')?.split('#')[0]).toBe(source.split('#')[0]);
  expect(JSON.stringify(request)).not.toContain('opaque/page');
  expect(JSON.stringify(request)).not.toContain('returnTo');
});

test('the mounted Concept list and type control receive native Search kind labels and counts', () => {
  const recorded = structuredClone(discoveryExample);
  const book = recorded.kinds.values.find((entry) => entry.id === 'schema:Book');
  if (!book) throw new Error('Recorded discovery page must include schema:Book');
  book.labels = { en: 'Bound volume' };
  book.count = { kind: 'schema:Book', value: 2, exact: false };
  recorded.kinds.values = recorded.kinds.values.map((entry) =>
    entry.id === 'schema:Movie' || entry.id === 'schema:Person'
      ? { ...entry, count: { kind: entry.id, unavailable: true as const } }
      : entry,
  );
  const page = parseDiscoveryPage(recorded);
  if (!page) throw new Error('Recorded tagged-work page must parse');
  const received = receiveConceptWorksPage({ status: 'ready', page });
  expect(
    received.hits.some((hit) => hit.summary.kind === 'subject' && hit.summary.value.label?.value === 'Mira’s Atlas'),
  ).toBe(true);
  expect(conceptWorksNativeKindLabels(page, 'schema:Book', 'en')).toBe('Bound volume');
  expect(conceptWorksTypeLabel({ id: 'schema:Book', labels: { en: 'Book' } }, received.kinds, 'en')).toBe(
    'Bound volume (2+)',
  );
  expect(conceptWorksTypeLabel({ id: 'schema:Movie', labels: { en: 'Movie' } }, received.kinds, 'en')).toBe('Movie');
  expect(
    conceptWorksKindOptions(
      [
        { id: 'schema:Book', labels: { en: 'Book' } },
        { id: 'schema:Movie', labels: { en: 'Movie' } },
      ],
      received.kinds,
      'en',
    ),
  ).toEqual([
    { id: 'schema:Book', label: 'Bound volume (2+)' },
    { id: 'schema:Movie', label: 'Movie' },
  ]);
  const markup = renderToStaticMarkup(
    createElement(DiscoveryResults, { state: { status: 'ready', page }, locale: 'en' }),
  );
  expect(markup).toContain('Mira’s Atlas');
  expect(markup).toContain('Bound volume');
});
