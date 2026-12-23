import { afterAll, expect, test } from 'bun:test';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { readRegistrationPage } from '../../../services/auth/src/registration-page';
import { cleanupAll, ownNodeProcess, type ProcessCustody } from '../../web/tests/support/server-custody.ts';
import { authUiPagePaths } from '../src/route-failure';
import { loopbackPort } from './auth-dev-site';

const app = join(import.meta.dir, '..');
const timeout = 300_000;
const browserPaths = [
  '/login',
  '/signup',
  '/consent',
  '/recovery',
  '/security',
  '/step-up',
  '/account/delete',
  '/organizations/new',
];
const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'];
const turnstileUrl = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let previewServer: ProcessCustody | undefined;
let issuer: ReturnType<typeof Bun.serve> | undefined;
let started: Promise<string> | undefined;
let browser: Browser | undefined;

function site(): Promise<string> {
  return (started ??= (async () => {
    let output = '';
    const keep = (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-8000);
    };
    const env = { ...process.env, NODE_ENV: 'production', TURNSTILE_SITE_KEY: 'offline-public-key' };
    const build = spawn('bun', ['run', 'build'], { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe'] });
    build.stdout!.on('data', keep);
    build.stderr!.on('data', keep);
    const code = await new Promise<number | null>((resolve, reject) => {
      build.once('error', reject);
      build.once('exit', resolve);
    });
    if (code !== 0) throw new Error(`production build failed: ${output}`);
    const port = await loopbackPort();
    const child = spawn(
      'bun',
      ['x', '--no-install', 'vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      { cwd: app, detached: true, env, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    previewServer = ownNodeProcess(child, { label: 'Auth production preview' });
    let startError: Error | undefined;
    child.once('error', (error) => {
      startError = error;
    });
    const preview = `http://127.0.0.1:${port}`;
    // Production Pages calls Auth behind the same origin. Keep the preview's public Host
    // so its server function validates the browser Origin and reaches this issuer route.
    issuer = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === '/registration-page') {
          const headers = { 'cache-control': 'no-store' };
          if (
            request.method !== 'GET' ||
            url.search ||
            request.headers.get('origin') !== origin ||
            request.headers.get('sec-fetch-site') === 'cross-site' ||
            request.headers.has('authorization')
          )
            return Response.json({ error: 'unavailable' }, { status: 403, headers });
          const page = await readRegistrationPage({
            readSession: async () => new Response(null, { status: 401 }),
            passwordLimits: async () => ({ minLength: 8, maxLength: 128 }),
            verificationConfigured: true,
          });
          return Response.json(page, { headers });
        }
        url.host = new URL(preview).host;
        return fetch(new Request(url, request), { redirect: 'manual' });
      },
    });
    const origin = issuer.url.origin;
    const deadline = Date.now() + 150_000;
    for (;;) {
      if (startError) throw startError;
      if (child.exitCode !== null || child.signalCode !== null)
        throw new Error(`preview exited with ${child.signalCode ?? child.exitCode}: ${previewServer.diagnostics()}`);
      try {
        const response = await fetch(`${preview}/login`, { signal: AbortSignal.timeout(60_000) });
        await response.text();
        if (response.status === 200) return origin;
      } catch {}
      if (Date.now() > deadline) throw new Error(`preview did not serve /login: ${previewServer.diagnostics()}`);
      await Bun.sleep(500);
    }
  })());
}

function nonce(policy: string | null): string {
  expect(policy).not.toBeNull();
  const value = /'nonce-([^']+)'/.exec(policy!)?.[1];
  expect(value).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  expect(Buffer.from(value!, 'base64').length).toBe(16);
  return value!;
}

function directives(policy: string) {
  return Object.fromEntries(
    policy.split(';').map((part) => {
      const [key, ...values] = part.trim().split(/\s+/);
      return [key, values];
    }),
  );
}

