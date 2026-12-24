import { expect } from 'bun:test';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startAuthStack } from './auth-stack.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('native Subject rating');
let stack: Awaited<ReturnType<typeof startNativeWebStack>>;
let auth: Awaited<ReturnType<typeof startAuthStack>>;
const standardQuestion = '00000000-0000-7000-8000-000000000001';
const globalPopulation = '00000000-0000-8000-8000-000000000000';

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack();
  auth = await startAuthStack(stack);
  const openedLibrary = await stack.kernel(
    '/v1/platform/exposure/personal_library:open',
    { method: 'POST', headers: { 'idempotency-key': idempotencyKey() } },
    'governor',
  );
  expect(openedLibrary.status).toBe(200);
});

nativeAfterAll(lifecycle, 180_000);

type Figure = {
  questionId: string;
  populationId: string;
  count: number;
  state: string;
  mean: number | null;
};

async function readFigure(stack: Awaited<ReturnType<typeof startNativeWebStack>>, subjectId: string) {
  const response = await stack.kernel(`/v1/subjects/${subjectId}/figure`);
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { figure: Figure }).figure;
}

async function waitForFigure(
  stack: Awaited<ReturnType<typeof startNativeWebStack>>,
  subjectId: string,
  expected: (figure: Figure) => boolean,
) {
  const deadline = Date.now() + 60_000;
  let figure = await readFigure(stack, subjectId);
  while (!expected(figure) && Date.now() < deadline) {
    await Bun.sleep(1000);
    figure = await readFigure(stack, subjectId);
  }
  if (!expected(figure))
    throw new Error(`Timed out waiting for public figure; last state=${figure.state}, count=${figure.count}`);
  return figure;
}

function idempotencyKey() {
  return `"${crypto.randomUUID()}"`;
}

nativeTest(
  'the script-free Work form saves the signed-in reader’s exact rating',
  300_000,
  rateSubjectWithoutScript,
  lifecycle,
);

nativeTest('W30 saves, reloads and clears the signed-in reader’s Work rating', 300_000, rateSubject, lifecycle);

nativeTest(
  'the anonymous Work page shows the Global figure at five votes and hides the mean below threshold',
  300_000,
  publishPublicFigure,
  lifecycle,
);

async function createWork(label: string) {
  const created = await stack.kernel(
    '/v1/subjects',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey() },
      body: JSON.stringify({ type: 'schema:Book', labels: { en: label } }),
    },
    'editor',
  );
  expect(created.status, await created.clone().text()).toBe(201);
  const { subject } = (await created.json()) as { subject: { id: string } };
  const { subjectHref } = await import('../../src/subject/subject-href.ts');
  return {
    subjectId: subject.id,
    pageUrl: `${stack.web}${subjectHref({ id: subject.id, label }, 'en').href}`,
    votePath: `/v1/subjects/${subject.id}/ratings/${standardQuestion}/vote`,
  };
}

function bookRating(page: Page) {
  return page.locator('#book-ratings-and-reviews [data-slot="rating-control-reserved"]');
}

async function expectBrowserRatingCommand(
  path: string,
  method: 'PUT' | 'DELETE',
  offset: number,
  rating: ReturnType<typeof bookRating>,
) {
  const submitted = (await stack.sampleKernelRequests())
    .slice(offset)
    .filter((request) => !request.fixtureRequest && request.method === method && request.url === path)
    .map(({ authorization, responseStatus }) => ({ authenticated: Boolean(authorization), status: responseStatus }));
  expect(submitted, (await rating.innerText()).slice(0, 500)).toEqual([
    { authenticated: true, status: method === 'PUT' ? 200 : 204 },
  ]);
}

