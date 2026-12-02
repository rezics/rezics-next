import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodeJwt } from 'jose';
import { chromium, type Page } from 'playwright';
import { walkAcceptanceId, walkStackAdmitted } from '../../../scripts/stack-run.ts';
import { waitUntilWalkReady } from '../../../scripts/walk-stack.ts';
import { StackFixtureLifetime } from '../../../services/auth/scripts/dev-stack-lifetime.ts';
import { createAccountTokenProvider } from '../../../services/importer/src/api/credentials.ts';
import { ordinaryOwnerGrantBody } from '../../../services/importer/src/dev-fixtures/seed/ordinary-owner-grants.ts';
import { fillPasswordSignIn, kernel, origins, parseEnv, signup } from './accounts-goal-walk.ts';

const root = resolve(import.meta.dir, '../../..');
const client = 'rezics-launcher';
const gate = 'gate:device_authorization';
const libraryPath = '/v1/libraryEntries';
type Stack = ReturnType<typeof origins>;
type Person = Awaited<ReturnType<typeof signup>>;
type LibraryRequest = { authorization: string; language: string; path: string };

class WalkFailure extends Error {}

function requireStep(condition: unknown, description: string): asserts condition {
  if (!condition) throw new WalkFailure(description);
}

async function browserSignIn(page: Page, stack: Stack, person: Person) {
  await page.goto(new URL('/device', stack.issuer).href, { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.locator('html[data-hydrated]').waitFor();
  await fillPasswordSignIn(page, person.email);
  await page.waitForURL(new URL('/device', stack.issuer).href);
  await page.getByLabel('Device code', { exact: true }).waitFor();
  const observed = await page.request.get(new URL('/session', stack.issuer).href);
  requireStep(observed.status() === 200, 'browser session was unavailable');
  requireStep((await observed.json()).account_id === person.accountId, 'browser signed in to a different account');
}

async function inspectDevice(page: Page, stack: Stack, person: Person, userCode: string) {
  await page.getByLabel('Device code', { exact: true }).fill(userCode);
  const checked = page.waitForResponse(
    (response) => response.url() === new URL('/device/verify/inspect', stack.issuer).href,
  );
  await page.getByRole('button', { name: 'Review permissions', exact: true }).click();
  const response = await checked;
  requireStep(response.status() === 200, 'issuer did not open the review');
  const result = await response.json();
  requireStep(
    typeof result.review === 'string' &&
      result.accountLabel === person.email &&
      result.clientName === 'REZICS Launcher' &&
      JSON.stringify(result.scopes) === JSON.stringify(['library_entry:list', 'progress_session:list']),
    'issuer review identity, client, or requested scopes differed',
  );
  await page.getByRole('heading', { name: 'REZICS Launcher requests access' }).waitFor();
  await page.getByText(person.email, { exact: false }).waitFor();
  return result.review as string;
}

async function approve(page: Page) {
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByText('Device sign-in approved. Return to your device to continue.', { exact: true }).waitFor();
}

async function watchPrompt(
  stream: ReadableStream<Uint8Array>,
  issuer: string,
  resolveCode: (code: string | null) => void,
) {
  const decoder = new TextDecoder();
  const prefix = 'On a device with a browser, open ' + issuer + '/device and enter code ';
  let buffered = '';
  try {
    for await (const chunk of stream) {
      if (buffered === '\0') continue;
      buffered += decoder.decode(chunk, { stream: true });
      if (buffered.length > 1024) {
        resolveCode(null);
        buffered = '\0';
      } else if (buffered.includes('\n')) {
        const first = buffered.slice(0, buffered.indexOf('\n')).trimEnd();
        const match = first.startsWith(prefix)
          ? /^([A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5})\.$/.exec(first.slice(prefix.length))
          : null;
        resolveCode(match?.[1] ?? null);
        buffered = '\0';
      }
    }
  } finally {
    resolveCode(null);
  }
}

function launchLauncher(stack: Stack, directory: string, query: string, revoke: boolean, signal: AbortSignal) {
  // This private test adapter forwards the real generated-client request to Kernel and retains only a successful
  // request's credentials in memory. The issuer and browser always use their ordinary endpoints.
  let successfulRead: LibraryRequest | undefined;
  const forwarder = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (request.method !== 'GET' || url.pathname !== libraryPath) return new Response(null, { status: 404 });
      const authorization = request.headers.get('authorization');
      if (!authorization?.startsWith('Bearer ')) return new Response(null, { status: 401 });
      const path = url.pathname + url.search;
      const language = request.headers.get('accept-language') ?? 'en-US';
      const response = await fetch(new URL(path, stack.kernel), {
        headers: { authorization, 'accept-language': language },
        redirect: 'error',
        signal: AbortSignal.any([signal, request.signal, AbortSignal.timeout(30_000)]),
      });
      if (response.status === 200) successfulRead = { authorization, language, path };
      return response;
    },
  });
  const code = Promise.withResolvers<string | null>();
  const stop = new AbortController();
  const child = (() => {
    try {
      return Bun.spawn(
        [
          process.execPath,
          'apps/launcher/scripts/host.ts',
          '--data-dir',
          directory,
          'read-library-device',
          query,
          ...(revoke ? ['--revoke'] : []),
        ],
        {
          cwd: root,
          env: { ...process.env, REZICS_AUTH_URL: stack.issuer, REZICS_CATALOG_URL: forwarder.url.origin },
          stdin: 'ignore',
          stdout: 'pipe',
          stderr: 'pipe',
          signal: AbortSignal.any([signal, stop.signal, AbortSignal.timeout(120_000)]),
        },
      );
    } catch (error) {
      void forwarder.stop(true);
      throw error;
    }
  })();
  const stdout = new Response(child.stdout).text();
  const stderr = watchPrompt(child.stderr, stack.issuer, code.resolve);
  const output = Promise.all([child.exited, stdout, stderr]);
  void output.catch(() => {});
  return {
    async code() {
      const value = await code.promise;
      requireStep(value, 'Launcher did not display an issuer device code');
      return value;
    },
    async completed(person: Person) {
      const [exit, stdout] = await output;
      requireStep(exit === 0 && successfulRead, 'Launcher did not complete a native Library read');
      requireStep(JSON.parse(stdout).status === 'ready', 'Launcher did not report a ready Library page');
      const claims = decodeJwt(successfulRead.authorization.slice('Bearer '.length));
      requireStep(
        claims.sub === person.accountId && claims.client_id === client && typeof claims.sid === 'string' && claims.sid,
        'Kernel admitted the wrong Launcher identity or session',
      );
      return { ...successfulRead, sessionId: claims.sid };
    },
    async close() {
      stop.abort();
      try {
        await forwarder.stop(true);
      } finally {
        await Promise.allSettled([child.exited, stdout, stderr]);
      }
    },
  };
}

