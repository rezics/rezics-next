import { expect } from 'bun:test';
import { Pool } from 'pg';
import { expect as browserExpect } from 'playwright/test';
import type { Locator } from 'playwright';
import { planReads, platformRegistry, type BookSelection } from '@rezics/composition';
import { bundledDigest } from '@rezics/definitions/bundled';
import { slug } from '@rezics/definitions/slug';
import { fromPlainText } from '@rezics/document';
import { receiveZonePage } from '../../src/zones/receive';
import { parseZoneVisit } from '../../src/zones/visit';
import { nativeTypeListPage } from '../../src/features/pages/type-list-page-admission.ts';
import { copyStarter } from '../../src/features/zones/manage/starters.ts';
import { parseCatalogueSearchPage } from '../../src/search/discovery.ts';
import type { ZonePageResponse } from '../../../../services/kernel/src/zones/contract.ts';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { pageReady, problemCode } from './book-catalogue-browser.ts';
import { grantGlobalCatalogueWrite } from './library-navigation-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { prepareNativeWebSearch } from './search-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('Books Zone catalogue');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, 360_000, async () => {
  await prepareNativeWebSearch('books-zone');
  await prepareNativeAuthMessages();
  stack = await startNativeWebStack({ bundledClient: true, bookCatalogue: true, observeZonePage: true });
  auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
  const owner = await stack.authPersona('alice');
  await payload(
    await grantGlobalCatalogueWrite(stack, owner.accountId, ['subject:create', 'zone:create']),
    201,
    'grant Books creation',
  );
});
nativeAfterAll(lifecycle, 180_000);

async function payload<T>(response: Response, status: number, operation: string): Promise<T> {
  const body: unknown = await response.json();
  expect(response.status, `${operation} (problem: ${problemCode(body) ?? 'none'})`).toBe(status);
  return body as T;
}

function write(body: object, revision?: string): RequestInit {
  return {
    method: revision === undefined ? 'POST' : 'PUT',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': JSON.stringify(crypto.randomUUID()),
      ...(revision === undefined ? {} : { 'if-match': JSON.stringify(revision) }),
    },
    body: JSON.stringify(body),
  };
}

function readPage(
  readPath: string,
  target: { route: string } | { subject: string },
  viewer?: 'alice' | 'bob',
  cursor?: string,
  selection?: BookSelection,
) {
  const url = cursor === undefined ? readPath : `${readPath}?${new URLSearchParams({ cursor })}`;
  return stack.kernel(
    url,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target, languages: ['en'], selection }),
    },
    viewer,
  );
}

// Text readiness and the public type rank advance independently. Observe the
// worker's own active generation without advancing or seeding either index.
async function waitForBookPublication(ids: readonly string[], withdrawn?: string) {
  if (!stack.searchWorker) throw new Error('Books needs the native Search worker');
  const { prefix } = stack.searchWorker;
  const pool = new Pool({ connectionString: stack.databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    await browserExpect
      .poll(
        async () => {
          const { rows } = await pool.query<{ published: number; retired: number }>(
            `SELECT count(DISTINCT k.subject) FILTER (WHERE k.subject=ANY($2::uuid[]))::int AS published,
                    count(*) FILTER (WHERE k.subject=$3::uuid)::int AS retired
             FROM search.generation_publication j
             JOIN search.type_collection_rank_build b
               ON (b.partition_no,b.publication_job,b.physical_target,b.incarnation)
                = (j.partition_no,j.job,j.physical_target,j.native_incarnation)
             JOIN search.type_collection_rank_publication p
               ON (p.partition_no,p.physical_target,p.incarnation)=(b.partition_no,b.physical_target,b.incarnation)
             JOIN search.type_collection_rank_key k
               ON (k.partition_no,k.physical_target,k.incarnation,k.subject_type)
                = (p.partition_no,p.physical_target,p.incarnation,p.subject_type)
             WHERE j.partition_no=0 AND j.prefix=$1 AND j.family='subjects' AND j.phase='active' AND j.fence IS NULL
               AND b.phase='ready' AND p.ready AND p.subject_type='schema:Book' AND (k.subject=ANY($2::uuid[]) OR k.subject=$3::uuid)
             GROUP BY j.job`,
            [prefix, ids, withdrawn ?? null],
          );
          return rows.length === 1 ? rows[0] : undefined;
        },
        {
          timeout: 90_000,
          intervals: [250, 500, 1000],
          message: 'the active Book type publication reflects the current catalogue',
        },
      )
      .toEqual({ published: ids.length, retired: 0 });
  } finally {
    await pool.end();
  }
}

async function browseBooks(
  readPath: string,
  route: string,
  selection?: BookSelection,
  viewer: 'alice' | 'bob' = 'alice',
): Promise<ZonePageResponse> {
  const cursors = new Set<string>();
  let cursor: string | undefined;
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await readPage(readPath, { route }, viewer, cursor, selection);
    if (response.status !== 202)
      return payload(response, 200, `admitted Books ${route || 'home'} attempt ${attempt + 1}`);
    const progress = await payload<{ next: string }>(response, 202, 'native Books page preparation');
    expect(progress.next).toMatch(/^[A-Za-z0-9_-]{1,4864}$/);
    expect(cursors.has(progress.next), 'native page preparation advances').toBe(false);
    cursors.add(progress.next);
    cursor = progress.next;
  }
  throw new Error('Books Zone did not deliver a complete page after following its native preparation cursors');
}

