import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { Page } from 'playwright';
import { expect as playExpect } from 'playwright/test';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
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

async function nameRecord(page: Page, type: string, label: string) {
  await chooseBrowserSelect(page.getByLabel(m.catalogue_create_type(), { exact: true }), type);
  await page.locator('#create-language-0').fill('en');
  await page.locator('#create-label-0').fill(label);
}

async function confirmCreate(page: Page, grain: string) {
  const submit = page.getByRole('button', { name: 'Create subject', exact: true });
  await submit.click();
  await playExpect(page.locator('[data-catalogue-file-create-review]').getByText(grain)).toBeVisible();
  await submit.click();
}

function posts(label: string) {
  return stack.kernelRequests().filter((request) => {
    if (request.method !== 'POST' || request.url !== '/v1/subjects' || !request.body) return false;
    return (JSON.parse(request.body) as { labels?: { en?: string } }).labels?.en === label;
  });
}

test('File creation reviews grouped evidence, copies a reference, and retries unknown delivery with the same key', async () => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/file' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/file`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('#create-type').waitFor({ state: 'visible' });
  await page.getByText(m.identity_intake_authority_allowed()).waitFor({ state: 'visible' });
  const token = crypto.randomUUID().slice(0, 8);
  const label = `Native evidenced catalogue file ${token}`;
  await nameRecord(page, 'media object', label);
  const addFact = page.getByLabel(m.catalogue_file_create_add_fact(), { exact: true });
  const add = page.getByRole('button', { name: m.correction_add(), exact: true, disabled: false });
  const rows = page.locator('[data-slot="catalogue-file-initial-fact"]');
  const url = `https://example.org/file/${token}`;
  const citation = `https://example.org/file-source/${token}`;
  const checksum = 'abc123def456';
  await chooseBrowserSelect(addFact, 'exact match');
  await add.click();
  const match = rows.filter({ has: page.getByRole('heading', { name: 'exact match', exact: true }) });
  await match.locator('section[id$="-fact"]').getByRole('textbox').fill(url);
  const refs = match.getByRole('group', { name: 'Citations 1', exact: true });
  await refs.getByRole('textbox').fill(citation);
  await chooseBrowserSelect(refs.getByLabel(m.correction_add_part()), 'language');
  await refs.getByRole('button', { name: m.correction_add(), exact: true }).click();
  await refs.getByRole('textbox', { name: m.correction_value(), exact: true }).fill('en');

  await chooseBrowserSelect(addFact, 'checksum');
  await add.click();
  const hash = rows.filter({ has: page.getByRole('heading', { name: 'checksum', exact: true }) });
  await playExpect(hash.getByText(m.catalogue_file_hash_statement())).toBeVisible();
  await hash.locator('section[id$="-fact"]').getByRole('textbox').fill(checksum);
  await refs.getByRole('button', { name: /Reuse this reference/ }).click();
  const panel = page.locator('[data-fact-reuse]');
  await panel.getByRole('checkbox', { name: /checksum/ }).click();
  await panel.getByRole('button', { name: m.facts_reuse_apply(), exact: true }).click();
  await playExpect(panel.getByText(m.facts_reuse_applied({ count: 1 }))).toBeVisible();

  let droppedStatus: number | undefined;
  const dropFirstCreateResponse = async (route: import('playwright').Route) => {
    if (!droppedStatus && route.request().method() === 'POST' && route.request().postData()?.includes(token)) {
      const response = await route.fetch();
      droppedStatus = response.status();
      await route.abort('failed');
      return;
    }
    await route.continue();
  };
  await page.route('**/_serverFn/**', dropFirstCreateResponse);
  await confirmCreate(page, m.catalogue_file_create_file_grain());
  await page.getByRole('alert').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/') && url.pathname.endsWith('/file'));
  await page.unroute('**/_serverFn/**', dropFirstCreateResponse);

  expect(droppedStatus).toBe(200);
  await stack.syncKernelRequests();
  const created = posts(label);
  expect(created).toHaveLength(2);
  expect(created[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
  expect(created[1]?.idempotencyKey).toBe(created[0]?.idempotencyKey);
  expect(created[1]?.body).toBe(created[0]?.body);
  const body = JSON.parse(created[0]!.body!);
  expect(body.type).toBe('schema:MediaObject');
  const references = [
    {
      parts: [
        { property: { id: 'schema:url' }, value: { type: 'value', content: citation } },
        { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } },
      ],
    },
  ];
  for (const [property, content] of [['schema:sameAs', url], ['wdt:P4092', checksum]] as const) {
    expect(body.statements[property]).toHaveLength(1);
    expect(body.statements[property][0]).toMatchObject({ rank: 'normal', value: { type: 'value', content } });
    expect(body.statements[property][0].references).toEqual(references);
  }
  const createdId = new URL(page.url()).pathname.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  expect(createdId).toBeTruthy();
  const native = await json<{ subject: { id: string; type: string } }>(
    await stack.kernel(`/v1/subjects/${createdId}`),
    'read created File',
  );
  expect(native.subject.id).toBe(createdId);
  expect(native.subject.type).toBe(body.type);
});

