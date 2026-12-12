import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { Page } from 'playwright';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import {
  creationPosts,
  expectExactCreationRetry,
  failNextCreationCheck,
  loseCreationResponse,
  withCommandRoute,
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

async function json<T>(response: Response, action: string): Promise<T> {
  const text = await response.text();
  if (!response.ok) throw new Error(`${action} returned ${response.status}: ${text}`);
  return (text ? JSON.parse(text) : {}) as T;
}

async function choosePlace(page: Page) {
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Type', exact: true }), 'place');
}

async function confirmCreate(page: Page) {
  const submit = page.getByRole('button', { name: 'Create subject', exact: true });
  await submit.click();
  await page.locator('[data-music-context-create-review]').waitFor({ state: 'visible' });
  await submit.click();
}

test('a place is created once and independently readable with its initial URL', async () => {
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
  await confirmCreate(page);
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
  const native = await json<{
    subject: { id: string; type: string; statements?: Record<string, { value?: { content?: unknown } }[]> };
  }>(await stack.kernel(`/v1/subjects/${createdId}`), 'read created music context');
  expect(native.subject.id).toBe(createdId);
  expect(native.subject.type).toBe('schema:Place');
  expect(native.subject.statements?.['schema:url']?.[0]?.value?.content).toBe(
    `https://example.org/place/${token}`,
  );
});

test('guest, unavailable observation, revoked grant, and a stale sealed command stay distinct', async () => {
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

  await page.goto(`${stack.web}/en/catalogue/music-context`, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });
  await choosePlace(page);
  const staleLabel = `Stale music context ${crypto.randomUUID().slice(0, 8)}`;
  await page.locator('#create-language-0').fill('en');
  await page.locator('#create-label-0').fill(staleLabel);
  await page.getByRole('button', { name: 'Create subject', exact: true }).click();
  await page.locator('[data-music-context-create-review]').waitFor({ state: 'visible' });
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
  const sealed = await stack.kernel(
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
  expect([200, 201, 204, 409]).toContain(sealed.status);
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await page.getByRole('alert').filter({ hasText: m.catalogue_create_denied() }).waitFor();
  const stale = await creationPosts(stack, staleLabel);
  expect(stale.map((request) => request.responseStatus)).toEqual([403]);
  expect(stale[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
  expect(blockedCommand).toContain(stale[0]!.idempotencyKey!);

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
    'restore subject:create after stale command',
  );
});

test('unknown delivery retries the same bytes and key; a known acknowledgment retries only the reader', async () => {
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
  await loseCreationResponse(page, uncertainLabel, () => confirmCreate(page));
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
  await confirmCreate(page);
  const outcome = page.getByRole('status').filter({ hasText: m.catalogue_create_created() });
  await outcome.getByText(m.catalogue_create_reader_unavailable()).waitFor();
  const recoveredId = (await outcome.locator('code').innerText()).trim();
  expect(recoveredId).toMatch(/^[0-9a-f-]{36}$/i);
  expect(await creationPosts(stack, recoveredLabel)).toHaveLength(1);
  await outcome.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes(`/subjects/${recoveredId}`));
  expect(await creationPosts(stack, recoveredLabel)).toHaveLength(1);
});
