import { chooseBrowserSelect } from '../support/browser-select.ts';
import { expect } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Page } from 'playwright';
import { expect as ui } from 'playwright/test';
import { catalogueEntries } from '../../src/features/catalogue/catalogue-entry.ts';
import { m } from '../../src/paraglide/messages.js';
import { parseDiscoveryPage } from '../../src/search/discovery.ts';
import { subjectHref } from '../../src/subject/subject-href.ts';
import { problemCode } from './book-catalogue-browser.ts';
import {
  startCatalogueClassificationFixture,
  type NativeClassificationFixture,
} from './catalogue-classification-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { nativeSiteLocales, type NativeSiteLocale } from './native-site-foundation-fixture.ts';
import { prepareNativeWebSearch } from './search-fixture.ts';

const lifecycle = new NativeTestLifecycle('mounted source Concept visits');
let fixture: NativeClassificationFixture;

nativeBeforeAll(lifecycle, 600_000, async () => {
  await prepareNativeWebSearch('concept-explorer');
  fixture = await startCatalogueClassificationFixture({ waitForConceptSuggestion: false });
});

nativeAfterAll(lifecycle, 180_000);

function statement(property: string, content: string) {
  return {
    property: { id: property },
    value: { type: 'value', content },
    qualifiers: [],
    references: [],
    rank: 'normal',
  };
}

async function createSourceSubject(
  type: 'skos:Concept' | 'skos:ConceptScheme' | 'schema:Book' | 'schema:ComicSeries',
  label: string,
  statements: Record<string, ReturnType<typeof statement>[]> = {},
) {
  const response = await fixture.stack.kernel(
    '/v1/subjects',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': `"${crypto.randomUUID()}"` },
      body: JSON.stringify({ type, labels: { en: label }, ...(Object.keys(statements).length ? { statements } : {}) }),
    },
    'editor',
  );
  const text = await response.text();
  expect(response.status, text).toBe(201);
  return (JSON.parse(text) as { subject: { id: string } }).subject.id;
}

async function hydrate(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
}

