import { afterAll, expect, setDefaultTimeout } from 'bun:test';
import type { Locator, Page } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { newId } from '../../../../services/kernel/src/route/route.ts';
import { threadLocation } from '../../src/threads/thread-href';
import type { MyRealmsNativeItem } from '../../src/community/my-realms-native';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeKernelRequest, type NativeWebStack } from './stack.ts';
import {
  createNativeRealmsSpacesFixture,
  nativeRouteOf,
  requestNativeCommunity,
  waitForRealmMembership,
  type NativeRealmFixture,
  type NativeRealmsSpacesFixture,
} from './native-realms-spaces-fixture.ts';

setDefaultTimeout(600_000);

const lifecycle = new NativeTestLifecycle('native Realm addresses and membership');

const reactStart = Bun.resolveSync('@tanstack/react-start/client-rpc', import.meta.dir);
const startClientCore = Bun.resolveSync('@tanstack/start-client-core', dirname(reactStart));
const serovalPath = Bun.resolveSync('seroval', dirname(startClientCore));
const { fromCrossJSON } = (await import(serovalPath)) as {
  fromCrossJSON(value: unknown, options: Record<string, never>): unknown;
};

let stack: NativeWebStack;
let auth: NativeAuthStack;
let fixture: NativeRealmsSpacesFixture;
const screenshotDirectory = resolve(import.meta.dir, '../../../../.temp/native-realms-spaces');

async function startAuthStackWithoutWorkerInspector(stack: NativeWebStack): Promise<NativeAuthStack> {
  const configuredInspectorPort = process.env.WORKER_INSPECTOR_PORT;
  // The optional Worker inspector is unrelated to Auth and can already belong to another checkout.
  delete process.env.WORKER_INSPECTOR_PORT;
  try {
    return await startAuthStack(stack);
  } finally {
    if (configuredInspectorPort !== undefined) process.env.WORKER_INSPECTOR_PORT = configuredInspectorPort;
  }
}

nativeBeforeAll(lifecycle, 600_000, async () => {
  stack = await startNativeWebStack();
  auth = await startAuthStackWithoutWorkerInspector(stack);
  fixture = await createNativeRealmsSpacesFixture(stack);
});

afterAll(async () => {
  await auth?.stop();
  await stack?.stop();
});
nativeAfterAll(lifecycle, 600_000);

async function hydrated(page: Page): Promise<void> {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  const main = page.locator('#main-content');
  // Auth pages do not use the site's main-content shell region.
  if (await main.count()) await main.waitFor({ state: 'visible' });
}

async function open(page: Page, path: string, evidence?: BrowserEvidence): Promise<number> {
  const response = await page.goto(`${stack.web}/en${path}`, { waitUntil: 'domcontentloaded' });
  try {
    await hydrated(page);
  } catch (error) {
    if (evidence) await Promise.all(evidence.responseBodies);
    const body = await page
      .locator('body')
      .innerText()
      .catch(() => 'unavailable');
    throw new Error(
      `Page hydration failed for ${path}; status=${response?.status() ?? 0}; url=${page.url()}; body=${JSON.stringify(body)}; nativeRequests=${JSON.stringify(stack.kernelRequests())}; browserErrors=${JSON.stringify(evidence?.events ?? [])}`,
      { cause: error },
    );
  }
  return response?.status() ?? 0;
}

async function expectVisible(locator: Locator): Promise<void> {
  await locator.waitFor({ state: 'visible' });
}

async function expectCount(locator: Locator, expected: number): Promise<void> {
  const deadline = Date.now() + 10_000;
  let actual = await locator.count();
  while (actual !== expected && Date.now() < deadline) {
    await Bun.sleep(50);
    actual = await locator.count();
  }
  expect(actual).toBe(expected);
}

async function expectAttribute(locator: Locator, name: string, expected: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  let actual = await locator.getAttribute(name);
  while (actual !== expected && Date.now() < deadline) {
    await Bun.sleep(50);
    actual = await locator.getAttribute(name);
  }
  expect(actual).toBe(expected);
}

async function waitForKernelRequest(
  after: number,
  matches: (request: NativeKernelRequest) => boolean,
  timeoutMs = 15_000,
): Promise<NativeKernelRequest> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await stack.refreshKernelRequests();
    const request = stack.kernelRequests().slice(after).find(matches);
    if (request) return request;
    await Bun.sleep(50);
  }
  throw new Error(`Native request did not arrive within ${timeoutMs}ms`);
}

