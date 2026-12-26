import { startDevServer } from './support/dev-server.ts';
import { chromium, type Browser, type BrowserContext } from 'playwright';
import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';
import type { FeedItem, FeedPage } from '../src/features/pages/home-feed-read.ts';
import { sessionQueryKey } from '../src/reader/lifetime/contract.ts';
import { cleanupAll, withCleanup } from './support/server-custody.ts';
import { waitForPersonalRead } from './session-token';

const app = join(import.meta.dir, '..');
const timeout = 300_000;
const scopes = ['follow:list', 'library_entry:list', 'progress_session:list', 'subject:search'];
const locales = ['en', 'ja'] as const;

const website = await websiteIssuer(scopes);

const json = (body: unknown, status = 200, problem = false) =>
  Response.json(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      ...(problem ? { 'content-type': 'application/problem+json' } : {}),
    },
  });

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
type ContinueItem = Extract<FeedItem, { source: 'continue' }>;
type Entry = Pick<ContinueItem['continue'], 'state' | 'lastActivityAt'> & {
  subject: ContinueItem['summary'];
};
const stampAt = (minute: number) => new Date(Date.UTC(2026, 3, 2, 0, minute)).toISOString();
function entry(n: number, state: Entry['state'], minute: number, label: string): Entry {
  return {
    state,
    lastActivityAt: stampAt(minute),
    subject: {
      id: id(n),
      type: 'book',
      types: ['book'],
      label: { value: label, language: 'en' },
      creativeWork: true,
      cover: null,
    },
  };
}

function showcase(): Entry[] {
  return [
    entry(21, 'in_progress', 10, 'Oldest read'),
    entry(22, 'planned', 50, 'Only planned'),
    entry(23, 'in_progress', 30, 'Newest read'),
    entry(24, 'completed', 40, 'Already finished'),
    entry(25, 'in_progress', 20, 'Middle read'),
  ];
}
function crowded(): Entry[] {
  return Array.from({ length: 9 }, (_, index) => entry(100 + index, 'in_progress', index + 1, `Crowded ${index + 1}`));
}

const discoverySubject = entry(10, null, 0, 'Public discovery').subject;
const discovery: FeedItem = {
  id: `semantic:${discoverySubject.id}`,
  source: 'discovery',
  key: { owner: 'semantic', kind: 'book', route: 402, id: discoverySubject.id },
  occurredAt: null,
  summary: { ...discoverySubject, about: { language: 'en', revision: { postId: id(301), revisionId: id(302) } } },
  destination: { kind: 'subject', id: discoverySubject.id, title: 'Public discovery' },
};

function continueItem({ subject, state, lastActivityAt }: Entry): ContinueItem {
  const subjectId = subject.id;
  return {
    id: `continue:${subjectId}`,
    source: 'continue',
    key: { owner: 'semantic', kind: subject.type, route: 402, id: subjectId },
    occurredAt: lastActivityAt,
    summary: subject,
    destination: { kind: 'subject', id: subjectId, title: subject.label?.value ?? null },
    continue: {
      subjectId,
      state,
      lastActivityAt,
      subject,
      activeProgressSession:
        subjectId === id(23)
          ? {
              id: id(230),
              subjectId,
              versionSubjectId: null,
              mode: 'cursor_position',
              unit: 'page',
              total: null,
              amount: null,
              locator: 'Chapter 3',
              position: null,
              completedUnitCount: 0,
              state: 'active',
              revision: 1,
              startedAt: lastActivityAt,
              completedAt: null,
            }
          : null,
    },
  };
}

let entries = showcase();
let failContinue = false;
let continueAdmitted = true;
const kernelReads: { method: string; path: string; query: string; authorization: string | null }[] = [];
const continueSelections: string[][] = [];

function problem(status: number, code: string) {
  return {
    type: `https://rezics.com/problems/${code}`,
    title: code,
    status,
    code,
    retryable: false,
    effect_status: 'not_applicable',
    request_id: randomUUID(),
  };
}
function reset(next = showcase()) {
  kernelReads.length = 0;
  continueSelections.length = 0;
  entries = next;
  failContinue = false;
  continueAdmitted = true;
}

