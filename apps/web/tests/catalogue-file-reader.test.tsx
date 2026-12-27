import { installReactGlobals } from './support/dom-globals.ts';
import { m } from '../src/paraglide/messages.js';
import { expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { planReads, platformRegistry } from '@rezics/composition';
import { act, createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as start from '../.storybook/react-start';
import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import {
  catalogueFileProfileFixture,
  withFileLocations,
  catalogueFile,
  catalogueEpisode,
} from '../src/kernel/fake/catalogue-file-profile';
import { catalogueFileReaderVisit } from '../src/features/catalogue/catalogue-file-reader/model';
import { timePresentation } from '../src/subject/time-presentation';
import { quantityText } from '../src/subject/quantity-presentation';
import type { SubjectPageData } from '../src/features/pages/subject';
import { subjectPageMessages } from '../src/features/pages/route-support';
import {
  catalogueFileDestinationHref,
  catalogueFileSourceReturnHref,
  fileEvidenceAt,
} from '../src/features/catalogue/catalogue-file-reader/navigation';

mock.module('@tanstack/react-start', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { SubjectPage: SubjectPageContent } = await import('../src/features/pages/subject');
const { withPageVisitHost } = await import('./helpers/subject-render');
const SubjectPage = withPageVisitHost(SubjectPageContent);
const { CatalogueFileDetail } = await import('../src/features/catalogue/catalogue-file-reader/reader');

async function mounted(
  run: (context: { host: HTMLElement; window: Window; render: (element: ReactNode) => Promise<void> }) => Promise<void>,
) {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/subjects/catalogue-file' });
  const restoreDomGlobals = installReactGlobals(window, {
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host);
  try {
    await run({
      host,
      window: window as unknown as Window,
      render: async (element) => act(async () => root.render(element)),
    });
  } finally {
    await act(async () => root.unmount());
    window.happyDOM.abort();
    restoreDomGlobals();
  }
}

function ordinaryPage(publicRead: SubjectRead): SubjectPageData {
  const document: SubjectPageData['document'] = {
    root: { props: {} },
    content: [
      {
        type: 'Slot',
        props: {
          id: 'header',
          name: 'header',
          children: [
            { type: 'SubjectHeader', props: { id: 'subject-header' } },
            { type: 'Slot', props: { id: 'actions', name: 'actions', children: [] } },
          ],
        },
      },
      { type: 'Statements', props: { id: 'file-facts', properties: ['schema:name', 'wdt:P4092'] } },
      { type: 'RelationGroups', props: { id: 'file-relations', property: 'schema:encodesCreativeWork', limit: 20 } },
    ],
  };
  const page: SubjectPageData = {
    subject: publicRead.subject.id,
    profile: 'catalogue-file-reader-test',
    template: { scope: 'base', key: 'schema:MediaObject' },
    document,
    reads: {},
  };
  const plan = planReads(platformRegistry, document, {
    subject: page.subject,
    account: null,
  });
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'subject') page.reads[key] = { status: 200, body: publicRead };
    else if (read.kind === 'relations') page.reads[key] = { status: 200, body: { relations: [], next: null } };
    else if (read.kind === 'links') page.reads[key] = { status: 200, body: { links: [], next: null } };
  }
  return page;
}

function renderSubject(
  page: SubjectPageData,
  read: SubjectRead,
  release: Release,
  digest: string,
  fileSource?: string,
  statementPropose: 'allowed' | 'denied' | 'unavailable' = 'allowed',
  currentHref?: string,
) {
  const supported = !!release.types[read.subject.type];
  page.catalogue = {
    state: supported ? 'released' : 'unsupported',
    type: read.subject.type,
    ...(supported ? { digest, definitions: { types: release.types, properties: release.properties } } : {}),
  };
  page.viewer ??= {
    state: 'account',
    account: '019a1b2c-3d4e-7f00-8a00-ed170e000195',
    context: read.subject.context,
    actions: { statementPropose },
  };
  const client = new QueryClient();
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: [`/en/subjects/${read.subject.id}/file`] }),
  });
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client },
      createElement(
        RouterContextProvider,
        { router },
        createElement(SubjectPage, {
          page,
          locale: 'en',
          messages: subjectPageMessages(),
          fileSource,
          currentHref,
          renderJsonLd: false,
        }),
      ),
    ),
  );
}

