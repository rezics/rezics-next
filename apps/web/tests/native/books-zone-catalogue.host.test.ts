import { expect } from 'bun:test';
import { Pool } from 'pg';
import { expect as browserExpect } from 'playwright/test';
import type { Locator, Page } from 'playwright';
import { planReads, platformRegistry, walkStructuralContent, type ListSelection } from '@rezics/composition';
import { bundledDigest } from '@rezics/definitions/bundled';
import { slug } from '@rezics/definitions/slug';
import { fromPlainText } from '@rezics/document';
import { receiveZonePage } from '../../src/zones/receive';
import { parseZoneVisit, validZoneCursor, type ZoneVisit } from '../../src/zones/visit';
import { nativeTypeListPage } from '../../src/features/pages/type-list-page-admission.ts';
import { copyStarter } from '../../src/features/zones/manage/starters.ts';
import { parseCatalogueSearchPage } from '../../src/search/discovery.ts';
import { partitionOf, routeOf } from '../../../../services/kernel/src/route/route.ts';
import { PUBLIC_FILTER_CATALOGUE_TEXT_KEYS } from '../../../../services/kernel/src/semantic/public-filter-coverage-keys.ts';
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
  stack = await startNativeWebStack({ bundledClient: true, bookCatalogue: 'withdrawals', observeZonePage: true });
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
  selection?: ListSelection,
  locale = 'en',
) {
  const url = cursor === undefined ? readPath : `${readPath}?${new URLSearchParams({ cursor })}`;
  return stack.kernel(
    url,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target, languages: [locale], selection }),
    },
    viewer,
  );
}

