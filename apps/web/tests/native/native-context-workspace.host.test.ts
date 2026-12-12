import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { expect as ui } from 'playwright/test';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { BrowserContext, Page } from 'playwright';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { startNativeWebStack, type NativeKernelRequest, type NativeWebStack } from './stack.ts';

setDefaultTimeout(600_000);

let stack: NativeWebStack;
let auth: NativeAuthStack;
let alice: BrowserContext;

beforeAll(async () => {
  stack = await startNativeWebStack();
  auth = await startAuthStack(stack);
  const journey = await auth.signIn('alice');
  alice = journey.context;
  if ((await journey.response()).status() !== 200)
    throw new Error('Native Alice must sign in through the served Auth forms');
}, 600_000);

afterAll(async () => {
  try {
    await auth?.stop();
  } finally {
    await stack?.stop();
  }
}, 180_000);

type DirectoryPage = {
  contexts: {
    id: string;
    kind: string;
    labels: Record<string, string>;
    state: string;
    deletedAt: string | null;
    purgeAfter: string | null;
  }[];
  next: string | null;
};

async function kernelJson<T>(
  path: string,
  init: RequestInit = {},
  persona = 'alice',
): Promise<{ status: number; body: T }> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
  if (init.method && init.method !== 'GET' && !headers.has('idempotency-key'))
    headers.set('idempotency-key', JSON.stringify(crypto.randomUUID()));
  const response = await stack.kernel(path, { ...init, headers }, persona);
  const text = await response.text();
  let body: T;
  try {
    body = text ? (JSON.parse(text) as T) : ({} as T);
  } catch {
    throw new Error(`${init.method ?? 'GET'} ${path} returned ${response.status}: ${text}`);
  }
  return { status: response.status, body };
}

async function contextOperations(id: string): Promise<string[]> {
  const result = await kernelJson<{
    resources: { type: string; id: string; viewerActions?: { operations: string[] }[] }[];
  }>('/v1/viewerActions', {
    method: 'POST',
    body: JSON.stringify({ resources: [{ type: 'semantic.context', id }] }),
  });
  expect(result.status).toBe(200);
  return (
    result.body.resources
      .find((resource) => resource.type === 'semantic.context' && resource.id === id)
      ?.viewerActions?.flatMap((entry) => entry.operations) ?? []
  );
}

async function revokeContextOwner(id: string): Promise<void> {
  const aliceIdentity = await stack.authPersona('alice');
  const grants = await kernelJson<{
    grants: {
      kind: string;
      subject: { kind: string; id: string };
      role: string | null;
      valid: string;
    }[];
  }>(`/v1/grants?resourceId=${encodeURIComponent(id)}`);
  expect(grants.status).toBe(200);
  const owner = grants.body.grants.find(
    (grant) =>
      grant.kind === 'role' &&
      grant.subject.kind === 'account' &&
      grant.subject.id === aliceIdentity.accountId &&
      grant.role === 'semantic.context.owner',
  );
  expect(owner).toBeTruthy();
  const revoked = await kernelJson('/v1/roleGrants:revoke', {
    method: 'POST',
    body: JSON.stringify({
      resource: { route: 0, id },
      subject: { kind: 'account', id: aliceIdentity.accountId },
      role: 'semantic.context.owner',
      valid: owner!.valid,
    }),
  });
  expect(revoked.status).toBe(200);
}

async function waitForDirectory(label: string, deleted = false): Promise<DirectoryPage['contexts'][number]> {
  const deadline = Date.now() + 60_000;
  let last: unknown;
  while (Date.now() < deadline) {
    const listed = await kernelJson<DirectoryPage>(
      `/v1/contexts?query=${encodeURIComponent(label)}&limit=20&deleted=${deleted}`,
    );
    last = { status: listed.status, body: listed.body };
    const found =
      listed.status === 200
        ? listed.body.contexts.find((entry) => Object.values(entry.labels).includes(label))
        : undefined;
    if (found) return found;
    await Bun.sleep(500);
  }
  throw new Error(`Native directory never listed ${label}: ${JSON.stringify(last)}`);
}