test('ordinary Subject separates file facts from its directed episode relation and returns to its reader anchor', async () => {
  const result = await catalogueFileProfileFixture('ready').read('forward:schema:encodesCreativeWork');
  if (!result.ok || !result.stream) throw new Error('Expected the admitted file read');
  const page = ordinaryPage(result.public);
  const html = renderSubject(page, result.public, result.release, result.digest);
  expect(html).toContain('data-slot="catalogue-file-reader-technical"');
  expect(html).toContain('data-slot="catalogue-file-reader-associations"');
  expect(html).toContain('data-direction="forward"');
  const disclosed = html.match(/href="([^"]*fileSource=[^"]+)"/g) ?? [];
  expect(
    disclosed.some((value) => value.includes(`/subjects/${catalogueEpisode}/episode-1?fileSource=${catalogueFile}`)),
  ).toBe(true);
  expect(
    disclosed.some(
      (value) => fileEvidenceAt(value.slice(6, -1).replaceAll('&amp;', '&'), 'en')?.source === catalogueFile,
    ),
  ).toBe(true);
  expect(catalogueFileSourceReturnHref(catalogueFile, 'en')).toContain('#catalogue-file-reader');
  expect(html).toContain(m.catalogue_file_disclaimer({}, { locale: 'en' }));
  expect(html).toContain('123,456,789 bytes');
  expect(html).toContain('data-slot="catalogue-file-reader-correction"');
  const correction = html.match(/<nav[^>]*data-slot="catalogue-file-reader-correction"[^>]*>[\s\S]*?href="([^"]+)"/);
  expect(correction?.[1]).toContain('?fileSource=' + catalogueFile);
  expect(html).not.toContain('data-slot="catalogue-file-reader-ownership"');
});

test('only whole byte counts use a localized file size, without rounding or inferring the unit', () => {
  const unit = 'http://www.wikidata.org/entity/Q8799';
  const size = (content: unknown) => quantityText('wdt:P3575', content, {}, 'en');
  expect(quantityText('wdt:P3575', { amount: '+19890688', unit }, {}, 'zh-Hans')).toBe('19,890,688字节');
  expect(size({ amount: '+0', unit })).toBe('0 bytes');
  expect(size({ amount: '+9007199254740993', unit })).toBe('9,007,199,254,740,993 bytes');
  expect(size({ amount: '+12.000', unit })).toBe('+12.000 B');
  expect(size({ amount: '+12', unit, lowerBound: '+11.60', upperBound: '+12.40' })).toBe('+12 (≥ +11.60; ≤ +12.40) B');
  expect(size({ amount: '+12', unit: 'wd:Q8799' })).toBe(`+12 ${m.quantity_unit_unavailable({}, { locale: 'en' })}`);
  expect(size({ amount: '+12', unit: '1' })).toBe('+12');
});

test('the ordinary file page offers matching current locations and an inverse file search without comparing retired claims', async () => {
  const result = await catalogueFileProfileFixture('ready').read('forward:schema:encodesCreativeWork');
  if (!result.ok) throw new Error('Expected the admitted file read');
  const read = withFileLocations(result.public);
  const hash = read.subject.statements['wdt:P4092']![0]!;
  const render = () => renderSubject(ordinaryPage(read), read, result.release, result.digest);
  const page = render();
  expect(page).toContain('data-slot="file-sources"');
  expect(page).toContain('GitHub · example/harbour · v1 · lantern.glb');
  expect(page).toContain(m.file_source_alternatives());
  expect(page).toContain(m.file_source_compare());
  expect(page).toContain('f.rezics%3AhasFile=' + catalogueFile);
  hash.rezics = { ...hash.rezics, release: 'sha256:retired' };
  expect(render()).not.toContain(m.file_source_compare());
});