const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure')
      return json({
        admitted: ['feed_item.list', ...(continueAdmitted ? ['personal_library', 'reading_progress'] : [])],
      });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const authorization = request.headers.get('authorization');
    kernelReads.push({ method: request.method, path: url.pathname, query: url.search, authorization });
    if (request.method !== 'GET' || url.pathname !== '/v1/feedItems') return json(problem(404, 'not_found'), 404, true);
    if (authorization && !website.actor(request)) return json(problem(401, 'invalid_credentials'), 401, true);
    const personal = authorization !== null;
    if (personal && !continueAdmitted) return json(problem(403, 'platform_closed'), 403, true);

    // Model the native Home response at the HTTP boundary, including its bounded Continue lane.
    const continued =
      personal && !failContinue
        ? entries
            .filter((item) => item.state === 'in_progress')
            .sort((left, right) => right.lastActivityAt.localeCompare(left.lastActivityAt))
            .slice(0, 6)
            .map(continueItem)
        : [];
    if (personal) continueSelections.push(continued.map((item) => item.continue.subjectId));
    return json({
      feedItems: [...continued.slice(0, 1), discovery, ...continued.slice(1)],
      next: null,
      asOf: stampAt(60),
      sources: {
        discovery: 'ready',
        following: personal ? 'ready' : 'not_requested',
        continue: !personal ? 'not_requested' : failContinue ? 'unavailable' : 'ready',
      },
    } satisfies FeedPage);
  },
});

class SuiteRetiredError extends Error {
  constructor(label: string) {
    super(`${label} stopped because Home Continue suite teardown started`);
    this.name = 'SuiteRetiredError';
  }
}

type PendingSuiteOperation = { label: string; settled: Promise<void> };
type LateSuiteResource = { label: string; close: () => Promise<void> };
type SuiteCleanupAction = Parameters<typeof cleanupAll>[0][number];

class SuiteLifetime {
  private retiring = false;
  private cleanupFinished = false;
  private readonly pending = new Set<PendingSuiteOperation>();
  private readonly lateResources = new Set<LateSuiteResource>();
  private readonly lateFailures: unknown[] = [];
  private readonly retainedCleanups = new Set<SuiteCleanupAction>();

  get retired() {
    return this.retiring;
  }

  retire() {
    this.retiring = true;
  }

  assertActive(label: string) {
    if (this.retiring) throw new SuiteRetiredError(label);
  }

  run<T>(label: string, operation: () => T | PromiseLike<T>): Promise<T> {
    return this.observe(label, operation);
  }

  acquire<T>(
    label: string,
    acquire: () => T | PromiseLike<T>,
    adopt: (resource: T) => void,
    close: (resource: T) => Promise<void>,
  ): Promise<T> {
    return this.observe(label, acquire, adopt, (resource) => this.closeLate(label, resource, close));
  }

  retainCleanup(label: string, close: () => Promise<void>, timeoutMs = 5000) {
    let action: SuiteCleanupAction;
    let closing: Promise<void> | undefined;
    action = {
      label,
      timeoutMs,
      run: () => {
        closing ??= Promise.resolve()
          .then(close)
          .then(() => {
            this.retainedCleanups.delete(action);
          });
        return closing;
      },
    };
    this.retainedCleanups.add(action);
    return () => this.retainedCleanups.delete(action);
  }

  cleanupActions(): SuiteCleanupAction[] {
    return [...this.retainedCleanups];
  }

  private observe<T>(
    label: string,
    start: () => T | PromiseLike<T>,
    adopt?: (resource: T) => void,
    closeLate?: (resource: T) => Promise<void>,
  ): Promise<T> {
    this.assertActive(label);
    const record: PendingSuiteOperation = { label, settled: Promise.resolve() };
    this.pending.add(record);
    const observed = Promise.resolve()
      .then(() => {
        this.assertActive(label);
        return start();
      })
      .then(async (resource) => {
        if (this.retiring) {
          if (closeLate) await closeLate(resource);
          throw new SuiteRetiredError(label);
        }
        adopt?.(resource);
        return resource;
      });
    record.settled = observed.then(
      () => {
        this.pending.delete(record);
      },
      (error) => {
        this.pending.delete(record);
        if (this.retiring && !(error instanceof SuiteRetiredError)) this.recordLateFailure(label, error);
      },
    );
    void observed.catch(() => {});
    return observed;
  }

