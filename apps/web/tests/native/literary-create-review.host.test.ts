import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { m } from '../../src/paraglide/messages.js';
import type { Page } from 'playwright';
import { expect as playExpect } from 'playwright/test';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import {
  addCitationPart,
  creationPosts,
  expectExactCreationRetry,
  loseCreationResponse,
} from './catalogue-command-response.ts';
import { startAuthStack } from './auth-stack.ts';
import { startNativeWebStack } from './stack.ts';

setDefaultTimeout(900_000);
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

async function addFact(page: Page, label: string) {
  const facts = page.getByRole('group', { name: 'Bibliography and stated quantities' });
  await chooseBrowserSelect(facts.getByRole('combobox', { name: 'Property', exact: true }), label);
  await facts.getByRole('button', { name: 'Add', exact: true, disabled: false }).click();
}

async function confirmCreate(page: Page) {
  const submit = page.getByRole('button', { name: 'Create subject', exact: true });
  await submit.click();
  await page.locator('[data-literary-create-review]').waitFor({ state: 'visible' });
  await submit.click();
}

test('Literary creation reviews grouped evidence, copies a reference, and retries unknown delivery with the same key', async () => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/literary' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/literary`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('form').waitFor({ state: 'visible' });
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Type', exact: true }), 'book');
  const token = crypto.randomUUID().slice(0, 8);
  const source = `https://example.org/book-source/${token}`;
  const label = `Native evidenced book ${token}`;
  await page.locator('#create-label-0').fill(label);
  await addFact(page, 'URL');
  await addFact(page, 'language');
  const urlRow = page.getByRole('region', { name: 'URL', exact: true });
  const languageRow = page.getByRole('region', { name: 'language', exact: true });
  await urlRow.getByLabel('URL', { exact: true }).first().fill(`https://example.org/book/${token}`);
  const urlRefs = urlRow.getByRole('group', { name: /Citations 1/ });
  await urlRefs.getByLabel('URL', { exact: true }).fill(source);
  await addCitationPart(urlRefs, 'language', 'en');
  await languageRow.getByRole('textbox', { name: 'Value', exact: true }).fill('ja');
  await languageRow
    .getByRole('group', { name: 'Citations 1', exact: true })
    .getByRole('textbox', { name: 'URL' })
    .fill(`https://example.org/language-source/${token}`);
  await urlRefs.getByRole('button', { name: /Reuse this reference/ }).click();
  const panel = page.locator('[data-fact-reuse]');
  await panel.waitFor({ state: 'visible' });
  await panel.getByRole('checkbox', { name: /language/ }).check();
  await panel.getByRole('button', { name: 'Copy onto selected drafts', exact: true }).click();
  const copy = languageRow.getByRole('group', { name: 'Citations 2', exact: true });
  await playExpect(copy.getByRole('textbox', { name: 'URL' })).toHaveValue(source);

  await loseCreationResponse(page, label, () => confirmCreate(page));
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));

  const created = await creationPosts(stack, label);
  expectExactCreationRetry(created);
  const body = JSON.parse(created[0]!.body!) as {
    type: string;
    statements: Record<string, { rank?: string; references: { parts: { property: { id: string } }[] }[] }[]>;
  };
  expect(body.type).toBe('schema:Book');
  expect(body.statements['schema:url']?.[0]?.rank ?? 'normal').toBe('normal');
  expect(body.statements['schema:url']?.[0]?.references[0]?.parts.map((part) => part.property.id)).toEqual([
    'schema:url',
    'schema:inLanguage',
  ]);
  const references = body.statements['schema:inLanguage']?.[0]?.references;
  expect(references).toHaveLength(2);
  expect(references?.[1]).toEqual(body.statements['schema:url']?.[0]?.references[0]);
});