async function json<T>(response: Response, action: string): Promise<T> {
  const text = await response.text();
  if (!response.ok) throw new Error(`${action} returned ${response.status}: ${text}`);
  return (text ? JSON.parse(text) : {}) as T;
}

test('FileGroup creation reviews the group grain and is independently readable', async () => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/file' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('#create-type').waitFor({ state: 'visible' });
  await page.getByText(m.identity_intake_authority_allowed()).waitFor({ state: 'visible' });
  const token = crypto.randomUUID().slice(0, 8);
  const label = `Native catalogue release group ${token}`;
  await nameRecord(page, 'release group', label);
  await confirmCreate(page, m.catalogue_file_create_group_grain());
  await page.waitForURL((url) => url.pathname.includes('/subjects/') && url.pathname.endsWith('/file'));
  const createdId = new URL(page.url()).pathname.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  expect(createdId).toBeTruthy();
  await stack.syncKernelRequests();
  const created = posts(label);
  expect(created).toHaveLength(1);
  expect(JSON.parse(created[0]!.body!).type).toBe('rezics:ReleaseGroup');
  const native = await json<{ subject: { id: string; type: string } }>(
    await stack.kernel(`/v1/subjects/${createdId}`),
    'read created FileGroup',
  );
  expect(native.subject.id).toBe(createdId);
  expect(native.subject.type).toBe('rezics:ReleaseGroup');
});

test('guest, unavailable observation, revoked grant, and a stale sealed command stay distinct', async () => {
  const guest = await (await auth.context('anonymous')).newPage();
  guest.setDefaultTimeout(30_000);
  await guest.goto(`${stack.web}/en/catalogue/file`, { waitUntil: 'domcontentloaded' });
  await guest.getByText(m.identity_intake_authority_guest()).waitFor({ state: 'visible' });
  expect(await guest.getByLabel('Type', { exact: true }).count()).toBeGreaterThan(0);
  expect(await guest.locator('#create-subject-submit').isDisabled()).toBe(true);
  await guest.close();

  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/file' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/viewerActions',
    status: 503,
    body: '{"title":"Temporarily unavailable","status":503,"code":"dependency_unavailable"}',
  });
  await page.goto(`${stack.web}/en/catalogue/file`, { waitUntil: 'domcontentloaded' });
  await page.getByText(m.identity_intake_authority_dependency()).waitFor({ state: 'visible' });
  expect(await page.getByLabel('Type', { exact: true }).count()).toBeGreaterThan(0);
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  await page.getByRole('button', { name: m.identity_intake_authority_retry() }).click();
  await page.getByText(m.identity_intake_authority_allowed()).waitFor({ state: 'visible' });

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
  await page.goto(`${stack.web}/en/catalogue/file`, { waitUntil: 'domcontentloaded' });
  await page.getByText(m.identity_intake_authority_refused_permission()).waitFor({ state: 'visible' });
  const refusedLabel = `Refused catalogue file ${crypto.randomUUID().slice(0, 8)}`;
  await nameRecord(page, 'media object', refusedLabel);
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  expect(posts(refusedLabel)).toHaveLength(0);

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

  await page.goto(`${stack.web}/en/catalogue/file`, { waitUntil: 'domcontentloaded' });
  await page.getByText(m.identity_intake_authority_allowed()).waitFor({ state: 'visible' });
  const staleLabel = `Stale catalogue file ${crypto.randomUUID().slice(0, 8)}`;
  await nameRecord(page, 'media object', staleLabel);
  await page.getByRole('button', { name: 'Create subject', exact: true }).click();
  await page.locator('[data-catalogue-file-create-review]').waitFor({ state: 'visible' });
  await stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/subjects',
    status: 503,
    body: JSON.stringify({ title: 'Overloaded', status: 503, code: 'overloaded', effect_status: 'not_applied' }),
  });
  await page.getByRole('button', { name: 'Create subject', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: m.catalogue_create_uncertain() }).waitFor();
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
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: m.catalogue_create_denied() }).waitFor();
  await stack.syncKernelRequests();
  const stale = posts(staleLabel);
  expect(stale).toHaveLength(2);
  expect(stale[0]!.failure?.status).toBe(503);
  expect(stale[1]!.responseStatus).toBe(403);
  expect(stale[0]!.idempotencyKey).toBeTruthy();
  expect(stale[1]!.idempotencyKey).toBe(stale[0]!.idempotencyKey);
  expect(stale[1]!.body).toBe(stale[0]!.body);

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