  private async closeLate<T>(label: string, resource: T, close: (resource: T) => Promise<void>) {
    const retained: LateSuiteResource = { label, close: () => close(resource) };
    this.lateResources.add(retained);
    try {
      await cleanupAll([{ label: `Home Continue late ${label}`, run: retained.close, timeoutMs: 5000 }]);
      this.lateResources.delete(retained);
    } catch (error) {
      throw new Error(`Home Continue late ${label} cleanup failed`, { cause: error });
    }
  }

  async settlePending() {
    await Promise.all([...this.pending].map(({ settled }) => settled));
    if (this.lateFailures.length > 0)
      throw new AggregateError(this.lateFailures, 'Home Continue late setup or acquisition failed');
    if (this.lateResources.size > 0)
      throw new AggregateError(
        [...this.lateResources].map(({ label }) => new Error(`Home Continue still owns late ${label}`)),
        'Home Continue late resources remain unsettled',
      );
    if (this.retainedCleanups.size > 0)
      throw new AggregateError(
        [...this.retainedCleanups].map(({ label }) => new Error(`Home Continue still owns ${label}`)),
        'Home Continue retained cleanup remains unsettled',
      );
  }

  pendingDiagnostics() {
    return [
      ...[...this.pending].map(({ label }) => `pending ${label}`),
      ...[...this.lateResources].map(({ label }) => `late ${label}`),
      ...[...this.retainedCleanups].map(({ label }) => `retained ${label}`),
    ].join('; ');
  }

  finishCleanup() {
    this.cleanupFinished = true;
  }

  private recordLateFailure(label: string, error: unknown) {
    const failure = new Error(`Home Continue ${label} failed after teardown began`, { cause: error });
    this.lateFailures.push(failure);
    if (this.cleanupFinished) console.error(failure);
  }
}

const suiteLifetime = new SuiteLifetime();

function retireSuite(lifetime: SuiteLifetime, label: string, actions: Parameters<typeof cleanupAll>[0]) {
  lifetime.retire();
  return cleanupAll([
    ...lifetime.cleanupActions(),
    ...actions,
    { label: `${label} pending startup and setup`, run: () => lifetime.settlePending(), timeoutMs: 8000 },
  ])
    .catch((error) => {
      const pending = lifetime.pendingDiagnostics();
      if (!pending) throw error;
      throw new AggregateError(
        [error, new Error(`${label} retained resources remain: ${pending}`)],
        `${label} cleanup did not settle`,
      );
    })
    .finally(() => lifetime.finishCleanup());
}