nativeTest(
  'mounted Concept Works keeps its identity and localized heading in every launch locale',
  300_000,
  async () => {
    const marker = crypto.randomUUID().slice(0, 8);
    const label = `Localized Concept ${marker}`;
    const scheme = await createSourceSubject('skos:ConceptScheme', `Localized Concept Scheme ${marker}`);
    const concept = await createSourceSubject('skos:Concept', label, {
      'skos:inScheme': [statement('skos:inScheme', scheme)],
    });
    const anonymous = await fixture.auth.newContext('anonymous');
    try {
      const page = await anonymous.newPage();
      await page.setViewportSize({ width: 1280, height: 900 });

      async function expectLocalizedWorks(locale: NativeSiteLocale) {
        await ui(page).toHaveURL(
          ({ pathname }) => pathname.startsWith(`/${locale}/subjects/${concept}/`) && pathname.endsWith('/concepts'),
        );
        await hydrate(page);
        await ui(page.locator('html')).toHaveAttribute('lang', locale);
        await ui(page.getByRole('heading', { level: 1, name: label, exact: true })).toBeVisible();
        for (const name of [m.concept_tagged_works_title({}, { locale }), m.rw_works_search({}, { locale })]) {
          await ui(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
        }
      }

      async function openConcept(locale: NativeSiteLocale) {
        const path = catalogueEntries.concepts({ id: concept, label, locale }).href;
        const response = await page.goto(new URL(path, fixture.stack.web).href, { waitUntil: 'domcontentloaded' });
        expect(response?.status(), `${locale} Concept response`).toBe(200);
      }

      for (const locale of nativeSiteLocales) {
        await openConcept(locale);
        await expectLocalizedWorks(locale);
      }

      await openConcept('en');
      await hydrate(page);
      await page.getByRole('button', { name: 'Language: English', exact: true }).click();
      await page.getByRole('menuitemradio', { name: '繁體中文', exact: true }).click();
      await expectLocalizedWorks('zh-Hant');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally {
      await anonymous.close();
    }
  },
  lifecycle,
);

nativeTest(
  'mounted source Concept visit reads native identity and hierarchy, recovers the exact cursor, and returns to its classification',
  900_000,
  walkHierarchy,
  lifecycle,
);

async function walkHierarchy() {
  const marker = crypto.randomUUID().replaceAll('-', '').slice(0, 8);
  const schemeLabel = `Native scheme ${marker}`;
  const parentLabel = `Native broader ${marker}`;
  const sourceLabel = `Native source concept ${marker}`;
  const sourceCitation = `https://example.org/concepts/${marker}`;
  const citation = { property: { id: 'schema:url' }, value: { type: 'value', content: sourceCitation } };
  const scheme = await createSourceSubject('skos:ConceptScheme', schemeLabel);
  const membership = { 'skos:inScheme': [statement('skos:inScheme', scheme)] };
  const parent = await createSourceSubject('skos:Concept', parentLabel, membership);
  const source = await createSourceSubject('skos:Concept', sourceLabel, {
    ...membership,
    'skos:broader': [{ ...statement('skos:broader', parent), references: [{ parts: [citation] }] }],
  });
  const children: string[] = [];
  for (let index = 0; index < 21; index++) {
    children.push(
      await createSourceSubject('skos:Concept', `Native narrower ${marker} ${index}`, {
        ...membership,
        'skos:broader': [statement('skos:broader', source)],
      }),
    );
  }

  const sourceRead = await fixture.stack.kernel(`/v1/subjects/${source}`);
  expect(sourceRead.status).toBe(200);
  const native = (await sourceRead.json()) as {
    subject: { id: string; statements: Record<string, { id: string; value: { content: unknown } }[]> };
  };
  expect(native.subject.id).toBe(source);
  expect(native.subject.statements['skos:inScheme']?.[0]?.value.content).toBe(scheme);
  expect(native.subject.statements['skos:broader']?.[0]).toMatchObject({
    property: { id: 'skos:broader' },
    value: { content: parent },
    references: [{ parts: [citation] }],
  });
  const linkRead = await fixture.stack.kernel(
    `/v1/subjects/${source}/links?property=skos:broader&limit=20&language=en`,
  );
  expect(linkRead.status).toBe(200);
  const nativeLinks = (await linkRead.json()) as {
    links: { subject: string; property: string; statement: string }[];
    next: string | null;
  };
  expect(nativeLinks.links).toHaveLength(20);
  expect(nativeLinks.links.every((row) => row.property === 'skos:broader')).toBe(true);
  expect(nativeLinks.links.every((row) => children.includes(row.subject) && row.statement)).toBe(true);
  expect(nativeLinks.next).toBeTruthy();

  const origin = catalogueEntries.graph({ id: fixture.manga.id, label: fixture.manga.label, locale: 'en' }).href;
  const path = catalogueEntries.concepts({ id: source, label: sourceLabel, locale: 'en' }).href;
  const address = `${path}?${new URLSearchParams({ returnTo: origin, pin: 'sha256:requested-historical-pin' })}`;
  const page = await fixture.alice.context.newPage();
  page.setDefaultTimeout(60_000);
  await fixture.stack.injectKernelFailureOnce({
    method: 'GET',
    path: `/v1/subjects/${source}/links`,
    status: 503,
    body: JSON.stringify({ title: 'Temporary links failure', status: 503, code: 'dependency_unavailable' }),
  });
  const opened = await page.goto(new URL(address, fixture.stack.web).href, { waitUntil: 'domcontentloaded' });
  expect(opened?.status()).toBe(200);
  await hydrate(page);
  await ui(page.getByRole('status').filter({ hasText: m.concept_explore_pin_unsupported() })).toBeVisible();
  const identity = page.getByRole('button', {
    name: [m.resource_id_copy(), m.concept_explore_identity(), source].join(' · '),
    exact: true,
  });
  await ui(identity).toBeHidden();
  await page.getByText(m.concept_visit_identity(), { exact: true }).click();
  await ui(identity).toBeVisible();
  expect(await identity.innerText()).toBe(source);
  await ui(page.getByRole('link', { name: 'Correct this fact', exact: true })).toBeVisible();
  const broader = page.locator('section[aria-labelledby="concept-broader-heading"]');
  await broader.getByText('Citations', { exact: true }).click();
  await ui(broader.getByRole('link', { name: sourceCitation, exact: true })).toHaveAttribute('href', sourceCitation);
  const hierarchy = page.locator('section[aria-labelledby="concept-narrower-heading"]');
  const pageLabel = (number: number) =>
    [
      number === 1 ? m.search_window_previous() : m.search_window_next(),
      m.library_window_number({ page: number }),
      m.concept_explore_hierarchy_navigation(),
    ].join(' · ');
  await ui(hierarchy.getByRole('alert')).toBeVisible();
  await hierarchy.getByRole('button', { name: 'Retry this page', exact: true }).click();
  await ui(hierarchy.getByRole('link', { name: new RegExp(`Native narrower ${marker}`) }).first()).toBeVisible({
    timeout: 60_000,
  });
  await ui(hierarchy.getByRole('button', { name: pageLabel(2), exact: true })).toBeEnabled();
  const firstPageLabels = await hierarchy
    .getByRole('link', { name: new RegExp(`Native narrower ${marker}`) })
    .allTextContents();

  await fixture.stack.injectKernelFailureOnce({
    method: 'GET',
    path: `/v1/subjects/${source}/links`,
    status: 503,
    body: JSON.stringify({ title: 'Temporary links failure', status: 503, code: 'dependency_unavailable' }),
  });
  await hierarchy.getByRole('button', { name: pageLabel(2), exact: true }).click();
  await ui(hierarchy.getByRole('alert')).toBeVisible();
  expect(
    await hierarchy.getByRole('link', { name: new RegExp(`Native narrower ${marker}`) }).allTextContents(),
  ).toEqual(firstPageLabels);
  const linkRequests = () =>
    fixture.stack
      .kernelRequests()
      .filter(
        (request) =>
          request.method === 'GET' &&
          new URL(request.url, fixture.stack.kernelOrigin).pathname === `/v1/subjects/${source}/links`,
      )
      .map((request) => new URL(request.url, fixture.stack.kernelOrigin).searchParams.get('cursor'));
  const failedCursor = linkRequests().at(-1);
  expect(failedCursor).toBeTruthy();
  await hierarchy.getByRole('button', { name: 'Retry this page', exact: true }).click();
  await ui(hierarchy.getByRole('button', { name: pageLabel(1), exact: true })).toBeEnabled();
  expect(linkRequests().at(-1)).toBe(failedCursor);
  await page.getByRole('link', { name: 'Return to the selected fact', exact: true }).click();
  expect(new URL(page.url()).pathname).toBe(new URL(origin, fixture.stack.web).pathname);
  await page.close();
}

nativeTest(
  'anonymous and member recover the exact filtered Concept Works continuation and return to the same selection',
  900_000,
  walkTaggedWorks,
  lifecycle,
);

async function openAdvancedSearch() {
  const response = await fixture.stack.kernel(
    '/v1/platform/exposure/search_advanced:open',
    { method: 'POST', headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
    'governor',
  );
  expect(response.status, 'open advanced Search').toBe(200);
  await response.body?.cancel();
}

async function walkTaggedWorks() {
  const { conceptWorksAdmission } = await import('../../src/features/catalogue/source-concept-explorer/index.ts');
  const { conceptWorksLimit, conceptWorksRequest } =
    await import('../../src/features/catalogue/concept-works/index.ts');
  const { parseConceptVisitDescriptor } = await import('../../src/features/pages/source-concept-reading/navigation.ts');
  if (!fixture.stack.searchWorker) throw new Error('Native Concept Works requires the configured Search worker');
  await openAdvancedSearch();
  const marker = crypto.randomUUID().slice(0, 8);
  const schemeLabel = `Tagged Works Scheme ${marker}`;
  const parentLabel = `Tagged Works Parent ${marker}`;
  const childLabel = `Tagged Works Child ${marker}`;
  const scheme = await createSourceSubject('skos:ConceptScheme', schemeLabel);
  const membership = { 'skos:inScheme': [statement('skos:inScheme', scheme)] };
  const parent = await createSourceSubject('skos:Concept', parentLabel, membership);
  const child = await createSourceSubject('skos:Concept', childLabel, {
    ...membership,
    'skos:broader': [statement('skos:broader', parent)],
  });
  const tag = (id: string) => ({ 'schema:genre': [statement('schema:genre', id)] });
  const books = new Map<string, string>();
  for (let index = 0; index < conceptWorksLimit; index++) {
    const label = `Tagged Book ${marker} ${index}`;
    books.set(await createSourceSubject('schema:Book', label, tag(parent)), label);
  }
  const descendantLabel = `Tagged Book ${marker} child`;
  const descendant = await createSourceSubject('schema:Book', descendantLabel, tag(child));
  books.set(descendant, descendantLabel);
  const comicLabel = `Tagged Comic ${marker}`;
  await createSourceSubject('schema:ComicSeries', comicLabel, tag(parent));

  const search = conceptWorksRequest(
    { conceptId: parent, property: 'schema:genre', scheme, type: 'schema:Book', includeChildren: true },
    conceptWorksAdmission(bundledRelease, true),
    [{ id: scheme, label: schemeLabel, lang: 'en', readable: true, conceptPage: true }],
    'en',
  );
  if (!search) throw new Error('Bundled definitions must admit filtered Book genre navigation');
  const searchPath = '/v1/subjects:search';
  let lastObservation: Record<string, unknown> | undefined;
  try {
    await ui
      .poll(
        async () => {
          const response = await fixture.stack.kernel(searchPath, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(search),
          });
          const responseInfo = { status: response.status, retryAfter: response.headers.get('retry-after') };
          lastObservation = responseInfo;
          const value: unknown = await response.json();
          const page = response.ok ? parseDiscoveryPage(value) : undefined;
          if (page) {
            const matchingBooks = page.hits.filter(({ key }) => books.has(key.id)).length;
            lastObservation = { ...responseInfo, hits: page.hits.length, matchingBooks, hasNext: !!page.next };
            return !!page.next && page.hits.length === conceptWorksLimit && matchingBooks === conceptWorksLimit;
          }
          lastObservation = { ...responseInfo, code: problemCode(value) };
          return false;
        },
        { timeout: 120_000, message: 'Native Search published the exact filtered Book window' },
      )
      .toBe(true);
  } catch (error) {
    const cutoff = await import('./subject-publication-observation.ts')
      .then(({ readSubjectSearchCutoff }) => readSubjectSearchCutoff(fixture.stack, [...books.keys()]))
      .catch(() => null);
    throw new Error(
      `Native Concept Works Search readiness: ${JSON.stringify(lastObservation ?? null)}\n` +
        `Subject Search publication and alias: ${JSON.stringify(cutoff)}`,
      { cause: error },
    );
  }

  const [originId, originLabel] = books.entries().next().value!;
  const origin = subjectHref({ id: originId, label: originLabel }, 'en').href;
  const conceptPath = new URL(
    catalogueEntries.concepts({ id: parent, label: parentLabel, locale: 'en' }).href,
    fixture.stack.web,
  ).pathname;
  const filteredConcept = new URL(conceptPath, fixture.stack.web);
  filteredConcept.search = new URLSearchParams({
    role: 'schema:genre',
    property: 'schema:genre',
    scheme,
    type: 'schema:Book',
    children: 'true',
  }).toString();
  const bookName = new RegExp(`^Tagged Book ${marker} `);
  const resultIds = (links: import('playwright').Locator) =>
    links.evaluateAll((elements) =>
      elements.map((element) => new URL((element as HTMLAnchorElement).href).pathname.split('/')[3]),
    );
  const selectBook = async (page: Page) => {
    await chooseBrowserSelect(page.locator('#concept-work-type'), /^book(?: \(|$)/i);
    await page.waitForURL((url) => url.searchParams.get('type') === 'schema:Book');
  };

  async function walk(page: Page) {
    await page.setViewportSize({ width: 390, height: 844 });
    page.setDefaultTimeout(60_000);
    const response = await page.goto(new URL(origin, fixture.stack.web).href, { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);
    await hydrate(page);
    await page
      .locator('[data-slot="subject-concept-tags"]')
      .getByRole('link', { name: parentLabel, exact: true })
      .click();
    await page.waitForURL((url) => url.pathname === conceptPath && url.searchParams.get('role') === 'schema:genre');
    const hierarchy = page.locator('section[aria-labelledby="concept-narrower-heading"]');
    await ui(hierarchy.getByRole('link', { name: childLabel, exact: true })).toBeVisible();
    await selectBook(page);
    await page.getByRole('checkbox', { name: 'Include descendant Concepts', exact: true }).check();
    await page.waitForURL(
      (url) => url.searchParams.get('children') === 'true' && url.searchParams.get('scheme') === scheme,
    );

    const results = page.locator('[data-slot="concept-tagged-works-results"]');
    const links = results.getByRole('link', { name: bookName });
    await ui(links).toHaveCount(conceptWorksLimit);
    await ui(results.getByRole('link', { name: comicLabel, exact: true })).toHaveCount(0);
    const initial = await resultIds(links);
    const next = results.getByRole('button', { name: 'Show more works', exact: true });
    await ui(next).toBeEnabled();
    const box = await next.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await fixture.stack.injectKernelFailureOnce({
      method: 'POST',
      path: searchPath,
      status: 503,
      body: JSON.stringify({ status: 503, code: 'dependency_unavailable' }),
    });
    await next.click();
    await page.waitForURL((url) => url.searchParams.has('cursor'));
    const cursor = new URL(page.url()).searchParams.get('cursor');
    const alert = results.getByRole('alert');
    await ui(alert).toBeVisible();
    expect(await resultIds(links)).toEqual(initial);
    await alert.getByRole('button', { name: 'Retry this result page', exact: true }).click();
    await ui(alert).toBeHidden();
    await ui(links).toHaveCount(1);
    expect(new URL(page.url()).searchParams.get('cursor')).toBe(cursor);
    expect(new Set([...initial, ...(await resultIds(links))])).toEqual(new Set(books.keys()));

    await links.first().click();
    await page.waitForURL((url) => url.pathname !== conceptPath && url.searchParams.has('via'));
    const via = new URL(new URL(page.url()).searchParams.get('via')!, page.url());
    expect(parseConceptVisitDescriptor(via.searchParams.get('conceptVisit'))).toMatchObject({
      subject: parent,
      works: { type: 'schema:Book', includeChildren: true, scheme },
    });
    await page.getByRole('link', { name: 'Return to the source page', exact: true }).click();
    await page.waitForURL((url) => url.pathname === conceptPath);
    await hydrate(page);
    await ui(page.getByRole('heading', { name: parentLabel, exact: true })).toBeVisible();
    await ui(results).toBeVisible();

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 1280, height: 900 });
    const desktop = await page.goto(filteredConcept.href, { waitUntil: 'domcontentloaded' });
    expect(desktop?.status()).toBe(200);
    await hydrate(page);
    await ui(page.locator('html')).toHaveClass(/(?:^|\s)dark(?:\s|$)/);
    await ui(links).toHaveCount(conceptWorksLimit);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }

  const anonymous = await fixture.auth.newContext('anonymous');
  try {
    await walk(await anonymous.newPage());
  } finally {
    await anonymous.close();
  }
  const member = await fixture.auth.signIn('bob');
  try {
    await walk(member.continueOnPage());
  } finally {
    await member.context.close();
  }
}