async function readLibrary(stack: Stack, request: LibraryRequest) {
  return fetch(new URL(request.path, stack.kernel), {
    headers: { authorization: request.authorization, 'accept-language': request.language },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
}

async function grantDeviceAccount(stack: Stack, grantor: string, person: Person, actions: readonly string[]) {
  for (const action of actions) {
    const granted = await kernel(stack, 'POST', '/v1/grants', {
      bearer: grantor,
      body: ordinaryOwnerGrantBody(person.accountId, action),
    });
    requireStep(granted.status === 201, 'native Global grant was refused');
  }
}

let phase = 'walk admission';

async function run() {
  requireStep(
    process.env.REZICS_WALK_DEVICE_AUTHORIZATION === '1' &&
      walkAcceptanceId(process.env, 'native') &&
      walkAcceptanceId(process.env, 'browser') &&
      walkStackAdmitted(process.env, root),
    'use an admitted native and browser walk with Launcher registration enabled',
  );
  const stack = origins();
  const lifetime = new StackFixtureLifetime(600_000);
  const cleanup: Array<() => Promise<unknown>> = [() => lifetime.close()];
  let passed = false;
  try {
    phase = 'isolated fixture';
    const temp = resolve(root, '.temp');
    await mkdir(temp, { recursive: true, mode: 0o700 });
    const directory = await mkdtemp(resolve(temp, 'device-authorization-walk-'));
    cleanup.push(() => rm(directory, { recursive: true, force: true }));
    const query = resolve(directory, 'library-query.json');
    await writeFile(query, JSON.stringify({ kind: 'video-games' }), { mode: 0o600 });
    const seed = await parseEnv(resolve(temp, 'local-stack/seed.env'));
    const {
      REZICS_DEV_PERSONA_ACCOUNT: account,
      REZICS_DEV_PERSONA_ACCOUNT_KEY: accountKeyPath,
      REZICS_DEV_DEVICE_GRANTOR_CLIENT: grantorClient,
    } = seed;
    requireStep(account && accountKeyPath && grantorClient, 'walk omitted its device authorization grantor');
    requireStep(
      seed.AUTH_ORIGIN === stack.native && seed.KERNEL_ORIGIN === stack.kernel,
      'walk grantor origins differ',
    );
    const grantor = await (
      await createAccountTokenProvider({
        account,
        accountKeyPath,
        client: grantorClient,
        authOrigin: stack.native,
        issuerOrigin: stack.issuer,
        scopes: ['access:grant', 'gate:any'],
      })
    )();
    const [alice, bob] = await Promise.all([signup(stack, 'devicealice'), signup(stack, 'devicebob')]);
    requireStep(alice.accountId !== bob.accountId, 'fixture accounts were not independent');
    await grantDeviceAccount(stack, grantor, alice, ['gate:personal_library', 'gate:reading_progress', gate]);
    await grantDeviceAccount(stack, grantor, bob, ['gate:personal_library', 'gate:reading_progress']);

    phase = 'issuer frontend';
    if (process.env.REZICS_WALK_DEFER_FRONTENDS === '1') {
      const { child } = lifetime.start(
        'auth-pages',
        [process.execPath, 'services/auth/scripts/dev-stack.ts', 'pages'],
        {
          cwd: root,
          env: process.env,
        },
      );
      await waitUntilWalkReady({
        urls: [new URL('/.well-known/openid-configuration', stack.issuer).href],
        children: [child],
      });
    }
    const browser = await chromium.launch({ headless: true });
    cleanup.push(() => browser.close());
    const [alicePage, bobPage] = await Promise.all([
      browser.newPage({ locale: 'en-US' }),
      browser.newPage({ locale: 'en-US', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
    ]);
    for (const page of [alicePage, bobPage]) page.setDefaultTimeout(120_000);
    phase = 'sign in to independent browser contexts';
    await Promise.all([browserSignIn(alicePage, stack, alice), browserSignIn(bobPage, stack, bob)]);

    phase = 'start both real Launcher commands';
    const aliceLauncher = launchLauncher(stack, resolve(directory, 'alice'), query, true, lifetime.signal);
    cleanup.push(() => aliceLauncher.close());
    const bobLauncher = launchLauncher(stack, resolve(directory, 'bob'), query, false, lifetime.signal);
    cleanup.push(() => bobLauncher.close());
    const [aliceCode, bobCode] = await Promise.all([aliceLauncher.code(), bobLauncher.code()]);
    requireStep(aliceCode !== bobCode, 'Launcher requests shared a user code');

    phase = 'require an explicit platform grant';
    const gateDenied = await bobPage.request.post(new URL('/device/verify/inspect', stack.issuer).href, {
      headers: { origin: stack.issuer },
      maxRedirects: 0,
      data: { user_code: bobCode },
    });
    requireStep(
      gateDenied.status() === 403 && (await gateDenied.json()).error === 'access_denied',
      'ungranted browser did not receive an Access denial',
    );
    await grantDeviceAccount(stack, grantor, bob, [gate]);

    phase = 'refuse cross-account reuse of the reviewed approval';
    const aliceReview = await inspectDevice(alicePage, stack, alice, aliceCode);
    const wrongAccount = await bobPage.request.post(new URL('/device/verify/decide', stack.issuer).href, {
      headers: { origin: stack.issuer },
      maxRedirects: 0,
      data: { review: aliceReview, decision: 'approve' },
    });
    requireStep(
      wrongAccount.status() === 409 && (await wrongAccount.json()).error === 'stale_review',
      'issuer did not reject a review submitted from a different account',
    );
    await inspectDevice(bobPage, stack, bob, bobCode);

    phase = 'browser approval and original bearer admission';
    await approve(bobPage);
    const bobRead = await bobLauncher.completed(bob);
    const security = await bobPage.request.get(new URL('/sessions', stack.issuer).href);
    requireStep(security.status() === 200, 'browser could not inspect current Auth sessions');
    const { sessions } = await security.json();
    requireStep(
      Array.isArray(sessions) &&
        sessions.some((row) => row.id === bobRead.sessionId && row.client_id === client && row.current === false),
      'Launcher session was absent from native Auth inventory',
    );
    await approve(alicePage);
    const aliceRead = await aliceLauncher.completed(alice);

    phase = 'read through real Kernel after Launcher revocation';
    const [aliceAfter, bobAfter] = await Promise.all([readLibrary(stack, aliceRead), readLibrary(stack, bobRead)]);
    requireStep(
      aliceAfter.status === 401 &&
        aliceAfter.headers.get('www-authenticate') === 'Bearer error="invalid_token"' &&
        (await aliceAfter.json()).code === 'invalid_credentials',
      'revoked original Launcher credential did not receive the Kernel invalid-token response',
    );
    requireStep(bobAfter.status === 200, 'the other account lost its original Launcher credential');
    await bobAfter.body?.cancel();

    passed = true;
  } finally {
    if (passed) phase = 'owned fixture cleanup';
    let settled = true;
    for (const close of cleanup.reverse()) {
      try {
        await close();
      } catch {
        settled = false;
      }
    }
    if (passed) requireStep(settled, 'owned resources did not settle');
  }

  console.log(
    JSON.stringify({
      outcome: 'passed',
      ungrantedBrowser: 403,
      crossAccountReview: 409,
      originalKernelReads: [200, 200],
      launcherSessionVisible: true,
      kernelReadsAfterAliceRevocation: [401, 200],
    }),
  );
}

if (import.meta.main) {
  try {
    await run();
  } catch (error) {
    // The subprocess and browser may contain user codes, cookies, or bearers in failure context.
    const reason = error instanceof WalkFailure ? error.message : 'walk did not settle';
    console.error('device-authorization-walk: ' + phase + ': ' + reason);
    process.exitCode = 1;
  }
}