function classification(property: string, content: string) {
  return [
    {
      property: { id: property },
      value: { type: 'value', content },
      rank: 'normal',
      qualifiers: [],
      references: [
        {
          parts: [
            {
              property: { id: 'schema:url' },
              value: { type: 'value', content: 'https://example.org/fixtures/books-zone' },
            },
          ],
        },
      ],
    },
  ];
}

async function term(label: string) {
  const create = async (body: object) =>
    (
      await payload<{ subject: { id: string } }>(
        await stack.kernel('/v1/subjects', write(body), 'alice'),
        201,
        'create classification identity',
      )
    ).subject.id;
  const scheme = await create({ type: 'skos:ConceptScheme', labels: { en: label + ' scheme' } });
  const concept = await create({
    type: 'skos:Concept',
    labels: { en: label },
    statements: { 'skos:inScheme': classification('skos:inScheme', scheme) },
  });
  return { scheme, concept, label };
}

async function subject(
  type: 'schema:Book' | 'schema:BookSeries',
  title: string,
  synopsis: string,
  keywords?: string,
  genre?: string,
) {
  const { subject } = await payload<{ subject: { id: string; type: string } }>(
    await stack.kernel(
      '/v1/subjects',
      write({
        type,
        labels: { en: title },
        statements: {
          ...(keywords ? { 'schema:keywords': classification('schema:keywords', keywords) } : {}),
          ...(genre ? { 'schema:genre': classification('schema:genre', genre) } : {}),
          'schema:abstract': [
            {
              property: { id: 'schema:abstract' },
              value: {
                type: 'value',
                content: { document: fromPlainText(synopsis), language: 'en', licence: 'CC-BY-4.0' },
              },
              references: [
                {
                  parts: [
                    {
                      property: { id: 'schema:url' },
                      value: { type: 'value', content: 'https://example.org/fixtures/books-zone' },
                    },
                  ],
                },
              ],
              qualifiers: [],
              rank: 'normal',
            },
          ],
        },
      }),
      'alice',
    ),
    201,
    `create released ${type}`,
  );
  expect(subject.type).toBe(type);
  return subject.id;
}

const memberPaths = (list: Locator) =>
  list
    .locator('a[data-slot="cover-card-title"]:visible')
    .evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).pathname));

