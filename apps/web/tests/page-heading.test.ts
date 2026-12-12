import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import {
  interfaceRealmAddress,
  interfaceRealmDiscussionThreads,
  interfaceRealmTitle,
} from '../src/kernel/fake/realm-home-interface';
import { threadHref } from '../src/threads/thread-href';
import { chromium, type Browser, type Page } from 'playwright';

const timeout = 300_000;
const errorId = '0192f3a0-6c1e-7b2a-9d4e-000000000097';
const closedId = '0192f3a0-6c1e-7b2a-9d4e-000000000098';
const recorded = createStoryRecordedKernelFetch();

function problem(status: number, code: string) {
  return Response.json(
    {
      type: `https://rezics.com/problems/${code}`,
      title: code,
      status,
      code,
      retryable: false,
      effect_status: status === 403 ? 'not_applied' : 'not_applicable',
      request_id: randomUUID(),
    },
    { status, headers: { 'content-type': 'application/problem+json', 'cache-control': 'no-store' } },
  );
}

const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === `/v1/realms/${errorId}`) return problem(500, 'internal_error');
    if (pathname === `/v1/realms/${closedId}`) return problem(403, 'platform_closed');
    return recorded(request);
  },
});

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: fake.url.origin,
      AUTH_ISSUER: '',
      WEBSITE_CLIENT_ID: '',
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

let browser: Browser | undefined;
async function open(path: string): Promise<Page> {
  const origin = await site();
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${origin}${path}`, { waitUntil: 'load' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  return page;
}

afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  await server?.stop();
});

test(
  'the Realm and discussion each have one main heading naming the current destination',
  async () => {
    const thread = interfaceRealmDiscussionThreads[0]!;
    for (const [path, title] of [
      [`/en/realms/by-address/${interfaceRealmAddress}`, interfaceRealmTitle],
      [`/en${threadHref(thread)}`, thread.title],
    ] as const) {
      const page = await open(path);
      try {
        const heading = page.locator('main').getByRole('heading', { level: 1 });
        expect(await heading.count()).toBe(1);
        expect((await heading.textContent())?.trim()).toBe(title);
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test(
  'the not-found, error and not-open-yet pages say what happened and offer the home page and search',
  async () => {
    for (const { path, heading, message } of [
      {
        path: '/en/missing',
        heading: 'Page not found',
        message: 'The page you requested could not be found.',
      },
      {
        path: `/en/realms/${errorId}`,
        heading: 'Something went wrong',
        message: 'We could not load this page. You can try again or choose another destination.',
      },
      {
        path: `/en/realms/${closedId}`,
        heading: 'Not open yet',
        message: 'This part of REZICS is not open yet.',
      },
    ]) {
      const page = await open(path);
      try {
        const main = page.locator('main');
        expect((await main.getByRole('heading', { level: 1 }).textContent())?.trim()).toBe(heading);
        expect(await main.innerText()).toContain(message);
        const hrefs = await main
          .getByRole('link')
          .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')));
        const paths = hrefs.map((href) => (href ? new URL(href, page.url()).pathname.replace(/\/$/, '') : ''));
        expect(paths).toContain('/en');
        expect(paths).toContain('/en/search');
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);
