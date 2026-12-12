import { afterAll, beforeAll, expect, test } from 'bun:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { AUTH_PAGE_OPERATION_CLIENT_ID, AUTH_PAGE_OPERATION_SCOPES } from '@rezics/auth-contract';
import en from '../messages/en.json';
import { createFakeAuthState, startFakeAuth, type FakeAuthRequest } from '../scripts/fake-auth';

const app = join(import.meta.dir, '..');
const timeout = 300_000;
const accountId = 'screenshot-account';
const session = 'account-operation-session';
const calls: FakeAuthRequest[] = [];
const state = createFakeAuthState();
const fake = startFakeAuth({ state, onRequest: (request) => calls.push(request) });

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

let child: ChildProcess | undefined;
let started: Promise<string> | undefined;
let browser: Browser | undefined;
let issuerOrigin = '';

function site(): Promise<string> {
  started ??= (async () => {
    const port = await freePort();
    let output = '';
    const keep = (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-8000);
    };
    child = spawn('bun', ['run', 'dev', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
      cwd: app,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        AUTH_ORIGIN: fake.url.origin,
        AUTH_SECURITY_SCOPE_CONFIGURATION: 'native-no-catalogue',
        PRIVACY_CONTACT_URL: 'mailto:privacy@example.test',
      },
    });
    let startError: Error | undefined;
    child.on('error', (error) => (startError = error));
    child.stdout!.on('data', keep);
    child.stderr!.on('data', keep);
    const origin = `http://127.0.0.1:${port}`;
    issuerOrigin = origin;
    const deadline = Date.now() + 150_000;
    for (;;) {
      if (startError) throw startError;
      if (child.exitCode !== null) throw new Error(`dev server exited with ${child.exitCode}:\n${output}`);
      try {
        const response = await fetch(`${origin}/login`, { signal: AbortSignal.timeout(60_000) });
        if (response.status === 200) return origin;
      } catch {}
      if (Date.now() > deadline) throw new Error(`dev server did not serve /login in time:\n${output}`);
      await Bun.sleep(500);
    }
  })();
  return started;
}

async function open(
  path: string,
  options: BrowserContextOptions = {},
  withSessionCookie = true,
): Promise<{ page: Page; origin: string }> {
  const origin = await site();
  browser ??= await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    locale: 'en',
    ...options,
    javaScriptEnabled: true,
  });
  if (withSessionCookie)
    await context.addCookies([
      { name: 'auth_session', value: session, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' },
    ]);
  const page = await context.newPage();
  page.on('pageerror', (error) => console.error('Account-operation page error:', error));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error('Account-operation console:', message.text());
  });
  page.on('requestfailed', (request) =>
    console.error('Account-operation request failed:', request.url(), request.failure()),
  );
  page.setDefaultTimeout(10_000);
  try {
    const response = await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    expect(response?.status(), `the documented dev server serves ${path}`).toBe(200);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    return { page, origin };
  } catch (error) {
    await context.close();
    throw error;
  }
}

function authCalls(path: string): FakeAuthRequest[] {
  return calls.filter((call) => new URL(call.url, fake.url).pathname === path);
}

function postBodies(path: string): Record<string, unknown>[] {
  return authCalls(path).map((call) => {
    expect(call.method).toBe('POST');
    expect(call.headers['content-type']).toMatch(/^application\/json(?:;|$)/);
    expect(call.headers.origin).toBe(issuerOrigin);
    return JSON.parse(call.body) as Record<string, unknown>;
  });
}

function reset(overrides: Partial<typeof state> = {}) {
  calls.length = 0;
  Object.assign(state, {
    signedOut: false,
    sessionFresh: true,
    signInSucceeds: false,
    signInAccountId: accountId,
    sessionAccountId: accountId,
    sessionClientId: 'login',
    sessionScopes: [],
    organizationsOpen: true,
    denyAccountOperation: false,
    dropFirstExecuteResponse: false,
    sessionCount: 4,
    organizationCount: 1,
    ...overrides,
  });
}

async function confirmDelete(page: Page) {
  await page
    .getByRole('textbox', { name: 'Type “delete my account” to confirm.', exact: true })
    .fill('delete my account');
  return page.getByRole('button', { name: 'Delete account', exact: true });
}

beforeAll(async () => {
  await site();
  browser = await chromium.launch();
}, timeout);

afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  if (child?.pid)
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {}
});