// Rank retirement alone cannot release a fresh catalogue read. Both hides target unreferenced Subjects.
// Observe the worker's exact receipt and home ACK on the same publication without advancing either index.
async function waitForBookPublication(
  ids: readonly string[],
  withdrawn?: { id: string; job: string },
  type: 'schema:Book' | 'bf:Instance' = 'schema:Book',
) {
  if (!stack.searchWorker) throw new Error('Books needs the native Search worker');
  const { prefix } = stack.searchWorker;
  const home = withdrawn ? partitionOf(routeOf(withdrawn.id)!) : null;
  const pool = new Pool({ connectionString: stack.databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  let publication = '';
  try {
    await browserExpect
      .poll(
        async () => {
          const { rows } = await pool.query<{ job: string; published: number; retired: number }>(
            `SELECT j.job,count(DISTINCT k.subject) FILTER (WHERE k.subject=ANY($2::uuid[]))::int AS published,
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
               AND b.phase='ready' AND p.ready AND p.subject_type=$4 AND (k.subject=ANY($2::uuid[]) OR k.subject=$3::uuid)
               AND ($3::uuid IS NULL OR EXISTS (
                 SELECT FROM semantic.public_filter_bootstrap f
                 JOIN semantic.catalogue_origin g ON g.bootstrap=f.bootstrap
                 JOIN semantic.public_filter_read_definition d
                   ON (d.partition_no,d.read_definition)=(0,f.read_definition)
                 JOIN search.public_filter_coverage_home h
                   ON (h.partition_no,h.registration,h.source_home)=(0,g.registration,$5::int)
                 JOIN semantic.catalogue_withdrawal a
                   ON (a.bootstrap,a.home,a.epoch,a.through_position)=
                      (f.bootstrap,h.source_home,h.source_epoch,h.acknowledged_position)
                 JOIN semantic.catalogue_target t
                   ON t.fingerprint=a.target_hash AND t.claimed_by=f.bootstrap AND NOT t.referenced
                 WHERE (f.partition_no,f.publication_job)=(0,j.job)
                   AND h.acknowledged_baseline=f.bootstrap AND h.acknowledged_execution=j.execution
                   AND NOT h.behind AND a.target_hash=sha256(uuid_send($3::uuid))
                   AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(g.registration,f.bootstrap,NULL,1))
                   AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending
                     WHERE live AND input_key=ANY(d.coverage_keys || $6::text[]))))
             GROUP BY j.job`,
            [prefix, ids, withdrawn?.id ?? null, type, home, PUBLIC_FILTER_CATALOGUE_TEXT_KEYS],
          );
          const result = rows.length === 1 ? rows[0] : undefined;
          publication = result?.job ?? '';
          return result;
        },
        {
          timeout: 90_000,
          intervals: [250, 500, 1000],
          message: `the active ${type} publication reflects the current catalogue`,
        },
      )
      .toEqual({ job: withdrawn?.job ?? browserExpect.any(String), published: ids.length, retired: 0 });
    return publication;
  } finally {
    await pool.end();
  }
}

async function browseBooks(
  readPath: string,
  route: string,
  selection?: ListSelection,
  viewer: 'alice' | 'bob' = 'alice',
  cursor?: string,
  locale = 'en',
): Promise<ZonePageResponse> {
  const cursors = new Set(cursor ? [cursor] : []);
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await readPage(readPath, { route }, viewer, cursor, selection, locale);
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

function relation(property: string, content: string) {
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
    statements: { 'skos:inScheme': relation('skos:inScheme', scheme) },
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
          ...(keywords ? { 'schema:keywords': relation('schema:keywords', keywords) } : {}),
          ...(genre ? { 'schema:genre': relation('schema:genre', genre) } : {}),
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

function typeList(page: ZonePageResponse, name: string) {
  const plan = planReads(platformRegistry, page.document, { subject: null });
  const node = [...walkStructuralContent(platformRegistry, page.document.content)].find(
    ({ props }) => props.id === name,
  )!;
  const key = plan.nodes[name]!;
  const read = page.reads[key];
  expect(read?.status, 'the TypeList owns its native read slot').toBe(200);
  const result = nativeTypeListPage(plan.reads[key], read?.body, node.props);
  if (!result) throw new Error(`Expected an admitted ${name} window`);
  return result;
}

async function withdraw(readPath: string, id: string, locale = 'en') {
  await payload(
    await stack.kernel(`/v1/subjects/${id}:hide`, write({ reason: 'Withdraw this catalogue item' }), 'steward'),
    200,
    'withdraw the opened item',
  );
  expect((await readPage(readPath, { subject: id }, 'bob', undefined, undefined, locale)).status).toBe(404);
}

const returnLink = (browser: Page, via: string) => browser.locator(`a[data-zone-return][href="${via}"]:visible`);

// Probe before waiting for indexing. Refusing a read is safe. A reply must not disclose the old contribution.
async function checkWithdrawalWindows(readPath: string, visit: ZoneVisit, hidden: string[]) {
  if (visit.target.kind !== 'route' || !visit.cursor) throw new Error('Expected a Zone continuation');
  for (const cursor of [visit.cursor, undefined]) {
    const response = await readPage(
      readPath,
      { route: visit.target.route },
      'bob',
      cursor,
      visit.selection,
      visit.locale,
    );
    const text = await response.text();
    for (const value of hidden) expect(text).not.toContain(value);
    const body = JSON.parse(text);
    if ((response.status === 409 && cursor) || response.status === 503) {
      expect(body).not.toHaveProperty('document');
      expect(body).not.toHaveProperty('next');
      if (response.status === 409) expect(problemCode(body)).toBe('stale_cursor');
      else expect(response.headers.get('retry-after')).toBeTruthy();
    } else if (response.status === 202) {
      expect(Object.keys(body)).toEqual(['next']);
      expect(validZoneCursor(body.next)).toBe(true);
      expect(body.next).not.toBe(visit.cursor);
    } else {
      expect(response.status).toBe(200);
      expect(text).not.toContain(visit.cursor);
      expect(receiveZonePage(body)?.zone.id).toBe(visit.zoneId);
    }
  }
}

async function checkWithdrawnSubject(browser: Page, target: URL, cue: string) {
  const direct =
    browser.url() === target.href
      ? await browser.reload({ waitUntil: 'domcontentloaded' })
      : await browser.goto(target.href, { waitUntil: 'domcontentloaded' });
  expect(direct?.status()).toBe(404);
  expect(await direct!.text()).not.toContain(cue);
  await pageReady(browser, 'withdrawn Zone member');
  const via = target.searchParams.get('via')!;
  await browserExpect(
    browser.locator(`[data-route-state="missing"] [data-route-recovery] a[href="${via}"]`),
  ).toBeVisible();
  await browserExpect(browser.getByText(cue, { exact: false })).toHaveCount(0);
}

// Use the independently admitted visitor and the same configured route for both the API and browser.
async function visitEditions(browser: Page, readPath: string, zone: string, work: string, marker: string) {
  const locale = 'zh-Hant';
  const home = `/${locale}/zones/${zone}`;
  const title = 'B 冬日之旅 ' + marker;
  const editions = [];
  for (const [label, format, english] of [
    ['A 海岸之旅 ' + marker, '初版', 'First printing'],
    ['A 海岸之旅 ' + marker, '修訂版', 'Revised printing'],
    [title, '插圖版', 'Illustrated edition'],
    [title, '平裝版', 'Paperback'],
  ] as const) {
    const { subject } = await payload<{ subject: { id: string } }>(
      await stack.kernel(
        '/v1/subjects',
        write({
          type: 'bf:Instance',
          labels: { en: (label === title ? 'Winter journeys ' : 'Coastal journeys ') + marker, [locale]: label },
          descriptions: { en: english, [locale]: format },
          statements: { 'schema:exampleOfWork': relation('schema:exampleOfWork', work) },
        }),
        'alice',
      ),
      201,
      'create an Edition of the surviving Work',
    );
    editions.push({ id: subject.id, label, format });
  }
  const job = await waitForBookPublication(
    editions.map(({ id }) => id),
    undefined,
    'bf:Instance',
  );
  await browser.goto(stack.web + home + '/editions', { waitUntil: 'domcontentloaded' });
  await pageReady(browser, 'visitor Editions list');
  const list = browser.locator('[data-book-section="editions"]');
  const next = list.locator('[data-slot="next-page"]');
  const more = (await next.getAttribute('href'))!;
  const second = parseZoneVisit(more, locale)!;
  expect(second.cursor).toBeTruthy();
  expect(second.selection?.filters).toBeUndefined();
  const native = typeList(await browseBooks(readPath, 'editions', undefined, 'bob', second.cursor, locale), 'editions');
  const choices = editions.filter(({ label }) => label === title);
  expect(native.subjects.map(({ id }) => id).sort()).toEqual(choices.map(({ id }) => id).sort());
  await next.focus();
  await browser.keyboard.press('Enter');
  await browser.waitForURL(stack.web + more);
  const paths = native.subjects.map(({ id }) => home + '/subjects/' + id);
  await browserExpect.poll(() => memberPaths(list)).toEqual(paths);
  await browserExpect(list.locator('[data-zone-filters]')).toHaveCount(0);
  const illustrated = choices.find(({ format }) => format === '插圖版')!;
  for (const [index, { id, format }] of [...choices, illustrated].entries()) {
    const source = browser.url();
    const link = list.locator(`a[data-slot="cover-card-title"][href^="${home}/subjects/${id}?"]`);
    await browserExpect(link).toContainText(format);
    const target = new URL((await link.getAttribute('href'))!, stack.web);
    const via = target.searchParams.get('via')!;
    expect(parseZoneVisit(via, locale)).toEqual({ ...second, focus: 'editions.' + id });
    const removing = index === choices.length;
    const tab = removing
      ? (await Promise.all([browser.context().waitForEvent('page'), link.click({ button: 'middle' })]))[0]
      : undefined;
    if (tab) {
      await tab.waitForURL(target.href);
      await browserExpect(tab.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
      await browserExpect(returnLink(tab, via)).toBeVisible();
      await browser.bringToFront();
      expect(browser.url()).toBe(source);
    }
    await link.focus();
    await browser.keyboard.press('Enter');
    await browser.waitForURL(target.href);
    await browserExpect(browser.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    await browserExpect(browser.getByText(format, { exact: true }).first()).toBeVisible();
    if (tab) {
      await withdraw(readPath, id, locale);
      await checkWithdrawalWindows(readPath, second, [id, format]);
      await waitForBookPublication(
        editions.filter((item) => item.id !== id).map((item) => item.id),
        { id, job },
        'bf:Instance',
      );
      await checkWithdrawnSubject(tab, target, format);
      await tab.close();
      await browser.bringToFront();
    }
    if (index === 1) {
      // The address still names the illustration. Back must restore the paperback opened from that entry.
      expect(parseZoneVisit(source.slice(stack.web.length), locale)?.focus).toBe('editions.' + illustrated.id);
      await browser.goBack({ waitUntil: 'domcontentloaded' });
      await browser.waitForURL(source);
    } else {
      await returnLink(browser, via).focus();
      await browser.keyboard.press('Enter');
      await browser.waitForURL(stack.web + via);
    }
    if (!removing) {
      await browserExpect(link).toBeFocused();
      await browserExpect(link).toBeInViewport();
      expect(await memberPaths(list)).toEqual(paths);
      if (index === 0) {
        await browser.reload({ waitUntil: 'domcontentloaded' });
        await browserExpect(link).toBeFocused();
        expect(await memberPaths(list)).toEqual(paths);
      }
      continue;
    }

    // A stale Edition continuation can be refused without a page. Only a fresh read proves membership.
    const unavailable = browser.locator('[data-route-state="unavailable"]');
    await browserExpect(list.or(unavailable)).toBeVisible();
    if (await list.isVisible()) await browserExpect(list).toBeFocused();
    else {
      await browserExpect(unavailable.locator('[data-route-retry]')).toBeVisible();
      await browserExpect(browser.getByText('原本的項目不在這一頁。')).toHaveCount(0);
    }
    await browserExpect(browser.locator(`a[href*="/subjects/${id}"]`)).toHaveCount(0);
    await browserExpect(browser.getByText(format, { exact: false })).toHaveCount(0);
    await browserExpect(browser.locator(`a[href="${more}"]`)).toHaveCount(0);
    await browser.goto(stack.web + home + '/editions', { waitUntil: 'domcontentloaded' });
    const fresh = (await next.getAttribute('href'))!;
    const cursor = parseZoneVisit(fresh, locale)!.cursor;
    expect(cursor).toBeTruthy();
    const current = typeList(await browseBooks(readPath, 'editions', undefined, 'bob', cursor, locale), 'editions');
    const survivor = choices.find((item) => item.id !== id)!;
    expect(current.subjects.map((item) => item.id)).toEqual([survivor.id]);
    await next.click();
    await browserExpect.poll(() => memberPaths(list)).toEqual([home + '/subjects/' + survivor.id]);
    await browserExpect(list).toContainText(survivor.format);
    await browserExpect(list).not.toContainText(format);
    await browserExpect(next).toHaveCount(0);
  }
}

nativeTest(
  'an independent visitor returns after Work withdrawal and distinguishes second-page Editions',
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
    const job = await waitForBookPublication(books.map(({ id }) => id));
    const configuration = { ...copyStarter('book')!, primaryLanguage: 'en' };
    const node = configuration.pages
      .find(({ route }) => route === 'works')!
      .document.content.find(({ props }) => props.id === 'works')!;
    // Two displayed books permit a complete three-book observation under Search's
    // native key budget. The original continuation carries the third work.
    node.props.limit = 2;
    const editions = configuration.pages.find(({ route }) => route === 'editions')!;
    const editionList = [...walkStructuralContent(platformRegistry, editions.document.content)].find(
      ({ props }) => props.id === 'editions',
    )!;
    editionList.props.limit = 2;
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
    const next = list.locator('[data-slot="next-page"]');
    const more = (await next.getAttribute('href'))!;
    const continuation = parseZoneVisit(more, 'en')!;
    expect(continuation.cursor).toBeTruthy();
    expect(continuation.selection).toEqual(filtered.selection);
    for (const viewer of [undefined, 'alice'] as const) {
      const denied = await readPage(readPath, works, viewer, continuation.cursor, continuation.selection);
      expect(await payload(denied, 403, 'a visitor cursor does not convey source admission')).toMatchObject({
        code: 'platform_closed',
      });
    }
    const links = list.locator('a[data-slot="cover-card-title"]:visible');
    await browserExpect(links).toHaveCount(2);
    const secondPage = typeList(
      await browseBooks(readPath, 'works', filtered.selection, 'bob', continuation.cursor),
      'works',
    );
    expect(secondPage.subjects).toHaveLength(1);
    await next.focus();
    await browser.keyboard.press('Enter');
    await browser.waitForURL(stack.web + more);
    await browserExpect(links).toHaveCount(1);
    expect(await memberPaths(list)).toEqual(secondPage.subjects.map(({ id }) => home + '/subjects/' + id));
    const link = links.first();
    const entry = new URL((await link.getAttribute('href'))!, stack.web);
    const withdrawn = books.find(({ id }) => entry.pathname === home + '/subjects/' + id)!;
    const others = books.filter(({ id }) => id !== withdrawn.id);
    const via = entry.searchParams.get('via')!;
    expect(parseZoneVisit(via, 'en')).toEqual({ ...continuation, focus: 'works.' + withdrawn.id });
    await browserExpect(browser.getByRole('link', { name: withdrawn.genre.label, exact: true })).toBeVisible();
    await link.focus();
    await browser.keyboard.press('Enter');
    await browser.waitForURL(entry.href);
    await browserExpect(browser.getByRole('heading', { level: 1, name: withdrawn.title, exact: true })).toBeVisible();
    await browser.goBack({ waitUntil: 'domcontentloaded' });
    await browser.waitForURL(stack.web + more);
    await browserExpect(link).toBeFocused();
    await browserExpect(link).toBeInViewport();
    await browserExpect(keyword).toHaveAttribute('aria-current', 'true');
    expect(await memberPaths(list)).toEqual([entry.pathname]);
    await browser.keyboard.press('Enter');
    await browser.waitForURL(entry.href);
    await browserExpect(browser.getByRole('heading', { level: 1, name: withdrawn.title, exact: true })).toBeVisible();

    // The visitor retains access to the Zone but loses the opened target while away.
    await withdraw(readPath, withdrawn.id);
    await checkWithdrawalWindows(readPath, continuation, [
      withdrawn.id,
      withdrawn.title,
      withdrawn.genre.concept,
      withdrawn.genre.label,
    ]);
    await waitForBookPublication(
      others.map(({ id }) => id),
      { id: withdrawn.id, job },
    );
    const current = await browseBooks(readPath, 'works', filtered.selection, 'bob');
    const terms = receiveZonePage(current)?.classifications;
    expect(terms).toContainEqual({ ...tag, node: 'works', property: 'schema:keywords' });
    expect(terms?.some(({ concept }) => concept === withdrawn.genre.concept)).toBe(false);
    const back = returnLink(browser, via);
    await back.focus();
    await browser.keyboard.press('Enter');
    await browser.waitForURL(stack.web + via);
    const restored = browser.locator(section);
    const checkCurrent = async () => {
      await browserExpect
        .poll(async () => (await memberPaths(restored)).sort())
        .toEqual(others.map(({ id }) => home + '/subjects/' + id).sort());
      await browserExpect(browser.getByRole('link', { name: tag.label, exact: true })).toHaveAttribute(
        'aria-current',
        'true',
      );
      await browserExpect(browser.getByText(withdrawn.genre.label, { exact: true })).toHaveCount(0);
      await browserExpect(browser.locator(`a[href*="/subjects/${withdrawn.id}"]`)).toHaveCount(0);
      await browserExpect(browser.getByText(withdrawn.title, { exact: true })).toHaveCount(0);
      await browserExpect(next).toHaveCount(0);
    };
    await checkCurrent();
    await browserExpect(restored).toBeFocused();
    await browserExpect(restored).toBeInViewport();
    await browserExpect(
      browser.getByRole('status').filter({ hasText: 'The original item isn’t on this page.' }),
    ).toBeVisible();

    // A continuation copied before withdrawal may restart, but cannot revive the row or shortcut.
    await browser.goto(stack.web + more, { waitUntil: 'domcontentloaded' });
    await pageReady(browser, 'old Books continuation');
    await checkCurrent();
    await checkWithdrawnSubject(browser, entry, withdrawn.title);
    await visitEditions(browser, readPath, zone.id, others[0]!.id, marker);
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
    const configuration = { ...copyStarter('book')!, primaryLanguage: 'en' };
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
    const nativeList = typeList(nativeSection, 'works');
    expect(nativeList.subjects).toContainEqual(expect.objectContaining({ id: work, type: 'schema:Book' }));
    expect(nativeList.subjects.some(({ id }) => id === outside)).toBe(false);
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
      const result = typeList(api, 'works');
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

    // The current tab retains the scoped return alongside the global canonical URL.
    await workLink.focus();
    await browser.keyboard.press('Enter');
    await browser.waitForURL(entry.href);
    await browserExpect(browser.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    await browserExpect(browser.getByText(synopsis, { exact: true }).first()).toBeVisible();
    const canonical = await browser.locator('link[rel="canonical"]').getAttribute('href');
    expect(new URL(canonical!, stack.web).pathname).toBe(`/en/subjects/${work}/${slug(title)}`);
    const back = returnLink(browser, via);
    await browserExpect(back).toBeVisible();
    await back.focus();
    await browser.keyboard.press('Enter');
    await browser.waitForURL(stack.web + via);
    const restored = browser.getByRole('region', { name: 'All books', exact: true });
    await browserExpect(
      restored.locator(`a[data-slot="cover-card-title"][href^="${scopedWork}?"]:visible`),
    ).toBeVisible();
    expect(await memberPaths(restored)).toEqual([scopedWork]);
    const focused = restored.locator(`a[data-slot="cover-card-title"][href^="${scopedWork}?"]:visible`);
    await browserExpect(focused).toBeFocused();
    await browser.reload();
    await browserExpect(focused).toBeFocused();
    expect(await memberPaths(restored)).toEqual([scopedWork]);
    await browser.getByRole('link', { name: 'Clear filters', exact: true }).click();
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
