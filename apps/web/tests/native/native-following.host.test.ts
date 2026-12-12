import { describe, expect } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { expect as browserExpect } from 'playwright/test';
import { m } from '../../src/paraglide/messages.js';
import { subjectHref } from '../../src/subject/subject-href.ts';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { waitForRealmMembership } from './native-realms-spaces-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import type { BrowserContext, Page, Response as PlaywrightResponse } from 'playwright';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import {
  createNativeFollowingFixture,
  fixtureKey,
  nativeFollowingJson,
  readAllNativeFollows,
  type NativeFollowingFixture,
  type NativeFollowingPage,
} from './native-following-fixture.ts';
import { startNativeWebStack, type NativeKernelRequest, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('native private Following');

let stack: NativeWebStack;
let auth: NativeAuthStack;
let fixture: NativeFollowingFixture;
let alice: BrowserContext;
let bob: BrowserContext;
let followingPage: Page;
const en = { locale: 'en' } as const;
const zh = { locale: 'zh-Hans' } as const;
const bookProfile = bundledRelease.types['schema:Book']?.library?.profileId;
const activeState = bookProfile
  ? bundledRelease.libraryProfiles[bookProfile]?.entryStateSet?.states.find(({ role }) => role === 'active')
  : undefined;
if (!activeState?.labels.en) throw new Error('The released Book profile needs an active Library state');
const activeLabel = activeState.labels.en;
const activeStateId = activeState.id;

nativeBeforeAll(lifecycle, 600_000, async () => {
  stack = await startNativeWebStack();
  fixture = await createNativeFollowingFixture(stack);
  auth = await startAuthStack(stack);
  const [aliceJourney, bobJourney] = await Promise.all([auth.signIn('alice'), auth.signIn('bob')]);
  alice = aliceJourney.context;
  bob = bobJourney.context;
  for (const context of [alice, bob])
    expect((await context.cookies(stack.web)).some(({ name }) => name === '__Host-rezics_session')).toBe(true);
  if ((await aliceJourney.response()).status() !== 200 || (await bobJourney.response()).status() !== 200)
    throw new Error('Native Alice and Bob must sign in through the served Auth forms');
});

nativeAfterAll(lifecycle, 180_000);

async function visit(
  context: BrowserContext,
  path: string,
): Promise<{ page: Page; response: PlaywrightResponse | null; hasBrowserAuthorization: () => boolean }> {
  const page = await context.newPage();
  let authorizationSent = false;
  page.on('request', (request) => {
    if (request.headers().authorization) authorizationSent = true;
  });
  page.setDefaultTimeout(30_000);
  const response = await page.goto(new URL(path, stack.web).href, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  return { page, response, hasBrowserAuthorization: () => authorizationSent };
}

async function selectedRequests(since: number) {
  await stack.syncKernelRequests();
  return stack.kernelRequests().slice(since).filter((request) => !request.fixtureRequest);
}

function targetRead(request: NativeKernelRequest, ids: readonly string[]): boolean {
  const url = new URL(request.url, stack.kernelOrigin);
  if (request.method !== 'GET') return false;
  return ids.some((id) =>
    [
      `/v1/subjects/${id}`,
      `/v1/collections/${id}`,
      `/v1/realms/${id}`,
      `/v1/realmAddresses/${id}`,
      `/v1/follows/${id}`,
    ].includes(url.pathname),
  );
}

function noFollowerTotal(text: string): boolean {
  return !/(?:\d[\d,.]*\s+followers?\b|followers?\s*:?\s*\d|followerCount)/i.test(text);
}

function targetLabel(record: NativeFollowingPage['follows'][number]) {
  const label = record.target && 'label' in record.target ? record.target.label : null;
  if (typeof label === 'string') return label;
  if (!label?.value) throw new Error('The public Following target is missing its embedded label');
  return label.value;
}

async function expectWindow(page: Page, records: NativeFollowingPage['follows']) {
  const rows = page
    .getByRole('list', { name: m.library_following_heading({}, en), exact: true })
    .locator('[data-follow-target]');
  await browserExpect(rows).toHaveCount(20);
  await browserExpect(rows.getByRole('link')).toHaveText(records.map(targetLabel));
  expect(await rows.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-follow-target')))).toEqual(
    records.map(({ targetId }) => targetId),
  );
}

async function waitForNativeFollow(targetId: string, state: 'following' | 'unfollowed') {
  const deadline = Date.now() + 30_000;
  let lastStatus: number | undefined;
  while (Date.now() < deadline) {
    const response = await stack.kernel(`/v1/follows/${encodeURIComponent(targetId)}?view=FULL`, {}, 'alice');
    const body = (await response.json()) as { follow?: { state: string; targetType: string; reason: string } };
    lastStatus = response.status;
    if (response.ok && body.follow?.state === state) return body.follow;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Native follow ${targetId} did not reach ${state} within 30s (last status ${lastStatus})`);
}

async function fullAliceList(): Promise<NativeFollowingPage[]> {
  return readAllNativeFollows(stack, 'alice');
}

async function followTarget(persona: 'alice' | 'bob', targetId: string, idempotencyKey = fixtureKey()) {
  return nativeFollowingJson<{ follow: { targetId: string; state: string; reason: string } }>(
    stack,
    persona,
    `/v1/follows/${encodeURIComponent(targetId)}`,
    { method: 'PUT', key: idempotencyKey },
  );
}

async function setCollectionPrivate(): Promise<void> {
  await nativeFollowingJson(stack, 'bob', `/v1/collections/${encodeURIComponent(fixture.collection.id)}`, {
    method: 'PATCH',
    key: fixtureKey(),
    body: {
      revision: fixture.collection.revision,
      title: fixture.collection.title,
      description: 'This is now private and must not leak through Alice’s old Following page.',
      visibility: 'private',
    },
  });
}

describe('native private Following destination', () => {
  nativeTest(
    'Alice follows a subject, Collection and Realm through served controls and sees the native cursors',
    600_000,
    followNativeTargets,
    lifecycle,
  );

  async function followNativeTargets() {
    console.info(`native-following-active-definition-release: ${fixture.releaseDigest}`);

    // Keep the three interactive follows in the newest window, ahead of the native cursor fixtures.
    for (const target of fixture.fillerSubjects) await followTarget('alice', target.id);

    const subject = await visit(alice, fixture.subject.href);
    expect(subject.response?.status()).toBe(200);
    const library = subject.page.getByRole('region', { name: m.library_subject_heading({}, en), exact: true });
    const state = library.getByRole('combobox', { name: m.library_subject_entry({}, en), exact: true });
    await chooseBrowserSelect(state, activeLabel);
    const review = library.getByRole('region', { name: m.library_entry_review_heading({}, en), exact: true });
    const [mutationResponse] = await Promise.all([
      subject.page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).origin === new URL(stack.web).origin &&
          !!response.request().headers()['x-csrf-token'],
      ),
      review.getByRole('button', { name: m.library_entry_review_save({}, en), exact: true }).click(),
    ]);
    expect(mutationResponse.ok()).toBe(true);
    const mutationHeaders = await mutationResponse.request().allHeaders();
    expect(mutationHeaders.origin).toBe(new URL(stack.web).origin);
    expect(Boolean(mutationHeaders.authorization)).toBe(false);
    const browserSessionCookie = (await subject.page.context().cookies(stack.web)).find(
      ({ name }) => name === '__Host-rezics_session',
    )?.value;
    const requestSessionCookie = mutationHeaders.cookie
      ?.split(';')
      .map((value) => value.trim())
      .find((value) => value.startsWith('__Host-rezics_session='))
      ?.slice('__Host-rezics_session='.length);
    expect(Boolean(browserSessionCookie && browserSessionCookie === requestSessionCookie)).toBe(true);
    const receipt = library
      .getByRole('status')
      .filter({ hasText: m.library_subject_state_saved({ state: activeLabel }, en) });
    await browserExpect(receipt).toBeVisible();
    expect(subject.hasBrowserAuthorization()).toBe(false);
    expect(await waitForNativeFollow(fixture.subject.id, 'following')).toMatchObject({
      targetType: 'subject',
      reason: 'library',
    });

    const collection = await visit(alice, `/en/collections/${encodeURIComponent(fixture.collection.id)}`);
    expect(collection.response?.status()).toBe(200);
    const control = collection.page.locator('[data-slot="follow-control"]');
    await control.getByRole('button', { name: m.library_follow({}, en), exact: true }).click();
    const unfollow = control.getByRole('button', { name: m.library_follow_unfollow({}, en), exact: true });
    await unfollow.waitFor({ state: 'visible' });
    expect(await waitForNativeFollow(fixture.collection.id, 'following')).toMatchObject({
      targetType: 'collection',
      reason: 'explicit',
    });

    const realm = await visit(alice, `/en/realms/by-address/${fixture.realm.address}`);
    expect(realm.response?.status()).toBe(200);
    const membership = realm.page.getByRole('region', { name: m.realm_membership_label({}, en), exact: true });
    await membership.getByRole('button', { name: m.realm_join({}, en), exact: true }).click();
    await browserExpect(membership).toHaveAttribute('data-member-state', 'member', { timeout: 30_000 });
    await waitForRealmMembership(stack, fixture.realm.id, 'alice', 'member');
    expect(await waitForNativeFollow(fixture.realm.id, 'following')).toMatchObject({
      targetType: 'realm',
      reason: 'membership',
    });

    const bobEdge = await followTarget('bob', fixture.subject.id);
    expect(bobEdge.follow).toMatchObject({ targetId: fixture.subject.id, state: 'following' });
    const explicitFollow = await followTarget('alice', fixture.subject.id);
    const duplicateKey = fixtureKey();
    const duplicateA = await followTarget('alice', fixture.subject.id, duplicateKey);
    const duplicateB = await followTarget('alice', fixture.subject.id, duplicateKey);
    expect(duplicateA).toEqual(explicitFollow);
    expect(duplicateB).toEqual(duplicateA);

    const aliceInitialPages = await fullAliceList();
    const records = aliceInitialPages.flatMap(({ follows }) => follows);
    expect(records.every(({ ownerId }) => ownerId === fixture.aliceAccountId)).toBe(true);
    const expectedIds = [
      fixture.subject.id,
      fixture.collection.id,
      fixture.realm.id,
      ...fixture.fillerSubjects.map(({ id }) => id),
    ].sort();
    const observedIds = records.map(({ targetId }) => targetId).sort();
    expect(observedIds).toEqual(expectedIds);
    expect(new Set(observedIds).size).toBe(101);
    expect(aliceInitialPages.map(({ follows }) => follows.length)).toEqual([100, 1]);
    expect(aliceInitialPages[0]?.next).not.toBeNull();
    expect(aliceInitialPages[1]?.next).toBeNull();

    followingPage = (await visit(alice, '/en/library/following')).page;
    await followingPage.reload({ waitUntil: 'domcontentloaded' });
    await followingPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await browserExpect(
      followingPage.getByRole('heading', { level: 1, name: m.library_following_heading({}, en) }),
    ).toBeVisible();
    await expectWindow(followingPage, records.slice(0, 20));

    const more = followingPage.getByRole('link', { name: m.library_collection_more({}, en), exact: true });
    const nextUrl = new URL((await more.getAttribute('href'))!, followingPage.url());
    expect(nextUrl.pathname).toBe('/en/library/following');
    expect(nextUrl.searchParams.get('cursor')).toBeTruthy();
    await more.focus();
    await followingPage.keyboard.press('Enter');
    await browserExpect(followingPage).toHaveURL(nextUrl.href);
    await expectWindow(followingPage, records.slice(20, 40));

    const returnedTarget = records[20]!;
    expect(returnedTarget.targetType).toBe('subject');
    const title = targetLabel(returnedTarget);
    const row = followingPage.locator(`[data-follow-target="${returnedTarget.targetId}"]`);
    const destination = row.getByRole('link', { name: title, exact: true });
    const path = subjectHref({ id: returnedTarget.targetId, label: title }, 'en').href;
    await browserExpect(destination).toHaveAttribute('href', path);
    const departureRequestStart = (await stack.sampleKernelRequests()).length;
    await destination.click();
    await browserExpect(followingPage).toHaveURL(new URL(path, stack.web).href);
    await followingPage.getByRole('heading', { level: 1, name: title, exact: true }).waitFor({ state: 'visible' });
    const departure = (await selectedRequests(departureRequestStart)).filter((request) =>
      targetRead(request, [returnedTarget.targetId]),
    );
    expect(departure.length).toBeGreaterThan(0);
    expect(departure.every(({ failure }) => failure === undefined)).toBe(true);

    await followingPage.goBack({ waitUntil: 'domcontentloaded' });
    await browserExpect(followingPage).toHaveURL(nextUrl.href);
    await expectWindow(followingPage, records.slice(20, 40));
    await browserExpect(
      row.getByRole('button', { name: m.following_reading_inspect_target({ title }, en), exact: true }),
    ).toBeFocused();
    await followingPage.close();
  }

  nativeTest(
    'Following uses embedded target summaries and has no public or fabricated follower total',
    240_000,
    inspectFollowing,
    lifecycle,
  );

  async function inspectFollowing() {
    const pageRequestStart = (await stack.sampleKernelRequests()).length;
    const firstPage = await visit(alice, '/en/library/following');
    expect(firstPage.response?.status()).toBe(200);
    followingPage = firstPage.page;
    await browserExpect(followingPage.locator('[data-follow-target]')).toHaveCount(20);
    expect(noFollowerTotal(await followingPage.locator('body').innerText())).toBe(true);
    expect(firstPage.hasBrowserAuthorization()).toBe(false);
    const reads = await selectedRequests(pageRequestStart);

    const bobTargets = (await readAllNativeFollows(stack, 'bob')).flatMap(({ follows }) => follows);
    expect(bobTargets.map(({ ownerId, targetId }) => ({ ownerId, targetId }))).toEqual([
      { ownerId: fixture.bobAccountId, targetId: fixture.subject.id },
    ]);
    const bobList = await visit(bob, '/en/library/following');
    expect(bobList.response?.status()).toBe(200);
    const bobBody = await bobList.page.locator('body').innerText();
    expect(bobBody).toContain(fixture.subject.title);
    expect(bobBody).not.toContain(fixture.collection.title);
    expect(bobBody).not.toContain(fixture.fillerSubjects[0]!.title);
    expect(noFollowerTotal(bobBody)).toBe(true);
    await bobList.page.close();

    const targets = [
      fixture.subject.id,
      fixture.collection.id,
      fixture.realm.id,
      fixture.realm.address,
      ...fixture.fillerSubjects.map(({ id }) => id),
    ];
    expect(reads.some((request) => targetRead(request, targets))).toBe(false);
    expect(
      reads.some((request) => new URL(request.url, stack.kernelOrigin).pathname.startsWith('/v1/followCounts/')),
    ).toBe(false);

    const ownerPage = await visit(bob, `/en/collections/${encodeURIComponent(fixture.collection.id)}`);
    expect(ownerPage.response?.status()).toBe(200);
    expect(noFollowerTotal(await ownerPage.page.locator('body').innerText())).toBe(true);
    const anonymous = await auth.context('anonymous');
    const anonymousStart = (await stack.sampleKernelRequests()).length;
    const anonymousList = await visit(anonymous, '/en/library/following');
    const login = new URL(anonymousList.page.url());
    expect(login.origin).toBe(auth.origin);
    expect(login.pathname).toBe('/login');
    let request = anonymousList.response!.request();
    while (request.redirectedFrom()) request = request.redirectedFrom()!;
    const restricted = await request.response();
    expect(restricted?.status()).toBe(302);
    expect(await restricted?.headerValue('location')).toBe('/auth/sign-in?return_to=%2Fen%2Flibrary%2Ffollowing');
    expect(await restricted?.headerValue('cache-control')).toBe('private, no-store');
    const anonymousReads = await selectedRequests(anonymousStart);
    expect(
      anonymousReads.some(({ url }) => new URL(url, stack.kernelOrigin).pathname.startsWith('/v1/follows')),
    ).toBe(false);
    expect(anonymousList.response?.status()).toBe(200);
    const anonymousFollowingBody = await anonymousList.page.locator('body').innerText();
    expect(noFollowerTotal(anonymousFollowingBody)).toBe(true);
    expect(anonymousFollowingBody).not.toContain(fixture.subject.title);
    expect(anonymousFollowingBody).not.toContain(fixture.collection.title);
    await anonymousList.page.close();
    for (const path of [
      fixture.subject.href,
      `/en/collections/${fixture.collection.id}`,
      `/en/realms/by-address/${fixture.realm.address}`,
    ]) {
      const page = await visit(anonymous, path);
      expect(page.response?.status()).toBe(200);
      expect(noFollowerTotal(await page.page.locator('body').innerText())).toBe(true);
      await page.page.close();
    }
    const pageFollows = reads.filter(
      (request) => request.method === 'GET' && new URL(request.url, stack.kernelOrigin).pathname === '/v1/follows',
    );
    expect(pageFollows).toHaveLength(1);
    const [read] = pageFollows;
    expect(read!.responseStatus).toBe(200);
    expect(Boolean(read!.authorization)).toBe(true);
    expect(Object.fromEntries(new URL(read!.url, stack.kernelOrigin).searchParams)).toEqual({
      view: 'FULL',
      limit: '20',
    });
  }

  nativeTest(
    'the shared responsive menu unfollows only Alice and leaves her Library state and Bob edge intact',
    240_000,
    unfollowTarget,
    lifecycle,
  );

  async function unfollowTarget() {
    await followingPage.setViewportSize({ width: 1280, height: 860 });
    await followingPage.goto(new URL('/en/library/following', stack.web).href, { waitUntil: 'domcontentloaded' });
    await followingPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    const actionRequestStart = (await stack.sampleKernelRequests()).length;
    const subjectRow = followingPage.locator(`[data-follow-target="${fixture.subject.id}"]`);
    const desktopTrigger = subjectRow.getByRole('button', {
      name: m.library_follow_more_actions({ title: fixture.subject.title }, en),
      exact: true,
    });
    await desktopTrigger.focus();
    await followingPage.keyboard.press('Enter');
    const unfollow = followingPage.getByRole('menuitem', { name: m.library_follow_unfollow({}, en), exact: true });
    await unfollow.waitFor({ state: 'visible' });
    await followingPage.keyboard.press('Enter');
    await subjectRow.waitFor({ state: 'detached' });
    await waitForNativeFollow(fixture.subject.id, 'unfollowed');
    const actionRequests = await selectedRequests(actionRequestStart);
    const deletes = actionRequests.filter(({ method }) => method === 'DELETE');
    expect(deletes.map(({ url }) => new URL(url, stack.kernelOrigin).pathname)).toEqual([
      `/v1/follows/${fixture.subject.id}`,
    ]);
    expect(Boolean(deletes[0]!.authorization)).toBe(true);
    expect(
      actionRequests.some((request) => new URL(request.url, stack.kernelOrigin).pathname.startsWith('/v1/libraryPins')),
    ).toBe(false);

    const bobFollow = await nativeFollowingJson<{ follow: { state: string } }>(
      stack,
      'bob',
      `/v1/follows/${encodeURIComponent(fixture.subject.id)}?view=FULL`,
    );
    expect(bobFollow.follow.state).toBe('following');
    const entry = await nativeFollowingJson<{ libraryEntry: { state: string } }>(
      stack,
      'alice',
      `/v1/libraryEntries/${encodeURIComponent(fixture.subject.id)}?view=FULL`,
    );
    expect(entry.libraryEntry.state).toBe(activeStateId);

    await followingPage.reload({ waitUntil: 'domcontentloaded' });
    await followingPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await browserExpect(followingPage.locator(`[data-follow-target="${fixture.realm.id}"]`)).toBeVisible();
    expect(await subjectRow.count()).toBe(0);

    await followingPage.setViewportSize({ width: 390, height: 844 });
    await followingPage.goto(new URL('/zh-Hans/library/following', stack.web).href, { waitUntil: 'domcontentloaded' });
    await followingPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await browserExpect(
      followingPage.getByRole('heading', { level: 1, name: m.library_following_heading({}, zh) }),
    ).toBeVisible();
    const realmRow = followingPage.locator(`[data-follow-target="${fixture.realm.id}"]`);
    await browserExpect(realmRow.getByRole('link', { name: fixture.realm.title, exact: true })).toHaveAttribute(
      'href',
      `/zh-Hans/realms/by-address/${fixture.realm.address}`,
    );
    const phoneTrigger = realmRow.getByRole('button', {
      name: m.library_follow_more_actions({ title: fixture.realm.title }, zh),
      exact: true,
    });
    await phoneTrigger.focus();
    await followingPage.keyboard.press('Enter');
    const sheet = followingPage.getByRole('dialog', {
      name: m.library_follow_more_actions({ title: fixture.realm.title }, zh),
      exact: true,
    });
    const phoneUnfollow = sheet.getByRole('button', { name: m.library_follow_unfollow({}, zh), exact: true });
    await phoneUnfollow.focus();
    await followingPage.keyboard.press('Enter');
    await realmRow.waitFor({ state: 'detached' });
    await waitForNativeFollow(fixture.realm.id, 'unfollowed');
    const member = await nativeFollowingJson<{ state: string }>(
      stack,
      'alice',
      `/v1/realms/${encodeURIComponent(fixture.realm.id)}/members/me`,
    );
    expect(member.state).toBe('member');
  }

  nativeTest(
    'an inaccessible followed Collection becomes a no-link tombstone without leaking its previous title',
    240_000,
    inspectHiddenCollection,
    lifecycle,
  );

  async function inspectHiddenCollection() {
    for (const { id } of fixture.fillerSubjects) {
      const removed = await nativeFollowingJson<{ follow: { targetId: string; state: string } }>(
        stack,
        'alice',
        `/v1/follows/${encodeURIComponent(id)}`,
        { method: 'DELETE', key: fixtureKey() },
      );
      expect(removed.follow).toMatchObject({ targetId: id, state: 'unfollowed' });
    }
    await setCollectionPrivate();
    const pages = await fullAliceList();
    const hidden = pages.flatMap(({ follows }) => follows).find(({ targetId }) => targetId === fixture.collection.id);
    expect(hidden).toMatchObject({ targetId: fixture.collection.id, targetType: 'collection', target: null });
    expect(pages).toHaveLength(1);
    expect(pages[0]).toEqual({ follows: [hidden], next: null });

    await followingPage.setViewportSize({ width: 390, height: 844 });
    const preview = await followingPage.goto(new URL('/en/library/following', stack.web).href, {
      waitUntil: 'domcontentloaded',
    });
    expect(preview?.status()).toBe(200);
    const markup = await preview!.text();
    expect(markup.includes(fixture.collection.title)).toBe(false);
    expect(markup.includes(fixture.collection.id)).toBe(false);
    await followingPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    const tombstone = followingPage.locator(`[data-follow-target="${fixture.collection.id}"]`);
    await browserExpect(tombstone).toContainText(m.following_reading_identity_unavailable({}, en));
    expect(await tombstone.getByRole('link').count()).toBe(0);
    const body = await followingPage.locator('body').innerText();
    expect(body).not.toContain(fixture.collection.title);
    expect(await followingPage.locator(`a[href*="/collections/${fixture.collection.id}"]`).count()).toBe(0);
    expect(noFollowerTotal(body)).toBe(true);

    const replacedContext = await auth.newContext('alice');
    const freshAlice = await auth.signIn('alice', {
      context: replacedContext,
      returnTo: '/en/library/following',
    });
    expect((await freshAlice.response()).status()).toBe(200);
    const freshAlicePage = await visit(replacedContext, '/en/library/following');
    expect(freshAlicePage.response?.status()).toBe(200);
    await browserExpect(freshAlicePage.page.locator('[data-follow-target]')).toHaveCount(1);
    await browserExpect(freshAlicePage.page.getByText(m.following_reading_identity_unavailable({}, en))).toBeVisible();
    expect(await freshAlicePage.page.getByRole('heading', { level: 1, name: 'Following' }).count()).toBe(1);
    const freshAliceBody = await freshAlicePage.page.locator('body').innerText();
    expect(freshAliceBody).not.toContain(fixture.collection.title);
    expect(await freshAlicePage.page.locator(`a[href*="/collections/${fixture.collection.id}"]`).count()).toBe(0);

    const replaced = await auth.signIn('bob', {
      context: replacedContext,
      returnTo: '/en/library/following',
    });
    expect((await replaced.response()).status()).toBe(200);
    const bobAfterReplacement = await visit(replacedContext, '/en/library/following');
    expect(bobAfterReplacement.response?.status()).toBe(200);
    await browserExpect(bobAfterReplacement.page.locator('[data-follow-target]')).toHaveCount(1);
    await browserExpect(bobAfterReplacement.page.locator('[data-follow-target]')).toHaveAttribute(
      'data-follow-target',
      fixture.subject.id,
    );
    const replacedBody = await bobAfterReplacement.page.locator('body').innerText();
    expect(replacedBody).toContain(fixture.subject.title);
    expect(replacedBody).not.toContain(fixture.collection.title);
    expect(replacedBody).not.toContain(fixture.fillerSubjects[0]!.title);
    expect(noFollowerTotal(replacedBody)).toBe(true);

    const removedPrivate = await nativeFollowingJson<{ follow: { targetId: string; state: string } }>(
      stack,
      'alice',
      `/v1/follows/${encodeURIComponent(fixture.collection.id)}`,
      { method: 'DELETE', key: fixtureKey() },
    );
    expect(removedPrivate.follow).toMatchObject({ targetId: fixture.collection.id, state: 'unfollowed' });
    expect(await fullAliceList()).toEqual([{ follows: [], next: null }]);

    await followingPage.setViewportSize({ width: 390, height: 844 });
    await followingPage.goto(new URL('/zh-Hans/library/following', stack.web).href, { waitUntil: 'domcontentloaded' });
    await followingPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await browserExpect(
      followingPage.getByRole('heading', { level: 1, name: m.library_following_heading({}, zh) }),
    ).toBeVisible();
    await browserExpect(followingPage.getByText(m.library_following_empty({}, zh), { exact: true })).toBeVisible();
    expect(await followingPage.locator('[data-follow-target]').count()).toBe(0);
  }
});