test(
  'a mismatched deletion phrase focuses the linked error without sending an approval',
  async () => {
    reset({ sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID, sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.delete] });
    const { page } = await open('/account/delete');
    try {
      const input = page.getByRole('textbox', { name: 'Type “delete my account” to confirm.', exact: true });
      await input.fill('wrong phrase');
      await input.evaluate((field: HTMLInputElement) => field.form!.requestSubmit());
      const error = page.getByText(en.auth_account_delete_confirmation_error, { exact: true });
      await error.waitFor();
      expect(await input.evaluate((field) => document.activeElement === field)).toBe(true);
      expect(await input.getAttribute('aria-invalid')).toBe('true');
      const errorId = await error.getAttribute('id');
      expect(errorId).toBeTruthy();
      expect(await input.getAttribute('aria-describedby')).toBe(errorId);
      expect(authCalls('/account-operations/approve')).toHaveLength(0);
      expect(authCalls('/account-operations/execute')).toHaveLength(0);
      const submit = await confirmDelete(page);
      expect(await error.count()).toBe(0);
      expect(await submit.isEnabled()).toBe(true);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a signed-in person deletes their account after confirming, sees it was deleted, and is signed out',
  async () => {
    reset({ sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID, sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.delete] });
    const { page, origin } = await open('/account/delete');
    try {
      await page.getByRole('heading', { name: 'Delete your account', exact: true }).waitFor();
      await page.getByRole('textbox').waitFor({ state: 'visible' });
      expect(await page.getByRole('checkbox').count()).toBe(0);

      const button = page.getByRole('button', { name: 'Delete account', exact: true });
      expect(await button.isDisabled()).toBe(true);
      const submit = await confirmDelete(page);
      await Promise.all([
        page.waitForResponse(
          (response) => new URL(response.url()).pathname === '/account-operations/execute' && response.status() === 200,
          { timeout: 30_000 },
        ),
        submit.click(),
      ]);
      await page.getByRole('status').filter({ hasText: en.auth_account_delete_success }).waitFor();
      expect(await page.getByRole('button', { name: 'Delete account', exact: true }).count()).toBe(0);
      expect(await page.context().cookies(origin)).not.toContainEqual(
        expect.objectContaining({ name: 'auth_session', value: session }),
      );

      expect(authCalls('/account-management/deletion-page')).toHaveLength(1);
      expect(postBodies('/account-operations/approve')).toEqual([
        { operationKey: expect.any(String), operation: { kind: 'delete', accountId } },
      ]);
      expect(postBodies('/account-operations/execute')).toEqual([
        {
          operationKey: postBodies('/account-operations/approve')[0]!.operationKey,
          operation: { kind: 'delete', accountId },
          reference: `bmF0aXZl.${'a'.repeat(43)}`,
          confirmation: 'reader',
        },
      ]);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'deleting without a fresh sign-in goes through step-up and returns to the delete page',
  async () => {
    reset({
      sessionFresh: false,
      signInSucceeds: true,
      sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
      sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.delete],
    });
    const { page, origin } = await open('/account/delete');
    try {
      await page.getByRole('heading', { name: 'Delete your account', exact: true }).waitFor();
      const submit = await confirmDelete(page);
      await Promise.all([page.waitForURL((url) => url.pathname === '/step-up'), submit.click()]);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      expect(new URL(page.url()).searchParams.get('return_to')).toBe('/account/delete');
      expect(new URL(page.url()).searchParams.get('account_operation')).toBe('delete');
      expect(authCalls('/account-operations/approve')).toHaveLength(1);
      expect(authCalls('/account-operations/execute')).toHaveLength(0);

      await page.getByLabel('Email', { exact: true }).fill('reader@example.test');
      await page.getByLabel('Password', { exact: true }).fill('secure-password');
      await Promise.all([
        page.waitForURL((url) => url.origin === origin && url.pathname === '/account/delete'),
        page.getByRole('button', { name: 'Verify your identity', exact: true }).click(),
      ]);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      await page.getByRole('heading', { name: 'Delete your account', exact: true }).waitFor();
      await page.getByRole('textbox').waitFor({ state: 'visible' });
      const afterSignIn = calls.slice(calls.findIndex((call) => call.url === '/signin') + 1);
      expect(afterSignIn.find((call) => call.url === '/session')).toMatchObject({
        method: 'GET',
        headers: { origin, cookie: expect.stringContaining('auth_session=fake-fresh-session') },
      });
      expect(state.sessionFresh).toBe(true);
      expect(postBodies('/signin')).toEqual([
        {
          email: 'reader@example.test',
          password: 'secure-password',
          client_id: AUTH_PAGE_OPERATION_CLIENT_ID,
          scope: [...AUTH_PAGE_OPERATION_SCOPES.delete],
        },
      ]);
      expect(state.sessionAccountId).toBe(accountId);
      expect(state.sessionClientId).toBe(AUTH_PAGE_OPERATION_CLIENT_ID);
      expect(state.sessionScopes).toEqual([...AUTH_PAGE_OPERATION_SCOPES.delete]);
      expect(await page.getByRole('textbox').inputValue()).toBe('');
      expect(await page.getByRole('button', { name: 'Delete account', exact: true }).isDisabled()).toBe(true);
      expect(authCalls('/account-operations/execute')).toHaveLength(0);
      const firstApproval = postBodies('/account-operations/approve')[0]!;
      await (await confirmDelete(page)).click();
      await page.getByText('Your account has been deleted.', { exact: true }).waitFor();
      const approvals = postBodies('/account-operations/approve');
      expect(approvals).toHaveLength(2);
      expect(approvals[1]).toEqual(firstApproval);
      expect(postBodies('/account-operations/execute')[0]?.operationKey).toBe(firstApproval.operationKey);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a different signed-in account cannot resume the pending deletion',
  async () => {
    reset({
      sessionFresh: false,
      signInSucceeds: true,
      signInAccountId: 'different-account',
      sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
      sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.delete],
    });
    const { page } = await open('/account/delete');
    try {
      await page.getByRole('heading', { name: 'Delete your account', exact: true }).waitFor();
      await Promise.all([page.waitForURL((url) => url.pathname === '/step-up'), (await confirmDelete(page)).click()]);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      await page.getByLabel('Email', { exact: true }).fill('reader@example.test');
      await page.getByLabel('Password', { exact: true }).fill('secure-password');
      await page.getByRole('button', { name: 'Verify your identity', exact: true }).click();
      await page.getByRole('alert').waitFor();
      expect(new URL(page.url()).pathname).toBe('/step-up');
      expect(await page.getByRole('alert').innerText()).toContain('the required account session is no longer current');
      expect(state.sessionAccountId).toBe('different-account');
      expect(authCalls('/account-operations/execute')).toHaveLength(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a changed operation key after step-up cannot submit the saved deletion body',
  async () => {
    reset({
      sessionFresh: false,
      signInSucceeds: true,
      sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
      sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.delete],
    });
    const { page, origin } = await open('/account/delete');
    try {
      await page.getByRole('heading', { name: 'Delete your account', exact: true }).waitFor();
      await Promise.all([page.waitForURL((url) => url.pathname === '/step-up'), (await confirmDelete(page)).click()]);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      await page.getByLabel('Email', { exact: true }).fill('reader@example.test');
      await page.getByLabel('Password', { exact: true }).fill('secure-password');
      await Promise.all([
        page.waitForURL((url) => url.origin === origin && url.pathname === '/account/delete'),
        page.getByRole('button', { name: 'Verify your identity', exact: true }).click(),
      ]);
      await page.getByRole('textbox').waitFor({ state: 'visible' });
      await page.evaluate(() => {
        const key = 'rezics.account-operation.step-up';
        const pending = JSON.parse(sessionStorage.getItem(key) ?? 'null');
        pending.operationKey = 'ffffffffffffffffffffffffffffffff';
        sessionStorage.setItem(key, JSON.stringify(pending));
      });
      await (await confirmDelete(page)).click();
      const failure = page.getByRole('alert').filter({ hasText: 'The request could not be completed.' });
      await failure.waitFor();
      expect(await failure.innerText()).toContain('could not be completed');
      expect(authCalls('/account-operations/approve')).toHaveLength(1);
      expect(authCalls('/account-operations/execute')).toHaveLength(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'step-up refuses an operation return target without its matching pending intent',
  async () => {
    reset({ signInSucceeds: true });
    const { page } = await open('/step-up?return_to=%2Faccount%2Fdelete');
    try {
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      await page.getByLabel('Email', { exact: true }).fill('reader@example.test');
      await page.getByLabel('Password', { exact: true }).fill('secure-password');
      await page.getByRole('button', { name: 'Verify your identity', exact: true }).click();
      await page.getByRole('alert').waitFor();
      expect(new URL(page.url()).pathname).toBe('/step-up');
      expect(authCalls('/signin')).toHaveLength(0);
      expect(authCalls('/account-operations/approve')).toHaveLength(0);
      expect(authCalls('/account-operations/execute')).toHaveLength(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a substituted pending deletion body is refused before another approval request',
  async () => {
    reset({
      sessionFresh: false,
      signInSucceeds: true,
      sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
      sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.delete],
    });
    const { page, origin } = await open('/account/delete');
    try {
      await page.getByRole('heading', { name: 'Delete your account', exact: true }).waitFor();
      await Promise.all([page.waitForURL((url) => url.pathname === '/step-up'), (await confirmDelete(page)).click()]);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      await page.getByLabel('Email', { exact: true }).fill('reader@example.test');
      await page.getByLabel('Password', { exact: true }).fill('secure-password');
      await Promise.all([
        page.waitForURL((url) => url.origin === origin && url.pathname === '/account/delete'),
        page.getByRole('button', { name: 'Verify your identity', exact: true }).click(),
      ]);
      await page.getByRole('textbox').waitFor({ state: 'visible' });
      await page.evaluate(() => {
        const key = 'rezics.account-operation.step-up';
        const pending = JSON.parse(sessionStorage.getItem(key) ?? 'null');
        pending.operation.accountId = 'different-account';
        sessionStorage.setItem(key, JSON.stringify(pending));
      });
      await (await confirmDelete(page)).click();
      await page.getByRole('alert').filter({ hasText: 'The request could not be completed.' }).waitFor();
      expect(authCalls('/account-operations/approve')).toHaveLength(1);
      expect(authCalls('/account-operations/execute')).toHaveLength(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a refused deletion lists what must be done first and deletes nothing',
  async () => {
    reset({
      denyAccountOperation: true,
      sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
      sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.delete],
    });
    const { page } = await open('/account/delete');
    try {
      await page.getByRole('heading', { name: 'Delete your account', exact: true }).waitFor();
      const submit = await confirmDelete(page);
      await Promise.all([
        page.waitForResponse((response) => new URL(response.url()).pathname === '/account-operations/approve'),
        submit.click(),
      ]);
      await page.getByRole('alert').filter({ hasText: en.auth_account_delete_denied }).waitFor();
      expect(authCalls('/account-operations/execute')).toHaveLength(0);
      expect(state.signedOut).toBe(false);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a retry after a lost response reuses the same operation key',
  async () => {
    reset({
      dropFirstExecuteResponse: true,
      sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
      sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.delete],
    });
    const { page } = await open('/account/delete');
    try {
      await page.getByRole('heading', { name: 'Delete your account', exact: true }).waitFor();
      const submit = await confirmDelete(page);
      await Promise.all([
        page.waitForResponse(
          (response) => new URL(response.url()).pathname === '/account-operations/execute' && response.status() === 200,
          { timeout: 30_000 },
        ),
        submit.click(),
      ]);
      await page.getByRole('status').filter({ hasText: en.auth_account_delete_success }).waitFor();
      const approve = postBodies('/account-operations/approve')[0]!;
      const executes = postBodies('/account-operations/execute');
      expect(executes).toHaveLength(2);
      expect(executes[0]).toMatchObject({ operationKey: approve.operationKey, operation: { kind: 'delete', accountId } });
      expect(executes[1]).toEqual(executes[0]);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a person creates an organization with a normalized handle and sees it created',
  async () => {
    reset({
      sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
      sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.organization],
    });
    const { page } = await open('/organizations/new');
    try {
      await page.getByRole('heading', { name: 'Create an organization', exact: true }).waitFor();
      const handle = page.getByLabel('Handle', { exact: true });
      await handle.fill('Team-Alpha');
      await Promise.all([
        page.waitForResponse(
          (response) => new URL(response.url()).pathname === '/account-operations/execute' && response.status() === 200,
          { timeout: 30_000 },
        ),
        page.getByRole('button', { name: 'Create organization', exact: true }).click(),
      ]);
      await page.getByText('The organization @team-alpha was created.', { exact: true }).waitFor();
      expect(await page.getByRole('link', { name: 'Account security', exact: true }).getAttribute('href')).toBe(
        '/security',
      );
      const approve = postBodies('/account-operations/approve')[0]!;
      expect(approve).toEqual({
        operationKey: expect.any(String),
        operation: { kind: 'organization', handle: 'team-alpha' },
      });
      expect(postBodies('/account-operations/execute')[0]).toEqual({
        operationKey: approve.operationKey,
        operation: { kind: 'organization', handle: 'team-alpha' },
        reference: 'approval-' + approve.operationKey + '.' + 'a'.repeat(43),
      });
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'organization step-up uses its fixed scope and returns for an explicit second submit',
  async () => {
    reset({
      sessionFresh: false,
      signInSucceeds: true,
      sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
      sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.organization],
    });
    const { page, origin } = await open('/organizations/new');
    try {
      await page.getByRole('heading', { name: 'Create an organization', exact: true }).waitFor();
      await page.getByLabel('Handle', { exact: true }).fill('team-alpha');
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/step-up'),
        page.getByRole('button', { name: 'Create organization', exact: true }).click(),
      ]);
      expect(new URL(page.url()).searchParams.get('account_operation')).toBe('organization');
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      await page.getByLabel('Email', { exact: true }).fill('reader@example.test');
      await page.getByLabel('Password', { exact: true }).fill('secure-password');
      await Promise.all([
        page.waitForURL((url) => url.origin === origin && url.pathname === '/organizations/new'),
        page.getByRole('button', { name: 'Verify your identity', exact: true }).click(),
      ]);
      expect(postBodies('/signin')).toEqual([
        {
          email: 'reader@example.test',
          password: 'secure-password',
          client_id: AUTH_PAGE_OPERATION_CLIENT_ID,
          scope: [...AUTH_PAGE_OPERATION_SCOPES.organization],
        },
      ]);
      expect(state.sessionScopes).toEqual([...AUTH_PAGE_OPERATION_SCOPES.organization]);
      expect(authCalls('/account-operations/execute')).toHaveLength(0);
      expect(await page.getByLabel('Handle', { exact: true }).inputValue()).toBe('team-alpha');
      expect(await page.getByRole('button', { name: 'Retry this creation', exact: true }).isEnabled()).toBe(true);
      const firstApproval = postBodies('/account-operations/approve')[0]!;
      await page.getByRole('button', { name: 'Retry this creation', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'The organization @team-alpha was created.' }).waitFor();
      const approvals = postBodies('/account-operations/approve');
      expect(approvals).toHaveLength(2);
      expect(approvals[1]).toEqual(firstApproval);
      expect(postBodies('/account-operations/execute')[0]?.operationKey).toBe(firstApproval.operationKey);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'creating an organization while it is closed says so and keeps the handle',
  async () => {
    reset({
      organizationsOpen: false,
      sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
      sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.organization],
    });
    const { page } = await open('/organizations/new');
    try {
      await page.getByRole('heading', { name: 'Create an organization', exact: true }).waitFor();
      const handle = page.getByLabel('Handle', { exact: true });
      await handle.fill('kept-handle');
      await Promise.all([
        page.waitForResponse(
          (response) => new URL(response.url()).pathname === '/account-operations/approve' && response.status() === 403,
        ),
        page.getByRole('button', { name: 'Create organization', exact: true }).click(),
      ]);
      expect(await page.getByRole('alert').innerText()).toContain('This part of REZICS is not open yet.');
      expect(await handle.inputValue()).toBe('kept-handle');
      expect(authCalls('/account-operations/execute')).toHaveLength(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'security settings link to creating an organization and deleting the account',
  async () => {
    reset();
    const { page } = await open('/security');
    try {
      await page.getByRole('heading', { name: 'Account security', exact: true }).waitFor();
      for (const [section, label, path] of [
        [en.auth_organization_security_heading, en.auth_organization_security_create, '/organizations/new'],
        [en.auth_account_delete_submit, en.auth_account_delete_submit, '/account/delete'],
      ] as const) {
        const region = page.getByRole('region', { name: section, exact: true });
        expect(await region.getByRole('link', { name: label, exact: true }).getAttribute('href')).toBe(path);
      }
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'both account-operation pages offer sign-in when signed out',
  async () => {
    reset({ signedOut: true });
    for (const [path, heading, signIn] of [
      ['/account/delete', 'Delete your account', '/login?return_to=%2Faccount%2Fdelete'],
      ['/organizations/new', 'Create an organization', '/login'],
    ]) {
      const { page } = await open(path, {}, false);
      try {
        await page.getByRole('heading', { name: heading, exact: true }).waitFor();
        expect(await page.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href')).toBe(signIn);
        expect(authCalls('/account-operations/approve')).toHaveLength(0);
        expect(authCalls('/account-operations/execute')).toHaveLength(0);
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);