async function changeMembershipFromPage(page: Page, button: 'Join' | 'Leave', realmId: string): Promise<void> {
  const membership = page.getByRole('region', { name: 'Membership', exact: true });
  if (button === 'Leave') await membership.getByRole('button', { name: 'Joined', exact: true }).click();
  const action =
    button === 'Leave'
      ? page.getByRole('menuitem', { name: 'Leave', exact: true })
      : membership.getByRole('button', { name: 'Join', exact: true });
  await stack.refreshKernelRequests();
  const requestStart = stack.kernelRequests().length;
  const origin = new URL(page.url()).origin;
  const [response] = await Promise.all([
    page.waitForResponse((response) => {
      const request = response.request();
      const url = new URL(request.url());
      return (
        request.method() === 'POST' &&
        url.origin === origin &&
        url.pathname.startsWith('/_serverFn/') &&
        request.postData()?.includes(realmId) === true
      );
    }),
    action.click(),
  ]);
  const request = response.request();
  const body = await response.text();
  expect(response.status(), `${response.url()} returned ${body}`).toBe(200);
  expect(await response.headerValue('x-tss-serialized')).toBe('true');
  await stack.refreshKernelRequests();
  const nativeRequests = stack.kernelRequests().slice(requestStart);
  const nativeEvidence = nativeRequests.map(({ method, url, responseStatus, failure }) => ({
    method,
    url,
    responseStatus,
    ...(failure ? { failure } : {}),
  }));
  const requestHeaders = await request.allHeaders();
  const requestEvidence = {
    url: request.url(),
    origin: requestHeaders.origin,
    hasSessionCookie: Boolean(requestHeaders.cookie?.includes('__Host-rezics_session=')),
    hasCsrfToken: Boolean(requestHeaders['x-csrf-token']),
  };
  expect(requestEvidence).toMatchObject({ origin, hasSessionCookie: true, hasCsrfToken: true });
  expect(
    fromCrossJSON(JSON.parse(body), {}),
    `Membership result; server request: ${JSON.stringify(requestEvidence)}; native requests: ${JSON.stringify(nativeEvidence)}`,
  ).toMatchObject({
    result: {
      outcome: 'accepted',
      workflowId: expect.stringMatching(new RegExp(`^community\\.${button.toLowerCase()}:[a-f0-9]{32}$`)),
    },
  });
  expect(nativeRequests).toContainEqual(
    expect.objectContaining({
      method: button === 'Join' ? 'POST' : 'DELETE',
      url: `/v1/realms/${realmId}/membership`,
      fixtureRequest: false,
      responseStatus: 202,
    }),
  );
}

type BrowserEvidence = { events: string[]; responseBodies: Promise<void>[] };

function observeBrowserErrors(page: Page): BrowserEvidence {
  const evidence: BrowserEvidence = { events: [], responseBodies: [] };
  page.on('pageerror', (error) => evidence.events.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') evidence.events.push(`console: ${message.text()}`);
  });
  page.on('requestfailed', (request) =>
    evidence.events.push(`requestfailed: ${request.method()} ${request.url()}: ${request.failure()?.errorText}`),
  );
  page.on('response', (response) => {
    if (response.status() < 400) return;
    evidence.events.push(`response: ${response.status()} ${response.url()}`);
    if (new URL(response.url()).pathname.startsWith('/_serverFn/'))
      evidence.responseBodies.push(response.text().then((body) => evidence.events.push(`response body: ${body}`)));
  });
  return evidence;
}

async function requireVisibleHeading(page: Page, title: string, evidence: BrowserEvidence): Promise<void> {
  try {
    await page.getByRole('heading', { level: 1, name: title }).waitFor({ state: 'visible' });
  } catch (error) {
    await Promise.all(evidence.responseBodies);
    const body = await page
      .locator('body')
      .innerText()
      .catch(() => 'unavailable');
    const requests = stack.kernelRequests().map(({ method, url, failure }) => ({ method, url, failure }));
    throw new Error(
      `Expected visible page heading ${JSON.stringify(title)}; body=${JSON.stringify(body)}; nativeRequests=${JSON.stringify(requests)}; browserErrors=${JSON.stringify(evidence.events)}`,
      { cause: error },
    );
  }
}

async function communityRequest(
  actor: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const requestHeaders = new Headers(headers);
  if (method !== 'GET') requestHeaders.set('idempotency-key', JSON.stringify(crypto.randomUUID()));
  if (body !== undefined) requestHeaders.set('content-type', 'application/json');
  const response = await stack.kernel(
    path,
    {
      method,
      headers: requestHeaders,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    actor,
  );
  const text = await response.text();
  let data: Record<string, any> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, any>) : {};
  } catch {
    data = { raw: text };
  }
  return { response, data };
}

async function nativePageResponse(actor: string, path: string, expected: number): Promise<Record<string, any>> {
  const result = await communityRequest(actor, 'GET', path);
  expect(result.response.status, `${path}: ${JSON.stringify(result.data)}`).toBe(expected);
  return result.data;
}