test('a browser file comparison uses the selected bytes and respects cancellation', async () => {
  const { localFileDigest } = await import('../src/features/catalogue/local-file-digest');
  const input = new Blob([new Uint8Array(1024 * 1024), 'lantern']);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await input.arrayBuffer())), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const controller = new AbortController();
  const result = await localFileDigest(input, controller.signal, () => {});
  expect(result).toEqual({ size: input.size, sha256: digest });
  await expect(localFileDigest(input, controller.signal, () => controller.abort())).rejects.toThrow();
});

test('retired associations cannot add a destination return, and unsupported file types keep ordinary facts', async () => {
  const current = await catalogueFileProfileFixture('ready').read('forward:schema:encodesCreativeWork');
  if (!current.ok) throw new Error('Expected the current file read');
  const retiredRead = structuredClone(current.public);
  const assertion = retiredRead.subject.statements['schema:encodesCreativeWork']?.[0];
  if (!assertion) throw new Error('Expected the current file association');
  retiredRead.subject.statements['schema:encodesCreativeWork'] = [
    {
      ...assertion,
      rezics: { ...assertion.rezics, release: 'sha256:retired' },
    },
  ];
  const retiredHtml = renderSubject(ordinaryPage(retiredRead), retiredRead, current.release, current.digest);
  expect(retiredHtml).not.toContain(`/subjects/${catalogueEpisode}/episode-1?fileSource=`);

  const missing = await catalogueFileProfileFixture('unreleased').read();
  if (!missing.ok) throw new Error('Expected generic facts without file definitions');
  const unsupportedRead = structuredClone(missing.public);
  unsupportedRead.subject.type = 'wd:Q82753';
  const source = current.public.subject.statements['wdt:P4092']?.[0];
  if (!source) throw new Error('Expected a generic fact example');
  unsupportedRead.subject.statements['schema:name'] = [
    {
      ...source,
      id: '00000000-0000-4000-8000-00000000a219',
      property: { id: 'schema:name', data_type: 'string' },
      value: { type: 'value', content: 'Generic file title' },
      rezics: { ...source.rezics, release: missing.digest },
    },
  ];
  const unsupportedPage = ordinaryPage(unsupportedRead);
  const unsupportedHtml = renderSubject(
    unsupportedPage,
    unsupportedRead,
    missing.release,
    missing.digest,
    unsupportedRead.subject.id,
  );
  expect(unsupportedHtml).toContain(m.catalogue_file_reader_unsupported({}, { locale: 'en' }));
  expect(unsupportedHtml).toContain('Generic file title');
  expect(unsupportedHtml).not.toContain('data-slot="catalogue-file-reader-recovery"');
  expect(unsupportedHtml).not.toMatch(/href="\/en\/subjects\/[^\"]+\/file(?:\?|\")/);
  const destination = renderSubject(ordinaryPage(current.public), current.public, current.release, current.digest)
    .match(/href="([^"]*fileSource=[^"]+)"/)![1]!
    .replaceAll('&amp;', '&');
  const back = catalogueFileSourceReturnHref(catalogueFile, 'en', '', fileEvidenceAt(destination, 'en'))!;
  expect(
    renderSubject(unsupportedPage, unsupportedRead, missing.release, missing.digest, undefined, 'allowed', back),
  ).toContain(m.catalogue_file_reader_unsupported({}, { locale: 'en' }));
});

test('native page action decisions keep denied and unavailable correction controls closed', async () => {
  const result = await catalogueFileProfileFixture('ready').read();
  if (!result.ok) throw new Error('Expected the current recorded catalogue definitions');
  const denied = renderSubject(
    ordinaryPage(result.public),
    result.public,
    result.release,
    result.digest,
    undefined,
    'denied',
  );
  const unavailable = renderSubject(
    ordinaryPage(result.public),
    result.public,
    result.release,
    result.digest,
    undefined,
    'unavailable',
  );
  expect(denied).not.toContain('data-slot="catalogue-file-reader-correction"');
  expect(unavailable).not.toContain('data-slot="catalogue-file-reader-correction"');
  expect(denied).toContain('Episode 1 file A');
  expect(unavailable).toContain('Episode 1 file A');
  expect(denied).toContain(m.changes_correction_denied({}, { locale: 'en' }));
  expect(unavailable).toContain(m.correction_actions_unavailable({}, { locale: 'en' }));
});

test('a viewer identity without catalogue action advice does not admit a correction', async () => {
  const result = await catalogueFileProfileFixture('ready').read();
  if (!result.ok) throw new Error('Expected the current recorded catalogue definitions');
  const page = ordinaryPage(result.public);
  page.viewer = { kind: 'account', account: catalogueFile };
  const html = renderSubject(page, result.public, result.release, result.digest);
  expect(html).toContain('Episode 1 file A');
  expect(html).not.toContain('data-slot="catalogue-file-reader-correction"');
});

test('return destinations stay in the same locale and accept only a subject path', () => {
  expect(catalogueFileDestinationHref(`/en/subjects/${catalogueEpisode}/episode-1`, catalogueFile, 'en')).toContain(
    `fileSource=${catalogueFile}#catalogue-file-reader`,
  );
  expect(
    catalogueFileDestinationHref(`/ja/subjects/${catalogueEpisode}/episode-1`, catalogueFile, 'en'),
  ).toBeUndefined();
  expect(catalogueFileDestinationHref('https://example.test/en/subjects/episode', catalogueFile, 'en')).toBeUndefined();
});

test('one exact inspection keeps value provenance and grouped evidence while concealed and historical targets stay closed', async () => {
  const result = await catalogueFileProfileFixture('ready').read('forward:schema:encodesCreativeWork');
  if (!result.ok) throw new Error('Expected the admitted current catalogue read');
  const publicRead = structuredClone(result.public);
  const hash = publicRead.subject.statements['wdt:P4092']?.[0];
  if (!hash) throw new Error('Expected the admitted hash assertion');
  const timeValue = {
    time: '-0044-03-15T00:00:00Z',
    precision: 11,
    calendarmodel: 'http://www.wikidata.org/entity/Q1985786',
    timezone: 0,
    before: 1,
    after: 2,
  };
  hash.rezics = { release: 'sha256:accepted-statement', revision: 9 };
  hash.qualifiers.push(
    { property: { id: 'schema:startDate', data_type: 'time' }, value: { type: 'value', content: timeValue } },
    { property: { id: 'schema:description', data_type: 'string' }, value: { type: 'somevalue' } },
    { property: { id: 'schema:description', data_type: 'string' }, value: { type: 'novalue' } },
  );
  hash.references = [
    {
      parts: [
        { property: { id: 'schema:datePublished', data_type: 'time' }, value: { type: 'value', content: timeValue } },
      ],
    },
    {
      parts: [{ property: { id: 'schema:description', data_type: 'string' }, value: { type: 'novalue' } }],
    },
  ];
  const visit = catalogueFileReaderVisit({
    locale: 'en',
    public: publicRead,
    release: result.release,
    digest: result.digest,
  });
  await mounted(async ({ host, window, render }) => {
    await render(createElement(CatalogueFileDetail, { visit }));
    const assertion = host.querySelector<HTMLButtonElement>('[data-property="wdt:P4092"] [data-inspection-trigger]');
    if (!assertion) throw new Error('Expected an exact assertion inspection control');
    expect(host.querySelector('[data-slot="catalogue-file-inspection"]')).toBeNull();
    expect(host.textContent).not.toContain('sha256');
    await act(async () => assertion.click());
    await act(async () => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve())));
    const panel = host.querySelector<HTMLElement>('[data-slot="catalogue-file-inspection"]');
    expect(panel?.textContent).toContain('Evidence inspection');
    expect(panel?.textContent).toContain('abc123def456');
    expect(panel?.textContent).toContain('sha256');
    expect(panel?.textContent).toContain('Unknown value');
    expect(panel?.textContent).toContain('No value');
    expect(panel?.textContent).toContain(timePresentation(timeValue, 'en').text);
    expect(panel?.textContent).toContain('sha256:accepted-statement');
    expect(panel?.textContent).toContain(String(hash.rezics.revision));
    expect(panel?.querySelectorAll('[data-slot="catalogue-file-inspection-references"] ol > li')).toHaveLength(2);
    expect(panel?.querySelector('[data-qualifier-property="schema:description"] ol')?.children).toHaveLength(2);
    expect(window.document.activeElement).toBe(panel?.querySelector('#catalogue-file-inspection-heading'));

    const association = host.querySelector<HTMLButtonElement>('[data-inspection-kind="association"]');
    if (!association) throw new Error('Expected an admitted episode association');
    await act(async () => association.click());
    expect(host.querySelectorAll('[data-slot="catalogue-file-inspection"]')).toHaveLength(1);
    expect(host.querySelector('[data-slot="catalogue-file-inspection"]')?.textContent).toContain('Episode 1');
    expect(association.getAttribute('aria-expanded')).toBe('true');
    const close = host.querySelector<HTMLButtonElement>('[data-slot="catalogue-file-inspection"] button');
    if (!close) throw new Error('Expected the inspection close control');
    await act(async () => {
      close.click();
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    });
    expect(window.document.activeElement).toBe(association);
  });

  const concealedResult = await catalogueFileProfileFixture('concealed-episode').read(
    'forward:schema:encodesCreativeWork',
  );
  if (!concealedResult.ok) throw new Error('Expected the admitted concealed-episode read');
  const concealed = catalogueFileReaderVisit({
    locale: 'en',
    public: concealedResult.public,
    release: concealedResult.release,
    digest: concealedResult.digest,
  });
  const concealedMarkup = renderToStaticMarkup(createElement(CatalogueFileDetail, { visit: concealed }));
  expect(concealedMarkup).toContain('currently concealed');
  expect(concealedMarkup).not.toContain(catalogueEpisode);

  const historicalRead = structuredClone(result.public);
  historicalRead.subject.statements['schema:encodesCreativeWork']![0]!.rezics.release = 'sha256:historical';
  const historical = catalogueFileReaderVisit({
    locale: 'en',
    public: historicalRead,
    release: result.release,
    digest: result.digest,
  });
  const historicalAssociation = historical.associations.find((item) => item.target.id === catalogueEpisode);
  expect(historicalAssociation?.historical).toBe(true);
  const episodeDestination = catalogueFileDestinationHref(
    '/en/subjects/' + catalogueEpisode + '/episode-1',
    catalogueFile,
    'en',
  );
  if (!episodeDestination) throw new Error('Expected the same-locale episode destination');
  const historicalMarkup = renderToStaticMarkup(createElement(CatalogueFileDetail, { visit: historical }));
  expect(historicalMarkup).toContain(m.release_fidelity_historical({}, { locale: 'en' }));

  historical.associations.forEach((item) => {
    item.readability = 'unreadable';
  });
  const unreadableMarkup = renderToStaticMarkup(createElement(CatalogueFileDetail, { visit: historical }));
  expect(unreadableMarkup).toContain(m.release_fidelity_work_unreadable({}, { locale: 'en' }));
  const emptyRead = structuredClone(result.public);
  emptyRead.subject.statements = {};
  emptyRead.subject.sourceRecords = [];
  const empty = catalogueFileReaderVisit({
    locale: 'en',
    public: emptyRead,
    release: result.release,
    digest: result.digest,
  });
  expect(empty.state).toBe('empty');
  const emptyMarkup = renderToStaticMarkup(createElement(CatalogueFileDetail, { visit: empty }));
  expect(emptyMarkup).toContain('data-slot="catalogue-file-reader-empty"');
  expect(emptyMarkup).toContain(m.catalogue_file_empty({}, { locale: 'en' }));
});
