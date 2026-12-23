import type { Page } from 'playwright';
import { waitForSignedInAccountMenu } from '../tests/support/account-menu.ts';

type Stack = { web: string; issuer: string };
type Reader = { email: string; password: string };
const navigation = { waitUntil: 'domcontentloaded', timeout: 180_000 } as const;

function localPage(value: string, origin: string, path: string) {
  const location = new URL(value);
  return (
    location.origin === origin &&
    location.protocol === 'http:' &&
    location.hostname === '127.0.0.1' &&
    location.pathname === path
  );
}

export async function registerWalkReader(
  page: Page,
  stack: Stack,
  reader: Reader & { handle: string },
): Promise<string> {
  const signup = new URL('/signup', stack.issuer);
  if (!localPage(signup.href, stack.issuer, '/signup')) throw new Error('Expected a local registration page');
  await page.goto(signup.href, navigation);
  return submitWalkRegistration(page, stack, reader);
}

export async function submitWalkRegistration(
  page: Page,
  stack: Stack,
  reader: Reader & { handle: string },
  destinationOrigin = stack.issuer,
): Promise<string> {
  const signup = new URL('/signup', stack.issuer);
  if (destinationOrigin !== stack.web && destinationOrigin !== stack.issuer)
    throw new Error('Unexpected account return');
  const form = page.locator('html[data-hydrated] #signup-form');
  await form.locator('#signup-turnstile span').waitFor({ timeout: navigation.timeout });
  if (!localPage(page.url(), stack.issuer, '/signup')) throw new Error('Unexpected registration destination');
  await form.locator('#signup-switch-method').click();
  await form.locator('input[name="handle"]').fill(reader.handle);
  await form.locator('input[name="email"]').fill(reader.email);
  await form.locator('input[name="password"]').fill(reader.password);
  await form.locator('input[name="confirm"]').fill(reader.password);

  // Start the receipt read before Auth completes its automatic sign-in and leaves the page.
  const received = page
    .waitForResponse((response) => response.request().method() === 'POST' && response.url() === signup.href, {
      timeout: navigation.timeout,
    })
    .then(async (response) => {
      if (response.status() !== 201) throw new Error('Registration failed with HTTP ' + response.status());
      const body = (await response.json()) as { accountId?: unknown };
      if (typeof body.accountId !== 'string' || !body.accountId)
        throw new Error('Missing registration acknowledgement');
      return body.accountId;
    });
  const [id] = await Promise.all([received, form.locator('button[type="submit"]').click()]);
  await page.waitForURL(
    (url) => url.origin === destinationOrigin && url.pathname !== '/signup' && url.pathname !== '/auth/callback',
    navigation,
  );
  return id;
}

/** Use the Website entry and wait for both the requested page and the signed-in shell. */
export async function signInWalkReader(page: Page, stack: Stack, reader: Reader, returnTo = '/en'): Promise<void> {
  const entry = new URL('/auth/sign-in', stack.web);
  const destination = new URL(returnTo, stack.web);
  if (!localPage(entry.href, stack.web, '/auth/sign-in') || destination.origin !== stack.web)
    throw new Error('Expected a local Website return');
  entry.searchParams.set('return_to', returnTo);
  await page.goto(entry.href, navigation);
  await finishWalkSignIn(page, stack, reader, returnTo);
}

export async function finishWalkSignIn(page: Page, stack: Stack, reader: Reader, returnTo: string): Promise<void> {
  const destination = new URL(returnTo, stack.web);
  if (destination.origin !== stack.web) throw new Error('Unexpected Website return');
  const atReturn = (url: URL) =>
    url.origin === stack.web &&
    (url.pathname === destination.pathname ||
      (/^\/[^/]+\/subjects\/[^/]+$/.test(destination.pathname) &&
        url.pathname.startsWith(destination.pathname + '/'))) &&
    url.search === destination.search &&
    url.hash === destination.hash;
  await page.waitForURL((url) => localPage(url.href, stack.issuer, '/login') || atReturn(url), navigation);
  if (localPage(page.url(), stack.issuer, '/login')) {
    const form = page.locator('html[data-hydrated] form[action="/signin"]');
    await form.locator('input[name="email"]').fill(reader.email, { timeout: navigation.timeout });
    await form.locator('input[name="password"]').fill(reader.password);
    await form.locator('button[type="submit"]').click();
  }
  await page.waitForURL(atReturn, navigation);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: navigation.timeout });
  await waitForSignedInAccountMenu(page);
}
