import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { m } from '../../src/paraglide/messages.js';
import type { Page } from 'playwright';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
import { creationPosts, expectExactCreationRetry, loseCreationResponse } from './catalogue-command-response.ts';
import { startAuthStack } from './auth-stack.ts';
import { createSubject, hydrate } from './catalogue-relations-fixture.ts';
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

async function characterForm(page: Page) {
  await hydrate(page);
  const form = page.getByRole('form', { name: m.character_create_correction_form() });
  await form.waitFor({ state: 'visible' });
  return form;
}

test('guest, missing grant, unavailable observation, and missing work stay distinct', async () => {
  const guest = await (await auth.context('anonymous')).newPage();
  guest.setDefaultTimeout(30_000);
  await guest.goto(`${stack.web}/en/catalogue/character`, { waitUntil: 'domcontentloaded' });
  const guestForm = await characterForm(guest);
  await guest.getByRole('status').filter({ hasText: m.identity_intake_authority_guest() }).waitFor();
  expect(await guestForm.getByRole('textbox', { name: 'Name', exact: true }).count()).toBeGreaterThan(0);
  expect(await guestForm.getByRole('button', { name: m.character_create_review(), exact: true }).isDisabled()).toBe(
    true,
  );
  await guest.close();

  const bob = await auth.signIn('bob', { returnTo: '/en/catalogue/character' });
  const bobPage = bob.context.pages().at(-1)!;
  bobPage.setDefaultTimeout(30_000);
  const bobForm = await characterForm(bobPage);
  await bobPage.getByRole('alert').filter({ hasText: m.identity_intake_authority_refused_permission() }).waitFor();
  const bobLabel = `Unsigned character ${crypto.randomUUID()}`;
  await bobForm.getByRole('textbox', { name: 'Name', exact: true }).fill(bobLabel);
  expect(await bobForm.getByRole('button', { name: m.character_create_review(), exact: true }).isDisabled()).toBe(
    true,
  );
  expect(await creationPosts(stack, bobLabel)).toHaveLength(0);
  await bobPage.close();

  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/character' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/viewerActions',
    status: 503,
    body: '{"title":"Temporarily unavailable","status":503,"code":"dependency_unavailable"}',
  });
  await page.goto(`${stack.web}/en/catalogue/character`, { waitUntil: 'domcontentloaded' });
  const unavailableForm = await characterForm(page);
  await page.getByRole('alert').filter({ hasText: m.identity_intake_authority_dependency() }).waitFor();
  expect(await unavailableForm.getByRole('textbox', { name: 'Name', exact: true }).count()).toBeGreaterThan(0);
  expect(
    await unavailableForm.getByRole('button', { name: m.character_create_review(), exact: true }).isDisabled(),
  ).toBe(true);
  await page.getByRole('button', { name: m.identity_intake_authority_retry(), exact: true }).click();
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();

  await stack.syncKernelRequests();
  const start = stack.kernelRequests().length;
  const missing = crypto.randomUUID();
  await page.goto(`${stack.web}/en/catalogue/character?work=${missing}`, { waitUntil: 'domcontentloaded' });
  await hydrate(page);
  await page.getByRole('alert').filter({ hasText: m.correction_denied() }).waitFor();
  expect(await page.getByRole('form', { name: m.character_create_correction_form() }).count()).toBe(0);
  await stack.syncKernelRequests();
  const requests = stack.kernelRequests().slice(start).filter((request) => !request.fixtureRequest);
  expect(requests.some((request) => request.method === 'GET' && request.url === `/v1/subjects/${missing}`)).toBe(true);
  expect(requests.some((request) => request.method === 'POST' && request.url === '/v1/subjects')).toBe(false);
}, 300_000);

test('eligible Character create from a work context retries unknown delivery and failed readback', async () => {
  const work = await createSubject(stack, 'schema:Movie', `Character work ${crypto.randomUUID().slice(0, 8)}`);
  const journey = await auth.signIn('alice', { returnTo: `/en/catalogue/character?work=${work.id}` });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  const form = await characterForm(page);
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  expect(await page.getByText(work.label).count()).toBeGreaterThan(0);
  const label = `Native character ${crypto.randomUUID()}`;
  await form.getByRole('textbox', { name: 'Name', exact: true }).fill(label);
  await form.getByRole('button', { name: m.character_create_review(), exact: true }).click();
  await page.getByRole('region', { name: m.character_create_review_title() }).waitFor({ state: 'visible' });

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
  const create = form.getByRole('button', { name: m.character_create(), exact: true });
  await create.click();
  await page.getByRole('alert').filter({ hasText: m.identity_intake_authority_refused_permission() }).waitFor();
  expect(await creationPosts(stack, label)).toHaveLength(0);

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
  await page.getByRole('button', { name: m.identity_intake_authority_retry(), exact: true }).click();
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();

  await loseCreationResponse(page, label, () => create.click());
  await stack.injectCreatedSubjectReadFailureOnce({ status: 503, body: '{"title":"Reader temporarily unavailable"}' });
  await form.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  const outcome = page.locator('[data-slot="character-created"]');
  await outcome.getByText(m.catalogue_create_reader_unavailable()).waitFor();
  await outcome.locator('summary').click();
  const createdId = (await outcome.locator('code').innerText()).trim();
  expect(createdId).toMatch(/^[0-9a-f-]{36}$/i);
  expectExactCreationRetry(await creationPosts(stack, label));
  await outcome.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true }).click();
  const open = outcome.getByRole('link', { name: m.candidate_view_public(), exact: true });
  await open.waitFor();
  expect(await open.getAttribute('href')).toContain(`/subjects/${createdId}/`);
  expect(await creationPosts(stack, label)).toHaveLength(2);
  const reads = stack.kernelRequests().filter(
    (request) => !request.fixtureRequest && request.method === 'GET' && request.url === `/v1/subjects/${createdId}`,
  );
  expect(reads.map((request) => request.responseStatus)).toEqual([200, 503, 200]);
  const native = await json<{ subject: { id: string; type: string } }>(
    await stack.kernel(`/v1/subjects/${createdId}`),
    'read created Character',
  );
  expect(native.subject.id).toBe(createdId);
  expect(native.subject.type).toBe('wd:Q95074');
}, 900_000);