async function screenshot(page: Page, name: string): Promise<void> {
  await mkdir(screenshotDirectory, { recursive: true });
  await page.screenshot({ path: resolve(screenshotDirectory, `${name}.png`), fullPage: true });
}

async function readOwnRealms(actor: string): Promise<MyRealmsNativeItem[]> {
  const result = await communityRequest(actor, 'GET', '/v1/me/realms');
  expect(result.response.status, JSON.stringify(result.data)).toBe(200);
  expect(result.response.headers.get('cache-control')).toBe('private, no-store');
  return result.data.items;
}

async function expectOwnRealmEntry(
  page: Page,
  inventory: MyRealmsNativeItem[],
  realm: NativeRealmFixture,
): Promise<Locator> {
  const member = inventory.find(({ realmId }) => realmId === realm.realmId);
  expect(member).toMatchObject({
    name: realm.realmTitle,
    role: 'member',
    current: {
      destination: { kind: 'realm', realmId: realm.realmId },
      viewer: { readability: 'allowed', membership: { state: 'member' } },
      actions: {
        state: 'current',
        enter: {
          state: 'available',
          method: 'GET',
          path: `/v1/realms/${realm.realmId}`,
          body: null,
          expectedStatus: 200,
        },
      },
    },
  });
  const row = page.getByRole('article', { name: realm.realmTitle, exact: true });
  const entry = row
    .getByRole('navigation', { name: realm.realmTitle, exact: true })
    .getByRole('link', { name: 'Open Realm', exact: true });
  await expectVisible(entry);
  expect(await entry.getAttribute('href')).toBe(`/en/realms/${realm.realmId}`);
  return entry;
}

async function expectConcealedRealm(page: Page, realm: NativeRealmsSpacesFixture['protectedRealm'], after: number) {
  await waitForKernelRequest(
    after,
    ({ method, url, authorization, fixtureRequest, responseStatus }) =>
      method === 'GET' &&
      url === `/v1/realmAddresses/${realm.address}` &&
      authorization !== null &&
      fixtureRequest === false &&
      responseStatus === 404,
  );
  await expectVisible(page.getByRole('heading', { level: 1, name: 'Page not found' }));
  const body = await page.locator('body').innerText();
  for (const title of [realm.realmTitle, realm.subjectTitle, realm.threadTitle]) expect(body).not.toContain(title);
  await stack.refreshKernelRequests();
  const realmPath = `/v1/realms/${realm.realmId}`;
  const reads = stack
    .kernelRequests()
    .slice(after)
    .filter(({ url, fixtureRequest }) => !fixtureRequest && (url === realmPath || url.startsWith(`${realmPath}/`)));
  expect(reads.map(({ method, url }) => ({ method, url }))).toEqual([]);
}

async function protectedRealmRequestCount(page: Page, realm: NativeRealmFixture, scale: number): Promise<number> {
  await stack.refreshKernelRequests();
  const first = stack.kernelRequests().length;
  // Anonymous SSR conceals this address. Only the admitted browser session can load the home.
  await open(page, `/realms/by-address/${realm.address}`);
  await expectVisible(page.getByRole('heading', { level: 1, name: realm.realmTitle, exact: true }));
  await expectAttribute(page.getByRole('region', { name: 'Membership' }), 'data-member-state', 'member');
  // The membership can be visible while the page's lifecycle and shell requests are still running.
  await page.waitForLoadState('networkidle');
  await stack.refreshKernelRequests();
  const pageRequests = stack
    .kernelRequests()
    .slice(first)
    .filter(
      ({ url, fixtureRequest }) =>
        !fixtureRequest && /^\/v1\/(realmAddresses|realms|publication-places|subjects)(?:\/|:|\?|$)/.test(url),
    );
  expect(
    pageRequests.filter(
      ({ authorization, url, responseStatus }) =>
        authorization &&
        new URL(url, stack.web).pathname === `/v1/realms/${realm.realmId}/home` &&
        responseStatus === 200,
    ),
  ).toHaveLength(1);
  console.info(`native-realms-spaces-growth: unrelated-subjects=${scale} page-kernel-requests=${pageRequests.length}`);
  return pageRequests.length;
}

nativeTest(
  'anonymous community navigation, native membership actions, protected admission, ban authority and honest page states',
  600_000,
  runNativeRealmsSpacesJourney,
  lifecycle,
);

