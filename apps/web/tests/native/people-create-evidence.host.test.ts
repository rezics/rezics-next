import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { Locator, Page } from 'playwright';
import { expect as playExpect } from 'playwright/test';
import { chooseBrowserSelect } from '../support/browser-select.ts';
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

async function addPart(group: Locator, label: string, value: string) {
  await chooseBrowserSelect(group.getByRole('combobox', { name: 'Add citation part', exact: true }), label);
  await group.getByRole('button', { name: 'Add', exact: true }).click();
  const part = group.locator('div[data-statement-addition]').filter({ hasText: label });
  await part.getByRole('textbox').fill(value);
}

async function confirmCreate(page: Page) {
  const submit = page.getByRole('button', { name: 'Create subject', exact: true });
  await submit.click();
  await page.locator('[data-people-create-review]').waitFor({ state: 'visible' });
  await submit.click();
}

function posts(label: string) {
  return stack.kernelRequests().filter((request) => {
    if (request.method !== 'POST' || request.url !== '/v1/subjects' || !request.body) return false;
    return (JSON.parse(request.body) as { labels?: { en?: string } }).labels?.en === label;
  });
}

test('Person creation reviews grouped evidence, copies a reference, and retries unknown delivery with the same key', async () => {
  const { m } = await import('../../src/paraglide/messages.js');
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/people' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/people`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Type', exact: true }), 'person');
  const token = crypto.randomUUID().slice(0, 8);
  const label = `Native evidenced person ${token}`;
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(label);
  await page.getByRole('button', { name: 'Add URL', exact: true }).click();
  await page.getByRole('button', { name: 'Add exact match', exact: true }).click();
  const urlRow = page.getByRole('group', { name: 'URL', exact: true });
  const sameRow = page.getByRole('group', { name: 'exact match', exact: true });
  const source = `https://example.org/person-source/${token}`;
  await urlRow.locator('[id$="-fact"]').getByRole('textbox', { name: 'URL' }).fill(`https://example.org/person/${token}`);
  const urlRefs = urlRow.getByRole('group', { name: 'Citations 1', exact: true });
  await urlRefs.getByRole('textbox', { name: 'URL' }).fill(source);
  await addPart(urlRefs, 'language', 'en');
  await sameRow.locator('[id$="-fact"]').getByRole('textbox', { name: 'URL' }).fill(`https://example.org/also/${token}`);
  await sameRow
    .getByRole('group', { name: 'Citations 1', exact: true })
    .getByRole('textbox', { name: 'URL' })
    .fill(`https://example.org/also-source/${token}`);
  await urlRefs.getByRole('button', { name: /Reuse this reference/ }).click();
  const panel = page.locator('[data-fact-reuse]');
  await panel.getByRole('checkbox', { name: /^exact match\b/ }).click();
  await panel.getByRole('button', { name: 'Copy onto selected drafts', exact: true }).click();
  const copy = sameRow.getByRole('group', { name: 'Citations 2', exact: true });
  await playExpect(copy.getByRole('textbox', { name: 'URL' })).toHaveValue(source);

  let droppedResponse: { status: number; body: string } | undefined;
  const dropFirstCreateResponse = async (route: import('playwright').Route) => {
    if (!droppedResponse && route.request().method() === 'POST') {
      const response = await route.fetch();
      droppedResponse = { status: response.status(), body: await response.text() };
      await route.abort('failed');
      return;
    }
    await route.continue();
  };
  await page.route('**/_serverFn/**', dropFirstCreateResponse);
  await confirmCreate(page);
  await page.getByRole('alert').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));
  await page.unroute('**/_serverFn/**', dropFirstCreateResponse);

  expect(droppedResponse?.status).toBe(200);
  await stack.syncKernelRequests();
  const created = posts(label);
  expect(created).toHaveLength(2);
  expect(created[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
  expect(created[1]?.idempotencyKey).toBe(created[0]?.idempotencyKey);
  expect(created[1]?.body).toBe(created[0]?.body);
  const body = JSON.parse(created[0]!.body!) as {
    type: string;
    statements: Record<string, { rank?: string; references: { parts: { property: { id: string } }[] }[] }[]>;
  };
  expect(body.type).toBe('schema:Person');
  expect(body.statements['schema:url']?.[0]?.rank ?? 'normal').toBe('normal');
  const reference = body.statements['schema:url']?.[0]?.references[0];
  expect(reference?.parts).toEqual([
    { property: { id: 'schema:url' }, value: { type: 'value', content: source } },
    { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } },
  ]);
  const references = body.statements['schema:sameAs']?.[0]?.references;
  expect(references).toHaveLength(2);
  expect(references?.[1]).toEqual(reference);
});