function startWithPort<T>(
  lifetime: SuiteLifetime,
  label: string,
  getPort: () => Promise<number>,
  launch: (port: number) => T | PromiseLike<T>,
): Promise<T> {
  return lifetime.run(label, async () => {
    const port = await getPort();
    lifetime.assertActive(`${label} launch after port resolution`);
    return launch(port);
  });
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

let browser: Promise<Browser> | undefined;
const browsers = new Set<Browser>();
const contexts = new Set<BrowserContext>();
const browserClosures = new WeakMap<Browser, Promise<void>>();
const contextClosures = new WeakMap<BrowserContext, Promise<void>>();

function closeBrowser(browser: Browser): Promise<void> {
  const existing = browserClosures.get(browser);
  if (existing) return existing;
  const closing = cleanupAll([{ label: 'Home Continue browser', run: () => browser.close(), timeoutMs: 5000 }]).then(
    () => {
      browsers.delete(browser);
    },
  );
  browserClosures.set(browser, closing);
  return closing;
}

function closeContext(context: BrowserContext): Promise<void> {
  const existing = contextClosures.get(context);
  if (existing) return existing;
  const closing = cleanupAll([
    { label: 'Home Continue browser context', run: () => context.close(), timeoutMs: 5000 },
  ]).then(() => {
    contexts.delete(context);
  });
  contextClosures.set(context, closing);
  return closing;
}

// The documented command, pointed at the fake through the environment it reads in development.
let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: fake.url.origin,
      AUTH_ISSUER: `${fake.url.origin}/auth`,
      ...website.clientEnv,
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

function launchBrowser(): Promise<Browser> {
  suiteLifetime.assertActive('Home Continue browser launch');
  browser ??= suiteLifetime.acquire(
    'Home Continue browser launch',
    () => chromium.launch(),
    (browser) => browsers.add(browser),
    closeBrowser,
  );
  return browser;
}

function createContext(browser: Browser, options: Parameters<Browser['newContext']>[0], label: string) {
  return suiteLifetime.acquire(
    label,
    () => browser.newContext(options),
    (context) => contexts.add(context),
    closeContext,
  );
}

let aliceAuth: ReturnType<typeof website.signIn> | undefined;
const alice = async () => {
  suiteLifetime.assertActive('Home Continue shared sign-in');
  aliceAuth ??= suiteLifetime.run('Home Continue sign-in setup', async () => {
    const origin = await site();
    suiteLifetime.assertActive('Home Continue sign-in request');
    const auth = await website.signIn(origin, '/en', 'alice', () =>
      suiteLifetime.assertActive('Home Continue sign-in response'),
    );
    suiteLifetime.assertActive('Home Continue OpenID callback response');
    return auth;
  });
  return aliceAuth;
};

async function readHome(
  locale: string,
  options: { cookie?: string; width?: number; result?: 'ready' | 'closed'; continued?: 'ready' | 'unavailable' } = {},
) {
  let context: BrowserContext | undefined;
  return suiteLifetime.run('Home Continue page setup', async () =>
    withCleanup(async () => {
      const origin = await site();
      suiteLifetime.assertActive('Home Continue page browser launch');
      const sharedBrowser = await launchBrowser();
      const { cookie, width = 1280, result = 'ready', continued = 'ready' } = options;
      context = await createContext(
        sharedBrowser,
        { viewport: { width, height: 844 }, hasTouch: width < 768 },
        'Home Continue page context acquisition',
      );
      if (cookie) {
        await context.addCookies([
          { name: session, value: cookie, domain: new URL(origin).hostname, path: '/', secure: true, httpOnly: true },
        ]);
        suiteLifetime.assertActive('Home Continue page cookie setup');
      }
      const page = await context.newPage();
      suiteLifetime.assertActive('Home Continue page creation');
      const response = await page.goto(`${origin}/${locale}`, { waitUntil: 'domcontentloaded' });
      suiteLifetime.assertActive('Home Continue page navigation');
      await waitForPersonalRead(page, [...sessionQueryKey]);
      suiteLifetime.assertActive('Home Continue session readiness');
      const feed = page.locator(
        `[data-home-feed-mounted="true"][data-home-feed-state="${result}"][aria-busy="false"]` +
          (cookie && result === 'ready' ? `[data-feed-source-state~="continue:${continued}"]` : ''),
      );
      await feed.waitFor();
      await page.waitForLoadState('networkidle');
      suiteLifetime.assertActive('Home Continue feed readiness');
      const items = await feed.locator('[data-feed-source]').evaluateAll((items) =>
        items.map((item) => {
          const title = item.querySelector('[data-content-item-slot="title"]');
          const progress = item.querySelector('[data-feed-progress]');
          const subject = item.querySelector('[data-slot="list-row-link"]');
          const bounds = item.getBoundingClientRect();
          return {
            source: item.getAttribute('data-feed-source'),
            title: title?.textContent?.trim(),
            subject: subject?.getAttribute('href'),
            progress: progress?.textContent?.trim(),
            top: bounds.top,
            bottom: bounds.bottom,
            left: bounds.left,
            right: bounds.right,
          };
        }),
      );
      return {
        status: response!.status(),
        document: await response!.text(),
        items,
        scrollWidth: await page.evaluate(() => document.documentElement.scrollWidth),
      };
    }, [
      {
        label: 'Home Continue page context',
        run: () => (context ? closeContext(context) : undefined),
        timeoutMs: 6000,
      },
    ]),
  );
}

function feedReads() {
  return kernelReads.filter((call) => call.path === '/v1/feedItems');
}

function expectNoLibraryFanout() {
  expect(
    kernelReads.filter((call) => /^\/v1\/(?:pages:read|library|progressSessions|subjects)/.test(call.path)),
  ).toEqual([]);
}

afterAll(() =>
  retireSuite(suiteLifetime, 'Home Continue', [
    {
      label: 'Home Continue browser and contexts',
      timeoutMs: 12000,
      run: () =>
        withCleanup(
          () =>
            cleanupAll(
              [...contexts].map((context) => ({
                label: 'Home Continue browser context',
                run: () => closeContext(context),
                timeoutMs: 5000,
              })),
            ),
          [...browsers].map((browser) => ({
            label: 'Home Continue browser',
            run: () => closeBrowser(browser),
            timeoutMs: 5000,
          })),
        ),
    },
    { label: 'Home Continue fake API and OIDC listener', run: () => fake.stop(true), timeoutMs: 5000 },
    { label: 'Home Continue Vite process group', run: () => server?.stop(), timeoutMs: 7000 },
  ]),
);

test('Home Continue retirement fences late startup and closes late browser/context handles', async () => {
  const lifetime = new SuiteLifetime();
  const portStarted = deferred<void>();
  const pendingPort = deferred<number>();
  let viteLaunches = 0;
  const startup = startWithPort(
    lifetime,
    'fixture Vite startup',
    () => {
      portStarted.resolve();
      return pendingPort.promise;
    },
    async () => {
      viteLaunches += 1;
      return 'http://127.0.0.1:4173';
    },
  );
  await portStarted.promise;

  const browserStarted = deferred<void>();
  const pendingBrowser = deferred<{ name: string }>();
  let browserAdopted = false;
  let browserCloses = 0;
  const browser = lifetime.acquire(
    'fixture browser launch',
    () => {
      browserStarted.resolve();
      return pendingBrowser.promise;
    },
    () => {
      browserAdopted = true;
    },
    async () => {
      browserCloses += 1;
    },
  );
  await browserStarted.promise;

  const contextStarted = deferred<void>();
  const pendingContext = deferred<{ name: string }>();
  const resumeSetup = deferred<void>();
  const setupStarted = deferred<void>();
  let contextAdopted = 0;
  let contextClosed = 0;
  let setupContinued = false;
  const context = lifetime.acquire(
    'fixture page context acquisition',
    () => {
      contextStarted.resolve();
      return pendingContext.promise;
    },
    () => {
      contextAdopted += 1;
    },
    async () => {
      contextClosed += 1;
    },
  );
  const setup = lifetime.run('fixture page readiness', async () => {
    setupStarted.resolve();
    await resumeSetup.promise;
    lifetime.assertActive('fixture page navigation after retirement');
    setupContinued = true;
  });
  await Promise.all([contextStarted.promise, setupStarted.promise]);

  lifetime.retire();
  pendingPort.resolve(4173);
  pendingBrowser.resolve({ name: 'late browser' });
  pendingContext.resolve({ name: 'late context' });
  resumeSetup.resolve();
  await Promise.allSettled([startup, browser, context, setup]);
  await lifetime.settlePending();

  expect(viteLaunches).toBe(0);
  expect(browserAdopted).toBe(false);
  expect(browserCloses).toBe(1);
  expect(contextAdopted).toBe(0);
  expect(contextClosed).toBe(1);
  expect(setupContinued).toBe(false);
});

test(
  'signed-in Mixed Home preserves the Continue lane order and keeps private rows out of the document',
  async () => {
    const { session: cookie } = await alice();
    for (const locale of locales) {
      reset();
      const home = await readHome(locale, { cookie });
      expect(home.status).toBe(200);
      expect(home.document).toContain('Public discovery');
      expect(home.document).not.toContain('Newest read');
      expect(home.document).not.toContain(id(230));
      expect(home.items.map(({ source, title }) => [source, title])).toEqual([
        ['continue', 'Newest read'],
        ['discovery', 'Public discovery'],
        ['continue', 'Middle read'],
        ['continue', 'Oldest read'],
      ]);
      expect(home.items[0]!.subject).toContain(`/${locale}/subjects/${id(23)}/`);
      expect(home.items[0]!.progress).toBe('Chapter 3');
      expect(home.items.slice(1).every((item) => item.progress === undefined)).toBe(true);
    }
  },
  timeout,
);

test(
  'at phone width the bounded Mixed Home list flows vertically without page overflow',
  async () => {
    const { session: cookie } = await alice();
    reset(crowded());
    const home = await readHome('en', { cookie, width: 390 });
    expect(home.items.map(({ title }) => title)).toEqual([
      'Crowded 9',
      'Public discovery',
      'Crowded 8',
      'Crowded 7',
      'Crowded 6',
      'Crowded 5',
      'Crowded 4',
    ]);
    for (const [index, item] of home.items.entries()) {
      expect(item.left).toBeGreaterThanOrEqual(0);
      expect(item.right).toBeLessThanOrEqual(390);
      if (index > 0) expect(item.top).toBeGreaterThanOrEqual(home.items[index - 1]!.bottom);
    }
    expect(home.scrollWidth).toBeLessThanOrEqual(390);
  },
  timeout,
);

test(
  'signed-out and idle visitors see only discovery, and signed-out Home never reads a private lane',
  async () => {
    const { session: cookie } = await alice();
    for (const locale of locales) {
      reset();
      const out = await readHome(locale);
      expect(out.status).toBe(200);
      expect(out.items.map(({ source }) => source)).toEqual(['discovery']);
      expect(feedReads().map(({ authorization }) => authorization)).toEqual([null]);
      expect(continueSelections).toEqual([]);
      expectNoLibraryFanout();

      reset(showcase().filter((item) => item.state !== 'in_progress'));
      const idle = await readHome(locale, { cookie });
      expect(idle.status).toBe(200);
      expect(idle.items.map(({ source }) => source)).toEqual(['discovery']);
      expect(continueSelections).toEqual([[]]);
    }
  },
  timeout,
);

test(
  'when the Continue lane fails, the same Mixed Home feed still renders public discovery',
  async () => {
    const { session: cookie } = await alice();
    reset();
    failContinue = true;
    const home = await readHome('en', { cookie, continued: 'unavailable' });
    expect(home.status).toBe(200);
    expect(home.items.map(({ source }) => source)).toEqual(['discovery']);
    expect(continueSelections).toEqual([[]]);
    expect(feedReads()).toHaveLength(2);
    expectNoLibraryFanout();
  },
  timeout,
);

test(
  'when private feed admission is closed, Home surfaces the refusal without reading Continue',
  async () => {
    const { session: cookie } = await alice();
    reset();
    continueAdmitted = false;
    const home = await readHome('en', { cookie, result: 'closed' });
    expect(home.status).toBe(200);
    expect(home.document).toContain('Public discovery');
    expect(home.items).toEqual([]);
    expect(continueSelections).toEqual([]);
    expect(feedReads()).toHaveLength(2);
    expectNoLibraryFanout();
  },
  timeout,
);

test(
  'Home reads one public page and one session-bound mixed page without separate owner reads',
  async () => {
    const { session: cookie, access } = await alice();
    reset(crowded());
    const home = await readHome('en', { cookie });
    expect(home.status).toBe(200);
    expect(feedReads()).toEqual([
      { method: 'GET', path: '/v1/feedItems', query: '?stream=home&limit=20', authorization: null },
      {
        method: 'GET',
        path: '/v1/feedItems',
        query: '?stream=home&limit=20',
        authorization: `Bearer ${access}`,
      },
    ]);
    expect(continueSelections).toEqual([[id(108), id(107), id(106), id(105), id(104), id(103)]]);
    expectNoLibraryFanout();
  },
  timeout,
);
