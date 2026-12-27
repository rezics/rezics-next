import { afterAll, afterEach, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { startAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll } from './lifecycle.ts';
import { createLibraryEntry, grantGlobalCatalogueWrite } from './library-navigation-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const stacks: NativeWebStack[] = [];
const authStacks: Awaited<ReturnType<typeof startAuthStack>>[] = [];
const lifecycle = new NativeTestLifecycle('native personal-score library walk');
const standardQuestion = '00000000-0000-7000-8000-000000000001';
const evidence = resolve(import.meta.dir, '../../../../.temp/library-personal-score');
const label = 'Native library member';

setDefaultTimeout(1_200_000);

nativeBeforeAll(lifecycle, 1_200_000, async () => {
  await mkdir(evidence, { recursive: true, mode: 0o700 });
  stacks.push(await startNativeWebStack());
});

afterEach(async () => {
  for (const auth of authStacks.splice(0).reverse()) await auth.stop();
}, 180_000);

afterAll(async () => {
  for (const stack of stacks.splice(0).reverse()) await stack.stop();
}, 180_000);
nativeAfterAll(lifecycle, 180_000);

function key() {
  return `"${crypto.randomUUID()}"`;
}

async function capture(page: Page, name: string) {
  await page.screenshot({ path: resolve(evidence, `${name}.png`), fullPage: true });
}

async function vote(stack: NativeWebStack, subjectId: string, persona: string) {
  return stack.kernel(`/v1/subjects/${subjectId}/ratings/${standardQuestion}/vote`, undefined, persona);
}

async function scorePage(stack: NativeWebStack, persona: string) {
  return stack.kernel('/v1/libraryEntries?view=FULL&limit=20&orderBy=personalScore&direction=desc', undefined, persona);
}

async function prepareScore(stack: NativeWebStack, persona: string) {
  for (let step = 0; step < 8; step++) {
    const response = await stack.kernel(
      '/v1/libraryShelfScorePreparation',
      { method: 'POST', headers: { 'idempotency-key': key() } },
      persona,
    );
    expect(response.status, await response.clone().text()).toBe(200);
    const receipt = (await response.json()) as { installation: string };
    if (receipt.installation === 'installed') return;
  }
  throw new Error('Score order preparation did not install');
}

async function seedVote(stack: NativeWebStack, subjectId: string, actor: string, units: number) {
  const saved = await stack.kernel(
    `/v1/subjects/${subjectId}/ratings/${standardQuestion}/vote`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'idempotency-key': key() },
      body: JSON.stringify({ units }),
    },
    actor,
  );
  expect(saved.status, await saved.clone().text()).toBe(200);
}

async function publicFigure(stack: NativeWebStack, subjectId: string) {
  return stack.kernel(`/v1/subjects/${subjectId}/figure`);
}

async function shelfOrderButton(page: Page) {
  const order = page.locator('[data-shelf-sort] button');
  await order.waitFor({ state: 'attached' });
  const tools = page.locator('details:not([open]):has([data-shelf-sort] button) > summary');
  if (await tools.isVisible()) await tools.click();
  await order.waitFor({ state: 'visible' });
  return order;
}

async function openScoreOrder(page: Page, stack: NativeWebStack) {
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await page.getByRole('heading', { name: 'Library' }).waitFor({ state: 'visible' });
  await (await shelfOrderButton(page)).click();
  const choice = { name: 'Personal score', exact: true };
  await page.getByRole('menuitemradio', choice).or(page.getByRole('radio', choice)).click();
  await page.waitForURL((url) => url.searchParams.get('orderBy') === 'personalScore');
  const prepare = page.getByRole('button', {
    name: /prepare personal score order|continue preparation|retry this step/i,
  });
  const member = page.getByRole('link', { name: label, exact: true });
  const unavailable = page.locator('[data-shelf-score-state="unavailable"]');
  for (let attempt = 0; attempt < 8; attempt++) {
    await member.or(unavailable).or(prepare).first().waitFor({ state: 'visible' });
    if (await unavailable.isVisible()) throw new Error(`Score order is not current: ${await unavailable.innerText()}`);
    if (await member.isVisible()) return;
    await prepare.click();
  }
  const native = await scorePage(stack, 'alice');
  throw new Error(`Score order page did not settle; native ${native.status} ${await native.text()}`);
}

