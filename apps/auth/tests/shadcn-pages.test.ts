import AxeBuilder from '@axe-core/playwright';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContextOptions } from 'playwright';
import { AUTH_PAGE_OPERATION_CLIENT_ID, AUTH_PAGE_OPERATION_SCOPES } from '@rezics/auth-contract';
import en from '../messages/en.json';
import { createFakeAuthState, startFakeAuth } from '../scripts/fake-auth';
import { inputByLabel, navigateToHydratedAuthPage } from './browser-fixture';

const app = join(import.meta.dir, '..');
const timeout = 300_000;
const session = 'current-session';

const turnstileScript = `(() => {
  let serial = 0;
  window.turnstile = {
    ready(fn) { fn(); },
    render(_element, options) { window.__turnstileOptions = options; return 'widget-' + (++serial); },
    reset() {},
    remove() {},
  };
})();`;

const turnstile = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  fetch(request) {
    if (new URL(request.url).pathname === '/api.js')
      return new Response(turnstileScript, { headers: { 'content-type': 'text/javascript' } });
    return new Response('Not Found', { status: 404 });
  },
});

const state = createFakeAuthState();
const fake = startFakeAuth({ state });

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
let browser: Browser;

function site(): Promise<string> {
  started ??= (async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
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
          TURNSTILE_SITE_KEY: 'test-site-key',
          TURNSTILE_SCRIPT_URL: `${turnstile.url.origin}/api.js`,
        },
      });
      let startError: Error | undefined;
      child.on('error', (error) => (startError = error));
      child.stdout!.on('data', keep);
      child.stderr!.on('data', keep);
      const origin = `http://127.0.0.1:${port}`;
      const deadline = Date.now() + 150_000;
      for (;;) {
        if (startError) throw startError;
        if (child.exitCode !== null) {
          if (output.includes('Port ') && output.includes('already in use') && attempt < 3) break;
          throw new Error(`dev server exited with ${child.exitCode}:\n${output}`);
        }
        try {
          const response = await fetch(`${origin}/login`, { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
          if (response.status === 200) return origin;
        } catch {}
        if (Date.now() > deadline) throw new Error(`dev server did not serve /login in time:\n${output}`);
        await Bun.sleep(500);
      }
    }
    throw new Error('could not start the Auth dev server after retrying occupied ports');
  })();
  return started;
}

async function open(path = '/login', options: BrowserContextOptions = {}) {
  const origin = await site();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    locale: 'en',
    timezoneId: 'UTC',
    ...options,
    javaScriptEnabled: true,
  });
  const deleteAccount = path === '/account/delete';
  state.sessionClientId = deleteAccount ? AUTH_PAGE_OPERATION_CLIENT_ID : 'login';
  state.sessionScopes = deleteAccount ? [...AUTH_PAGE_OPERATION_SCOPES.delete] : [];
  state.signedOut = path === '/login' || path === '/signup' || path.startsWith('/recovery');
  if (!state.signedOut) {
    await context.addCookies([{ name: 'auth_session', value: session, url: origin }]);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  try {
    await navigateToHydratedAuthPage(page, `${origin}${path}`);
    return { page, origin };
  } catch (error) {
    await context.close();
    throw error;
  }
}

beforeAll(async () => {
  await site();
  browser = await chromium.launch();
}, timeout);

afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  turnstile.stop(true);
  if (child?.pid)
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {}
});

const pages = [
  ['/login', 'input[name="email"]'],
  ['/signup', 'input[name="handle"]'],
  ['/step-up?return_to=%2Fsecurity', 'input[name="email"]'],
  ['/recovery', 'input[name="email"]'],
  ['/recovery#account_id=screenshot-account&token=screenshot-token', 'input[type="password"]'],
  ['/consent?client_id=screenshot-client&scope=openid+offline_access', 'main button[type="button"]'],
  ['/security', 'input[name="password"]'],
  ['/account/delete', 'input[type="text"]'],
  ['/organizations/new', 'input[name="handle"]'],
] as const;