async function visit(path: string): Promise<Page> {
  const page = await alice.newPage();
  page.setDefaultTimeout(30_000);
  const response = await page.goto(new URL(path, stack.web).href, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  expect(response?.status()).toBe(200);
  return page;
}

async function waitForBff(page: Page): Promise<void> {
  await page
    .locator('[aria-busy="true"]')
    .waitFor({ state: 'detached' })
    .catch(() => {});
  await stack.refreshKernelRequests();
}

function bffRequests(since: number): NativeKernelRequest[] {
  return stack
    .kernelRequests()
    .slice(since)
    .filter((request) => !request.fixtureRequest);
}

function isServerFn(url: string): boolean {
  const path = new URL(url).pathname;
  return path === '/_serverFn' || path.startsWith('/_serverFn/');
}

test('signed-in Alice discovers a named Context, creates one, then deletes and restores through the workspace BFF', async () => {
  const discovered = `Native directory ${crypto.randomUUID()}`;
  const created = await kernelJson<{ context: { id: string; kind: string } }>('/v1/contexts', {
    method: 'POST',
    body: JSON.stringify({ labels: { en: discovered } }),
  });
  expect(created.status).toBe(201);
  expect(created.body.context.kind).toBe('community');
  const discoveredId = created.body.context.id;
  await waitForDirectory(discovered);

  const directoryStart = stack.kernelRequests().length;
  const directory = await visit(`/en/my/contexts?query=${encodeURIComponent(discovered)}`);
  await ui(directory.getByRole('heading', { name: 'Editorial Contexts' })).toBeVisible();
  await ui(directory.getByRole('link', { name: discovered })).toBeVisible();
  await waitForBff(directory);
  const directoryReads = bffRequests(directoryStart).filter(
    (request) => request.method === 'GET' && new URL(request.url, stack.kernelOrigin).pathname === '/v1/contexts',
  );
  expect(directoryReads.length).toBeGreaterThan(0);
  const listed = new URL(directoryReads[0]!.url, stack.kernelOrigin).searchParams;
  expect(listed.get('limit')).toBe('20');
  expect(listed.get('query')).toBe(discovered);
  expect(listed.get('deleted')).not.toBe('true');

  await directory.getByRole('searchbox', { name: 'Search Contexts' }).fill('no-such-native-context');
  await directory.getByRole('button', { name: 'Search' }).click();
  await directory.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  await ui(directory.getByText('No matching Contexts')).toBeVisible();

  await directory.getByRole('link', { name: 'Create a Context' }).click();
  await directory.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  await chooseBrowserSelect(directory.getByRole('combobox', { name: m.ctxw_language() }), 'Japanese');
  const createdLabel = `読者の編集 ${crypto.randomUUID().slice(0, 8)}`;
  await directory.getByLabel('Context name').fill(createdLabel);
  const createStart = stack.kernelRequests().length;
  const createBff = directory.waitForResponse(
    (response) => response.request().method() === 'POST' && isServerFn(response.url()),
  );
  await directory.getByRole('button', { name: 'Create a Context' }).click();
  expect((await createBff).status()).toBe(200);
  await ui(directory.getByText(m.ctxw_confirmed())).toBeVisible();
  await waitForBff(directory);
  const createWrites = bffRequests(createStart).filter(
    (request) => request.method === 'POST' && new URL(request.url, stack.kernelOrigin).pathname === '/v1/contexts',
  );
  expect(createWrites).toHaveLength(1);
  expect(JSON.parse(createWrites[0]!.body!).labels).toEqual({ ja: createdLabel });
  const open = directory.getByRole('link', { name: 'Open Context' });
  await ui(open).toBeVisible();
  const workspaceHref = await open.getAttribute('href');
  expect(workspaceHref).toMatch(/\/en\/my\/contexts\/[0-9a-f-]{36}$/i);
  const createdId = workspaceHref!.split('/').at(-1)!;
  expect(await contextOperations(createdId)).toContain('context.delete');

  await open.click();
  await directory.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  await ui(directory.getByRole('heading', { name: createdLabel })).toBeVisible();
  await ui(directory.getByText('Community Context')).toBeVisible();
  await ui(directory.getByRole('button', { name: 'Delete Context' })).toBeEnabled();

  const deleteStart = stack.kernelRequests().length;
  await directory.getByRole('button', { name: 'Delete Context' }).click();
  const deleteBff = directory.waitForResponse(
    (response) => response.request().method() === 'POST' && isServerFn(response.url()),
  );
  await directory.getByRole('alertdialog').getByRole('button', { name: 'Delete Context' }).click();
  expect((await deleteBff).status()).toBe(200);
  await ui(directory.getByText(m.ctxw_confirmed())).toBeVisible();
  await ui(directory.getByText('This deleted Context is unavailable as an editorial source')).toBeVisible();
  await ui(directory.getByText(m.ctxw_purge_after())).toBeVisible();
  await ui(directory.getByRole('button', { name: 'Restore Context' })).toBeEnabled();
  await waitForBff(directory);
  const deletedWrites = bffRequests(deleteStart).filter(
    (request) =>
      request.method === 'DELETE' && new URL(request.url, stack.kernelOrigin).pathname === `/v1/contexts/${createdId}`,
  );
  expect(deletedWrites).toHaveLength(1);
  const rereads = bffRequests(deleteStart).filter((request) => {
    const url = new URL(request.url, stack.kernelOrigin);
    return (
      request.method === 'GET' &&
      (url.pathname === `/v1/contexts/${createdId}` || url.pathname === `/v1/contexts/${createdId}/lifecycle`)
    );
  });
  expect(rereads.some((request) => new URL(request.url, stack.kernelOrigin).pathname.endsWith('/lifecycle'))).toBe(
    true,
  );

  const deletedEntry = await waitForDirectory(createdLabel, true);
  expect(deletedEntry.state).toBe('deleted');
  expect(deletedEntry.purgeAfter).toBeTruthy();
  expect(await contextOperations(createdId)).toContain('context.restore');
  expect(await contextOperations(createdId)).not.toContain('context.delete');
  const deletedPage = await visit(`/en/my/contexts?query=${encodeURIComponent(createdLabel)}&deleted=true`);
  await ui(deletedPage.getByRole('link', { name: createdLabel })).toBeVisible();
  await deletedPage.close();
  const activePage = await visit(`/en/my/contexts?query=${encodeURIComponent(createdLabel)}`);
  await ui(activePage.getByText('No matching Contexts')).toBeVisible();
  await activePage.close();

  await stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/viewerActions',
    status: 503,
    body: JSON.stringify({
      type: 'https://rezics.com/problems/overloaded',
      title: 'Overloaded',
      status: 503,
      code: 'overloaded',
      request_id: crypto.randomUUID(),
      retryable: true,
      effect_status: 'not_applicable',
    }),
  });
  await directory.getByRole('button', { name: 'Read current state' }).click();
  await ui(directory.getByText(m.ctxw_actions_unavailable())).toBeVisible();
  await ui(directory.getByRole('button', { name: 'Restore Context' })).toBeDisabled();
  await directory.getByRole('button', { name: 'Read current state' }).click();
  await ui(directory.getByRole('button', { name: 'Restore Context' })).toBeEnabled();

  const restoreStart = stack.kernelRequests().length;
  const restoreBff = directory.waitForResponse(
    (response) => response.request().method() === 'POST' && isServerFn(response.url()),
  );
  await directory.getByRole('button', { name: 'Restore Context' }).click();
  await directory.getByRole('alertdialog').getByRole('button', { name: 'Restore Context' }).click();
  expect((await restoreBff).status()).toBe(200);
  await ui(directory.getByRole('button', { name: 'Delete Context' })).toBeEnabled();
  await waitForBff(directory);
  expect(
    bffRequests(restoreStart).some(
      (request) =>
        request.method === 'POST' &&
        new URL(request.url, stack.kernelOrigin).pathname === `/v1/contexts/${createdId}:restore`,
    ),
  ).toBe(true);
  expect(await contextOperations(createdId)).toContain('context.delete');

  const global = await visit(`/en/my/contexts/${PAGE_GLOBAL_CONTEXT}`);
  await ui(global.getByText('Global is shared editorial authority')).toBeVisible();
  await ui(global.getByRole('button', { name: 'Delete Context' })).toHaveCount(0);
  await ui(global.getByRole('button', { name: 'Restore Context' })).toHaveCount(0);
  await global.close();

  await stack.injectKernelFailureOnce({
    method: 'GET',
    path: `/v1/contexts/${createdId}`,
    status: 503,
    body: JSON.stringify({
      type: 'https://rezics.com/problems/overloaded',
      title: 'Overloaded',
      status: 503,
      code: 'overloaded',
      request_id: crypto.randomUUID(),
      retryable: true,
      effect_status: 'not_applicable',
    }),
  });
  await directory.getByRole('button', { name: 'Delete Context' }).click();
  const failedReadBff = directory.waitForResponse(
    (response) => response.request().method() === 'POST' && isServerFn(response.url()),
  );
  await directory.getByRole('alertdialog').getByRole('button', { name: 'Delete Context' }).click();
  expect((await failedReadBff).status()).toBe(200);
  await ui(directory.getByText(m.ctxw_confirmed())).toBeVisible();
  await ui(directory.getByRole('status').filter({ hasText: m.ctxw_confirmed() })).toContainText(m.ctxw_unavailable());

  const discoveredPage = await visit(`/en/my/contexts/${discoveredId}`);
  await ui(discoveredPage.getByRole('heading', { name: discovered })).toBeVisible();
  await discoveredPage.close();

  const revokedDelete = await kernelJson<{ context: { id: string } }>('/v1/contexts', {
    method: 'POST',
    body: JSON.stringify({ labels: { en: `Revoked delete ${crypto.randomUUID()}` } }),
  });
  const revokedDeletePage = await visit(`/en/my/contexts/${revokedDelete.body.context.id}`);
  await ui(revokedDeletePage.getByRole('button', { name: 'Delete Context' })).toBeEnabled();
  await revokeContextOwner(revokedDelete.body.context.id);
  expect(await contextOperations(revokedDelete.body.context.id)).not.toContain('context.delete');
  await revokedDeletePage.getByRole('button', { name: 'Delete Context' }).click();
  await revokedDeletePage.getByRole('alertdialog').getByRole('button', { name: 'Delete Context' }).click();
  await ui(revokedDeletePage.getByText(m.ctxw_denied())).toBeVisible();
  await revokedDeletePage.close();

  const revokedRestore = await kernelJson<{ context: { id: string; labels: Record<string, string> } }>('/v1/contexts', {
    method: 'POST',
    body: JSON.stringify({ labels: { en: `Revoked restore ${crypto.randomUUID()}` } }),
  });
  const revokedRestorePage = await visit(`/en/my/contexts/${revokedRestore.body.context.id}`);
  await ui(revokedRestorePage.getByRole('button', { name: 'Delete Context' })).toBeEnabled();
  await revokedRestorePage.getByRole('button', { name: 'Delete Context' }).click();
  await revokedRestorePage.getByRole('alertdialog').getByRole('button', { name: 'Delete Context' }).click();
  await ui(revokedRestorePage.getByRole('button', { name: 'Restore Context' })).toBeEnabled();
  await revokeContextOwner(revokedRestore.body.context.id);
  expect(await contextOperations(revokedRestore.body.context.id)).not.toContain('context.restore');
  await revokedRestorePage.getByRole('button', { name: 'Restore Context' }).click();
  await revokedRestorePage.getByRole('alertdialog').getByRole('button', { name: 'Restore Context' }).click();
  await ui(revokedRestorePage.getByText(m.ctxw_denied())).toBeVisible();
  await revokedRestorePage.close();
  await directory.close();
});
