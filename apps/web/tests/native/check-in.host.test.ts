import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { Locator, Page } from 'playwright';
import { expect as playwrightExpect } from 'playwright/test';
import en from '../../messages/en.json';
import { chooseBrowserSelect } from '../support/browser-select';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack';
import {
  acceptCatalogueReviewCandidate,
  catalogueReviewContext,
  catalogueReviewProperty,
  createCatalogueReviewSubject,
  grantCatalogueReviewAuthority,
  type CatalogueReviewSubject,
} from './catalogue-review-fixture';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle';
import { requestNativeCommunity, waitForRealmMembership } from './native-realms-spaces-fixture';
import { startNativeWebStack, type NativeWebStack } from './stack';

const lifecycle = new NativeTestLifecycle('signed-in Global and Realm check-in');
const browserExpect = playwrightExpect.configure({ timeout: 30_000 });
const globalCheckIn = '/v1/checkIn/global';
const historyLabel = en.checkin_history;
const names = ['Reading club', 'Translation club'] as const;
let stack: NativeWebStack;
let auth: NativeAuthStack;
let accountId: string;
let realms: { realmId: string; name: string }[];
let globalSubject: CatalogueReviewSubject;

async function createMemberRealm(name: string, owner: 'alice' | 'bob') {
  const created = await requestNativeCommunity(stack, owner, 'POST', '/v1/realms', {
    title: name,
    visibility: 'public',
    contextId: PAGE_GLOBAL_CONTEXT,
  });
  expect(created.status, JSON.stringify(created.data)).toBe(201);
  const realmId = created.data.realm.realmId as string;
  const membership = `/v1/realms/${realmId}/membership`;
  const viewer = await requestNativeCommunity(stack, 'alice', 'GET', `/v1/realms/${realmId}/members/me`);
  if (viewer.status !== 200 || viewer.data.state !== 'member') {
    const joined = await requestNativeCommunity(stack, 'alice', 'POST', membership);
    expect(joined.status, JSON.stringify(joined.data)).toBe(202);
    await waitForRealmMembership(stack, realmId, 'alice', 'member');
  }
  return { realmId, name };
}

async function createGlobalAdoption() {
  await grantCatalogueReviewAuthority(stack);
  const subject = await createCatalogueReviewSubject(stack);
  await acceptCatalogueReviewCandidate(stack, subject.id, subject.japanese.id, null, 'bob');
  const result = await requestNativeCommunity(stack, 'bob', 'POST', `/v1/subjects/${subject.id}:adopt`, {
    context: catalogueReviewContext,
    property: catalogueReviewProperty,
    mode: 'replace',
    selection: [{ candidate: subject.japanese.id, rank: 'normal' }],
    expected_head: null,
  });
  expect(result.status, JSON.stringify(result.data)).toBe(200);
  expect(Number.isInteger(result.data.revision)).toBe(true);
  return subject;
}

nativeBeforeAll(lifecycle, 900_000, async () => {
  await prepareNativeAuthMessages();
  stack = await startNativeWebStack({ observePersonalAccess: true });
  accountId = (await stack.authPersona('alice')).accountId;
  const granted = await requestNativeCommunity(stack, 'governor', 'POST', '/v1/grants', {
    resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
    subject: { kind: 'account', id: accountId },
    actions: ['realm:create', 'gate:checkin_global_xp', 'gate:checkin_realm_xp'],
    valid: '(,)',
  });
  expect(granted.status, JSON.stringify(granted.data)).toBe(201);
  const owner = await requestNativeCommunity(stack, 'governor', 'POST', '/v1/grants', {
    resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
    subject: { kind: 'account', id: (await stack.authPersona('bob')).accountId },
    actions: ['realm:create'],
    valid: '(,)',
  });
  expect(owner.status, JSON.stringify(owner.data)).toBe(201);
  realms = [await createMemberRealm(names[0], 'bob'), await createMemberRealm(names[1], 'alice')];
  globalSubject = await createGlobalAdoption();
  auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
});
nativeAfterAll(lifecycle, 180_000);