test(
  'password visibility controls target their own field and validation focuses the first linked error',
  async () => {
    for (const [path, submitLabel, invalidLabel] of [
      ['/login', en.auth_login_heading, en.auth_login_email],
      ['/signup', en.auth_signup_heading, en.auth_signup_handle],
      ['/security', en.auth_security_password_review, en.auth_security_new_password],
      ['/step-up?return_to=%2Fsecurity', en.auth_step_up_heading, en.auth_login_email],
      ['/recovery#account_id=screenshot-account&token=screenshot-token', null, null],
    ] as const) {
      const { page } = await open(path);
      try {
        const main = page.getByRole('main');
        const passwords = main.locator('input[type="password"]');
        await passwords.first().waitFor();
        for (const input of await passwords.all()) {
          const id = await input.getAttribute('id');
          expect(id, path).toBeTruthy();
          const toggle = main.locator(`button[aria-controls="${id}"]`);
          const field = main.locator(`input[id="${id}"]`);
          const show = toggle.and(
            main.getByRole('button', { name: en.auth_security_show_password, pressed: false, exact: true }),
          );
          const autocomplete = await field.getAttribute('autocomplete');
          await show.click();
          expect(await field.getAttribute('autocomplete'), path).toBe(autocomplete);
          expect(await field.getAttribute('type'), path).toBe('text');
          await toggle
            .and(main.getByRole('button', { name: en.auth_security_hide_password, pressed: true, exact: true }))
            .click();
          expect(await field.getAttribute('type'), path).toBe('password');
        }
        if (!submitLabel || !invalidLabel) continue;
        const submit = main.getByRole('button', { name: submitLabel, exact: true });
        expect(await submit.isEnabled(), path).toBe(true);
        await submit.click();
        const invalid = inputByLabel(page, invalidLabel);
        await invalid.and(page.locator(':focus')).waitFor();
        expect(await invalid.getAttribute('aria-invalid'), path).toBe('true');
        expect(
          await invalid.evaluate((element) =>
            element
              .getAttribute('aria-describedby')
              ?.split(/\s+/)
              .some((id) => {
                const message = document.getElementById(id);
                return message?.getAttribute('role') === 'alert' && !!message.textContent?.trim();
              }),
          ),
          path,
        ).toBe(true);
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test(
  'sign-in locks only during submission and focuses the refusal before another attempt',
  async () => {
    const { page } = await open('/login');
    const release = Promise.withResolvers<void>();
    try {
      await page.route('**/signin', async (route) => {
        await release.promise;
        await route.continue();
      });
      await inputByLabel(page, en.auth_login_email).fill('reader@example.test');
      await inputByLabel(page, en.auth_login_password).fill('incorrect-password');
      const submit = page.getByRole('button', { name: en.auth_login_heading, exact: true });
      await Promise.all([page.waitForRequest('**/signin'), submit.click()]);
      expect(await submit.isDisabled()).toBe(true);
      release.resolve();
      await page.getByRole('alert').and(page.locator(':focus')).waitFor();
      expect(await submit.isEnabled()).toBe(true);
    } finally {
      release.resolve();
      await page.context().close();
    }
  },
  timeout,
);

test(
  'session rows distinguish the current device, the website, a named application and unknown clients',
  async () => {
    const { page } = await open('/security');
    try {
      const recovery = page.getByRole('region', { name: en.auth_security_email_change_heading, exact: true });
      await recovery.getByRole('button', { name: en.auth_security_email_change_begin, exact: true }).waitFor();
      const list = page.getByRole('list', { name: en.auth_security_sessions_heading, exact: true });
      await list.waitFor();
      const rows = list.getByRole('listitem');
      expect(await rows.count()).toBe(4);
      const current = rows.filter({ has: page.getByText(en.auth_security_this_device, { exact: true }) });
      expect(await current.getByText(en.auth_security_rezics_account, { exact: true }).count()).toBe(1);
      const times = await current
        .locator('time')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('datetime')));
      expect(times).toHaveLength(2);
      expect(times.every((time) => time !== null && Number.isFinite(Date.parse(time)))).toBe(true);
      for (const [device, client] of [
        ['Google Chrome on Linux', en.auth_security_rezics_account],
        ['Safari on macOS', en.auth_security_rezics],
        ['Safari on iOS', 'REZICS Reading Companion'],
        [en.auth_security_unknown_device, 'unregistered-client'],
      ] as const) {
        const name = en.auth_security_sign_out_session.replace('{device}', device);
        const row = rows.filter({ has: page.getByRole('button', { name, exact: true }) });
        expect(await row.getByText(client, { exact: true }).count()).toBe(1);
      }
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'consent identifies each requested permission before its exact token and distinguishes new access',
  async () => {
    const { page } = await open('/consent?client_id=screenshot-client&scope=openid+offline_access');
    try {
      await page.getByRole('button', { name: en.auth_consent_approve, exact: true }).waitFor();
      for (const [scope, description, status] of [
        ['openid', en.auth_consent_scope_openid, en.auth_consent_already_granted],
        ['offline_access', en.auth_consent_scope_offline_access, en.auth_consent_new],
      ] as const) {
        const row = page.getByRole('listitem').filter({ has: page.getByText(scope, { exact: true }) });
        const text = await row.innerText();
        expect(text).toContain(description);
        expect(text.indexOf(description)).toBeLessThan(text.indexOf(scope));
        expect(text).toContain(status);
      }
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'sign-in and password recovery share a keyboard-safe departure prompt',
  async () => {
    const visits = [
      { path: '/login', destination: '/recovery', returnToInput: false },
      { path: '/recovery', destination: '/login', returnToInput: true },
    ];
    for (const viewport of [
      { width: 390, height: 360 },
      { width: 1280, height: 860 },
    ]) {
      for (const { path, destination, returnToInput } of visits) {
        const { page, origin } = await open(path, { viewport });
        try {
          const email = inputByLabel(page, en.auth_login_email);
          const link = page.locator(`main a[href="${destination}"]`);
          const draft = 'reader@example.test';
          await email.fill(draft);
          await link.click();
          const dialog = page.getByRole('alertdialog');
          const stay = dialog.getByRole('button', { name: 'Stay', exact: true });
          const leave = dialog.getByRole('button', { name: 'Leave', exact: true });
          await stay.and(page.locator(':focus')).waitFor();
          expect(await dialog.evaluate((element) => element.innerText)).not.toContain(draft);
          const bounds = (await dialog.boundingBox())!;
          expect(bounds.x).toBeGreaterThanOrEqual(16);
          expect(bounds.y).toBeGreaterThanOrEqual(16);
          expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width - 16);
          expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height - 16);
          for (const button of [stay, leave]) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);

          await page.keyboard.press('Tab');
          await leave.and(page.locator(':focus')).waitFor();
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden' });
          expect(page.url()).toBe(origin + path);
          expect(await email.inputValue()).toBe(draft);
          await (returnToInput ? email : link).and(page.locator(':focus')).waitFor();

          await link.click();
          await leave.click();
          await page.waitForURL(origin + destination);
          expect(await inputByLabel(page, en.auth_login_email).inputValue()).toBe('');
        } finally {
          await page.context().close();
        }
      }
    }
  },
  timeout,
);

test('every Auth page has no accessibility violations in either theme at phone and desktop widths', async () => {
  for (const locale of ['en', 'zh-Hans']) {
    for (const colorScheme of ['light', 'dark'] as const) {
      for (const width of [390, 1280]) {
        for (const [path, ready] of pages) {
          const { page } = await open(path, {
            colorScheme,
            viewport: { width, height: 900 },
            locale,
            extraHTTPHeaders: { 'Accept-Language': locale },
          });
          try {
            await page.locator(ready).first().waitFor();
            const main = page.getByRole('main');
            const heading = await main.getByRole('heading', { level: 1 }).innerText();
            expect(heading.trim()).toBeTruthy();
            expect(await main.getByRole('region', { name: heading, exact: true }).count(), path).toBe(1);
            await page.evaluate(() => document.fonts.ready);
            const result = await new AxeBuilder({ page }).analyze();
            expect(result.violations, `${path} ${locale} ${colorScheme} ${width}`).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
          } finally {
            await page.context().close();
          }
        }
      }
    }
  }
}, 900_000);

test('test and screenshot entry points run in the private network namespace', async () => {
  const manifest = await Bun.file(join(app, 'package.json')).json();
  for (const command of [manifest.scripts.test, manifest.scripts.screenshots])
    expect(command).toStartWith('bun scripts/isolated.ts ');
  expect(await Bun.file(join(app, 'scripts/isolated.ts')).exists()).toBe(true);
});