nativeTest(
  'an independent visitor returns to a filtered Books list after withdrawal',
  240_000,
  async () => {
    const owner = await stack.authPersona('alice');
    const visitor = await stack.authPersona('bob');
    const steward = await stack.authPersona('steward');
    expect(visitor.accountId).not.toBe(owner.accountId);
    await payload(
      await grantGlobalCatalogueWrite(stack, steward.accountId, ['moderation:hide']),
      201,
      'grant independent withdrawal',
    );

    // The shared keyword spans two pages. Each work is its genre's sole witness.
    const marker = crypto.randomUUID().slice(0, 12);
    const tag = await term('Bird migration ' + marker);
    const books = [];
    for (const [name, kind] of [
      ['Arctic routes', 'Atlas'],
      ['Ocean crossings', 'Field notes'],
      ['Winter flights', 'Travelogue'],
    ] as const) {
      const genre = await term(kind + ' ' + marker);
      const title = name + ' ' + marker;
      const id = await subject('schema:Book', title, 'A study of the annual migration.', tag.concept, genre.concept);
      books.push({ id, title, genre });
    }
    await waitForBookPublication(books.map(({ id }) => id));
    const configuration = copyStarter('book')!;
    const node = configuration.pages
      .find(({ route }) => route === 'works')!
      .document.content.find(({ props }) => props.id === 'works')!;
    // Two displayed books permit a complete three-book observation under Search's
    // native key budget. The original continuation carries the third work.
    node.props.limit = 2;
    const { zone } = await payload<{ zone: { id: string; revision: string } }>(
      await stack.kernel('/v1/zones', write({ configuration, mounts: [], visibility: 'private' }), 'alice'),
      201,
      'create paginated Books Zone',
    );
    const readPath = `/v1/zones/${zone.id}:readPage`;
    const works = { route: 'works' };
    expect((await readPage(readPath, works, 'bob')).status).toBe(404);
    await payload(
      await stack.kernel(
        `/v1/zones/${zone.id}:publish`,
        { ...write({ visibility: 'public' }, zone.revision), method: 'POST' },
        'alice',
      ),
      200,
      'publish the fixture Zone',
    );
    expect(
      await payload(await readPage(readPath, works, 'bob'), 403, 'visitor needs independent source admission'),
    ).toMatchObject({ code: 'platform_closed' });
    await payload(
      await grantGlobalCatalogueWrite(stack, visitor.accountId, ['gate:zone_sources']),
      201,
      'admit only the fixture visitor',
    );
    expect((await readPage(readPath, works)).status).toBe(403);

    const first = await browseBooks(readPath, 'works', undefined, 'bob');
    expect(receiveZonePage(first)?.classifications).toContainEqual({
      ...tag,
      node: 'works',
      property: 'schema:keywords',
    });
    const browser = (await auth.signIn('bob')).continueOnPage();
    const home = `/en/zones/${zone.id}`;
    await browser.goto(stack.web + home + '/works', { waitUntil: 'domcontentloaded' });
    await pageReady(browser, 'visitor Books catalogue');
    const keyword = browser.getByRole('link', { name: tag.label, exact: true });
    await keyword.click();
    await browserExpect(keyword).toHaveAttribute('aria-current', 'true');
    const filtered = parseZoneVisit(browser.url().slice(stack.web.length), 'en')!;
    expect(filtered.selection?.filters).toEqual([
      { node: 'works', property: 'schema:keywords', scheme: tag.scheme, concept: tag.concept },
    ]);
    const section = '[data-book-section="works"]';
    const list = browser.locator(section);
    const more = (await list.locator('[data-slot="next-page"]').getAttribute('href'))!;
    const continuation = parseZoneVisit(more, 'en')!;
    expect(continuation.cursor).toBeTruthy();
    expect(continuation.selection).toEqual(filtered.selection);
    const links = list.locator('a[data-slot="cover-card-title"]:visible');
    await browserExpect(links).toHaveCount(2);
    const link = links.first();
    const entry = new URL((await link.getAttribute('href'))!, stack.web);
    const withdrawn = books.find(({ id }) => entry.pathname === home + '/subjects/' + id)!;
    const others = books.filter(({ id }) => id !== withdrawn.id);
    const via = entry.searchParams.get('via')!;
    expect(parseZoneVisit(via, 'en')).toEqual({ ...filtered, focus: 'works.' + withdrawn.id });
    await browserExpect(browser.getByRole('link', { name: withdrawn.genre.label, exact: true })).toBeVisible();
    const [reader] = await Promise.all([browser.waitForEvent('popup'), link.click()]);
    await reader.waitForURL(entry.href);
    await browserExpect(reader.getByRole('heading', { level: 1, name: withdrawn.title, exact: true })).toBeVisible();

    // The visitor retains access to the Zone but loses the opened target while away.
    await payload(
      await stack.kernel(
        `/v1/subjects/${withdrawn.id}:hide`,
        write({ reason: 'Withdraw this catalogue work' }),
        'steward',
      ),
      200,
      'withdraw the opened work',
    );
    expect((await readPage(readPath, { subject: withdrawn.id }, 'bob')).status).toBe(404);
    await waitForBookPublication(
      others.map(({ id }) => id),
      withdrawn.id,
    );
    const current = await browseBooks(readPath, 'works', filtered.selection, 'bob');
    const terms = receiveZonePage(current)?.classifications;
    expect(terms).toContainEqual({ ...tag, node: 'works', property: 'schema:keywords' });
    expect(terms?.some(({ concept }) => concept === withdrawn.genre.concept)).toBe(false);
    const back = reader.locator(`[data-zone-shell] a[href="${via}"]`);
    await back.focus();
    await reader.keyboard.press('Enter');
    await reader.waitForURL(stack.web + via);
    const restored = reader.locator(section);
    const checkCurrent = async () => {
      await browserExpect
        .poll(async () => (await memberPaths(restored)).sort())
        .toEqual(others.map(({ id }) => home + '/subjects/' + id).sort());
      await browserExpect(reader.getByRole('link', { name: tag.label, exact: true })).toHaveAttribute(
        'aria-current',
        'true',
      );
      await browserExpect(reader.getByText(withdrawn.genre.label, { exact: true })).toHaveCount(0);
      await browserExpect(reader.locator(`a[href*="/subjects/${withdrawn.id}"]`)).toHaveCount(0);
      await browserExpect(reader.getByText(withdrawn.title, { exact: true })).toHaveCount(0);
    };
    await checkCurrent();
    await browserExpect(restored).toBeFocused();
    await browserExpect(restored).toBeInViewport();

    // A continuation copied before withdrawal may restart, but cannot revive the row or shortcut.
    await reader.goto(stack.web + more, { waitUntil: 'domcontentloaded' });
    await pageReady(reader, 'old Books continuation');
    await checkCurrent();
    const direct = await reader.goto(entry.href, { waitUntil: 'domcontentloaded' });
    expect(direct?.status()).toBe(404);
    expect(await direct!.text()).not.toContain(withdrawn.title);
    await browserExpect(reader.getByText(withdrawn.title, { exact: true })).toHaveCount(0);
  },
  lifecycle,
);