async function openFromAccountMenu(page: Page, menu: 'desktop' | 'phone') {
  const home = await page.goto(`${stack.web}/en`, { waitUntil: 'commit', timeout: 120_000 });
  expect(home?.status()).toBe(200);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  await browserExpect(page.getByRole('main').getByRole('link', { name: 'Check-in', exact: true })).toHaveCount(0);
  const trigger = page.locator(menu === 'phone' ? '#phone-account-menu-button' : '#account-menu-button');
  await trigger.click();
  await page.getByRole('link', { name: 'Check-in', exact: true }).click();
  await browserExpect(page).toHaveURL(/\/en\/check-in(?:[?#]|$)/);
  await browserExpect(page.getByRole('heading', { level: 1, name: 'Check-in' })).toBeVisible({ timeout: 60_000 });
}

function realmPicker(page: Page) {
  return page.getByRole('combobox', { name: en.checkin_realm_label, exact: true });
}

async function selectedRealm(page: Page, { realmId, name }: (typeof realms)[number]) {
  await browserExpect(page).toHaveURL(`${stack.web}/en/check-in?realm=${realmId}`);
  // The trigger's full text includes the decorative icon.
  await browserExpect(realmPicker(page).locator('[data-slot="select-value"]:visible')).toHaveText(name);
  const panel = page.getByRole('region', { name, exact: true });
  await browserExpect(panel.getByRole('link', { name, exact: true })).toHaveAttribute('href', `/en/realms/${realmId}`);
  return panel;
}

function catalogueEntry(panel: Locator) {
  return panel.getByRole('combobox', { name: en.checkin_subject, exact: true });
}

function claimButton(panel: Locator, { includeHidden = false } = {}) {
  return panel.getByRole('button', { name: en.checkin_claim, exact: true, includeHidden });
}

async function expectNoClaim(panel: Locator) {
  await browserExpect(catalogueEntry(panel)).toHaveCount(0);
  await browserExpect(claimButton(panel)).toHaveCount(0);
}

async function expectCheckedIn(panel: Locator) {
  await browserExpect(panel.getByRole('status').filter({ hasText: en.checkin_complete })).toBeVisible();
  await browserExpect(panel.getByRole('button', { name: en.checkin_action, exact: true })).toHaveCount(0);
}

async function attendForXp(panel: Locator) {
  await browserExpect(panel.getByText(en.checkin_task_gate, { exact: true })).toBeVisible();
  await expectNoClaim(panel);
  await panel.getByRole('button', { name: en.checkin_action, exact: true }).click();
  await expectCheckedIn(panel);
}

async function claimAdoption(panel: Locator, input: string) {
  const page = panel.page();
  const field = catalogueEntry(panel);
  const claim = claimButton(panel);
  await browserExpect(field).toBeEnabled();
  await browserExpect(claim).toBeDisabled();
  const start = (await stack.sampleKernelRequests()).length;
  await field.fill(input);
  const option = page
    .getByRole('listbox', { name: en.checkin_subject, exact: true })
    .getByRole('option')
    .filter({ has: page.getByText(globalSubject.label, { exact: true }) });
  await browserExpect(option).toBeVisible();
  // Base UI hides sibling controls from the accessibility tree while the listbox is open.
  await browserExpect(claimButton(panel, { includeHidden: true })).toBeDisabled();
  await option.click();
  await browserExpect(field).toHaveValue(globalSubject.label);
  await browserExpect(claim).toBeEnabled();

  // A pasted link or ID must resolve under the signed-in reader before a claim can be sent.
  await stack.syncKernelRequests();
  const selection = (await stack.sampleKernelRequests())
    .slice(start)
    .filter(
      ({ fixtureRequest, method, url }) =>
        !fixtureRequest &&
        (url.startsWith('/v1/subjects/previews') || (method === 'POST' && url.startsWith('/v1/checkIn/'))),
    )
    .map(({ method, url, responseStatus, access }) => [method, url, responseStatus, access?.actorId]);
  expect(selection).toEqual([['GET', `/v1/subjects/previews?ids=${globalSubject.id}`, 200, accountId]]);
  await claim.click();
}

async function expectAwarded(panel: Locator) {
  await browserExpect(panel.getByText(/Level \d+ · 25 XP/)).toBeVisible();
  await browserExpect(panel.getByText(en.checkin_task_complete, { exact: true })).toBeVisible();
  await expectCheckedIn(panel);
  await expectNoClaim(panel);
}

async function expectAwardHistory(history: Locator) {
  await browserExpect(history.getByRole('listitem')).toHaveCount(1);
  await browserExpect(history.getByText(en.checkin_history_award, { exact: true })).toBeVisible();
  await browserExpect(history.getByText('+25 XP', { exact: true })).toBeVisible();
  await browserExpect(history.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
  await browserExpect(history).not.toContainText(globalSubject.id);
  await browserExpect(history).not.toContainText(globalSubject.label);
}

async function expectCheckInWrites(after: number, expected: [path: string, status: number][]) {
  await stack.syncKernelRequests();
  const requests = (await stack.sampleKernelRequests())
    .slice(after)
    .filter(({ fixtureRequest, url }) => !fixtureRequest && url.startsWith('/v1/checkIn/'));
  const writes = requests.filter(({ method }) => method === 'POST');
  expect(writes.map(({ url, responseStatus, access }) => [url, responseStatus, access?.actorId])).toEqual(
    expected.map(([path, status]) => [path, status, accountId]),
  );
  // Each command, including a refused claim, settles through a fresh read in the same scope.
  for (const write of writes) {
    const readback = requests
      .slice(requests.indexOf(write) + 1)
      .find(({ method, url }) => method === 'GET' && url === write.url);
    expect([readback?.responseStatus, readback?.access?.actorId]).toEqual([200, accountId]);
  }
}

async function xpHistoryRequests(after: number) {
  await stack.syncKernelRequests();
  const requests = (await stack.sampleKernelRequests())
    .slice(after)
    .filter(
      (request) =>
        request.method === 'GET' &&
        request.url.startsWith('/v1/checkIn/') &&
        request.url.endsWith('/xp/history') &&
        !request.fixtureRequest,
    )
    .map((request) => [request.url, request.responseStatus, request.access?.actorId]);
  // Foreground revalidation can repeat an already observed request.
  return [...new Map(requests.map((request) => [JSON.stringify(request), request])).values()];
}

nativeTest(
  'Desktop and phone enter Check-in through the account menu and keep attendance and XP in scope',
  420_000,
  async () => {
    const signedOut = await fetch(`${stack.web}/en/check-in`, { redirect: 'manual' });
    expect(signedOut.status).toBe(302);
    const login = new URL(signedOut.headers.get('location')!, stack.web);
    expect(login.pathname).toBe('/auth/sign-in');
    expect(login.searchParams.get('return_to')).toBe('/en/check-in');
    await signedOut.body?.cancel();

    const page = (await auth.signIn('alice', { sessionOnly: true })).continueOnPage();
    await auth.settlePageApp();
    await page.setViewportSize({ width: 1280, height: 860 });
    const firstRequests = (await stack.sampleKernelRequests()).length;
    await openFromAccountMenu(page, 'desktop');
    const global = page.getByRole('region', { name: 'Global check-in' });
    await browserExpect(global.getByText(/Level \d+ · 0 XP/)).toBeVisible();
    await attendForXp(global);
    await claimAdoption(global, new URL(globalSubject.href, stack.web).href);
    await expectAwarded(global);
    expect(await xpHistoryRequests(firstRequests)).toEqual([]);
    await global.getByRole('button', { name: historyLabel }).click();
    const globalHistory = global.getByRole('region', { name: historyLabel });
    await expectAwardHistory(globalHistory);
    expect(await xpHistoryRequests(firstRequests)).toEqual([[`${globalCheckIn}/xp/history`, 200, accountId]]);

    await page.setViewportSize({ width: 390, height: 844 });
    await openFromAccountMenu(page, 'phone');
    const [first, second] = realms;
    if (!first || !second) throw new Error('Two independently admitted Realms are required');
    await chooseBrowserSelect(realmPicker(page), first.name);
    const chosen = await selectedRealm(page, first);
    await browserExpect(chosen.getByText(/Level \d+ · 0 XP/)).toBeVisible();
    await attendForXp(chosen);
    await claimAdoption(chosen, globalSubject.id);
    await browserExpect(chosen.getByText(en.checkin_ineligible, { exact: true })).toBeVisible();
    await browserExpect(chosen.getByText(/Level \d+ · 0 XP/)).toBeVisible();
    await browserExpect(catalogueEntry(chosen)).toHaveValue(globalSubject.label);
    await browserExpect(claimButton(chosen)).toBeEnabled();
    await chooseBrowserSelect(realmPicker(page), second.name);
    const other = await selectedRealm(page, second);
    await browserExpect(other.getByRole('button', { name: 'Check in', exact: true })).toBeEnabled();
    await browserExpect(other.getByText(en.checkin_task_gate, { exact: true })).toBeVisible();
    await expectNoClaim(other);
    await expectAwarded(global);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const firstRealmCheckIn = `/v1/checkIn/realms/${first.realmId}`;
    await expectCheckInWrites(firstRequests, [
      [globalCheckIn, 200],
      [`${globalCheckIn}/xp`, 200],
      [firstRealmCheckIn, 200],
      [`${firstRealmCheckIn}/xp`, 422],
    ]);
  },
  lifecycle,
);

nativeTest(
  'The phone earns Realm XP after that Realm independently publishes the adopted subject',
  420_000,
  async () => {
    const [first, second] = realms;
    if (!first || !second) throw new Error('Two independently admitted Realms are required');
    const publication = await requestNativeCommunity(stack, 'bob', 'POST', `/v1/realms/${first.realmId}/publications`, {
      subjectId: globalSubject.id,
    });
    expect(publication.status, JSON.stringify(publication.data)).toBe(201);

    const context = await auth.newContext('alice');
    const page = (await auth.signIn('alice', { sessionOnly: true, context })).continueOnPage();
    await auth.settlePageApp();
    await page.setViewportSize({ width: 390, height: 844 });
    await openFromAccountMenu(page, 'phone');
    await chooseBrowserSelect(realmPicker(page), first.name);
    const chosen = await selectedRealm(page, first);
    await browserExpect(chosen.getByText(/Level \d+ · 0 XP/)).toBeVisible();
    const checkIn = chosen.getByRole('button', { name: 'Check in', exact: true });
    if (await checkIn.count()) await attendForXp(chosen);
    else await expectCheckedIn(chosen);
    const claims = (await stack.sampleKernelRequests()).length;
    await claimAdoption(chosen, globalSubject.id);
    await expectAwarded(chosen);

    const reopened = await page.reload({ waitUntil: 'commit' });
    expect(reopened?.status()).toBe(200);
    await selectedRealm(page, first);
    await expectAwarded(chosen);
    expect(await xpHistoryRequests(claims)).toEqual([]);

    const historyRequests = (await stack.sampleKernelRequests()).length;
    const global = page.getByRole('region', { name: 'Global check-in' });
    const globalControl = global.getByRole('button', { name: historyLabel });
    await globalControl.click();
    const globalHistory = global.getByRole('region', { name: historyLabel });
    await browserExpect(
      globalHistory
        .getByText('+25 XP', { exact: true })
        .or(globalHistory.getByText(en.checkin_history_empty, { exact: true })),
    ).toBeVisible();
    await chosen.getByRole('button', { name: historyLabel }).click();
    const realmHistory = chosen.getByRole('region', { name: historyLabel });
    await expectAwardHistory(realmHistory);
    await browserExpect(globalControl).toHaveAttribute('aria-expanded', 'false');
    await browserExpect(globalHistory).toHaveCount(0);
    await browserExpect(page.getByRole('region', { name: historyLabel })).toHaveCount(1);

    await chooseBrowserSelect(realmPicker(page), second.name);
    const other = await selectedRealm(page, second);
    const otherControl = other.getByRole('button', { name: historyLabel });
    await browserExpect(otherControl).toHaveAttribute('aria-expanded', 'false');
    await browserExpect(page.getByRole('region', { name: historyLabel })).toHaveCount(0);
    await otherControl.click();
    const otherHistory = other.getByRole('region', { name: historyLabel });
    await browserExpect(otherHistory.getByText(en.checkin_history_empty, { exact: true })).toBeVisible();
    await browserExpect(otherHistory.getByRole('listitem')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await xpHistoryRequests(historyRequests)).toEqual([
      [`${globalCheckIn}/xp/history`, 200, accountId],
      [`/v1/checkIn/realms/${first.realmId}/xp/history`, 200, accountId],
      [`/v1/checkIn/realms/${second.realmId}/xp/history`, 200, accountId],
    ]);

    await expectCheckInWrites(claims, [[`/v1/checkIn/realms/${first.realmId}/xp`, 200]]);
  },
  lifecycle,
);

nativeTest(
  'CI-GROWTH-01 opens the exact joined Realm from More and checks in with Global XP only',
  420_000,
  async () => {
    const [target] = realms;
    if (!target) throw new Error('A native Realm is required for the More entry');
    const reader = 'outsider';
    const { accountId: readerId } = await stack.authPersona(reader);
    const grant = await requestNativeCommunity(stack, 'governor', 'POST', '/v1/grants', {
      resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
      subject: { kind: 'account', id: readerId },
      actions: ['gate:checkin_global_xp'],
      valid: '(,)',
    });
    expect(grant.status, JSON.stringify(grant.data)).toBe(201);
    const membership = await requestNativeCommunity(stack, reader, 'POST', `/v1/realms/${target.realmId}/membership`);
    expect(membership.status, JSON.stringify(membership.data)).toBe(202);
    await waitForRealmMembership(stack, target.realmId, reader, 'member');

    const address = `check-in-more-${crypto.randomUUID().slice(0, 8)}`;
    const realmPath = `/v1/realms/${target.realmId}`;
    const currentRealm = await requestNativeCommunity(stack, 'bob', 'GET', realmPath);
    expect(currentRealm.status).toBe(200);
    expect(typeof currentRealm.data.realm.headRevisionId).toBe('string');
    const claimed = await requestNativeCommunity(
      stack,
      'bob',
      'PUT',
      `${realmPath}/address`,
      { address },
      { 'if-match': JSON.stringify(currentRealm.data.realm.headRevisionId) },
    );
    expect([200, 202], JSON.stringify(claimed.data)).toContain(claimed.status);
    await browserExpect
      .poll(async () => {
        const resolved = await requestNativeCommunity(stack, 'anonymous', 'GET', `/v1/realmAddresses/${address}`);
        return resolved.status === 200 ? resolved.data.realmId : null;
      })
      .toBe(target.realmId);

    const exposure = await requestNativeCommunity(stack, reader, 'GET', '/v1/platform/exposure');
    expect(exposure.status).toBe(200);
    expect(exposure.data.admitted).toContain('checkin_global_xp');
    expect(exposure.data.admitted).not.toContain('checkin_realm_xp');
    const scopedPath = `/v1/checkIn/realms/${target.realmId}`;
    // Direct Kernel probes establish the denial independently of the browser's request trace.
    for (const suffix of ['/xp', '/xp/history']) {
      const denied = await requestNativeCommunity(stack, reader, 'GET', scopedPath + suffix);
      expect(denied.status).toBe(403);
    }

    const context = await auth.newContext(reader);
    const page = (await auth.signIn(reader, { sessionOnly: true, context })).continueOnPage();
    await auth.settlePageApp();
    await page.setViewportSize({ width: 1280, height: 860 });
    await stack.syncKernelRequests();
    const mark = (await stack.sampleKernelRequests()).length;
    const home = await page.goto(`${stack.web}/en/realms/by-address/${address}`, {
      waitUntil: 'commit',
      timeout: 120_000,
    });
    expect(home?.status()).toBe(200);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    await page
      .locator('[data-slot="community-home-actions"]')
      .getByRole('button', { name: `More actions: ${target.name}`, exact: true })
      .click();
    const checkInEntry = page
      .getByRole('menu')
      .locator('a')
      .filter({ hasText: /^Check-in$/u });
    const destination = `/en/check-in?realm=${target.realmId}`;
    await browserExpect(checkInEntry).toHaveAttribute('href', destination);
    await checkInEntry.click();
    const realm = await selectedRealm(page, target);
    const global = page.getByRole('region', { name: 'Global check-in', exact: true });
    const attend = realm.getByRole('button', { name: 'Check in', exact: true });
    await browserExpect(attend).toBeEnabled();
    await browserExpect(global.getByText(/Level \d+ · 0 XP/)).toBeVisible();

    async function checkInTraffic() {
      await stack.syncKernelRequests();
      return (await stack.sampleKernelRequests())
        .slice(mark)
        .filter(({ fixtureRequest, url }) => !fixtureRequest && url.startsWith('/v1/checkIn/'));
    }
    const arrival = await checkInTraffic();
    expect(
      arrival.map((request) => [request.method, request.url, request.responseStatus, request.access?.actorId]),
    ).toContainEqual(['GET', scopedPath, 200, readerId]);
    expect(arrival.filter((request) => request.method === 'POST')).toEqual([]);

    await attend.click();
    await expectCheckedIn(realm);
    await browserExpect(global.getByRole('button', { name: 'Check in', exact: true })).toBeEnabled();
    await expectNoClaim(realm);
    await browserExpect(realm.getByRole('button', { name: historyLabel, exact: true })).toHaveCount(0);
    await global.getByRole('button', { name: historyLabel, exact: true }).click();
    await browserExpect(global.getByText(en.checkin_history_empty, { exact: true })).toBeVisible();

    const traffic = await checkInTraffic();
    expect(
      traffic.map((request) => [request.method, request.url, request.responseStatus, request.access?.actorId]),
    ).toContainEqual(['GET', `${globalCheckIn}/xp/history`, 200, readerId]);
    expect(traffic.filter(({ url }) => /^\/v1\/checkIn\/realms\/[^/?]+\/xp(?:[/?]|$)/u.test(url))).toEqual([]);
    expect(
      traffic
        .filter(({ method }) => method === 'POST')
        .map((request) => [request.url, request.responseStatus, request.access?.actorId]),
    ).toEqual([[scopedPath, 200, readerId]]);
  },
  lifecycle,
);
