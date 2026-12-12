import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { m } from '../../src/paraglide/messages.js';
import type { Page } from 'playwright';
import { expect as playExpect } from 'playwright/test';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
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

async function confirmCreate(page: Page) {
  const submit = page.getByRole('button', { name: 'Create subject', exact: true });
  await submit.click();
  await page.locator('[data-addon-create-review]').waitFor({ state: 'visible' });
  await playExpect(page.getByText(m.addon_create_review_base_omitted(), { exact: true })).toBeVisible();
  await submit.click();
}

test('Add-on creation reviews evidenced facts, copies a reference, and retries unknown delivery with the same key', async () => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/addon' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/addon`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('form').waitFor({ state: 'visible' });
  await page.getByText(/you can create a new catalogue identity/i).waitFor({ state: 'visible' });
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

async function json<T>(response: Response, action: string): Promise<T> {
  const text = await response.text();
  if (!response.ok) throw new Error(`${action} returned ${response.status}: ${text}`);
  return (text ? JSON.parse(text) : {}) as T;
}

test('guest, unavailable observation, and revoked grant keep add-on descriptors readable without creating', async () => {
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
  await stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/viewerActions',
    status: 503,
    body: '{"title":"Temporarily unavailable","status":503,"code":"dependency_unavailable"}',
  });
  await page.goto(`${stack.web}/en/catalogue/addon`, { waitUntil: 'domcontentloaded' });
  await page.getByText(m.identity_intake_authority_unknown()).waitFor({ state: 'visible' });
  expect(await page.locator('#create-label-0').count()).toBeGreaterThan(0);
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  await page.getByRole('button', { name: m.identity_intake_authority_retry() }).click();
  await page.getByText(/you can create a new catalogue identity/i).waitFor({ state: 'visible' });

  const alice = await stack.authPersona('alice');
  const revoked = await stack.kernel(
    '/v1/grants:revoke',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        resource: { route: 0, id: GLOBAL_CONTEXT },
        subject: { kind: 'account', id: alice.accountId },
        actions: ['subject:create'],
        valid: '(,)',
      }),
    },
    'governor',
  );
  expect([200, 201, 204, 409]).toContain(revoked.status);
  await page.goto(`${stack.web}/en/catalogue/addon`, { waitUntil: 'domcontentloaded' });
  await page.getByText(m.identity_intake_authority_refused_permission()).waitFor({ state: 'visible' });
  const refusedLabel = `Refused add-on ${crypto.randomUUID().slice(0, 8)}`;
  await page.locator('#create-label-0').fill(refusedLabel);
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  expect(await creationPosts(stack, refusedLabel)).toHaveLength(0);

  await json(
    await stack.kernel(
      '/v1/grants',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({
          resource: { route: 0, id: GLOBAL_CONTEXT },
          subject: { kind: 'account', id: alice.accountId },
          actions: ['subject:create'],
          valid: '(,)',
        }),
      },
      'governor',
    ),
    'restore subject:create',
  );
});
