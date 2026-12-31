import { browserIssuer, json } from './support/browser-issuer';
import { afterAll, expect, test } from 'bun:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { closeAccountMenu, openAccountMenu } from './support/account-menu';

import { createFakeKernelFetch, createStoryRecordedKernelFetch } from '../src/kernel/fake.ts';
import { interfaceRealmDiscussionThreads } from '../src/kernel/fake/realm-home-interface';
import generalSearch from '../src/kernel/recorded/search.json';
import { threadHref } from '../src/threads/thread-href';
import fixtures from '../src/kernel/fixtures.json';
import { download } from '../src/media/download.ts';
import type { MediaEnv } from '../src/media/index.ts';
import { securityHeaders } from '../src/security/headers.ts';

const app = join(import.meta.dir, '..');
const timeout = 300_000;
const sessionCookie = '__Host-rezics_session';
const hostile = '<script>window.__x=1</script>';
const subjectId = fixtures.subjects[0]!.id;
let hostileLabel = false;
const kernel = createFakeKernelFetch(fixtures);
const recorded = createStoryRecordedKernelFetch();

const { fake, clientEnv } = await browserIssuer(async (request, url) => {
  if (url.pathname.startsWith('/v1/threads/') || url.pathname === '/v1/subjects:search') return recorded(request);
  if (url.pathname.includes(':authorizeDownload'))
    return json({
      allowed: true,
      key: 'media',
      sha256: 'a'.repeat(64),
      mediaType: 'text/plain',
      byteCount: 5,
      publicCache: false,
      cacheControl: 'private, no-store',
    });
  const response = await kernel(request);
  if (hostileLabel && url.pathname === `/v1/subjects/${subjectId}`) {
    const body = await response.json();
    body.subject.labels.en = hostile;
    return json(body);
  }
  if (hostileLabel && request.method === 'POST' && url.pathname === '/v1/pages:read') {
    const requestBody = (await request.clone().json()) as { target?: { subject?: unknown } };
    if (requestBody.target?.subject === subjectId) {
      const body = (await response.json()) as {
        reads?: Record<string, { body?: { subject?: { id?: unknown; labels?: Record<string, string> } } }>;
      };
      for (const read of Object.values(body.reads ?? {})) {
        const subject = read.body?.subject;
        if (subject?.id === subjectId && subject.labels) subject.labels.en = hostile;
      }
      return json(body);
    }
  }
  return response;
});

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

let child: ChildProcess | undefined;
let started: Promise<string> | undefined;
let browser: Browser | undefined;

// The documented command, pointed at the fake through the environment it reads in development.
function site(): Promise<string> {
  started ??= (async () => {
    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;
    let output = '';
    const keep = (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-8000);
    };
    const env = {
      ...process.env,
      NODE_ENV: 'production',
      KERNEL_ORIGIN: fake.url.origin,
      AUTH_ISSUER: `${fake.url.origin}/auth`,
      ...clientEnv,
      PUBLIC_ORIGIN: origin,
      SITE_ORIGINS: origin,
      INTERACTIVE_RENDERER_ORIGIN: `http://localhost:${port}`,
    };
    const build = spawn('bun', ['run', 'build'], { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe'] });
    build.stdout!.on('data', keep);
    build.stderr!.on('data', keep);
    const code = await new Promise<number | null>((resolve) => build.once('exit', resolve));
    if (code !== 0) throw new Error(`production build failed: ${output}`);
    child = spawn(
      'bun',
      ['x', '--no-install', 'vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      {
        cwd: app,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env,
      },
    );
    child.stdout!.on('data', keep);
    child.stderr!.on('data', keep);
    const deadline = Date.now() + 150_000;
    for (;;) {
      if (child.exitCode !== null) throw new Error(`preview server exited with ${child.exitCode}:\n${output}`);
      try {
        const response = await fetch(`${origin}/en`, { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
        if (response.status < 500) return origin;
      } catch {}
      if (Date.now() > deadline) throw new Error(`preview server did not serve /en in time:\n${output}`);
      await Bun.sleep(500);
    }
  })();
  return started;
}

async function page(signedIn = false): Promise<Page> {
  const origin = await site();
  browser ??= await chromium.launch();
  const context = await browser.newContext();
  await context.addInitScript(() => {
    const state = window as unknown as { violations: string[] };
    state.violations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      state.violations.push(`${event.effectiveDirective}: ${event.blockedURI}`);
    });
  });
  const page = await context.newPage();
  if (signedIn) {
    await page.goto(`${origin}/auth/sign-in?return_to=/en`);
    await page.locator('html[data-hydrated]').waitFor();
    expect((await context.cookies()).some((cookie) => cookie.name === sessionCookie)).toBe(true);
    await openAccountMenu(page);
    await page.locator('form[action="/auth/sign-out"]').waitFor({ state: 'attached' });
    expect(await page.locator('form[action="/auth/sign-out"]').count()).toBe(1);
    await closeAccountMenu(page);
  }
  return page;
}

function nonce(policy: string | null): string {
  expect(policy).not.toBeNull();
  const value = /'nonce-([^']+)'/.exec(policy!)?.[1];
  expect(value).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  expect(Buffer.from(value!, 'base64').length).toBe(16);
  return value!;
}

afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  if (child?.pid)
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {}
});

test(
  "the built site's pages hydrate under a nonce-based content security policy with no violations",
  async () => {
    const origin = await site();
    const searchEntry = `/en/search?q=${encodeURIComponent(generalSearch.query)}`;
    const thread = threadHref(interfaceRealmDiscussionThreads[0]!);
    for (const signedIn of [false, true]) {
      const tab = await page(signedIn);
      try {
        for (const path of ['/en', `/en/subjects/${subjectId}`, searchEntry, `/en${thread}`]) {
          const response = await tab.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
          expect(response!.status()).toBe(200);
          nonce(response!.headers()['content-security-policy'] ?? null);
          await tab.locator('html[data-hydrated]').waitFor();
          if (path === searchEntry) {
            const results = tab.locator('[data-search-page] [data-search-results]');
            for (const book of generalSearch.subjects)
              await results.getByRole('link', { name: book.labels.en, exact: true }).waitFor();
          }
          expect(await tab.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
        }
      } finally {
        await tab.context().close();
      }
    }
  },
  timeout,
);

test(
  'every page response carries a fresh nonce, and only nonced scripts run',
  async () => {
    const origin = await site();
    const seen = new Set<string>();
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        const response = await fetch(`${origin}/en`);
        const value = nonce(response.headers.get('content-security-policy'));
        const html = await response.text();
        const scripts = [...html.matchAll(/<script\b([^>]*)>/g)];
        expect(scripts.length).toBeGreaterThan(0);
        for (const script of scripts) expect(script[1]).toContain(`nonce="${value}"`);
        expect(seen.has(value)).toBe(false);
        seen.add(value);
      }),
    );
    hostileLabel = true;
    const tab = await page();
    try {
      await tab.goto(`${origin}/en/subjects/${subjectId}`, { waitUntil: 'networkidle' });
      await tab.locator('html[data-hydrated]').waitFor();
      expect(await tab.getByRole('heading', { name: hostile, exact: true }).count()).toBe(1);
      expect(await tab.locator('main script').count()).toBe(0);
      expect(await tab.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined();
      expect(await tab.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
      // Inject parser-inserted HTML, rather than evaluate(), which bypasses CSP in Playwright.
      await tab.route('**/en', async (route) => {
        const response = await route.fetch();
        const html = await response.text();
        await route.fulfill({ response, body: html.replace('</head>', '<script>window.__x=1</script></head>') });
      });
      await tab.goto(`${origin}/en`, { waitUntil: 'networkidle' });
      await tab.locator('html[data-hydrated]').waitFor();
      expect(await tab.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined();
      expect(await tab.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([
        'script-src-elem: inline',
      ]);
    } finally {
      hostileLabel = false;
      await tab.context().close();
    }
  },
  timeout,
);

test('only the curator page editor route relaxes styles, and nothing else', async () => {
  const { securityHeaders } = await import('../src/security/headers.ts');
  const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'];
  const policyAt = (path: string) =>
    securityHeaders(new Request(`https://rezics.test${path}`), 'test', `${fake.url.origin}/auth`).get(
      'content-security-policy',
    )!;
  const strictPolicy = policyAt('/en');
  const relaxedPolicy = strictPolicy.replace("style-src 'self' 'nonce-test'", "style-src 'self' 'unsafe-inline'");
  expect(relaxedPolicy).not.toBe(strictPolicy);

  for (const locale of locales) {
    for (const suffix of ['', '/', '/nested/deeper'])
      expect(policyAt(`/${locale}/curate/presentation${suffix}`)).toBe(relaxedPolicy);

    for (const path of [
      `/${locale}`,
      `/${locale}/curate`,
      `/${locale}/curate/presentationx`,
      `/${locale}/curate/presentationx/nested`,
      `/${locale}/x/curate/presentation`,
    ])
      expect(policyAt(path)).toBe(strictPolicy);
  }
});

test(
  'the policy admits exactly the outside origins the site uses',
  async () => {
    const origin = await site();
    const action = `http://localhost:${new URL(origin).port}/launch`;
    const response = await fetch(`${origin}/en`);
    const policy = response.headers.get('content-security-policy');
    const value = nonce(policy);
    const directives = Object.fromEntries(
      policy!
        .split(';')
        .map((part) => part.trim().split(/\s+/))
        .map(([key, ...values]) => [key, values]),
    );
    expect(directives).toEqual({
      'default-src': ["'self'"],
      'script-src': [`'nonce-${value}'`, "'strict-dynamic'", 'https://challenges.cloudflare.com'],
      'style-src': ["'self'", `'nonce-${value}'`],
      'style-src-attr': ["'unsafe-inline'"],
      'img-src': ["'self'", 'blob:', 'data:'],
      'media-src': ["'self'", 'blob:'],
      'worker-src': ["'self'"],
      'connect-src': ["'self'"],
      'frame-src': ['https://challenges.cloudflare.com', 'https://www.youtube-nocookie.com/embed/', action],
      'form-action': ["'self'", fake.url.origin, action],
      'base-uri': ["'none'"],
      'object-src': ["'none'"],
      'frame-ancestors': ["'none'"],
      'upgrade-insecure-requests': [],
    });
  },
  timeout,
);

test(
  'a routed page can post to the isolated frame and receive a sandboxed refusal without a CSP violation',
  async () => {
    const origin = await site();
    const tab = await page();
    try {
      await tab.goto(origin + '/en');
      await tab.locator('html[data-hydrated]').waitFor();
      await tab.evaluate(
        (action) => {
          const frame = document.createElement('iframe');
          frame.name = 'visit-' + crypto.randomUUID();
          frame.setAttribute('sandbox', 'allow-scripts');
          document.body.append(frame);
          window.addEventListener('message', (event) => {
            if (event.source !== frame.contentWindow || event.origin !== 'null' || event.data?.visit !== frame.name)
              return;
            frame.dataset.signal = event.data.type;
          });
          const form = document.createElement('form');
          form.method = 'POST';
          form.target = frame.name;
          form.action = action;
          const ticket = document.createElement('input');
          ticket.name = 'ticket';
          ticket.type = 'hidden';
          ticket.value = 'a'.repeat(43);
          form.append(ticket);
          document.body.append(form);
          form.submit();
          form.remove();
        },
        `http://localhost:${new URL(origin).port}/launch`,
      );
      await tab.locator('iframe[data-signal="rezics.interactive.failed"]').waitFor({ state: 'attached' });
      expect(await tab.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
    } finally {
      await tab.context().close();
    }
  },
  timeout,
);

test(
  'pages send HSTS, nosniff, referrer and permissions policies, and refuse framing',
  async () => {
    const origin = await site();
    for (const path of ['/en', '/en/no-such-page']) {
      const response = await fetch(`${origin}${path}`);
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(response.headers.get('permissions-policy')).toBe(
        'camera=(self), microphone=(), geolocation=(self), payment=(), usb=()',
      );
      expect(response.headers.get('cross-origin-opener-policy')).toBe('same-origin');
      expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(response.headers.get('strict-transport-security')).toBeNull();
    }
    const { securityHeaders } = await import('../src/security/headers.ts');
    const headers = securityHeaders(new Request('https://rezics.test/en'), 'test', `${fake.url.origin}/auth`);
    expect(headers.get('strict-transport-security')).toBe('max-age=31536000; includeSubDomains');
    expect(headers.get('permissions-policy')).toContain('camera=()');
    const tab = await page();
    try {
      await tab.route('**/frame-parent', (route) =>
        route.fulfill({ contentType: 'text/html', body: `<iframe src="${origin}/en"></iframe>` }),
      );
      await tab.goto(`${origin}/frame-parent`, { waitUntil: 'networkidle' });
      expect(tab.frames().some((frame) => frame.url() === `${origin}/en`)).toBe(false);
    } finally {
      await tab.context().close();
    }
  },
  timeout,
);

test('routed pages can open a Gallery player while standalone documents retain their frame policy', () => {
  const subject = '/en/subjects/7d4360c6-45a1-4811-959a-7b634386a0e5/sample-game';
  for (const path of ['/en/search', subject, `${subject}/gallery`]) {
    const request = new Request('https://rezics.test' + path);
    const routed = securityHeaders(request, 'nonce', '', false, 'app').get('content-security-policy')!;
    const standalone = securityHeaders(request, 'nonce', '').get('content-security-policy');
    expect(routed).toContain('frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com/embed/;');
    expect(standalone).toEqual(routed.replace(' https://www.youtube-nocookie.com/embed/', ''));
  }
});

test('media downloads keep their own sandbox policy', async () => {
  const object = { size: 5, body: new Blob(['hello']).stream() };
  const env = {
    KERNEL_ORIGIN: fake.url.origin,
    MEDIA: { head: async () => object, get: async () => object },
  } as unknown as MediaEnv;
  for (const method of ['GET', 'HEAD']) {
    const response = await download(
      new Request('https://rezics.test/media/file/original', { method }),
      'file',
      'original',
      env,
    );
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  }
});
