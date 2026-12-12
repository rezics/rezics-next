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
  const part = group.locator('div[data-statement-addition]').filter({
    has: group.page().getByText(label, { exact: true }),
  });
  await part.getByRole('textbox').fill(value);
}

async function confirmCreate(page: Page) {
  const submit = page.getByRole('button', { name: 'Create subject', exact: true });
  await submit.click();
  await page.locator('[data-game-create-review]').waitFor({ state: 'visible' });
  await submit.click();
}

function posts(label: string) {
  return stack.kernelRequests().filter((request) => {
    if (request.method !== 'POST' || request.url !== '/v1/subjects' || !request.body) return false;
    return (JSON.parse(request.body) as { labels?: { en?: string } }).labels?.en === label;
  });
}

test('Game creation reviews grouped evidence, copies a reference, and retries unknown delivery with the same key', async () => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/game' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/game`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('form').waitFor({ state: 'visible' });
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Type', exact: true }), 'video game');
  const token = crypto.randomUUID().slice(0, 8);
  const label = `Native evidenced game ${token}`;
  await page.locator('#create-label-0').fill(label);
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Add fact', exact: true }), 'URL');
  await page.getByRole('button', { name: 'Add', exact: true, disabled: false }).click();
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Add fact', exact: true }), 'language');
  await page.getByRole('button', { name: 'Add', exact: true, disabled: false }).click();
  const fact = (name: string) =>
    page.locator('[data-slot="game-initial-fact"]').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const urlRow = fact('URL');
  const languageRow = fact('language');
  await urlRow.getByRole('textbox', { name: 'URL', exact: true }).fill(`https://example.org/game/${token}`);
  await languageRow.getByLabel('Value', { exact: true }).fill('ja');
  await urlRow.getByRole('button', { name: 'Add citation', exact: true }).click();
  const urlRefs = urlRow.getByRole('group', { name: /Citations 1/ });
  await addPart(urlRefs, 'URL', `https://example.org/game-source/${token}`);
  await addPart(urlRefs, 'language', 'en');
  await urlRefs.getByRole('button', { name: /Reuse this reference/ }).click();
  const panel = page.locator('[data-fact-reuse]');
  await panel.waitFor({ state: 'visible' });
  await panel.getByRole('checkbox', { name: /language/ }).check();
  await panel.getByRole('button', { name: 'Copy onto selected drafts', exact: true }).click();
  await playExpect(panel.getByText('Copied onto 1 drafts.')).toBeVisible();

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
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));
  await page.unroute('**/_serverFn/**', dropFirstCreateResponse);

  expect(droppedResponse?.status).toBe(200);
  await stack.syncKernelRequests();
  const created = posts(label);
  expect(created.length).toBeGreaterThanOrEqual(2);
  expect(created[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
  expect(created[1]?.idempotencyKey).toBe(created[0]?.idempotencyKey);
  expect(created[1]?.body).toBe(created[0]?.body);
  const body = JSON.parse(created[0]!.body!) as {
    type: string;
    statements: Record<string, { rank?: string; references: { parts: { property: { id: string } }[] }[] }[]>;
  };
  expect(body.type).toBe('schema:VideoGame');
  expect(body.statements['schema:url']?.[0]?.rank ?? 'normal').toBe('normal');
  expect(body.statements['schema:url']?.[0]?.references[0]?.parts.map((part) => part.property.id)).toEqual([
    'schema:url',
    'schema:inLanguage',
  ]);
  expect(body.statements['schema:inLanguage']?.[0]?.references.length).toBeGreaterThanOrEqual(2);
});
