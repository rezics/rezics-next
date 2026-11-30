import { expect } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import type { BrowserContext, Page } from 'playwright';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { createPrepublishedReaderControl } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startNativeAuthIssuerProxy } from './native-auth-security-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('native Book sign-in handoff');
const sessionCookie = '__Host-rezics_session';
const appReturn = '/auth/mobile/return';
const complete = '/auth/mobile/complete';
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  await prepareNativeAuthMessages();
  const issuer = await startNativeAuthIssuerProxy();
  lifecycle.register({ label: 'Auth issuer proxy', close: () => issuer.stop(), force: () => issuer.stop() });
  stack = await startNativeWebStack({
    bundledClient: true,
    localShowcaseBoardCreation: true,
    issuerOrigin: issuer.origin,
    webTls: issuer.webTls,
    nativeBookSignIn: true,
  });
  issuer.setUpstream(stack.authIssuer);
  auth = await startAuthStack(stack, { preparedMessages: true });
});
nativeAfterAll(lifecycle, 180_000);

type Completion = { attempt: string; grant: string; verifier: string };

async function websiteSession(context: BrowserContext) {
  const cookies = await context.cookies(stack.web);
  const session = cookies.find((cookie) => cookie.name === sessionCookie);
  // Do not return session secrets to assertion diagnostics.
  return session ? { httpOnly: session.httpOnly, secure: session.secure, sameSite: session.sameSite } : null;
}

async function refusedCompletion(page: Page, fields: Completion) {
  return page.evaluate(
    async ({ complete, fields }) => {
      const response = await fetch(complete, {
        method: 'POST',
        body: new URLSearchParams(fields),
        redirect: 'manual',
      });
      return response.status;
    },
    { complete, fields },
  );
}

nativeTest(
  'the real Website and Auth hand off the exact chapter to a separate app Web context once',
  180_000,
  async () => {
    const body = 'The lantern keeper counted each ferry on its evening crossing.';
    const book = await createPrepublishedReaderControl(stack, body);
    const target = new URL(`/en/books/${book.catalogueId}/read`, stack.web);
    target.search = new URLSearchParams({
      view: 'chapter',
      subject: book.subjectId,
      release: book.publicationRevisionId,
      occurrence: book.occurrenceId,
      bodyPost: book.chapter.postId,
      bodyRevision: book.chapter.revisionId,
      bodySha256: book.chapter.sha256,
    }).toString();
    const exactHref = target.pathname + target.search;

    const systemBrowser = await auth.newContext('anonymous');
    const app = await auth.newContext('anonymous');
    const browserPage = await systemBrowser.newPage();
    const replayPage = await systemBrowser.newPage();
    const appPage = await app.newPage();
    await appPage.setViewportSize({ width: 390, height: 844 });
    // Keep the mounted app document and a lightweight same-origin request page in separate cookie jars.
    const [appDocument, replayDocument] = await Promise.all([
      appPage.goto(target.href, { waitUntil: 'domcontentloaded' }),
      replayPage.goto(new URL('/robots.txt', stack.web).href, { waitUntil: 'domcontentloaded' }),
    ]);
    expect(appDocument?.status()).toBe(200);
    expect(replayDocument?.status()).toBe(200);
    expect(new URL(replayPage.url()).origin).toBe(stack.web);
    expect(await websiteSession(systemBrowser)).toBeNull();
    expect(await websiteSession(app)).toBeNull();

    const attempt = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier, 'ascii').digest('base64url');
    const signIn = new URL('/auth/sign-in', stack.web);
    signIn.search = new URLSearchParams({
      return_to: exactHref,
      native_attempt: attempt,
      native_challenge: challenge,
    }).toString();
    await browserPage.goto(signIn.href, { waitUntil: 'domcontentloaded' });
    await browserPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    const [callback] = await Promise.all([
      browserPage.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === stack.web && url.pathname === '/auth/callback';
      }),
      auth.submitSignIn(browserPage, 'bob'),
    ]);
    expect(callback.status()).toBe(303);
    expect(await callback.headerValue('cache-control')).toBe('private, no-store');
    expect(await callback.headerValue('referrer-policy')).toBe('no-referrer');
    const location = await callback.headerValue('location');
    if (!location) throw new Error('Native callback omitted the app handoff address');
    const returned = new URL(location, stack.web);
    expect(returned.origin).toBe(stack.web);
    expect(returned.pathname).toBe(appReturn);
    expect([...returned.searchParams.keys()].sort()).toEqual(['attempt', 'grant']);
    expect(returned.searchParams.get('attempt') === attempt).toBe(true);
    const grant = returned.searchParams.get('grant');
    if (grant === null || !/^[A-Za-z0-9_-]{43}$/u.test(grant)) throw new Error('Invalid app handoff grant');
    expect(await websiteSession(systemBrowser)).toBeNull();
    expect(await websiteSession(app)).toBeNull();

    // A packaged client would receive the app link through the OS while keeping this Web context.
    const fields = { attempt, grant, verifier };
    expect(await refusedCompletion(appPage, { ...fields, verifier: randomBytes(32).toString('base64url') })).toBe(400);
    expect(await websiteSession(app)).toBeNull();

    const [completion] = await Promise.all([
      appPage.waitForResponse((response) => {
        const request = response.request();
        return request.method() === 'POST' && response.url() === new URL(complete, stack.web).href;
      }),
      appPage.evaluate(
        ({ complete, fields }) => {
          const form = document.createElement('form');
          form.method = 'POST';
          form.action = complete;
          for (const [name, value] of Object.entries(fields)) {
            const input = document.createElement('input');
            input.type = 'hidden';
            input.name = name;
            input.value = value;
            form.append(input);
          }
          document.body.append(form);
          form.submit();
        },
        { complete, fields },
      ),
    ]);
    expect(completion.status()).toBe(303);
    expect(await completion.headerValue('cache-control')).toBe('private, no-store');
    expect(await completion.headerValue('referrer-policy')).toBe('no-referrer');
    expect(await completion.headerValue('location')).toBe(exactHref);

    // Exercise replay before the grant expires without waiting for a browser to render an OS-owned App Link.
    expect(await refusedCompletion(replayPage, fields)).toBe(400);
    expect(await websiteSession(systemBrowser)).toBeNull();

    await appPage.waitForURL(target.href);
    expect(await websiteSession(app)).toEqual({ httpOnly: true, secure: true, sameSite: 'Lax' });
    expect(await websiteSession(systemBrowser)).toBeNull();

    await appPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await appPage.locator('#account-menu-button').waitFor({ state: 'attached' });
    const reader = appPage.locator('[data-slot="hosted-book-reader"]');
    await reader.getByRole('heading', { name: 'Control chapter · Beside the harbor steps', exact: true }).waitFor();
    await reader.locator('article.book-reading-display').getByText(body, { exact: true }).waitFor();
  },
  lifecycle,
);
