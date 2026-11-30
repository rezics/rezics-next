import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { Page } from 'playwright';
import { expect as playwrightExpect } from 'playwright/test';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack';
import {
  acceptCatalogueReviewCandidate,
  catalogueReviewContext,
  catalogueReviewProperty,
  createCatalogueReviewSubject,
  grantCatalogueReviewAuthority,
} from './catalogue-review-fixture';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle';
import { requestNativeCommunity, waitForRealmMembership } from './native-realms-spaces-fixture';
import { startNativeWebStack, type NativeWebStack } from './stack';

const lifecycle = new NativeTestLifecycle('signed-in Global and Space check-in');
const browserExpect = playwrightExpect.configure({ timeout: 30_000 });
const globalCheckIn = '/v1/checkIn/global';
const historyLabel = 'Recent XP activity';
const names = ['Reading club', 'Translation club'] as const;
let stack: NativeWebStack;
let auth: NativeAuthStack;
let accountId: string;
let spaces: { id: string; realmId: string; name: string }[];
let globalSubject: { id: string; href: string };

async function createMemberSpace(name: string, owner: 'alice' | 'bob') {
  const space = await requestNativeCommunity(stack, owner, 'POST', '/v1/spaces', { title: `${name} Space` });
  expect(space.status, JSON.stringify(space.data)).toBe(201);
  const id = space.data.space.spaceId as string;
  const created = await requestNativeCommunity(stack, owner, 'POST', '/v1/realms', {
    spaceId: id,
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
  return { id, realmId, name };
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
    actions: ['space:create', 'realm:create', 'gate:checkin_global_xp', 'gate:checkin_space_xp'],
    valid: '(,)',
  });
  expect(granted.status, JSON.stringify(granted.data)).toBe(201);
  const owner = await requestNativeCommunity(stack, 'governor', 'POST', '/v1/grants', {
    resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
    subject: { kind: 'account', id: (await stack.authPersona('bob')).accountId },
    actions: ['space:create', 'realm:create'],
    valid: '(,)',
  });
  expect(owner.status, JSON.stringify(owner.data)).toBe(201);
  spaces = [await createMemberSpace(names[0], 'bob'), await createMemberSpace(names[1], 'alice')];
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
    await global.getByRole('button', { name: 'Check in', exact: true }).click();
    await browserExpect(global.getByRole('button', { name: 'Checked in', exact: true })).toBeDisabled();
    await global.getByRole('textbox', { name: 'Subject link or ID' }).fill(new URL(globalSubject.href, stack.web).href);
    await global.getByRole('button', { name: 'Claim XP', exact: true }).click();
    await browserExpect(global.getByText(/Level \d+ · 25 XP/)).toBeVisible();
    await browserExpect(global.getByText('XP claimed for today', { exact: true })).toBeVisible();
    expect(await xpHistoryRequests(firstRequests)).toEqual([]);
    await global.getByRole('button', { name: historyLabel }).click();
    const globalHistory = global.getByRole('region', { name: historyLabel });
    await browserExpect(globalHistory.getByRole('listitem')).toHaveCount(1);
    await browserExpect(globalHistory.getByText('XP awarded', { exact: true })).toBeVisible();
    await browserExpect(globalHistory.getByText('+25 XP', { exact: true })).toBeVisible();
    await browserExpect(globalHistory.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
    expect(await xpHistoryRequests(firstRequests)).toEqual([[`${globalCheckIn}/xp/history`, 200, accountId]]);

    await page.setViewportSize({ width: 390, height: 844 });
    await openFromAccountMenu(page, 'phone');
    const [first, second] = spaces;
    if (!first || !second) throw new Error('Two independently admitted Spaces are required');
    const picker = page.getByRole('combobox', { name: 'Space' });
    await picker.selectOption(first.id);
    const chosen = page.getByRole('region', { name: first.name, exact: true });
    await browserExpect(chosen.getByText(/Level \d+ · 0 XP/)).toBeVisible();
    await chosen.getByRole('button', { name: 'Check in', exact: true }).click();
    await browserExpect(chosen.getByRole('button', { name: 'Checked in', exact: true })).toBeDisabled();
    await chosen.getByRole('textbox', { name: 'Subject link or ID' }).fill(globalSubject.id);
    await chosen.getByRole('button', { name: 'Claim XP', exact: true }).click();
    await browserExpect(chosen.getByText('We couldn’t verify an eligible adoption for that subject.')).toBeVisible();
    await browserExpect(chosen.getByText(/Level \d+ · 0 XP/)).toBeVisible();
    await picker.selectOption(second.id);
    const other = page.getByRole('region', { name: second.name, exact: true });
    await browserExpect(other.getByRole('button', { name: 'Check in', exact: true })).toBeEnabled();
    await browserExpect(other.getByRole('textbox', { name: 'Subject link or ID' })).toHaveCount(0);
    await browserExpect(global.getByRole('button', { name: 'Checked in', exact: true })).toBeDisabled();
    await browserExpect(global.getByText(/Level \d+ · 25 XP/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await stack.syncKernelRequests();
    const writes = (await stack.sampleKernelRequests())
      .slice(firstRequests)
      .filter(
        (request) => request.method === 'POST' && request.url.startsWith('/v1/checkIn') && !request.fixtureRequest,
      );
    const firstSpaceCheckIn = `/v1/checkIn/spaces/${first.id}`;
    expect(writes.map((request) => [request.url, request.responseStatus])).toEqual([
      [globalCheckIn, 200],
      [`${globalCheckIn}/xp`, 200],
      [firstSpaceCheckIn, 200],
      [`${firstSpaceCheckIn}/xp`, 422],
    ]);
    expect(
      writes
        .filter((request) => request.responseStatus === 200)
        .every((request) => request.access?.actorId === accountId),
    ).toBe(true);
  },
  lifecycle,
);

nativeTest(
  'The phone earns Space XP after that Realm independently publishes the adopted subject',
  420_000,
  async () => {
    const [first, second] = spaces;
    if (!first || !second) throw new Error('Two independently admitted Spaces are required');
    const publication = await requestNativeCommunity(stack, 'bob', 'POST', `/v1/realms/${first.realmId}/publications`, {
      subjectId: globalSubject.id,
    });
    expect(publication.status, JSON.stringify(publication.data)).toBe(201);

    const context = await auth.newContext('alice');
    const page = (await auth.signIn('alice', { sessionOnly: true, context })).continueOnPage();
    await auth.settlePageApp();
    await page.setViewportSize({ width: 390, height: 844 });
    await openFromAccountMenu(page, 'phone');
    const picker = page.getByRole('combobox', { name: 'Space' });
    await picker.selectOption(first.id);
    const chosen = page.getByRole('region', { name: first.name, exact: true });
    await browserExpect(chosen.getByText(/Level \d+ · 0 XP/)).toBeVisible();
    const checkIn = chosen.getByRole('button', { name: 'Check in', exact: true });
    if (await checkIn.count()) await checkIn.click();
    await browserExpect(chosen.getByRole('button', { name: 'Checked in', exact: true })).toBeDisabled();
    const claims = (await stack.sampleKernelRequests()).length;
    await chosen.getByRole('textbox', { name: 'Subject link or ID' }).fill(globalSubject.id);
    await chosen.getByRole('button', { name: 'Claim XP', exact: true }).click();
    await browserExpect(chosen.getByText(/Level \d+ · 25 XP/)).toBeVisible();
    await browserExpect(chosen.getByText('XP claimed for today', { exact: true })).toBeVisible();

    const historyRequests = (await stack.sampleKernelRequests()).length;
    const global = page.getByRole('region', { name: 'Global check-in' });
    const globalControl = global.getByRole('button', { name: historyLabel });
    await globalControl.click();
    const globalHistory = global.getByRole('region', { name: historyLabel });
    await browserExpect(
      globalHistory
        .getByText('+25 XP', { exact: true })
        .or(globalHistory.getByText('No recent XP activity in this scope.')),
    ).toBeVisible();
    await chosen.getByRole('button', { name: historyLabel }).click();
    const spaceHistory = chosen.getByRole('region', { name: historyLabel });
    await browserExpect(spaceHistory.getByRole('listitem')).toHaveCount(1);
    await browserExpect(spaceHistory.getByText('+25 XP', { exact: true })).toBeVisible();
    await browserExpect(globalControl).toHaveAttribute('aria-expanded', 'false');
    await browserExpect(globalHistory).toHaveCount(0);
    await browserExpect(page.getByRole('region', { name: historyLabel })).toHaveCount(1);

    await picker.selectOption(second.id);
    const other = page.getByRole('region', { name: second.name, exact: true });
    const otherControl = other.getByRole('button', { name: historyLabel });
    await browserExpect(otherControl).toHaveAttribute('aria-expanded', 'false');
    await browserExpect(page.getByRole('region', { name: historyLabel })).toHaveCount(0);
    await otherControl.click();
    const otherHistory = other.getByRole('region', { name: historyLabel });
    await browserExpect(otherHistory.getByText('No recent XP activity in this scope.')).toBeVisible();
    await browserExpect(otherHistory.getByRole('listitem')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await xpHistoryRequests(historyRequests)).toEqual([
      [`${globalCheckIn}/xp/history`, 200, accountId],
      [`/v1/checkIn/spaces/${first.id}/xp/history`, 200, accountId],
      [`/v1/checkIn/spaces/${second.id}/xp/history`, 200, accountId],
    ]);

    await stack.syncKernelRequests();
    const path = `/v1/checkIn/spaces/${first.id}/xp`;
    const writes = (await stack.sampleKernelRequests())
      .slice(claims)
      .filter((request) => request.method === 'POST' && request.url === path && !request.fixtureRequest);
    expect(writes.map((request) => [request.responseStatus, request.access?.actorId])).toEqual([[200, accountId]]);
  },
  lifecycle,
);
