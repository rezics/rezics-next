import { expect } from 'bun:test';
import { expect as browserExpect } from 'playwright/test';
import { nativeSuite } from './native-suite.ts';
import { UI_LOCALES, type ZoneConfiguration } from '@rezics/composition';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { grantGlobalCatalogueWrite } from './library-navigation-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const locale = 'zh-Hant';
const configRoute = 'catalogue/books';
const sectionId = 'books';
const sectionTitle = '書庫清單試驗';
let stack: NativeWebStack;
let auth: NativeAuthStack;

const test = nativeSuite(import.meta.filename, { setupMs: 360_000, testMs: 180_000 }, async () => {
  stack = await startNativeWebStack({ bundledClient: true });
  auth = await startAuthStack(stack);
});

async function payload<T>(response: Response, expected: number, step: string): Promise<T> {
  const text = await response.text();
  expect(response.status, `${step}: ${text}`).toBe(expected);
  return JSON.parse(text) as T;
}

const write = (body: object): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
  body: JSON.stringify(body),
});

async function fixture() {
  const alice = await stack.authPersona('alice');
  await payload(
    await grantGlobalCatalogueWrite(stack, alice.accountId, ['subject:create', 'zone:create', 'gate:collections']),
    201,
    'grant fixture creation',
  );
  const { collection } = await payload<{ collection: { id: string } }>(
    await stack.kernel('/v1/collections', write({ title: 'Zone return fixture mount', visibility: 'public' }), 'alice'),
    201,
    'create real Collection',
  );
  const books = [];
  for (const suffix of ['A', 'B', 'C']) {
    const title = `原生回程書 ${suffix}`;
    const { subject } = await payload<{ subject: { id: string } }>(
      await stack.kernel(
        '/v1/subjects',
        write({ type: 'schema:Book', labels: { en: `Zone return Book ${suffix}`, [locale]: title } }),
        'alice',
      ),
      201,
      'create real Book',
    );
    await payload(
      await stack.kernel(
        `/v1/collections/${collection.id}/members`,
        write({ target: { family: 'subject', id: subject.id } }),
        'alice',
      ),
      201,
      'mount native member',
    );
    books.push({ id: subject.id, title });
  }
  // Members uses canonical ID order, not fixture creation or label order.
  books.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const configuration: ZoneConfiguration = {
    primaryLanguage: 'en',
    labels: Object.fromEntries(UI_LOCALES.map((language) => [language, 'Zone return fixture'])),
    scope: [],
    pages: [
      { id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document: { root: { props: {} }, content: [] } },
      {
        id: 'd89e2477-ce56-4d6c-bdf1-2061d582bfc6',
        route: configRoute,
        document: {
          root: { props: {} },
          content: [
            {
              type: 'Members',
              props: {
                id: sectionId,
                title: { en: 'Fixture catalogue list', [locale]: sectionTitle },
                source: { kind: 'collection', id: collection.id },
                limit: 1,
                paged: true,
              },
            },
          ],
        },
      },
    ],
  };
  const { zone } = await payload<{ zone: { id: string } }>(
    await stack.kernel('/v1/zones', write({ configuration, mounts: [collection.id], visibility: 'private' }), 'alice'),
    201,
    'create the private fixture Zone',
  );
  const readPath = `/v1/zones/${zone.id}:readPage`;
  const readBody = {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ target: { route: configRoute }, languages: [locale] }),
  };
  expect(await payload(await stack.kernel(readPath, readBody), 404, 'anonymous Zone concealment')).toMatchObject({
    code: 'not_found',
  });
  expect(
    await payload(await stack.kernel(readPath, readBody, 'alice'), 403, 'owner still needs the source gate'),
  ).toMatchObject({ code: 'platform_closed' });
  // Authorize only Alice in this isolated fixture. Do not open the native gate to all visitors.
  await payload(
    await grantGlobalCatalogueWrite(stack, alice.accountId, ['gate:zone_sources']),
    201,
    'grant the isolated source gate',
  );
  return { zoneId: zone.id, books, readPath };
}

