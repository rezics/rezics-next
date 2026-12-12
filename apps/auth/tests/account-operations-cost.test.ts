import { afterAll, beforeAll, expect, test } from 'bun:test';
import { authDevSite } from './auth-dev-site';
import { chromium, type Browser } from 'playwright';
import { AUTH_PAGE_OPERATION_CLIENT_ID, AUTH_PAGE_OPERATION_SCOPES } from '@rezics/auth-contract';
import { createFakeAuthState, startFakeAuth, type FakeAuthRequest } from '../scripts/fake-auth';

const timeout = 300_000;
const session = 'account-operation-cost-session';
const state = createFakeAuthState();
const calls: FakeAuthRequest[] = [];
let inventoryObserved: (() => void) | undefined;
const fake = startFakeAuth({
  state,
  onRequest: (request) => {
    calls.push(request);
    inventoryObserved?.();
  },
});

const { site, close } = authDevSite(fake, { env: { AUTH_SECURITY_SCOPE_CONFIGURATION: 'native-no-catalogue' } });
let browser: Browser;

async function open(path: string) {
  const origin = await site();
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, javaScriptEnabled: true });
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
    expect(response?.status()).toBe(200);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    return { page, context };
  } catch (error) {
    await context.close();
    throw error;
  }
}

function reset(scale: number, kind: 'delete' | 'organization') {
  calls.length = 0;
  Object.assign(state, {
    signedOut: false,
    sessionFresh: true,
    signInSucceeds: false,
    signInAccountId: 'screenshot-account',
    sessionAccountId: 'screenshot-account',
    sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
    sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES[kind]],
    organizationsOpen: true,
    denyAccountOperation: false,
    dropFirstExecuteResponse: false,
    sessionCount: scale,
    organizationCount: scale,
  });
}

beforeAll(async () => {
  await site();
  browser = await chromium.launch();
}, timeout);

afterAll(() => close(browser), 20_000);

async function deletionInventories() {
  await new Promise<void>((resolve) => {
    inventoryObserved = () => {
      if (['/clients', '/consents'].every((url) => calls.some((call) => call.url === url))) {
        inventoryObserved = undefined;
        resolve();
      }
    };
    inventoryObserved();
  });
}

test(
  'deleting an account retains its native page, two inventories and two commands whatever the person holds',
  async () => {
    for (const scale of [1, 10, 100]) {
      reset(scale, 'delete');
      const { page, context } = await open('/account/delete');
      try {
        await deletionInventories();
        await page
          .getByRole('textbox', { name: 'Type “delete my account” to confirm.', exact: true })
          .fill('delete my account');
        await Promise.all([
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === '/account-operations/execute' && response.status() === 200,
          ),
          page.getByRole('button', { name: 'Delete account', exact: true }).click(),
        ]);
        await page.getByRole('status').filter({ hasText: 'Your account has been deleted.' }).waitFor();
        expect(calls.map(({ method, url }) => `${method} ${url}`).sort()).toEqual([
          'GET /clients',
          'GET /consents',
          'POST /account-management/deletion-page',
          'POST /account-operations/approve',
          'POST /account-operations/execute',
        ]);
      } finally {
        await context.close();
      }
    }
  },
  timeout,
);

test(
  'creating an organization makes five Auth requests whatever the person holds',
  async () => {
    for (const scale of [1, 10, 100]) {
      reset(scale, 'organization');
      const { page, context } = await open('/organizations/new');
      try {
        await page.getByLabel('Handle', { exact: true }).fill(`scale-${scale}`);
        await Promise.all([
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === '/account-operations/execute' && response.status() === 200,
          ),
          page.getByRole('button', { name: 'Create organization', exact: true }).click(),
        ]);
        await page.getByText(`The organization @scale-${scale} was created.`, { exact: true }).waitFor();
        expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
          'GET /session',
          'GET /session',
          'POST /account-operations/approve',
          'POST /account-operations/execute',
          'GET /session',
        ]);
      } finally {
        await context.close();
      }
    }
  },
  timeout,
);