test('signed-in voters rate a work and read the same current score in Library, Liked and public pages', async () => {
  const stack = stacks[0]!;
  const steward = await stack.authPersona('steward');
  const grant = await grantGlobalCatalogueWrite(stack, steward.accountId, ['subject:create']);
  expect(grant.status, await grant.clone().text()).toBe(201);
  const alice = await stack.authPersona('alice');
  const subject = await createLibraryEntry(stack, 'alice', alice.authorization, 'steward');
  const progress = await stack.kernel(
    '/v1/platform/exposure/reading_progress:open',
    { method: 'POST', headers: { 'idempotency-key': key() } },
    'governor',
  );
  expect(progress.status).toBe(200);
  // A stored zero remains distinct from an absent rating.
  await seedVote(stack, subject.id, 'alice', 0);
  const { subjectHref } = await import('../../src/subject/subject-href.ts');
  const pageUrl = `${stack.web}${subjectHref({ id: subject.id, label }, 'en').href}`;
  const auth = await startAuthStack(stack);
  authStacks.push(auth);
  const browserReader = await auth.signIn('alice', { returnTo: new URL(pageUrl).pathname });
  const page = browserReader.context.pages().at(-1)!;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: label, exact: true }).waitFor({ state: 'visible' });
  const rating = page.locator('[data-slot="subject-primary-actions"] [data-slot="rating-control-reserved"]');
  const editor = page.getByRole('dialog');
  const star = editor.getByRole('slider');
  await browserExpect(rating).toContainText('Your rating: 0.00 / 10');
  const zeroVote = await vote(stack, subject.id, 'alice');
  expect(zeroVote.status, await zeroVote.clone().text()).toBe(200);
  expect(await zeroVote.json()).toMatchObject({ units: 0 });
  await capture(page, 'alice-subject-zero-1440-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await capture(page, 'alice-subject-zero-1440-dark');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, 'alice-subject-zero-390-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await capture(page, 'alice-subject-zero-390-light');
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: label, exact: true }).waitFor({ state: 'visible' });
  await browserExpect(rating).toContainText('Your rating: 0.00 / 10');
  const refreshedZero = await vote(stack, subject.id, 'alice');
  expect(refreshedZero.status, await refreshedZero.clone().text()).toBe(200);
  expect(await refreshedZero.json()).toMatchObject({ units: 0 });

  await prepareScore(stack, 'alice');
  await openScoreOrder(page, stack);
  await page.getByText(label).waitFor({ state: 'visible' });
  const shelfScore = page.locator('[data-library-own-score]');
  await shelfScore.waitFor({ state: 'visible' });
  expect(await shelfScore.innerText()).toMatch(/\b0\b/);
  const listed = await scorePage(stack, 'alice');
  expect(listed.status, await listed.clone().text()).toBe(200);
  const listedBody = (await listed.json()) as {
    scoreQuestion?: { id: string };
    libraryEntries: Array<{ subjectId: string; personalScore: number | null }>;
  };
  expect(listedBody.scoreQuestion?.id).toBe(standardQuestion);
  expect(listedBody.libraryEntries.find((entry) => entry.subjectId === subject.id)?.personalScore).toBe(0);
  await capture(page, 'alice-library-score-zero');

  await page.getByRole('link', { name: label }).click();
  await page.getByRole('heading', { name: label, exact: true }).waitFor({ state: 'visible' });
  await stack.injectKernelFailureOnce({
    method: 'PUT',
    path: `/v1/subjects/${subject.id}/ratings/${standardQuestion}/vote`,
    status: 503,
    body: JSON.stringify({
      type: 'https://rezics.com/problems/overloaded',
      title: 'Overloaded',
      status: 503,
      code: 'overloaded',
      detail: 'injected vote write failure',
      request_id: crypto.randomUUID(),
    }),
  });
  await rating.locator('[data-slot="personal-rating-trigger"]').click();
  await star.press('End');
  for (let step = 0; step < 4; step++) await star.press('ArrowLeft');
  await editor.getByRole('button', { name: 'Save rating', exact: true }).click();
  const retrySave = editor.getByRole('button', { name: 'Retry original save', exact: true });
  await browserExpect(retrySave).toBeEnabled();
  await browserExpect(rating).not.toContainText('Your rating: 8.00 / 10');
  await browserExpect(star).toBeHidden();
  const attempted = editor.locator('[data-slot="rating-original-request"]');
  await browserExpect(attempted).toContainText('8 / 10');
  await browserExpect(attempted).toContainText('Private');
  await editor.getByRole('button', { name: 'Check current rating', exact: true }).click();
  await browserExpect(editor.locator('[data-slot="rating-current-answer"]')).toContainText('0 / 10');
  await browserExpect(retrySave).toBeEnabled();
  await capture(page, 'alice-subject-uncertain');
  await retrySave.click();
  await browserExpect(retrySave).toHaveCount(0);
  await browserExpect(editor).toBeHidden();
  await browserExpect(rating).toContainText('Your rating: 8.00 / 10');
  const changedVote = await vote(stack, subject.id, 'alice');
  expect(changedVote.status, await changedVote.clone().text()).toBe(200);
  expect(await changedVote.json()).toMatchObject({ units: 16 });

  await openScoreOrder(page, stack);
  await shelfScore.waitFor({ state: 'visible' });
  expect(await shelfScore.innerText()).toMatch(/\b8\b/);
  const changedList = await scorePage(stack, 'alice');
  expect(changedList.status, await changedList.clone().text()).toBe(200);
  const changedBody = (await changedList.json()) as {
    libraryEntries: Array<{ subjectId: string; personalScore: number | null }>;
  };
  expect(changedBody.libraryEntries.find((entry) => entry.subjectId === subject.id)?.personalScore).toBe(16);

  const likedWrite = await stack.kernel(
    `/v1/subjects/${subject.id}/reaction`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'idempotency-key': key() },
      body: JSON.stringify({ kind: 'like' }),
    },
    'alice',
  );
  expect(likedWrite.status, await likedWrite.clone().text()).toBe(200);
  const collections = await stack.kernel(
    `/v1/collections?curatorAccountId=${encodeURIComponent(alice.accountId)}&limit=100`,
    undefined,
    'alice',
  );
  expect(collections.status, await collections.clone().text()).toBe(200);
  const discovered = (await collections.json()) as {
    collections: Array<{ id: string; builtinKind?: string | null }>;
  };
  const liked = discovered.collections.find((collection) => collection.builtinKind === 'liked');
  expect(liked, 'Liked builtin is present for the signed-in voter').toBeDefined();
  await page.goto(`${stack.web}/en/collections/${liked!.id}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: label }).waitFor({ state: 'visible' });
  const likedScore = page.locator('[data-liked-own-score]');
  await likedScore.waitFor({ state: 'visible' });
  expect(await likedScore.innerText()).toMatch(/\b8\b/);
  await capture(page, 'alice-liked-score');

  await page.goto(pageUrl, { waitUntil: 'domcontentloaded' });
  await rating.locator('[data-slot="personal-rating-trigger"]').click();
  await editor.getByRole('button', { name: 'Clear your rating', exact: true }).click();
  await browserExpect(editor).toBeHidden();
  await browserExpect(rating).toHaveAttribute('aria-busy', 'false');
  const cleared = await vote(stack, subject.id, 'alice');
  expect(cleared.status).toBe(404);

  await openScoreOrder(page, stack);
  await page.getByText(label).waitFor({ state: 'visible' });
  await browserExpect(shelfScore).toHaveCount(0);
  const clearedList = await scorePage(stack, 'alice');
  expect(clearedList.status, await clearedList.clone().text()).toBe(200);
  const clearedBody = (await clearedList.json()) as {
    libraryEntries: Array<{ subjectId: string; personalScore: number | null }>;
  };
  expect(clearedBody.libraryEntries.find((entry) => entry.subjectId === subject.id)?.personalScore ?? null).toBeNull();

  await seedVote(stack, subject.id, 'alice', 0);
  await seedVote(stack, subject.id, 'bob', 15);
  const bobOwn = await vote(stack, subject.id, 'bob');
  expect(await bobOwn.json()).toMatchObject({ units: 15 });
  const aliceOwn = await vote(stack, subject.id, 'alice');
  expect(await aliceOwn.json()).toMatchObject({ units: 0 });

  const bobAuth = await auth.signIn('bob', { returnTo: new URL(pageUrl).pathname });
  const bobPage = bobAuth.context.pages().at(-1)!;
  await bobPage.goto(pageUrl, { waitUntil: 'domcontentloaded' });
  const bobRating = bobPage.locator('[data-slot="subject-primary-actions"] [data-slot="rating-control-reserved"]');
  await browserExpect(bobRating).toContainText('Your rating: 7.50 / 10');
  await browserExpect(bobPage.getByText('Your rating: 0.00 / 10', { exact: true })).toHaveCount(0);
  await capture(bobPage, 'bob-subject-own-score');

  const anonymous = await stack.request(pageUrl);
  expect(anonymous.status).toBe(200);
  const html = await anonymous.text();
  expect(html).not.toContain('Your rating: 0');
  expect(html).not.toContain('data-slot="own-rating"');
  expect(html).toContain('data-slot="rating-summary"');
  const figure = await publicFigure(stack, subject.id);
  expect(figure.status, await figure.clone().text()).toBe(200);
  const figureBody = (await figure.json()) as { figure: { mean: number | null } };
  expect(figureBody.figure.mean).toBeNull();
  await writeFile(
    resolve(evidence, 'readback.json'),
    `${JSON.stringify(
      {
        subjectId: subject.id,
        alice: await (await vote(stack, subject.id, 'alice')).json(),
        bob: await (await vote(stack, subject.id, 'bob')).json(),
        figure: figureBody.figure,
        anonymousOwnRatingPresent: html.includes('data-slot="own-rating"'),
      },
      null,
      2,
    )}\n`,
    { mode: 0o600 },
  );

  for (const [locale, scoreLabel, shot] of [
    ['zh-Hant', '個人評分', 'alice-library-zh-Hant-390'],
    ['ja', '自分の評価', 'alice-library-ja-1440'],
  ] as const) {
    await page.setViewportSize(locale === 'zh-Hant' ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.goto(`${stack.web}/${locale}/library?orderBy=personalScore&direction=desc`, {
      waitUntil: 'domcontentloaded',
    });
    await browserExpect(await shelfOrderButton(page)).toHaveAccessibleName(new RegExp(scoreLabel));
    await capture(page, shot);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto(`${stack.web}/en/library?orderBy=personalScore&direction=desc`, { waitUntil: 'domcontentloaded' });
  await page.getByText(label).waitFor({ state: 'visible' });
  expect(await page.locator('[data-library-own-score]').innerText()).toMatch(/\b0\b/);
  await capture(page, 'alice-library-reopen');
}, 600_000);