nativeTest(
  'a signed-in reader opens a released Book from its configured Zone and returns to the same list',
  240_000,
  async () => {
    // The saved scope and subject types come from the exact definitions loaded by the running Kernel.
    const active = await payload<{ digest: string }>(
      await stack.kernel('/v1/definitions/active'),
      200,
      'active release',
    );
    expect(active.digest).toBe(bundledDigest);
    const { release } = await payload<{
      release: { types: Record<string, unknown>; filters: Record<string, unknown> };
    }>(
      await stack.kernel(`/v1/definitions/releases/${encodeURIComponent(active.digest)}`),
      200,
      'read active released definitions',
    );
    expect(release.types['schema:Book']).toBeDefined();
    expect(release.filters['book/all']).toMatchObject({ filter: { type: { in: ['schema:Book'] } } });

    const owner = await stack.authPersona('alice');
    const marker = `bookszone${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const title = `The Reed Atlas ${marker}`;
    const synopsis = 'A marsh surveyor records the places where migrating birds return each spring.';
    const tag = await term('Marshes ' + marker);
    const genre = await term('Field guides ' + marker);
    const work = await subject('schema:Book', title, synopsis, tag.concept, genre.concept);
    const sibling = await subject('schema:Book', 'The Reed Songs ' + marker, 'Poems of the wetlands.', tag.concept);
    const outside = await subject(
      'schema:BookSeries',
      `Glass Footpaths ${marker}`,
      'A series of coastal field guides.',
    );
    await browserExpect
      .poll(
        async () => {
          const response = await stack.kernel('/v1/subjects:search', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: marker, languages: ['en'] }),
          });
          const body: unknown = await response.json();
          const subjects = parseCatalogueSearchPage(body)?.subjects;
          return {
            status: response.status,
            problem: problemCode(body),
            sibling: subjects?.find(({ id }) => id === sibling)?.type,
            work: subjects?.find(({ id }) => id === work)?.type,
          };
        },
        { timeout: 90_000, message: 'the real Search index prepares the seeded Book' },
      )
      .toMatchObject({ status: 200, work: 'schema:Book', sibling: 'schema:Book' });
    expect((await stack.kernel(`/v1/subjects/${outside}`)).status, 'negative control is a readable Subject').toBe(200);

    // Use the registered Books starter through the normal owner create and conditional configuration paths.
    const configuration = copyStarter('book')!;
    expect(configuration.labels.en).toBe('Books');
    expect(configuration.scope).toContain('book/all');
    const { zone } = await payload<{ zone: { id: string; revision: string } }>(
      await stack.kernel('/v1/zones', write({ configuration, mounts: [], visibility: 'private' }), 'alice'),
      201,
      'create private Books Zone',
    );
    const settings = `/v1/zones/${zone.id}/configuration`;
    const saved = await payload<{ zone: { revision: string } }>(
      await stack.kernel(settings, write({ configuration, mounts: [] }, zone.revision), 'alice'),
      200,
      'save configured Books Zone',
    );
    const readPath = `/v1/zones/${zone.id}:readPage`;
    expect(
      await payload(await readPage(readPath, { route: 'works' }), 404, 'anonymous Zone concealment'),
    ).toMatchObject({ code: 'not_found' });
    expect(
      await payload(await readPage(readPath, { route: 'works' }, 'alice'), 403, 'owner needs a source grant'),
    ).toMatchObject({ code: 'platform_closed' });
    await payload(
      await grantGlobalCatalogueWrite(stack, owner.accountId, ['gate:zone_sources']),
      201,
      'grant source access',
    );

    await waitForBookPublication([work, sibling]);
    const nativeSection = await browseBooks(readPath, 'works');
    expect(nativeSection.zone).toMatchObject({ id: zone.id, revision: saved.zone.revision, visibility: 'private' });
    const plan = planReads(platformRegistry, nativeSection.document, { subject: null });
    const key = plan.nodes.works!;
    const read = nativeSection.reads[key];
    expect(read?.status, 'the TypeList owns its native read slot').toBe(200);
    const listProps = nativeSection.document.content.find(({ type }) => type === 'TypeList')?.props;
    expect(listProps).toBeDefined();
    const nativeList = nativeTypeListPage(plan.reads[key], read?.body, listProps!);
    expect(nativeList?.subjects).toContainEqual(expect.objectContaining({ id: work, type: 'schema:Book' }));
    expect(nativeList?.subjects.some(({ id }) => id === outside)).toBe(false);
    expect(
      await payload(await readPage(readPath, { subject: outside }, 'alice'), 404, 'out-of-scope direct Subject'),
    ).toMatchObject({ code: 'not_found' });

    const session = await auth.signIn('alice');
    const browser = session.continueOnPage();
    const home = `/en/zones/${zone.id}`;
    const section = `${home}/works?focus=works`;
    const scopedWork = `${home}/subjects/${work}`;
    await browser.goto(stack.web + home, { waitUntil: 'domcontentloaded' });
    await pageReady(browser, 'Books Zone home');
    await browserExpect(browser.getByRole('heading', { level: 1, name: 'Books', exact: true })).toBeVisible();
    const enter = browser.getByRole('link', { name: 'All books', exact: true });
    await browserExpect(enter).toHaveAttribute('href', section);
    await enter.focus();
    await browser.keyboard.press('Enter');
    await browser.waitForURL(stack.web + section);
    await browserExpect(browser.getByRole('heading', { level: 1, name: 'Works', exact: true })).toBeVisible();
    const list = browser.getByRole('region', { name: 'All books', exact: true });
    const workLink = list.locator(`a[data-slot="cover-card-title"][href^="${scopedWork}?"]:visible`);
    await browserExpect(workLink).toBeVisible();
    const originalRows = await memberPaths(list);
    expect(originalRows).toContain(scopedWork);
    expect(originalRows).not.toContain(`${home}/subjects/${outside}`);
    const terms = receiveZonePage(nativeSection)?.classifications;
    expect(terms).toContainEqual({ ...tag, node: 'works', property: 'schema:keywords' });
    expect(terms).toContainEqual({ ...genre, node: 'works', property: 'schema:genre' });
    await browser.setViewportSize({ width: 390, height: 844 });
    for (const [term, expected] of [
      [tag, [work, sibling]],
      [genre, [work]],
    ] as const) {
      const choice = browser.getByRole('link', { name: term.label, exact: true });
      await browserExpect(choice).toBeVisible();
      const next = (await choice.getAttribute('href'))!;
      const selected = parseZoneVisit(next, 'en')!;
      expect(selected.selection?.filters).toContainEqual(
        expect.objectContaining({ concept: term.concept, scheme: term.scheme }),
      );
      expect(selected.cursor).toBeUndefined();
      const api = await browseBooks(readPath, 'works', selected.selection);
      const plan = planReads(platformRegistry, api.document, { subject: null });
      const key = plan.nodes.works!;
      const result = nativeTypeListPage(
        plan.reads[key],
        api.reads[key]?.body,
        api.document.content.find((node) => node.props.id === 'works')!.props,
      )!;
      expect(result.subjects.map((row) => row.id).sort()).toEqual([...expected].sort());
      await choice.click();
      await browser.waitForURL(stack.web + next);
      await browserExpect(choice).toHaveAttribute('aria-current', 'true');
      expect(await memberPaths(list)).toEqual(result.subjects.map((row) => home + '/subjects/' + row.id));
      expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    const refined = parseZoneVisit(browser.url().slice(stack.web.length), 'en')!;
    expect(refined.selection?.filters).toHaveLength(2);
    const entry = new URL((await workLink.getAttribute('href'))!, stack.web);
    expect(entry.pathname).toBe(scopedWork);
    const via = entry.searchParams.get('via')!;
    expect(entry.searchParams.getAll('via')).toHaveLength(1);
    expect(parseZoneVisit(via, 'en')).toEqual({ ...refined, focus: 'works.' + work });

    // Work cards open a native tab. The global canonical URL and the scoped return serve different jobs.
    await workLink.focus();
    const [reader] = await Promise.all([browser.waitForEvent('popup'), browser.keyboard.press('Enter')]);
    await reader.waitForURL(entry.href);
    await browserExpect(reader.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    await browserExpect(reader.getByText(synopsis, { exact: true }).first()).toBeVisible();
    const canonical = await reader.locator('link[rel="canonical"]').getAttribute('href');
    expect(new URL(canonical!, stack.web).pathname).toBe(`/en/subjects/${work}/${slug(title)}`);
    const back = reader.locator(`[data-zone-shell] a[href="${via}"]`);
    await browserExpect(back).toBeVisible();
    await back.focus();
    await reader.keyboard.press('Enter');
    await reader.waitForURL(stack.web + via);
    const restored = reader.getByRole('region', { name: 'All books', exact: true });
    await browserExpect(
      restored.locator(`a[data-slot="cover-card-title"][href^="${scopedWork}?"]:visible`),
    ).toBeVisible();
    expect(await memberPaths(restored)).toEqual([scopedWork]);
    const focused = restored.locator(`a[data-slot="cover-card-title"][href^="${scopedWork}?"]:visible`);
    await browserExpect(focused).toBeFocused();
    await reader.reload();
    await browserExpect(focused).toBeFocused();
    expect(await memberPaths(restored)).toEqual([scopedWork]);
    await reader.getByRole('link', { name: 'Clear filters', exact: true }).click();
    await browserExpect.poll(() => memberPaths(restored)).toEqual(originalRows);
    await stack.syncKernelRequests();
    expect(
      stack
        .kernelRequests()
        .some(
          (request) =>
            !request.fixtureRequest &&
            request.method === 'POST' &&
            request.url === readPath &&
            request.authorization !== null &&
            request.responseStatus === 200,
        ),
      'signed-in Browser/BFF used the exact mounted native Zone page operation',
    ).toBe(true);
  },
  lifecycle,
);
