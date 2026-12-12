import { afterAll, beforeAll, expect, test } from 'bun:test';
import { m } from '../../src/paraglide/messages.js';
import type { Page } from 'playwright';
import {
  chooseFood,
  creationPosts,
  expectExactCreationRetry,
  loseCreationResponse,
} from './catalogue-command-response.ts';
import { startAuthStack } from './auth-stack.ts';
import { startNativeWebStack } from './stack.ts';

let stack: Awaited<ReturnType<typeof startNativeWebStack>>;
let auth: Awaited<ReturnType<typeof startAuthStack>>;

beforeAll(async () => {
  stack = await startNativeWebStack();
  auth = await startAuthStack(stack);
}, 300_000);

afterAll(async () => {
  await auth?.stop();
  await stack?.stop();
}, 180_000);

async function fillTerms(page: Page, token: string) {
  const en = {
    label: `Native catalogue food ${token}`,
    description: `English description ${token}`,
    alias: `English alias ${token}`,
  };
  const zh = {
    label: `原生目录条目 ${token}`,
    description: `中文说明 ${token}`,
    alias: `中文别名 ${token}`,
  };
  await page.locator('#create-language-0').fill('en');
  await page.locator('#create-label-0').fill(en.label);
  await page.locator('#create-description-0').fill(en.description);
  await page.locator('#create-aliases-0').fill(en.alias);
  await page.getByRole('button', { name: m.catalogue_create_add_language(), exact: true }).click();
  await page.locator('#create-language-1').fill('zh-Hans');
  await page.locator('#create-label-1').fill(zh.label);
  await page.locator('#create-description-1').fill(zh.description);
  await page.locator('#create-aliases-1').fill(zh.alias);
  await page.getByRole('button', { name: m.identity_intake_search(), exact: true }).click();
  await page.getByRole('button', { name: m.identity_intake_continue(), exact: true }).click();
  await page.getByRole('button', { name: m.rw_catalogue_review(), exact: true }).click();
  await page.getByRole('region', { name: m.catalogue_create_review_title(), exact: true }).waitFor();
  return { en, zh };
}

async function publicSubjectIds(label: string) {
  const response = await stack.kernel('/v1/subject-pages?limit=1000');
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    subjectPages: { id: string; labels: { language: string; value: string }[] }[];
  };
  return body.subjectPages
    .filter((subject) => subject.labels.some((term) => term.value === label))
    .map((subject) => subject.id);
}

test('signed-in generic creation uses the native subject POST, exact uncertain retry, and retained-ID read retry', async () => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/new' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/new`);
  expect((await journey.response()).status()).toBe(200);
  expect((await journey.requestHeaders()).every((headers) => !headers.has('authorization'))).toBe(true);

  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(30_000);
  const browserHeaders: Promise<Headers>[] = [];
  const browserFunctionBodies: string[] = [];
  const browserFunctionResponses: Promise<string>[] = [];
  page.on('request', (request) => {
    browserHeaders.push(request.allHeaders().then((headers) => new Headers(headers)));
    if (new URL(request.url()).pathname.startsWith('/_serverFn/')) browserFunctionBodies.push(request.postData() ?? '');
  });
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.startsWith('/_serverFn/'))
      browserFunctionResponses.push(response.text().catch(() => ''));
  });

  await page.locator('#create-type-query').waitFor({ state: 'visible' });
  expect(await page.locator('html').getAttribute('lang')).toBe('en');
  await chooseFood(page);
  const first = await fillTerms(page, crypto.randomUUID());

  const submit = page.locator('#create-subject-submit');
  const lostBody = await loseCreationResponse(page, first.en.label, () => submit.click());
  expect(lostBody).not.toContain('Bearer ');
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));

  const firstPosts = await creationPosts(stack, first.en.label);
  expectExactCreationRetry(firstPosts);
  expect(firstPosts[0]?.authorization?.startsWith('Bearer ')).toBe(true);
  expect(JSON.parse(firstPosts[0]!.body!)).toEqual({
    type: 'wd:Q2095',
    labels: { en: first.en.label, 'zh-Hans': first.zh.label },
    descriptions: { en: first.en.description, 'zh-Hans': first.zh.description },
    aliases: { en: [first.en.alias], 'zh-Hans': [first.zh.alias] },
  });
  const firstPath = new URL(page.url()).pathname;
  const firstId = firstPath.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  expect(firstId).toBeTruthy();
  expect(await publicSubjectIds(first.en.label)).toEqual([firstId]);

  await page.goto(`${stack.web}/en/catalogue/new`, { waitUntil: 'domcontentloaded' });
  await page.locator('#create-type-query').waitFor({ state: 'visible' });
  await chooseFood(page);
  const second = await fillTerms(page, crypto.randomUUID());
  await stack.injectCreatedSubjectReadFailureOnce({
    status: 503,
    body: '{"title":"Reader temporarily unavailable","status":503}',
  });
  await submit.click();

  const outcome = page.getByRole('status').filter({ hasText: m.catalogue_create_created() });
  await outcome.getByText(m.catalogue_create_reader_unavailable()).waitFor();
  const secondId = (await outcome.locator('code').innerText()).trim();
  expect(secondId).toMatch(/^[0-9a-f-]{36}$/i);
  const secondPosts = await creationPosts(stack, second.en.label);
  expect(secondPosts.map((request) => request.responseStatus)).toEqual([201]);
  const reads = stack.kernelRequests().filter(
    (request) => !request.fixtureRequest && request.method === 'GET' && request.url === `/v1/subjects/${secondId}`,
  );
  expect(reads.map((request) => request.failure?.status)).toEqual([503]);

  await outcome.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes(`/subjects/${secondId}`));
  expect(await creationPosts(stack, second.en.label)).toHaveLength(1);
  expect(await publicSubjectIds(second.en.label)).toEqual([secondId]);

  const allBrowserHeaders = await Promise.all(browserHeaders);
  const allFunctionResponses = await Promise.all(browserFunctionResponses);
  expect(allBrowserHeaders.every((headers) => !headers.has('authorization'))).toBe(true);
  expect(browserFunctionBodies.every((body) => !body.includes('Bearer '))).toBe(true);
  expect(allFunctionResponses.every((body) => !body.includes('Bearer '))).toBe(true);
}, 900_000);