async function page(locale = 'en') {
  browser ??= await chromium.launch();
  const context = await browser.newContext({ extraHTTPHeaders: { 'accept-language': locale } });
  await context.addInitScript(() => {
    const state = window as unknown as { violations: string[] };
    state.violations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      state.violations.push(`${event.effectiveDirective}: ${event.blockedURI}`);
    });
  });
  await context.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.turnstile = {
      ready(callback) { callback(); },
      render(element, options) {
        element.dataset.action = options.action;
        element.dataset.language = options.language;
        window.addEventListener('offline-turnstile-complete', () => options.callback('offline-turnstile-token'), { once: true });
        return 'offline-widget';
      },
      reset() {}, remove() {}
    };`,
    }),
  );
  // Supply the other unauthenticated browser Auth responses used by this preview.
  await context.route(/\/(session|sessions|consent\/[^/?]+)(\?|$)/, (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: '{"error":"unauthorized"}',
    }),
  );
  return context.newPage();
}

afterAll(
  () =>
    cleanupAll([
      { label: 'Auth browser', run: () => browser?.close() },
      { label: 'Auth preview issuer', run: () => issuer?.stop(true) },
      { label: 'Auth production preview', run: () => previewServer?.close() },
    ]),
  20_000,
);

test(
  'the production preview serves every Auth page with a fresh nonce and the standard security headers',
  async () => {
    const origin = await site();
    const seen = new Set<string>();
    for (const path of authUiPagePaths) {
      await Promise.all(
        ['GET', 'GET', 'HEAD'].map(async (method) => {
          const response = await fetch(`${origin}${path}`, { method, redirect: 'manual' });
          expect(response.status, `${method} ${path}`).toBe(200);
          const policy = response.headers.get('content-security-policy');
          const value = nonce(policy);
          expect(seen.has(value)).toBe(false);
          seen.add(value);
          expect(directives(policy!)).toEqual({
            'default-src': ["'self'"],
            'script-src': [`'nonce-${value}'`, "'strict-dynamic'", 'https://challenges.cloudflare.com'],
            'style-src': ["'self'", `'nonce-${value}'`],
            'style-src-attr': ["'unsafe-inline'"],
            'img-src': ["'self'", 'data:'],
            'connect-src': ["'self'"],
            'frame-src': ['https://challenges.cloudflare.com'],
            'form-action': ["'self'"],
            'base-uri': ["'none'"],
            'object-src': ["'none'"],
            'frame-ancestors': ["'none'"],
            'upgrade-insecure-requests': [],
          });
          expect(response.headers.get('cache-control')).toBe('private, no-store');
          expect(response.headers.get('referrer-policy')).toBe('no-referrer');
          expect(response.headers.get('permissions-policy')).toBe(
            'camera=(), microphone=(), geolocation=(), payment=(), usb=(), publickey-credentials-get=(self), publickey-credentials-create=(self)',
          );
          expect(response.headers.get('x-content-type-options')).toBe('nosniff');
          expect(response.headers.get('x-frame-options')).toBe('DENY');
          expect(response.headers.get('cross-origin-opener-policy')).toBe('same-origin');
          expect(response.headers.get('strict-transport-security')).toBeNull();
          const html = await response.text();
          if (method === 'HEAD') expect(html).toBe('');
          else {
            const scripts = [...html.matchAll(/<script\b([^>]*)>/g)];
            expect(scripts.length).toBeGreaterThan(0);
            for (const script of scripts) expect(script[1]).toContain(`nonce="${value}"`);
          }
        }),
      );
    }
    const { securityHeaders } = await import('../src/security/headers.ts');
    const request = new Request('https://auth.rezics.test/login');
    expect(securityHeaders(request, 'test').get('strict-transport-security')).toBe(
      'max-age=31536000; includeSubDomains',
    );
    expect(directives(securityHeaders(request, 'test', true).get('content-security-policy')!)['connect-src']).toEqual([
      "'self'",
      'wss://auth.rezics.test',
    ]);
  },
  timeout,
);

test(
  'Auth pages leak no referrer and are never cached',
  async () => {
    const origin = await site();
    const tab = await page();
    try {
      await tab.route(`${origin}/referrer-probe`, (route) =>
        route.fulfill({ contentType: 'text/html', body: 'probe' }),
      );
      for (const path of browserPaths) {
        const response = await tab.goto(`${origin}${path}?client_id=private&state=secret`, {
          waitUntil: 'networkidle',
        });
        expect(response!.headers()['cache-control']).toBe('private, no-store');
        expect(response!.headers()['referrer-policy']).toBe('no-referrer');
        await tab.evaluate(() => {
          const link = document.createElement('a');
          link.href = '/referrer-probe';
          link.textContent = 'referrer probe';
          document.body.appendChild(link);
        });
        const request = tab.waitForRequest(`${origin}/referrer-probe`);
        await tab.getByRole('link', { name: 'referrer probe', exact: true }).click();
        expect((await request).headers()['referer']).toBeUndefined();
      }
    } finally {
      await tab.context().close();
    }
  },
  timeout,
);

test(
  "Auth pages render and hydrate across locales without policy violations, including sign-up's Turnstile",
  async () => {
    const origin = await site();
    for (const locale of locales) {
      const tab = await page(locale);
      try {
        for (const path of browserPaths) {
          const response = await tab.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
          expect(response!.status()).toBe(200);
          nonce(response!.headers()['content-security-policy'] ?? null);
          await tab.locator('html[data-hydrated]').waitFor();
          expect(await tab.locator('html').getAttribute('lang')).toBe(locale);
          expect(await tab.getByRole('heading').count()).toBeGreaterThan(0);
          if (path === '/signup') {
            await tab.locator('#signup-switch-method').click();
            const widget = tab.locator('.auth-signup-turnstile > [data-action="signup"]');
            await widget.waitFor({ state: 'attached' });
            expect(await widget.getAttribute('data-language')).toBe(locale);
            expect(await tab.locator(`script[src="${turnstileUrl}"]`).count()).toBe(1);
            const fields = [
              ['#signup-handle', 'reader'],
              ['#signup-email', 'reader@example.test'],
              ['#signup-password', 'correct horse battery staple'],
              ['#signup-confirm-password', 'correct horse battery staple'],
            ] as const;
            for (const [field, value] of fields) await tab.locator(field).fill(value);
            let submissions = 0;
            await tab.route(`${origin}/signup`, (route) => {
              if (route.request().method() !== 'POST') return route.fallback();
              submissions++;
              return route.abort();
            });
            const submit = tab.locator('#signup-form button[type="submit"]');
            await submit.click();
            const missingToken = tab.locator('#signup-turnstile-error');
            await missingToken.waitFor({ state: 'visible' });
            expect(submissions).toBe(0);
            await tab.evaluate(() => window.dispatchEvent(new Event('offline-turnstile-complete')));
            await missingToken.waitFor({ state: 'hidden' });
            expect(await submit.isEnabled()).toBe(true);
            for (const [field] of fields) await tab.locator(field).fill('');
            await tab.unroute(`${origin}/signup`);
          }
          expect(await tab.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
        }
      } finally {
        await tab.context().close();
      }
    }
    const tab = await page();
    try {
      await tab.route(`${origin}/login`, async (route) => {
        const response = await route.fetch();
        const html = await response.text();
        await route.fulfill({ response, body: html.replace('</head>', '<script>window.__injected=1</script></head>') });
      });
      await tab.goto(`${origin}/login`, { waitUntil: 'networkidle' });
      await tab.locator('html[data-hydrated]').waitFor();
      expect(await tab.evaluate(() => (window as unknown as { __injected?: number }).__injected)).toBeUndefined();
      expect(await tab.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([
        'script-src-elem: inline',
      ]);
    } finally {
      await tab.context().close();
    }
  },
  timeout,
);

test(
  'passkey ceremonies stay allowed by the permissions policy',
  async () => {
    const origin = await site();
    const tab = await page();
    try {
      await tab.goto(`${origin}/security`, { waitUntil: 'networkidle' });
      expect(
        await tab.evaluate(() => {
          const policy = (document as unknown as { featurePolicy: { allowsFeature: (name: string) => boolean } })
            .featurePolicy;
          return ['publickey-credentials-get', 'publickey-credentials-create'].map((name) =>
            policy.allowsFeature(name),
          );
        }),
      ).toEqual([true, true]);
    } finally {
      await tab.context().close();
    }
  },
  timeout,
);

test(
  'assets and unknown paths keep their own answers',
  async () => {
    const origin = await site();
    const asset = await fetch(`${origin}/auth-assets/rezics-mark.svg`);
    expect(asset.status).toBe(200);
    expect(asset.headers.get('content-type')).toContain('image/svg+xml');
    expect(await asset.text()).toContain('<svg');
    expect(asset.headers.has('content-security-policy')).toBe(false);
    for (const path of ['/auth-assets/missing.js', '/unknown', '/login-other', '/signup/nested', '/en/login']) {
      const response = await fetch(`${origin}${path}`);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('Not Found');
      expect(response.headers.has('content-security-policy')).toBe(false);
      expect(response.headers.has('referrer-policy')).toBe(false);
      expect(response.headers.has('permissions-policy')).toBe(false);
    }
  },
  timeout,
);
