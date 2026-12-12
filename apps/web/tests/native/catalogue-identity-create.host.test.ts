import { afterAll, beforeAll, expect, test } from 'bun:test';
import { m } from '../../src/paraglide/messages.js';
import type { Page } from 'playwright';
import {
  chooseFood,
  creationPosts,
  failNextCreationCheck,
  failNextIdentitySearch,
  withCreationRevoked,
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

async function confirmIdentity(page: Page, label: string) {
  await page.locator('#create-language-0').fill('en');
  await page.locator('#create-label-0').fill(label);
  await page.getByRole('button', { name: m.identity_intake_search(), exact: true }).click();
  await page.getByRole('button', { name: m.identity_intake_continue(), exact: true }).click();
}

test('guest eligibility stays searchable and does not create', async () => {
  const page = await (await auth.context('anonymous')).newPage();
  page.setDefaultTimeout(30_000);
  await page.goto(`${stack.web}/en/catalogue/new`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_guest() }).waitFor();
  await chooseFood(page);
  const label = `Guest searchable ${crypto.randomUUID()}`;
  await confirmIdentity(page, label);
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  expect(await creationPosts(stack, label)).toHaveLength(0);
  await page.close();
}, 300_000);

test('identity search remains usable across revocation and restores the confirmed draft after a grant', async () => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/new' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(30_000);
  await page.locator('#create-type-query').waitFor({ state: 'visible' });
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  await chooseFood(page);
  const label = `Native identity ${crypto.randomUUID()}`;
  await confirmIdentity(page, label);
  const submit = page.locator('#create-subject-submit');
  await submit.click();
  await page.getByRole('region', { name: m.catalogue_create_review_title(), exact: true }).waitFor({ state: 'visible' });
  await submit.click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));
  const createdId = new URL(page.url()).pathname.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  expect(createdId).toBeTruthy();
  expect(await creationPosts(stack, label)).toHaveLength(1);

  const alice = await stack.authPersona('alice');
  const refusedLabel = `Refused identity ${crypto.randomUUID()}`;
  await withCreationRevoked(stack, alice.accountId, async () => {
    await page.goto(`${stack.web}/en/catalogue/new`, { waitUntil: 'domcontentloaded' });
    await page.locator('#create-type-query').waitFor({ state: 'visible' });
    await page.getByRole('alert').filter({ hasText: m.identity_intake_authority_refused_permission() }).waitFor();
    await chooseFood(page);
    await confirmIdentity(page, refusedLabel);
    expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
    expect(await creationPosts(stack, refusedLabel)).toHaveLength(0);
  });

  await page.getByRole('button', { name: m.identity_intake_authority_retry(), exact: true }).click();
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  expect(await page.locator('#create-label-0').inputValue()).toBe(refusedLabel);
  expect(await submit.isEnabled()).toBe(true);
  expect(await creationPosts(stack, refusedLabel)).toHaveLength(0);
}, 900_000);

test('temporarily unknown eligibility and a failed suggestion keep creation separate', async () => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/new' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(30_000);
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  await failNextCreationCheck(stack);
  await page.goto(`${stack.web}/en/catalogue/new`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('alert').filter({ hasText: m.identity_intake_authority_dependency() }).waitFor();
  await page.getByRole('button', { name: m.identity_intake_authority_retry(), exact: true }).click();
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();

  await chooseFood(page);
  await page.locator('#create-language-0').fill('en');
  const label = `Allowed despite search ${crypto.randomUUID()}`;
  await page.locator('#create-label-0').fill(label);
  await failNextIdentitySearch(stack);
  await page.getByRole('button', { name: m.identity_intake_search(), exact: true }).click();
  await page
    .getByRole('alert')
    .filter({ hasText: m.identity_intake_unavailable() })
    .waitFor({ state: 'visible' });
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  expect(await page.getByRole('button', { name: m.identity_intake_unverified(), exact: true }).isEnabled()).toBe(true);
  await page.getByRole('button', { name: m.identity_intake_retry(), exact: true }).click();
  await page.getByRole('button', { name: m.identity_intake_continue(), exact: true }).click();
  expect(await page.locator('#create-label-0').inputValue()).toBe(label);
  expect(await page.locator('#create-subject-submit').isEnabled()).toBe(true);
  expect(await creationPosts(stack, label)).toHaveLength(0);
}, 300_000);
