import { expect } from 'bun:test';
import type { Page } from 'playwright';
import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import {
  creationJson,
  creationPosts,
  creationReadStatuses,
  inspectCreatedSubjectId,
  expectExactCreationRetry,
  failNextCreationCheck,
  loseCreationResponse,
  reviewAndCreate,
  withCommandRoute,
  withCreationRevoked,
} from './catalogue-creation-fixture.ts';
import { catalogueCreationSuite } from './catalogue-creation-suite.ts';

const suite = catalogueCreationSuite('catalogue-music-context-create');

async function choosePlace(page: Page) {
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Type', exact: true }), 'place');
}

suite.test('a place is created once and independently readable with its initial URL', async ({ stack, auth }) => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/music-context' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/music-context`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('form').waitFor({ state: 'visible' });
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });
  await choosePlace(page);
  const token = crypto.randomUUID().slice(0, 8);
  const label = `Native music context ${token}`;
  await page.locator('#create-language-0').fill('en');
  await page.locator('#create-label-0').fill(label);
  const addFact = page.getByRole('combobox', { name: 'Add an initial fact', exact: true });
  await chooseBrowserSelect(addFact, 'URL');
  await page.getByRole('button', { name: 'Add', exact: true, disabled: false }).click();
  const row = page.locator('[data-slot="music-context-initial-fact"]');
  await row.getByRole('textbox', { name: 'URL', exact: true }).first().fill(`https://example.org/place/${token}`);
  await reviewAndCreate(page, m.music_context_create_review_title());
  await page.waitForURL((url) => url.pathname.includes('/subjects/') && !url.pathname.endsWith('/music-context'));
  const createdId = new URL(page.url()).pathname.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  expect(createdId).toBeTruthy();
  const created = await creationPosts(stack, label);
  expect(created).toHaveLength(1);
  const body = JSON.parse(created[0]!.body!) as {
    type: string;
    statements?: Record<string, { rank?: string; value?: { content?: unknown } }[]>;
  };
  expect(body.type).toBe('schema:Place');
  expect(body.statements?.['schema:url']?.[0]?.rank).toBe('normal');
  const native = await creationJson<{
    subject: { id: string; type: string; statements?: Record<string, { value?: { content?: unknown } }[]> };
  }>(await stack.kernel(`/v1/subjects/${createdId}`), 'read created music context');
  expect(native.subject.id).toBe(createdId);
  expect(native.subject.type).toBe('schema:Place');
  expect(native.subject.statements?.['schema:url']?.[0]?.value?.content).toBe(
    `https://example.org/place/${token}`,
  );
});