async function rateSubjectWithoutScript() {
  const label = 'Native script-free rating journey Work';
  const { subjectId, pageUrl, votePath } = await createWork(label);
  const browserReader = await auth.signIn('alice', { context: await auth.newContext('alice') });
  const noScriptBrowser = browserReader.context.browser()!;
  const noScriptContext = await noScriptBrowser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    javaScriptEnabled: false,
  });
  try {
    await noScriptContext.addCookies(await browserReader.context.cookies(pageUrl));
    const noScriptPage = await noScriptContext.newPage();
    const requestOffset = (await stack.sampleKernelRequests()).length;
    const noScriptResponse = await noScriptPage.goto(pageUrl, { waitUntil: 'domcontentloaded' });
    expect(noScriptResponse?.status()).toBe(200);
    expect(noScriptPage.url()).toBe(pageUrl);
    await noScriptPage.getByRole('heading', { name: label, exact: true }).waitFor({ state: 'visible' });
    const documentRequests = (await stack.sampleKernelRequests())
      .slice(requestOffset)
      .filter(({ fixtureRequest, method }) => !fixtureRequest && method === 'GET');
    expect(documentRequests.some(({ url }) => url === `/v1/subjects/${subjectId}`)).toBe(true);
    const publicQuestionReads = documentRequests.filter(
      ({ url }) => url === `/v1/rating-questions/${standardQuestion}`,
    );
    expect(
      publicQuestionReads.map(({ authorization, responseStatus }) => [Boolean(authorization), responseStatus]),
    ).toEqual([[false, 200]]);
    expect(documentRequests.some(({ url }) => url === votePath)).toBe(false);
    await noScriptPage.locator('#book-ratings-and-reviews summary').first().click();
    const rating = bookRating(noScriptPage);
    const noScriptForm = rating.locator('noscript form');
    expect(await noScriptForm.count(), (await rating.innerText()).slice(0, 300)).toBe(1);
    const noScriptSlider = noScriptForm.getByRole('slider');
    await noScriptSlider.waitFor({ state: 'visible' });
    await noScriptSlider.focus();
    await noScriptSlider.press('ArrowRight');
    await noScriptSlider.press('ArrowRight');
    const noScriptReturn = noScriptPage.waitForNavigation({ waitUntil: 'domcontentloaded' });
    await noScriptForm.getByRole('button', { name: 'Save rating', exact: true }).click();
    expect((await noScriptReturn)?.status()).toBe(200);
    expect(new URL(noScriptPage.url()).searchParams.get('ratingResult')).toBe('successful');
    await expectBrowserRatingCommand(votePath, 'PUT', requestOffset, rating);
  } finally {
    await noScriptContext.close();
    await browserReader.context.close();
  }
  const noScriptVote = await stack.kernel(votePath, undefined, 'alice');
  expect(noScriptVote.status, await noScriptVote.clone().text()).toBe(200);
  expect(await noScriptVote.json()).toMatchObject({ units: 12 });
}

