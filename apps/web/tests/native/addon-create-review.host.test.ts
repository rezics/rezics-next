import { expect } from 'bun:test';
import { m } from '../../src/paraglide/messages.js';
import type { Page } from 'playwright';
import { expect as playExpect } from 'playwright/test';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import {
  addCitationPart,
  creationPosts,
  expectExactCreationRetry,
  failNextCreationCheck,
  loseCreationResponse,
  withCreationRevoked,
} from './catalogue-creation-fixture.ts';
import { catalogueCreationSuite } from './catalogue-creation-suite.ts';

const suite = catalogueCreationSuite('addon-create-review');

async function confirmCreate(page: Page) {
  const submit = page.getByRole('button', { name: m.catalogue_create_submit(), exact: true });
  await page.getByRole('button', { name: m.rw_catalogue_review(), exact: true }).click();
  const review = page.getByRole('region', { name: m.addon_create_review_title(), exact: true });
  await playExpect(review.getByText(m.addon_create_review_base_omitted(), { exact: true })).toBeVisible();
  await submit.click();
}

suite.test('Add-on creation reviews evidenced facts, copies a reference, and retries unknown delivery with the same key', async ({ stack, auth }) => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/addon' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/addon`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('form').waitFor({ state: 'visible' });
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  const token = crypto.randomUUID().slice(0, 8);
  const source = `https://example.org/addon-source/${token}`;
  const label = `Native evidenced add-on ${token}`;
  await page.locator('#create-label-0').fill(label);
  const facts = page.locator('[data-slot="addon-initial-facts"]');
  for (const name of ['URL', 'exact match']) {
    await chooseBrowserSelect(facts.getByRole('combobox', { name: m.character_add_fact(), exact: true }), name);
    await facts.getByRole('button', { name: m.correction_add(), exact: true, disabled: false }).click();
  }
  const fact = (name: string) =>
    facts.locator('[data-slot="game-initial-fact"]').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const urlRow = fact('URL');
  const sameRow = fact('exact match');
  await urlRow.getByLabel('URL', { exact: true }).fill(`https://example.org/addon/${token}`);
  await urlRow.getByRole('button', { name: 'Add citation', exact: true }).click();
  const urlRefs = urlRow.getByRole('group', { name: /Citations 1/ });
  await addCitationPart(urlRefs, 'URL', source);
  await sameRow.getByLabel('URL', { exact: true }).fill(`https://example.org/also/${token}`);
  await sameRow.getByRole('button', { name: 'Add citation', exact: true }).click();
  await addCitationPart(
    sameRow.getByRole('group', { name: /Citations 1/ }),
    'URL',
    `https://example.org/also-source/${token}`,
  );
  await urlRefs.getByRole('button', { name: /Reuse this reference/ }).click();
  const panel = page.locator('[data-fact-reuse]');
  await panel.waitFor({ state: 'visible' });
  await playExpect(panel.getByRole('checkbox')).toHaveCount(1);
  await panel.getByRole('checkbox', { name: /exact match/ }).click();
  await panel.getByRole('button', { name: 'Copy onto selected drafts', exact: true }).click();
  const copy = sameRow.getByRole('group', { name: 'Citations 2', exact: true });
  await playExpect(copy.getByRole('textbox', { name: 'URL' })).toHaveValue(source);

  await loseCreationResponse(page, label, () => confirmCreate(page));
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));

  const created = await creationPosts(stack, label);
  expectExactCreationRetry(created);
  const body = JSON.parse(created[0]!.body!) as {
    type: string;
    statements: Record<string, { rank?: string; references: { parts: unknown[] }[] }[]>;
  };
  expect(body.type).toBe('wd:Q209163');
  expect(body.statements['schema:url']?.[0]?.rank ?? 'normal').toBe('normal');
  const references = body.statements['schema:sameAs']?.[0]?.references;
  expect(references).toHaveLength(2);
  expect(references?.[1]).toEqual(body.statements['schema:url']?.[0]?.references[0]);
});

suite.test('guest, unavailable observation, and revoked grant keep add-on descriptors readable without creating', async ({ stack, auth }) => {
  const guest = await (await auth.context('anonymous')).newPage();
  guest.setDefaultTimeout(30_000);
  await guest.goto(`${stack.web}/en/catalogue/addon`, { waitUntil: 'domcontentloaded' });
  await guest.getByText(m.identity_intake_authority_guest()).waitFor({ state: 'visible' });
  expect(await guest.locator('#create-label-0').count()).toBeGreaterThan(0);
  expect(await guest.locator('#create-subject-submit').isDisabled()).toBe(true);
  await guest.close();

  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/addon' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  await failNextCreationCheck(stack);
  await page.goto(`${stack.web}/en/catalogue/addon`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('alert').filter({ hasText: m.identity_intake_authority_dependency() }).waitFor();
  expect(await page.locator('#create-label-0').count()).toBeGreaterThan(0);
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  await page.getByRole('button', { name: m.identity_intake_authority_retry() }).click();
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();

  const alice = await stack.authPersona('alice');
  await withCreationRevoked(stack, alice.accountId, async () => {
    await page.goto(`${stack.web}/en/catalogue/addon`, { waitUntil: 'domcontentloaded' });
    await page.getByText(m.identity_intake_authority_refused_permission()).waitFor({ state: 'visible' });
    const refusedLabel = `Refused add-on ${crypto.randomUUID().slice(0, 8)}`;
    await page.locator('#create-label-0').fill(refusedLabel);
    expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
    expect(await creationPosts(stack, refusedLabel)).toHaveLength(0);
  });
});