async function runNativeRealmsSpacesJourney() {
  const anonymousContext = await auth.context('anonymous');
  let anonymous = await anonymousContext.newPage();
  const browserEvidence = observeBrowserErrors(anonymous);
  await anonymous.setViewportSize({ width: 390, height: 844 });

  const publicAddress = `/realms/by-address/${fixture.publicRealm.address}`;
  expect(await open(anonymous, publicAddress, browserEvidence)).toBe(200);
  await requireVisibleHeading(anonymous, fixture.publicRealm.realmTitle, browserEvidence);
  expect(await nativePageResponse('anonymous', `/v1/realmAddresses/${fixture.publicRealm.address}`, 200)).toEqual({
    realmId: fixture.publicRealm.realmId,
  });
  const publicHome = await communityRequest('anonymous', 'GET', `/v1/realms/${fixture.publicRealm.realmId}/home`);
  expect(publicHome.response.status).toBe(200);
  expect(publicHome.response.headers.get('cache-control')).toBe('private, no-store');
  expect(publicHome.data).toMatchObject({
    realm: { realmId: fixture.publicRealm.realmId, title: fixture.publicRealm.realmTitle },
    discussions: { state: 'current', threads: [{ thread: { id: fixture.publicRealm.threadId } }] },
    publications: { items: [{ publication: { subjectId: fixture.publicRealm.subjectId } }] },
    viewer: { state: 'anonymous' },
  });

  const thread = { id: fixture.publicRealm.threadId, title: fixture.publicRealm.threadTitle };
  const threadLink = anonymous.getByRole('link', { name: thread.title, exact: true });
  const threadPath = threadLocation('en', thread);
  expect(new URL((await threadLink.getAttribute('href'))!, stack.web).pathname).toBe(threadPath);
  await threadLink.click();
  await anonymous.waitForURL((url) => url.pathname === threadPath);
  await expectVisible(anonymous.getByText('A native thread for the Realm page navigation receipt.', { exact: true }));

  await open(anonymous, publicAddress);
  const subjectLink = anonymous.getByRole('link', { name: fixture.publicRealm.subjectTitle, exact: true });
  const subjectHref = await subjectLink.getAttribute('href');
  expect(subjectHref).toStartWith('/en/subjects/');
  const subjectTarget = new URL(subjectHref!, stack.web);
  expect(subjectTarget.pathname.split('/')[3]).toBe(fixture.publicRealm.subjectId);
  expect(subjectTarget.searchParams.get('realm')).toBe(fixture.publicRealm.realmId);
  await subjectLink.click();
  await anonymous.waitForURL((url) => url.pathname.startsWith(`/en/subjects/${fixture.publicRealm.subjectId}/`));
  await expectVisible(anonymous.getByRole('heading', { level: 1, name: fixture.publicRealm.subjectTitle }));
  await nativePageResponse('anonymous', `/v1/subjects/${fixture.publicRealm.subjectId}`, 200);

  await open(anonymous, `/realms/${fixture.publicRealm.realmId}`);
  expect(new URL(anonymous.url()).pathname).toBe(`/en${publicAddress}`);
  await expectVisible(anonymous.getByRole('heading', { level: 1, name: fixture.publicRealm.realmTitle, exact: true }));
  await anonymous.close();

  anonymous = await anonymousContext.newPage();
  const emptyAddress = `/realms/by-address/${fixture.emptyRealm.address}`;
  const emptyHome = await nativePageResponse('anonymous', `/v1/realms/${fixture.emptyRealm.realmId}/home`, 200);
  expect(emptyHome.discussions).toMatchObject({ state: 'current', threads: [], complete: true });
  expect(emptyHome.publications).toEqual({ items: [], next: null });
  for (const [width, height] of [
    [390, 844],
    [1280, 900],
  ] as const) {
    await anonymous.setViewportSize({ width, height });
    expect(await open(anonymous, emptyAddress)).toBe(200);
    await expectVisible(anonymous.getByText('No recent discussions.', { exact: true }));
    expect(await anonymous.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await screenshot(anonymous, `empty-discussions-${width}`);
    await anonymous.getByRole('link', { name: 'Publications', exact: true }).click();
    await anonymous.waitForURL((url) => url.searchParams.get('view') === 'publications');
    await expectVisible(anonymous.getByText('Nothing has been published here yet.', { exact: true }));
    expect(await anonymous.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await anonymous.close();

  const aliceJourney = await auth.signIn('alice', { returnTo: `/en/realms/by-address/${fixture.publicRealm.address}` });
  let alice = aliceJourney.continueOnPage();
  const bobJourney = await auth.signIn('bob', { returnTo: '/en/realms' });
  let bob = bobJourney.continueOnPage();
  await alice.setViewportSize({ width: 390, height: 844 });
  await bob.setViewportSize({ width: 1280, height: 900 });

  await open(bob, '/realms');
  expect(await readOwnRealms('bob')).toEqual([]);
  await expectVisible(bob.getByText('You have not joined any Realms yet.'));
  expect(await bob.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
  await bob.setViewportSize({ width: 390, height: 844 });
  const emptyRealmsMobile = await bob.evaluate(() => ({
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(emptyRealmsMobile).toEqual({ width: 390, documentWidth: 390 });
  await expectVisible(bob.getByText('You have not joined any Realms yet.'));
  await screenshot(bob, 'my-realms-empty-390');
  await bob.setViewportSize({ width: 1280, height: 900 });
  await screenshot(bob, 'my-realms-empty-1280');

  // Keep Bob's authenticated visit ahead of the anonymous access check.
  anonymous = await anonymousContext.newPage();
  await anonymous.setViewportSize({ width: 390, height: 844 });
  const anonymousRealmsStatus = await open(anonymous, '/realms');
  expect(anonymousRealmsStatus).toBeGreaterThanOrEqual(200);
  expect(anonymousRealmsStatus).toBeLessThan(400);
  expect(new URL(anonymous.url()).pathname).not.toBe('/en/realms');
  expect(await anonymous.locator('body').innerText()).not.toContain(fixture.publicRealm.realmTitle);
  const privateRealmsRead = await communityRequest('anonymous', 'GET', '/v1/me/realms');
  expect(privateRealmsRead.response.status).toBe(401);
  await anonymous.close();

  const publicJoinReads = await open(alice, `/realms/by-address/${fixture.publicRealm.address}`);
  expect(publicJoinReads).toBe(200);
  const membership = alice.getByRole('region', { name: 'Membership' });
  await expectAttribute(membership, 'data-member-state', 'none');
  const beforeJoin = stack.kernelRequests().length;
  await changeMembershipFromPage(alice, 'Join', fixture.publicRealm.realmId);
  await waitForRealmMembership(stack, fixture.publicRealm.realmId, 'alice', 'member');

  // The first Home refresh may precede publication. Keep the same visit in either ordering.
  const check = membership.getByRole('button', { name: 'Check membership', disabled: false });
  const suggested = membership.getByRole('link', { name: thread.title });
  await expectVisible(check.or(suggested));
  if (await check.isVisible()) await check.click();
  await expectVisible(suggested);
  await expectAttribute(membership, 'data-member-state', 'member');
  await screenshot(alice, 'open-realm-member-390');

  await suggested.click();
  await alice.waitForURL((url) => url.pathname === threadPath);
  await alice.getByRole('button', { name: 'Write a reply', exact: true }).click();
  const reply = 'Which translation would you recommend for our next reading?';
  await alice.locator('[contenteditable="true"]').last().fill(reply);
  await alice.getByRole('button', { name: 'Send', exact: true }).last().click();
  const sent = alice.locator('[id^="post-"]').getByText(reply, { exact: true });
  await expectVisible(sent);
  const anchor = await sent.evaluate((text) => text.closest('[id^="post-"]')!.id);
  expect(anchor).toMatch(/^post-[0-9a-f-]{36}$/i);

  // Bob has an independent ordinary session and no membership in this public Realm.
  await open(bob, threadPath.slice('/en'.length));
  await expectVisible(bob.locator(`#${anchor}`).getByText(reply, { exact: true }));
  await bob.close();
  await alice
    .locator('[data-slot="conversation-header"]')
    .getByRole('link', { name: fixture.publicRealm.realmTitle })
    .click();
  await alice.waitForURL((url) => url.pathname === `/en/realms/by-address/${fixture.publicRealm.address}`);
  await expectAttribute(membership, 'data-member-state', 'member');
  await stack.refreshKernelRequests();
  const writes = stack
    .kernelRequests()
    .slice(beforeJoin)
    .filter(({ method, fixtureRequest }) => method === 'POST' && !fixtureRequest);
  expect(writes.filter(({ url }) => url === `/v1/realms/${fixture.publicRealm.realmId}/membership`)).toHaveLength(1);
  expect(writes.filter(({ url }) => url === `/v1/threads/${thread.id}/posts`)).toHaveLength(1);

  await alice.getByRole('button', { name: 'You', exact: true }).focus();
  await alice.keyboard.press('Enter');
  const myRealmsMenuLink = alice.getByRole('link', { name: 'Your Realms', exact: true });
  await expectVisible(myRealmsMenuLink);
  await myRealmsMenuLink.focus();
  await alice.keyboard.press('Enter');
  await alice.waitForURL((url) => url.pathname === '/en/realms');
  await hydrated(alice);
  await expectCount(alice.getByRole('dialog'), 0);
  expect(await alice.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
  const ownRealmsAfterJoin = await readOwnRealms('alice');
  expect(ownRealmsAfterJoin.map(({ realmId }) => realmId)).not.toContain(fixture.protectedRealm.realmId);
  expect(ownRealmsAfterJoin.map(({ realmId }) => realmId)).not.toContain(fixture.emptyRealm.realmId);
  const publicRealmMemberLink = await expectOwnRealmEntry(alice, ownRealmsAfterJoin, fixture.publicRealm);
  await publicRealmMemberLink.click();
  await alice.waitForURL((url) => url.pathname === `/en/realms/by-address/${fixture.publicRealm.address}`);
  await expectVisible(alice.getByRole('heading', { level: 1, name: fixture.publicRealm.realmTitle, exact: true }));

  const unknownRealm = newId(nativeRouteOf(fixture.protectedRealm.realmId));
  const protectedAddress = `/realms/by-address/${fixture.protectedRealm.address}`;
  const protectedThread = `/v1/threads/${fixture.protectedRealm.threadId}`;
  const missingThread = `/v1/threads/${newId(nativeRouteOf(fixture.protectedRealm.threadId))}`;
  const protectedBeforeAdmission = await communityRequest(
    'alice',
    'GET',
    `/v1/realms/${fixture.protectedRealm.realmId}`,
  );
  const missingTarget = await communityRequest('alice', 'GET', `/v1/realms/${unknownRealm}`);
  expect(protectedBeforeAdmission.response.status).toBe(404);
  expect(missingTarget.response.status).toBe(404);
  const withoutRequestId = (value: Record<string, any>) => {
    const { request_id: _requestId, ...rest } = value;
    return rest;
  };
  expect(withoutRequestId(protectedBeforeAdmission.data)).toEqual(withoutRequestId(missingTarget.data));
  const anonymousHidden = await communityRequest(
    'anonymous',
    'GET',
    `/v1/realmAddresses/${fixture.protectedRealm.address}`,
  );
  const anonymousMissing = await communityRequest('anonymous', 'GET', '/v1/realmAddresses/native-missing');
  expect(anonymousHidden.response.status).toBe(404);
  expect(anonymousMissing.response.status).toBe(404);
  expect(withoutRequestId(anonymousHidden.data)).toEqual(withoutRequestId(anonymousMissing.data));
  const anonymousJoin = await communityRequest(
    'anonymous',
    'POST',
    `/v1/realms/${fixture.publicRealm.realmId}/membership`,
  );
  expect(anonymousJoin.response.status).toBe(401);
  expect(anonymousJoin.data).toMatchObject({ effect_status: 'not_applied' });
  const hiddenJoin = await communityRequest('alice', 'POST', `/v1/realms/${fixture.protectedRealm.realmId}/membership`);
  const missingJoin = await communityRequest('alice', 'POST', `/v1/realms/${unknownRealm}/membership`);
  expect(hiddenJoin.response.status).toBe(404);
  expect(withoutRequestId(hiddenJoin.data)).toEqual(withoutRequestId(missingJoin.data));

  const protectedPageReadStart = stack.kernelRequests().length;
  expect(await open(alice, protectedAddress)).toBe(404);
  await expectConcealedRealm(alice, fixture.protectedRealm, protectedPageReadStart);
  const invite = await requestNativeCommunity(
    stack,
    'native-community-owner',
    'POST',
    `/v1/realms/${fixture.protectedRealm.realmId}/members`,
    { accountId: fixture.aliceId },
  );
  expect(invite.status).toBe(202);
  await waitForRealmMembership(stack, fixture.protectedRealm.realmId, 'alice', 'member');

  // Measure the same member route on a fresh page at each scale, using Alice's existing session.
  const costs: number[] = [];
  let previousScale = 0;
  for (const scale of [1, 8, 64]) {
    await alice.close();
    await fixture.addUnrelatedSubjects(scale - previousScale);
    alice = await aliceJourney.context.newPage();
    alice.setDefaultTimeout(15_000);
    await alice.setViewportSize({ width: 390, height: 844 });
    costs.push(await protectedRealmRequestCount(alice, fixture.protectedRealm, scale));
    previousScale = scale;
  }
  expect(costs[1]).toBe(costs[0]);
  expect(costs[2]).toBe(costs[0]);
  await alice.setViewportSize({ width: 1280, height: 900 });
  await alice.reload({ waitUntil: 'domcontentloaded' });
  await hydrated(alice);
  await expectVisible(alice.getByRole('heading', { level: 1, name: fixture.protectedRealm.realmTitle, exact: true }));
  await expectVisible(alice.getByRole('link', { name: fixture.protectedRealm.threadTitle, exact: true }));
  await expectVisible(alice.getByRole('link', { name: fixture.protectedRealm.subjectTitle, exact: true }));
  await screenshot(alice, 'protected-realm-member-1280');

  const protectedOwn = await readOwnRealms('alice');
  expect(protectedOwn.map(({ realmId }) => realmId)).toContain(fixture.protectedRealm.realmId);
  await nativePageResponse('alice', protectedThread, 200);
  await nativePageResponse('bob', protectedThread, 404);
  expect(await readOwnRealms('bob')).toEqual([]);
  bob = await bobJourney.context.newPage();
  bob.setDefaultTimeout(15_000);
  await bob.setViewportSize({ width: 1280, height: 900 });
  const bobReadStart = stack.kernelRequests().length;
  expect(await open(bob, protectedAddress)).toBe(404);
  await expectConcealedRealm(bob, fixture.protectedRealm, bobReadStart);
  expect(await open(bob, `/threads/${fixture.protectedRealm.threadId}`)).toBe(404);
  await expectVisible(bob.getByRole('heading', { level: 1, name: 'Page not found' }));
  expect(await bob.locator('body').innerText()).not.toContain(fixture.protectedRealm.threadTitle);
  await bob.close();

  await changeMembershipFromPage(alice, 'Leave', fixture.protectedRealm.realmId);
  await waitForRealmMembership(stack, fixture.protectedRealm.realmId, 'alice', 'none');
  const nextProtectedRead = await nativePageResponse('alice', protectedThread, 404);
  const concealed = await nativePageResponse('alice', missingThread, 404);
  expect(withoutRequestId(nextProtectedRead)).toEqual(withoutRequestId(concealed));
  const ownAfterLeave = await readOwnRealms('alice');
  expect(ownAfterLeave.map(({ realmId }) => realmId)).not.toContain(fixture.protectedRealm.realmId);
  const deniedReloadStart = stack.kernelRequests().length;
  expect(await open(alice, protectedAddress)).toBe(404);
  await expectConcealedRealm(alice, fixture.protectedRealm, deniedReloadStart);
  await alice.getByRole('button', { name: 'Account', exact: true }).focus();
  await alice.keyboard.press('Enter');
  await alice.getByRole('link', { name: 'Your Realms', exact: true }).focus();
  await alice.keyboard.press('Enter');
  await alice.waitForURL((url) => url.pathname === '/en/realms');
  await hydrated(alice);
  await expectOwnRealmEntry(alice, ownAfterLeave, fixture.publicRealm);
  await expectCount(alice.getByRole('article', { name: fixture.protectedRealm.realmTitle, exact: true }), 0);

  const directGrant = await requestNativeCommunity(stack, 'native-community-owner', 'POST', '/v1/grants', {
    resource: { route: nativeRouteOf(fixture.protectedRealm.realmId), id: fixture.protectedRealm.realmId },
    subject: { kind: 'account', id: fixture.aliceId },
    actions: ['realm:read'],
    valid: '(,)',
  });
  expect(directGrant.status).toBe(201);
  const ownerAddedAgain = await requestNativeCommunity(
    stack,
    'native-community-owner',
    'POST',
    `/v1/realms/${fixture.protectedRealm.realmId}/members`,
    { accountId: fixture.aliceId },
  );
  expect(ownerAddedAgain.status).toBe(202);
  await waitForRealmMembership(stack, fixture.protectedRealm.realmId, 'alice', 'member');
  await nativePageResponse('alice', protectedThread, 200);
  const banPath = `/v1/realms/${fixture.protectedRealm.realmId}/bans/${fixture.aliceId}`;
  const ban = await requestNativeCommunity(stack, 'native-community-owner', 'PUT', banPath, {
    reason: 'Native web ban boundary',
  });
  expect(ban.status).toBe(200);
  const bannedRealm = await communityRequest('alice', 'GET', `/v1/realms/${fixture.protectedRealm.realmId}`);
  const hiddenRealm = await communityRequest('alice', 'GET', `/v1/realms/${unknownRealm}`);
  expect(bannedRealm.response.status).toBe(404);
  expect(withoutRequestId(bannedRealm.data)).toEqual(withoutRequestId(hiddenRealm.data));
  await nativePageResponse('alice', protectedThread, 404);
  await nativePageResponse('alice', `/v1/realmAddresses/${fixture.protectedRealm.address}`, 404);
  const bannedProtectedJoin = await communityRequest(
    'alice',
    'POST',
    `/v1/realms/${fixture.protectedRealm.realmId}/membership`,
  );
  expect(bannedProtectedJoin.response.status).toBe(404);
  expect(withoutRequestId(bannedProtectedJoin.data)).toEqual(withoutRequestId(missingJoin.data));
  expect(await readOwnRealms('alice').then((rows) => rows.map(({ realmId }) => realmId))).not.toContain(
    fixture.protectedRealm.realmId,
  );

  const publicBan = await requestNativeCommunity(
    stack,
    'native-community-owner',
    'PUT',
    `/v1/realms/${fixture.publicRealm.realmId}/bans/${fixture.aliceId}`,
    { reason: 'Native web public ban boundary' },
  );
  expect(publicBan.status).toBe(200);
  const bannedPublicJoin = await communityRequest(
    'alice',
    'POST',
    `/v1/realms/${fixture.publicRealm.realmId}/membership`,
  );
  expect(bannedPublicJoin.response.status).toBe(403);
  expect(bannedPublicJoin.data).toMatchObject({ effect_status: 'not_applied' });
  expect(await waitForRealmMembership(stack, fixture.publicRealm.realmId, 'alice', 'none')).toMatchObject({
    state: 'none',
    since: null,
  });
  await open(alice, `/realms/by-address/${fixture.publicRealm.address}`);
  const bannedMembership = alice.getByRole('region', { name: 'Membership', exact: true });
  await expectVisible(
    bannedMembership.getByText('Your current access does not allow Realm participation or membership.'),
  );
  await expectAttribute(bannedMembership, 'data-native-advice', 'denied');
  await expectAttribute(bannedMembership, 'data-member-state', 'none');
  await expectCount(alice.getByRole('button', { name: 'Join', exact: true }), 0);
  expect((await communityRequest('alice', 'GET', `/v1/realms/${fixture.publicRealm.realmId}`)).response.status).toBe(
    200,
  );

  const unban = await requestNativeCommunity(stack, 'native-community-owner', 'DELETE', banPath);
  expect(unban.status).toBe(204);
  const publicUnban = await requestNativeCommunity(
    stack,
    'native-community-owner',
    'DELETE',
    `/v1/realms/${fixture.publicRealm.realmId}/bans/${fixture.aliceId}`,
  );
  expect(publicUnban.status).toBe(204);
  expect((await communityRequest('alice', 'GET', `/v1/realms/${fixture.protectedRealm.realmId}`)).response.status).toBe(
    200,
  );
  await open(alice, `/realms/by-address/${fixture.publicRealm.address}`);
  await expectAttribute(alice.getByRole('region', { name: 'Membership' }), 'data-member-state', 'none');
  await changeMembershipFromPage(alice, 'Join', fixture.publicRealm.realmId);
  await waitForRealmMembership(stack, fixture.publicRealm.realmId, 'alice', 'member');
  await alice.reload({ waitUntil: 'domcontentloaded' });
  await hydrated(alice);
  await expectAttribute(alice.getByRole('region', { name: 'Membership' }), 'data-member-state', 'member');

  await alice.close();
  anonymous = await anonymousContext.newPage();
  await anonymous.setViewportSize({ width: 390, height: 844 });
  await open(anonymous, `/realms/by-address/${fixture.publicRealm.address}`);
  const viewport = await anonymous.evaluate(() => ({
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    heading: document.querySelector('h1')?.getBoundingClientRect().right ?? 0,
  }));
  expect(viewport.width).toBe(390);
  expect(viewport.documentWidth).toBeLessThanOrEqual(viewport.width + 1);
  expect(viewport.heading).toBeLessThanOrEqual(viewport.width + 1);
  await screenshot(anonymous, 'long-realm-390');
  await anonymous.setViewportSize({ width: 1280, height: 900 });
  await anonymous.reload({ waitUntil: 'domcontentloaded' });
  await hydrated(anonymous);
  const desktop = await anonymous.evaluate(() => ({
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(desktop.width).toBe(1280);
  expect(desktop.documentWidth).toBeLessThanOrEqual(desktop.width + 1);
  await screenshot(anonymous, 'long-realm-1280');

  const missingSubjectPath = '/subjects/00000000-0000-4000-8000-000000000000';
  const missingSubjectUrl = `${stack.web}/en${missingSubjectPath}`;
  const missingSubjectHeading = anonymous
    .locator('#main-content [data-route-state="missing"]')
    .getByRole('heading', { level: 1, name: 'Page not found', exact: true });
  for (const [width, height] of [
    [390, 844],
    [1280, 900],
  ] as const) {
    await anonymous.setViewportSize({ width, height });
    const response =
      width === 390
        ? await anonymous.goto(missingSubjectUrl, { waitUntil: 'domcontentloaded' })
        : await anonymous.reload({ waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(404);
    await hydrated(anonymous);
    await expectVisible(missingSubjectHeading);
    expect(anonymous.url()).toBe(missingSubjectUrl);
    const viewport = await anonymous.evaluate(() => ({
      width: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
    }));
    expect(viewport).toEqual({ width, documentWidth: width });
    await screenshot(anonymous, `missing-subject-${width}`);
  }
  await nativePageResponse('anonymous', `/v1${missingSubjectPath}`, 404);
  await anonymous.close();
}