suite.test('guest, unavailable observation, revoked grant, and a stale sealed command stay distinct', async ({ stack, auth }) => {
  const guest = await (await auth.context('anonymous')).newPage();
  guest.setDefaultTimeout(30_000);
  await guest.goto(`${stack.web}/en/catalogue/music-context`, { waitUntil: 'domcontentloaded' });
  await guest
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_guest() })
    .waitFor({ state: 'visible' });
  expect(await guest.getByLabel('Type', { exact: true }).count()).toBeGreaterThan(0);
  expect(await guest.locator('#create-subject-submit').isDisabled()).toBe(true);
  await guest.close();

  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/music-context' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  await failNextCreationCheck(stack);
  await page.goto(`${stack.web}/en/catalogue/music-context`, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('alert')
    .filter({ hasText: m.identity_intake_authority_dependency() })
    .waitFor({ state: 'visible' });
  expect(await page.getByLabel('Type', { exact: true }).count()).toBeGreaterThan(0);
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  await page.getByRole('button', { name: m.identity_intake_authority_retry(), exact: true }).click();
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });

  const alice = await stack.authPersona('alice');
  await withCreationRevoked(stack, alice.accountId, async () => {
    await page.goto(`${stack.web}/en/catalogue/music-context`, { waitUntil: 'domcontentloaded' });
    await page
      .getByRole('alert')
      .filter({ hasText: m.identity_intake_authority_refused_permission() })
      .waitFor({ state: 'visible' });
    await choosePlace(page);
    const refusedLabel = `Refused music context ${crypto.randomUUID().slice(0, 8)}`;
    await page.locator('#create-language-0').fill('en');
    await page.locator('#create-label-0').fill(refusedLabel);
    expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
    expect(await creationPosts(stack, refusedLabel)).toHaveLength(0);
  });

  await page.goto(`${stack.web}/en/catalogue/music-context`, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });
  await choosePlace(page);
  const staleLabel = `Stale music context ${crypto.randomUUID().slice(0, 8)}`;
  await page.locator('#create-language-0').fill('en');
  await page.locator('#create-label-0').fill(staleLabel);
  await page.getByRole('button', { name: m.catalogue_create_submit(), exact: true }).click();
  await page.getByRole('region', { name: m.music_context_create_review_title(), exact: true }).waitFor();
  // Block delivery before the kernel can admit this command. Only its retry will reach the revoked grant.
  let blockedCommand = '';
  await withCommandRoute(
    page,
    staleLabel,
    async (route) => {
      blockedCommand = route.request().postData()!;
      await route.abort('failed');
    },
    async () => {
      await page.getByRole('button', { name: m.catalogue_create_submit(), exact: true }).click();
      await page.getByRole('alert').filter({ hasText: m.catalogue_create_uncertain() }).waitFor();
    },
  );
  expect(await creationPosts(stack, staleLabel)).toHaveLength(0);
  await withCreationRevoked(stack, alice.accountId, async () => {
    await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
    await page.getByRole('alert').filter({ hasText: m.catalogue_create_denied() }).waitFor();
    const stale = await creationPosts(stack, staleLabel);
    expect(stale.map((request) => request.responseStatus)).toEqual([403]);
    expect(stale[0]?.idempotencyKey).toMatch(/^"[0-9a-f-]{36}"$/i);
    expect(blockedCommand).toContain(JSON.parse(stale[0]!.idempotencyKey!));
  });
});

suite.test('unknown delivery retries the same bytes and key; a known acknowledgment retries only the reader', async ({ stack, auth }) => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/music-context' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('form').waitFor({ state: 'visible' });
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });
  await choosePlace(page);
  const token = crypto.randomUUID().slice(0, 8);
  const uncertainLabel = `Uncertain music context ${token}`;
  await page.locator('#create-language-0').fill('en');
  await page.locator('#create-label-0').fill(uncertainLabel);
  await loseCreationResponse(page, uncertainLabel, () => reviewAndCreate(page, m.music_context_create_review_title()));
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));
  const uncertain = await creationPosts(stack, uncertainLabel);
  expectExactCreationRetry(uncertain);

  await page.goto(`${stack.web}/en/catalogue/music-context`, { waitUntil: 'domcontentloaded' });
  await choosePlace(page);
  const recoveredLabel = `Recovered music context ${crypto.randomUUID().slice(0, 8)}`;
  await page.locator('#create-language-0').fill('en');
  await page.locator('#create-label-0').fill(recoveredLabel);
  await stack.injectCreatedSubjectReadFailureOnce({
    status: 503,
    body: '{"title":"Reader temporarily unavailable"}',
  });
  await reviewAndCreate(page, m.music_context_create_review_title());
  const outcome = page.getByRole('region', { name: m.catalogue_create_created(), exact: true });
  await outcome.getByText(m.catalogue_create_reader_unavailable()).waitFor();
  const recoveredId = await inspectCreatedSubjectId(outcome);
  expect(recoveredId).toMatch(/^[0-9a-f-]{36}$/i);
  expect(await creationPosts(stack, recoveredLabel)).toHaveLength(1);
  expect(await creationReadStatuses(stack, recoveredId)).toEqual([503]);
  await outcome.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes(`/subjects/${recoveredId}`));
  expect(await creationPosts(stack, recoveredLabel)).toHaveLength(1);
});