function local(value: string | null, label: string): URL {
  if (!value) throw new Error(`Missing mounted ${label} href`);
  const url = new URL(value, stack.web);
  expect(url.origin).toBe(new URL(stack.web).origin);
  return url;
}

test('a mounted Zone subject returns to the same native one-row list window', async () => {
  const { zoneId, books, readPath } = await fixture();
  const prefix = `/${locale}/zones/${zoneId}`;
  const listPath = `${prefix}/${configRoute}`;
  const page = (await auth.signIn('alice')).continueOnPage();
  await page.setViewportSize({ width: 390, height: 844 });
  page.setDefaultTimeout(30_000);
  await page.goto(`${stack.web}${listPath}`, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  const section = page.locator(`[data-slot="member-list"][data-node="${sectionId}"]`);
  const card = (id: string) => section.locator(`a[data-slot="cover-card-title"][href*="/subjects/${id}"]`);
  const more = section.locator('a[href*="?cursor="]');
  const listed = () =>
    section
      .locator('a[href*="/subjects/"]')
      .evaluateAll((anchors) => [
        ...new Set(anchors.map((anchor) => new URL((anchor as HTMLAnchorElement).href).pathname)),
      ]);
  const gotoSubject = async ({ id, title }: (typeof books)[number], returned: URL) => {
    const target = `${prefix}/subjects/${id}`;
    const member = card(id);
    await member.waitFor();
    expect(await listed()).toEqual([target]);
    const link = local(await member.getAttribute('href'), 'Zone member');
    const replayAddress = returned.pathname + returned.search + '&focus=' + sectionId + '.' + id;
    expect(link.pathname).toBe(target);
    expect(link.searchParams.getAll('via')).toEqual([replayAddress]);
    await member.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => url.pathname === target);
    expect(new URL(page.url()).searchParams.getAll('via')).toEqual([replayAddress]);
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
    return { target, replayAddress };
  };

  await card(books[0]!.id).waitFor();
  expect(await listed()).toEqual([`${prefix}/subjects/${books[0]!.id}`]);
  for (const [index, book] of books.slice(1).entries()) {
    const current = local(await more.getAttribute('href'), 'More');
    const token = current.searchParams.get('cursor');
    expect(current.pathname).toBe(listPath);
    expect(token).toMatch(/^[A-Za-z0-9_-]{1,4864}$/);
    await more.click();
    await page.waitForURL(current.href);
    const { target, replayAddress } = await gotoSubject(book, current);

    const back = page.locator(`a[data-zone-return][href="${replayAddress}"]:visible`);
    await browserExpect(back).toBeVisible();
    await stack.refreshKernelRequests();
    const beforeReturn = stack.kernelRequests().length;
    if (index === 0) {
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.waitForURL(current.href);
    } else {
      await back.click();
      await page.waitForURL(stack.web + replayAddress);
    }
    await section.getByRole('heading', { name: sectionTitle, exact: true }).waitFor();
    await browserExpect(card(book.id)).toBeFocused();
    await browserExpect(card(book.id)).toBeInViewport();
    await stack.refreshKernelRequests();
    const returned = stack
      .kernelRequests()
      .slice(beforeReturn)
      .filter((request) => {
        const url = new URL(request.url, stack.kernelOrigin);
        return (
          !request.fixtureRequest &&
          request.method === 'POST' &&
          request.authorization !== null &&
          url.pathname === readPath &&
          url.searchParams.get('cursor') === token
        );
      });
    expect(returned.length, 'the browser/BFF resent the exact native cursor after Back').toBeGreaterThan(0);
    expect([...new URL(returned[0]!.url, stack.kernelOrigin).searchParams]).toEqual([['cursor', token]]);
    // A matching address cannot prove whether this was the same native window, a restart or the next page.
    expect(await listed()).toEqual([target]);
  }
  expect(await more.count()).toBe(0);
}, 180_000);