async function rateSubject() {
  const label = 'Native personal rating journey Work';
  const { pageUrl, votePath } = await createWork(label);
  const browserReader = await auth.signIn('alice');
  const page = browserReader.context.pages().at(-1)!;
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  await page.getByRole('heading', { name: label, exact: true }).waitFor({ state: 'visible' });
  const disclosure = page.locator('#book-ratings-and-reviews summary').first();
  await disclosure.press('Enter');
  const rating = bookRating(page);
  const star = rating.getByRole('button', { name: 'Rate 4 out of 5 stars', exact: true });
  const cover = page.locator('[data-slot="book-cover-rail"] [data-slot="rating-control-reserved"]');
  const coverStar = cover.getByRole('button', { name: 'Rate 4 out of 5 stars', exact: true });
  const score = 'Your rating: 4.00';
  await browserExpect(star).toHaveAttribute('aria-pressed', 'false');
  const saveOffset = (await stack.sampleKernelRequests()).length;
  await coverStar.press('Enter');
  await browserExpect(star).toHaveAttribute('aria-pressed', 'true');
  await browserExpect(rating).toHaveAttribute('aria-busy', 'false');
  await browserExpect(rating).toContainText(score);
  await expectBrowserRatingCommand(votePath, 'PUT', saveOffset, rating);

  const ownVote = await stack.kernel(votePath, undefined, 'alice');
  expect(ownVote.status, await ownVote.clone().text()).toBe(200);
  expect(await ownVote.json()).toMatchObject({ units: 16 });
  expect((await stack.kernel(votePath, undefined, 'bob')).status).toBe(404);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  await disclosure.press('Enter');
  await browserExpect(star).toHaveAttribute('aria-pressed', 'true');
  await browserExpect(cover).toContainText(score);
  await browserExpect(coverStar).toHaveAttribute('aria-pressed', 'true');

  const clearOffset = (await stack.sampleKernelRequests()).length;
  await rating.getByRole('button', { name: 'Clear your rating', exact: true }).click();
  await browserExpect(star).toHaveAttribute('aria-pressed', 'false');
  await browserExpect(rating).toHaveAttribute('aria-busy', 'false');
  await browserExpect(rating).not.toContainText(score);
  await browserExpect(cover).toContainText('Rate this book');
  await browserExpect(coverStar).toHaveAttribute('aria-pressed', 'false');
  await expectBrowserRatingCommand(votePath, 'DELETE', clearOffset, rating);
  const cleared = await stack.kernel(votePath, undefined, 'alice');
  expect(cleared.status).toBe(404);

  await stack.syncKernelRequests();
  const pageVotes = stack.kernelRequests().filter(({ fixtureRequest, url }) => !fixtureRequest && url === votePath);
  expect(pageVotes.some(({ method, authorization }) => method === 'GET' && authorization !== null)).toBe(true);
  const voteWrites = pageVotes.filter(({ method }) => method === 'PUT' || method === 'DELETE');
  expect(voteWrites.some(({ method }) => method === 'PUT')).toBe(true);
  expect(voteWrites.some(({ method }) => method === 'DELETE')).toBe(true);
  expect(voteWrites.every(({ idempotencyKey }) => idempotencyKey !== null && idempotencyKey.length > 0)).toBe(true);
  expect(new Set(voteWrites.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(voteWrites.length);
}

async function publishPublicFigure() {
  const { subjectId, pageUrl, votePath } = await createWork('Native Global rating figure Work');
  for (const voter of ['alice', 'rating-voter-1', 'rating-voter-2', 'rating-voter-3', 'rating-voter-4']) {
    const response = await stack.kernel(
      votePath,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey() },
        body: JSON.stringify({ units: 15 }),
      },
      voter,
    );
    expect(response.status, await response.clone().text()).toBe(200);
  }

  const published = await waitForFigure(stack, subjectId, (figure) => figure.state === 'ready' && figure.count === 5);
  expect(published).toMatchObject({
    questionId: standardQuestion,
    populationId: globalPopulation,
    count: 5,
    state: 'ready',
    mean: 7.5,
  });
  const anonymousPage = await stack.request(pageUrl);
  expect(anonymousPage.status).toBe(200);
  const publishedHtml = await anonymousPage.text();
  const publishedRatings = publishedHtml.match(/<section[^>]*data-slot="rating-summary"[\s\S]*?<\/section>/)?.[0];
  expect(publishedRatings).toBeDefined();
  expect(publishedRatings).toContain('7.5');
  expect(publishedRatings).toContain('5');
  expect(publishedRatings).toContain('REZICS');

  const cleared = await stack.kernel(
    votePath,
    { method: 'DELETE', headers: { 'idempotency-key': idempotencyKey() } },
    'alice',
  );
  expect(cleared.status).toBe(204);

  const insufficient = await waitForFigure(
    stack,
    subjectId,
    (figure) => figure.state === 'insufficient_data' && figure.count === 4,
  );
  expect(insufficient).toMatchObject({ count: 4, state: 'insufficient_data', mean: null });
  const anonymousAfterClear = await stack.request(pageUrl);
  expect(anonymousAfterClear.status).toBe(200);
  const clearedHtml = await anonymousAfterClear.text();
  const clearedRatings = clearedHtml.match(/<section[^>]*data-slot="rating-summary"[\s\S]*?<\/section>/)?.[0];
  expect(clearedRatings).toBeDefined();
  expect(clearedRatings).toContain('4');
  expect(clearedRatings).toContain('1 more');
  expect(clearedRatings).not.toContain('7.5');
}
