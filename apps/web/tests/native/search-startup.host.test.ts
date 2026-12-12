import { createHash, randomUUID } from 'node:crypto';
import { expect } from 'bun:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { requestLanguages } from '../../src/kernel/languages.ts';
import { discoveryRequest } from '../../src/search/search-request.ts';
import { searchLoaderDeps } from '../../src/search/search-params.ts';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { problemCode } from './book-catalogue-browser.ts';
import { prepareBookCatalogueSearch } from './book-catalogue-journey-fixture.ts';
import { startCompressedPreview } from './compressed-assets.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('production Search startup');
const matrix = process.env.NATIVE_WEB_STARTUP_MATRIX === '1';
const registration = matrix && process.env.NATIVE_WEB_REGISTRATION_MATRIX === '1';
const replays = matrix && process.env.NATIVE_WEB_STARTUP_REPLAY === '1' ? 8 : 0;
const titles = { en: 'Nightfall', 'zh-Hant': '星河入夢' };
const network = { offline: false, latency: 40, downloadThroughput: 10_000_000 / 8, uploadThroughput: 2_000_000 / 8 };
const shell = '[data-shell-header-search]';
const field = shell + ' input[name="q"]';
const hydrated = 'html[data-hydrated]';
let stack: NativeWebStack;
let browser: Browser;
let auth: NativeAuthStack;
let subjectId: string;
let compressed: ReturnType<typeof startCompressedPreview>;
const assets: Partial<Record<'js' | 'css', string>> = {};

/** Check the actual production Worker outside timed visits, including paths adjacent to the static asset rule. */
async function cacheProof() {
  if (!assets.js || !assets.css) throw new Error('Missing compiled assets from Home');
  for (const [kind, address] of [
    ['js', assets.js],
    ['css', assets.css],
    ['unversioned', '/favicon.svg'],
    ['missing', '/assets/rezics-never-emitted-Bh77f3Nf.js'],
    ['public', '/en'],
  ] as const) {
    const response = await stack.request(address);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const header = response.headers.get('cache-control');
    const fingerprinted = kind === 'js' || kind === 'css';
    const observation = {
      kind,
      status: response.status,
      header,
      bytes: bytes.byteLength,
      ...(fingerprinted && { address, sha256: createHash('sha256').update(bytes).digest('hex') }),
    };
    console.info('search-startup-cache', JSON.stringify(observation));
    if (fingerprinted) {
      expect(response.status).toBe(200);
      expect(header).toBe('public, max-age=31536000, immutable');
      expect(bytes.byteLength).toBeGreaterThan(0);
      expect(response.headers.has('set-cookie')).toBe(false);
    } else {
      expect(header?.includes('immutable') ?? false).toBe(false);
      if (kind === 'missing') {
        expect(response.status).toBe(302);
        expect(header).toContain('no-store');
      } else expect(response.status).toBe(200);
    }
  }
}

async function discoverySample(locale: keyof typeof titles, phase?: string, authorization?: string) {
  const response = await stack.kernel('/v1/subjects:search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(authorization && { authorization }) },
    body: JSON.stringify(discoveryRequest(searchLoaderDeps({ q: titles[locale] }), requestLanguages(locale))),
  });
  const body = (await response.json()) as { hits?: { key: { id: string } }[] };
  const ready = response.ok && body.hits?.some((hit) => hit.key.id === subjectId) === true;
  const sample = stack.kernelRequests().findLast((request) => request.url === '/v1/subjects:search');
  const result = { locale, ready, status: response.status, problem: problemCode(body), ...sample?.discovery };
  if (phase) console.info('search-startup-discovery', JSON.stringify({ phase, ...result }));
  return result;
}

/** Registration changes the public population. Keep the existing-member trial and the mutation clock independent. */
async function registrationRecovery() {
  const existing = await stack.authPersona('alice', 'renew');
  let authorization = existing.authorization;
  const before = await discoverySample('zh-Hant', 'before-registration');
  const member = await discoverySample('zh-Hant', 'before-registration-member', authorization);
  if (!before.ready || !member.ready) return 'initial-query-unavailable';

  // Use the native account workflow. No browser route, cookie, extra Search or prior login for the new reader.
  const start = performance.now();
  await stack.authPersona('bob');
  const published = performance.now();
  const intervalMs = 10_000;
  const limit = 120;
  const observations = [];
  let stable = 0;
  let refreshed = start;
  for (let i = 0; i <= limit; i++) {
    const scheduled = published + i * intervalMs;
    const remaining = scheduled - performance.now();
    if (remaining > 0) await Bun.sleep(remaining);
    if (performance.now() - refreshed >= 180_000) {
      authorization = (await stack.authPersona('alice', 'renew')).authorization;
      refreshed = performance.now();
    }
    const atMs = performance.now() - published;
    const guest = await discoverySample('zh-Hant');
    const reader = await discoverySample('zh-Hant', undefined, authorization);
    const observation = {
      atMs,
      finishedMs: performance.now() - published,
      guest: {
        ready: guest.ready,
        status: guest.status,
        problem: guest.problem,
        elapsedMs: guest.elapsedMs,
        stage: guest.stages?.at(-1),
      },
      member: {
        ready: reader.ready,
        status: reader.status,
        problem: reader.problem,
        elapsedMs: reader.elapsedMs,
        stage: reader.stages?.at(-1),
      },
    };
    observations.push(observation);
    stable = guest.ready && reader.ready ? stable + 1 : 0;
    console.info('search-startup-registration', JSON.stringify({ i, ...observation }));
    if (stable === 3) break;
  }
  const recovered = stable === 3;
  const ready = recovered ? observations.at(-3) : undefined;
  console.info(
    'search-startup-registration-summary',
    JSON.stringify({
      registrationMs: published - start,
      intervalMs,
      pairs: observations.length,
      stable,
      recovered,
      firstStableMs: ready?.finishedMs,
      confirmedMs: observations.at(-1)?.finishedMs,
      refused: observations.filter(({ guest, member }) => !guest.ready || !member.ready).length,
    }),
  );
  return recovered ? 'recovered' : 'unrecovered';
}

// The search fixture is ready only once the ordinary public page and the discovery index agree on its identity.
nativeBeforeAll(lifecycle, 720_000, async () => {
  if (matrix) await prepareNativeAuthMessages();
  await prepareBookCatalogueSearch();
  stack = await startNativeWebStack({ bundledClient: true, mixedDiscovery: true, observeDiscovery: true });
  // The first lookup registers a native account. Create it with the rest of this public population,
  // so signing in below exercises an existing reader without a simultaneous unrelated registration.
  if (matrix) await stack.authPersona('alice');
  for (let i = 0; i < 12; i++) {
    const labels = i === 0 ? titles : { en: `Volume ${i}`, 'zh-Hant': `卷冊 ${i}` };
    const response = await stack.kernel(
      '/v1/subjects',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(randomUUID()) },
        body: JSON.stringify({ type: 'schema:Book', labels }),
      },
      'editor',
    );
    expect(response.status).toBe(201);
    const result = (await response.json()) as { subject: { id: string } };
    if (i === 0) subjectId = result.subject.id;
  }
  const pending = new Set(Object.keys(titles) as (keyof typeof titles)[]);
  const started = performance.now();
  const deadline = started + 180_000;
  type Probe = { round: number; locale: string; elapsedMs: number; status: number | null; ready: boolean };
  const probes: Probe[] = [];
  let attempts = 0;
  try {
    while (pending.size && performance.now() < deadline) {
      attempts++;
      for (const locale of pending) {
        const start = performance.now();
        const probe: Probe = { round: attempts, locale, elapsedMs: 0, status: null, ready: false };
        probes.push(probe);
        try {
          const result = await discoverySample(locale, attempts % 20 === 1 ? 'preparation' : undefined);
          probe.status = result.status;
          probe.ready = result.ready;
          if (probe.ready) pending.delete(locale);
        } finally {
          probe.elapsedMs = performance.now() - start;
        }
      }
      if (pending.size) await Bun.sleep(500);
    }
  } finally {
    const elapsedMs = performance.now() - started;
    for (let start = 0; start < probes.length; start += 32)
      console.info('search-startup-probes', JSON.stringify({ start, probes: probes.slice(start, start + 32) }));
    console.info('search-startup-ready', JSON.stringify({ attempts, pending: [...pending], elapsedMs, probes: probes.length }));
  }
  expect([...pending]).toEqual([]);
  // The public feed and Discovery projections advance independently. A missing feed is recorded as a failed
  // Home sample without suppressing the independent Books or signed-in Search actions.
  const feedDeadline = performance.now() + 30_000;
  for (let i = 0; ; i++) {
    const start = (await stack.sampleKernelRequests()).length;
    const home = await stack.request('/en');
    const html = await home.text();
    const ready = home.ok && html.includes('data-feed-id=');
    const done = ready || performance.now() >= feedDeadline;
    if (!i || done) {
      const feed = (await stack.sampleKernelRequests()).slice(start).find((r) => r.url.startsWith('/v1/feedItems'));
      console.info(
        'search-startup-feed',
        JSON.stringify({
          attempt: i + 1,
          status: home.status,
          ready,
          catalogue: html.includes('id="home-catalogue"'),
          feedStatus: feed?.responseStatus,
          problem: problemCode(feed?.failure?.body),
        }),
      );
    }
    if (done) break;
    await Bun.sleep(2000);
  }
  browser = await chromium.launch();
  lifecycle.register({ label: 'Search Chromium', close: () => browser.close() });
  if (matrix) {
    compressed = startCompressedPreview(stack.web);
    lifecycle.register({ label: 'Search compression comparison', close: compressed.close });
    auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
  }
  console.info('search-startup-browser', JSON.stringify({ version: browser.version(), network, cpuThrottle: 1 }));
});
nativeAfterAll(lifecycle, 180_000);

type Trial = {
  path: 'home' | 'books';
  device: 'desktop' | 'phone';
  member: boolean;
  input: 'early' | 'ready' | 'enter' | 'none';
  locale: keyof typeof titles;
  compression?: 'gzip';
};
type Marks = {
  hydration?: number;
  lcp?: number;
  overflow: boolean;
  compositionStart: number;
  compositionEnd: number;
  submits: number;
  submittedAt?: number;
  resultFrame?: number;
  focus?: number;
  firstInput?: number;
  firstPaint?: number;
  shifts: number;
};
declare global {
  interface Window {
    searchStartup: Marks;
  }
}

async function instrument(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', network);
  await page.addInitScript(
    ({ selector, target }) => {
      const marks: Marks = (window.searchStartup = {
        overflow: false,
        compositionStart: 0,
        compositionEnd: 0,
        submits: 0,
        shifts: 0,
      });
      performance.setResourceTimingBufferSize(4096);
      performance.addEventListener('resourcetimingbufferfull', () => {
        marks.overflow = true;
      });
      // Timestamp the first frame with the exact visible result separately from Playwright's polling.
      // An early native GET replaces the time origin, so retain the browser's cross-document clock.
      let framePending = false;
      const result = new MutationObserver(() => {
        if (framePending || (!marks.submits && !location.hash.startsWith('#search'))) return;
        if (!document.querySelector(target)) return;
        framePending = true;
        requestAnimationFrame(() => {
          framePending = false;
          const visible = Array.from(document.querySelectorAll(target)).some(
            (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible',
          );
          if (!visible) return;
          marks.resultFrame = performance.timeOrigin + performance.now();
          result.disconnect();
        });
      });
      result.observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['hidden', 'class'],
      });
      const observer = new MutationObserver(() => {
        if (!document.documentElement?.hasAttribute('data-hydrated')) return;
        marks.hydration = performance.now();
        observer.disconnect();
      });
      observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-hydrated'] });
      new PerformanceObserver((list) => {
        marks.lcp = list.getEntries().at(-1)?.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const raw of list.getEntries()) {
          const entry = raw as PerformanceEntry & { hadRecentInput: boolean; value: number };
          if (!entry.hadRecentInput) marks.shifts += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
      for (const name of ['focusin', 'compositionstart', 'compositionend', 'input', 'submit']) {
        document.addEventListener(
          name,
          (event) => {
            if (!(event.target instanceof Element) || !event.target.closest(selector)) return;
            if (name === 'focusin' && event.target.matches('input')) marks.focus ??= performance.now();
            if (name === 'compositionstart') marks.compositionStart++;
            if (name === 'compositionend') marks.compositionEnd++;
            if (name === 'submit') {
              marks.submits++;
              marks.submittedAt ??= performance.now();
            }
            if (name !== 'input' || marks.firstInput !== undefined) return;
            marks.firstInput = performance.now();
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                marks.firstPaint = performance.now();
              }),
            );
          },
          true,
        );
      }
    },
    { selector: shell, target: `[data-search-overlay-results] a[href*="/subjects/${encodeURIComponent(subjectId)}/"]` },
  );
  return cdp;
}

async function sample(page: Page) {
  return page.evaluate((selector) => {
    const marks = window.searchStartup;
    const all = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((entry) =>
      /\.m?js$/.test(new URL(entry.name).pathname),
    );
    const entries = all.filter((entry) => entry.responseEnd <= (marks.hydration ?? 0));
    const scripts = all.filter((entry) => entry.startTime >= (marks.submittedAt ?? Infinity));
    const delivery = (items: PerformanceResourceTiming[]) => ({
      reused: items.filter((entry) => entry.transferSize === 0 && entry.encodedBodySize > 0).length,
      headerOnly: items.filter((entry) => entry.transferSize === 300 && entry.encodedBodySize > 0).length,
      end: items.reduce((latest, entry) => Math.max(latest, entry.responseEnd), 0),
    });
    const module = (pattern: RegExp) => {
      const match = scripts.find((entry) => pattern.test(new URL(entry.name).pathname));
      if (!match || marks.submittedAt === undefined) return;
      return {
        start: match.startTime - marks.submittedAt,
        end: match.responseEnd - marks.submittedAt,
        bytes: match.encodedBodySize,
        status: match.responseStatus,
      };
    };
    const results = document.querySelector('[data-search-overlay-results]');
    const input = document.querySelector<HTMLInputElement>(selector);
    return {
      ...marks,
      sampledAt: performance.timeOrigin + performance.now(),
      ...(marks.submittedAt !== undefined && {
        submittedScripts: {
          count: scripts.length,
          delivery: delivery(scripts),
          bytes: scripts.reduce((total, entry) => total + entry.encodedBodySize, 0),
          transfer: scripts.reduce((total, entry) => total + entry.transferSize, 0),
          refused: scripts
            .filter((entry) => entry.responseStatus >= 400)
            .map((entry) => entry.responseStatus)
            .slice(0, 8),
          overlay: module(/\/search-overlay-[\w-]+\.js$/),
          page: module(/\/search-(?!overlay-)[\w-]{8}\.js$/),
        },
      }),
      resultRows: results?.querySelectorAll('a[href*="/subjects/"]').length,
      recovery: !!results?.querySelector('[data-search-recovery], [data-search-input-first]'),
      loading: !!results?.querySelector('[data-search-results][aria-busy]'),
      results: !!results?.querySelector('[data-search-results]'),
      query: new URLSearchParams(location.hash.split('?')[1]).get('q'),
      observedPath: location.pathname,
      observedLocale: document.documentElement.lang,
      laterScripts: all.length - entries.length,
      laterBytes: all
        .filter((entry) => entry.responseEnd > (marks.hydration ?? 0))
        .reduce((total, entry) => total + entry.encodedBodySize, 0),
      ttfb: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).responseStart,
      scripts: entries.length,
      delivery: delivery(entries),
      encoded: entries.reduce((total, entry) => total + entry.encodedBodySize, 0),
      transfer: entries.reduce((total, entry) => total + entry.transferSize, 0),
      decoded: entries.reduce((total, entry) => total + entry.decodedBodySize, 0),
      focused: input === document.activeElement,
      value: input?.value,
      signedIn: !!document.getElementById('account-menu-button'),
    };
  }, field);
}

// Keep index intervals through the final drain. No extra request or wait in the user action.
const intervals: { start: number; stop: number; intent?: number; result?: number }[] = [];

async function observe(context: BrowserContext, trial: Trial, visit: number) {
  const page = await context.newPage();
  const cdp = await instrument(page);
  const locator = page.locator(field);
  const phone = trial.device === 'phone';
  const text = titles[trial.locale];
  const errors: string[] = [];
  const requestsBefore = (await stack.sampleKernelRequests()).length;
  const interval: (typeof intervals)[number] = { start: requestsBefore, stop: requestsBefore };
  const report: Record<string, unknown> = { ...trial, visit, ok: false };
  const step = (stage: string) => {
    report.stage = stage;
  };
  page.on('pageerror', (error) => errors.push(error.name));
  // Classify failures without retaining request URLs, console bodies or credentials.
  const faults: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error' || faults.length >= 12) return;
    const diagnosis = message
      .text()
      .match(
        /Minified React error #\d+|ChunkLoadError|(?:Type|Syntax|Reference|Range)Error|Content Security Policy|Failed to fetch dynamically imported module/,
      );
    faults.push(diagnosis?.[0] ?? 'console-error');
  });
  page.on('requestfailed', (request) => {
    if (faults.length >= 12 || !['script', 'document', 'fetch'].includes(request.resourceType())) return;
    const failure = request.failure()?.errorText.match(/net::ERR_[A-Z_]+/)?.[0] ?? 'transport';
    faults.push(request.resourceType() + '-' + failure);
  });
  let navigations = 0;
  let nativeSubmits = 0;
  page.on('request', (request) => {
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
    navigations++;
    const target = new URL(request.url());
    if (target.pathname.endsWith('/search') && target.searchParams.get('q') === text) nativeSubmits++;
  });
  const measurements = async () => {
    await page.locator(hydrated).waitFor({ state: 'attached', timeout: 60_000 });
    if (trial.member) await page.locator('#account-menu-button').waitFor({ state: 'attached', timeout: 15_000 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const timing = await sample(page);
    Object.assign(report, timing);
    if (timing.overflow || timing.hydration === undefined || timing.signedIn !== trial.member)
      throw new Error('invalid browser sample');
    return timing;
  };
  try {
    step('document');
    const path = '/' + trial.locale + (trial.path === 'home' ? '' : '/books');
    const response = await page.goto(new URL(path, trial.compression ? compressed.origin : stack.web).href, {
      waitUntil: 'commit',
      timeout: 60_000,
    });
    if (response?.status() !== 200) throw new Error('document status ' + response?.status());
    report.documentCache = response.headers()['cache-control'];
    if (trial.member) expect(report.documentCache).toContain('no-store');
    if (trial.input === 'none') {
      const timing = await measurements();
      const pageReady =
        trial.path === 'home' ? '[data-home-feed-mounted=true] [data-feed-id]' : 'main [data-slot=book-catalogue]';
      await page.locator(pageReady).first().waitFor({ state: 'visible' });
      if (trial.path === 'home' && !trial.compression && !assets.js) {
        Object.assign(
          assets,
          await page.evaluate(() => {
            const paths = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
              .sort((a, b) => b.encodedBodySize - a.encodedBodySize)
              .map((entry) => new URL(entry.name).pathname);
            return {
              js: paths.find((path) => /^\/assets\/[^/]+-[\w-]{8}\.js$/.test(path)),
              css: paths.find((path) => /^\/assets\/[^/]+-[\w-]{8}\.css$/.test(path)),
            };
          }),
        );
      }
      report.ok =
        !!timing.scripts &&
        errors.length === 0 &&
        (!trial.compression || (timing.encoded > 0 && timing.encoded < timing.decoded));
      return report;
    }
    if (trial.input === 'ready') await measurements();
    step('tap');
    const target = page.locator(`${field}:visible, ${shell} .header-search-trigger:visible`).first();
    await target.waitFor({ state: 'visible', timeout: 30_000 });
    const box = await target.boundingBox();
    if (!box) throw new Error('missing visible Search');
    const { now, ready } = await page.evaluate(() => ({
      now: performance.now(),
      ready: !!window.searchStartup.hydration,
    }));
    report.tap = now;
    report.early = !ready;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    // The driver clock also spans a full native GET that replaces the document's timeline.
    const tapAt = performance.now();
    if (phone) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    step('focus');
    await page
      .waitForFunction((selector) => document.activeElement?.matches(selector), field, { timeout: 1_000 })
      .catch(() => {});
    if (!(await locator.evaluate((element) => element === document.activeElement))) {
      await measurements();
      return report;
    }
    step('compose');
    report.type = await page.evaluate(() => performance.now());
    if (trial.locale === 'zh-Hant') {
      await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
      if (trial.input === 'early') {
        const held = await measurements();
        report.held = held.value === text && held.focused && held.compositionStart === 1 && held.compositionEnd === 0;
      }
      await cdp.send('Input.insertText', { text });
    } else await page.keyboard.type(text);
    if (trial.input !== 'enter') await measurements();
    const draft = await sample(page);
    report.draft = draft;
    if (!draft.focused || draft.value !== text) return report;
    step('submit');
    const start = performance.now();
    report.tapToSubmissionMs = start - tapAt;
    interval.intent = Date.now();
    await page.keyboard.press('Enter');
    const result = page
      .locator(`[data-search-overlay-results] a[href*="/subjects/${encodeURIComponent(subjectId)}/"]:visible`)
      .first();
    const refused = page.locator(
      '[data-search-overlay-results] [data-search-recovery]:not([data-search-recovery="loading"]):visible',
    );
    await result.or(refused).first().waitFor({ state: 'visible', timeout: 30_000 });
    if (!(await result.isVisible())) {
      report.refusalMs = performance.now() - start;
      throw new Error('Search recovery ' + (await refused.first().getAttribute('data-search-recovery')));
    }
    const resultAt = performance.now();
    interval.result = Date.now();
    report.submissionMs = resultAt - start;
    report.tapToResultMs = resultAt - tapAt;
    const after = await sample(page);
    report.after = after;
    if (after.resultFrame !== undefined) report.submitIntentToResultFrameMs = after.resultFrame - draft.sampledAt;
    step('back');
    const back = performance.now();
    await page.goBack({ waitUntil: 'commit' });
    await page.waitForFunction(
      (path) =>
        location.pathname === path && !location.hash && !document.querySelector('[data-search-overlay-results]'),
      path,
    );
    report.backMs = performance.now() - back;
    report.ok =
      after.query === text &&
      (!trial.compression || (draft.encoded > 0 && draft.encoded < draft.decoded)) &&
      errors.length === 0 &&
      report.held !== false &&
      (trial.locale === 'en' || (draft.compositionStart === 1 && draft.compositionEnd === 1)) &&
      nativeSubmits + after.submits === 1;
    step('result');
  } catch (error) {
    report.error = error instanceof Error ? error.message.split('\n')[0] : 'unknown';
    report.final = await sample(page).catch(() => null);
    report.failure = await page
      .locator('[data-search-overlay-results]')
      .evaluateAll(
        (matches, expected) => {
          const panel = matches[0];
          return {
            elements: document.getElementsByTagName('*').length,
            bodyChildren: Array.from(document.body?.children ?? [], (item) => item.tagName).slice(0, 12),
            hydrated: document.documentElement.hasAttribute('data-hydrated'),
            header: !!document.querySelector('[data-shell-header-search]'),
            recovery: document.documentElement.hasAttribute('data-client-load-failed'),
            hasTarget: !!panel?.innerHTML.includes(expected.id),
            hasTitle: !!panel?.textContent?.includes(expected.title),
            slots: [
              ...new Set(
                Array.from(panel?.querySelectorAll('[data-slot]') ?? [], (node) => node.getAttribute('data-slot')),
              ),
            ].slice(0, 32),
            status: panel?.querySelector('[role=status]')?.textContent?.slice(0, 120),
          };
        },
        { id: subjectId, title: text },
      )
      .catch(() => null);
  } finally {
    const sampled = await stack.sampleKernelRequests();
    interval.stop = sampled.length;
    intervals.push(interval);
    const attempts = sampled
      .slice(requestsBefore)
      .filter(({ url, fixtureRequest }) => !fixtureRequest && url === '/v1/subjects:search');
    const searches = attempts.map(({ responseStatus }) => responseStatus);
    const serving = attempts.map(({ discovery, failure }) => ({ ...discovery, problem: problemCode(failure?.body) }));
    Object.assign(report, { navigations, nativeSubmits, searches, serving, errors, faults });
    const tag =
      trial.compression && trial.input !== 'none'
        ? 'search-startup-compressed'
        : visit > 2
          ? 'search-startup-replay'
          : 'search-startup-sample';
    console.info(tag, JSON.stringify(report));
    await page.close();
  }
  return report;
}

nativeTest(
  'the first Search tap and composition survive hydration and reach the intended Book',
  registration ? 2_520_000 : 1_200_000,
  async () => {
    const trials: Trial[] = [];
    for (const path of ['home', 'books'] as const) {
      if (matrix)
        for (let i = 0; i < 3; i++)
          trials.push({ path, device: 'desktop', member: false, input: 'none', locale: 'en' });
      if (matrix)
        for (let i = 0; i < 3; i++)
          trials.push({ path, device: 'desktop', member: false, input: 'none', locale: 'en', compression: 'gzip' });
      for (const device of ['phone', 'desktop'] as const) {
        const core: Trial = { path, device, member: false, input: 'early', locale: 'zh-Hant' };
        if (path === 'home' || matrix) trials.push(core);
        if (matrix)
          trials.push(
            { ...core, member: true },
            { ...core, input: 'ready' },
            { ...core, input: 'enter', locale: 'en' },
          );
      }
    }
    const samples: Record<string, unknown>[] = [];
    const compressedActions = replays
      ? trials
          .filter(({ input, member }) => input === 'early' && !member)
          .map((trial) => ({ ...trial, compression: 'gzip' as const }))
      : [];
    console.info('search-startup-plan', JSON.stringify({ trials, repeat: matrix, replays, compressedActions }));
    const signIn = [];
    let observedLogin = false;
    for (const trial of [...trials, ...compressedActions]) {
      const phone = trial.device === 'phone';
      const options = {
        viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 850 },
        isMobile: phone,
        hasTouch: phone,
      };
      const context = trial.member
        ? await auth.newContext('alice', options)
        : await browser.newContext({ ...options, reducedMotion: 'reduce', colorScheme: 'light' });
      try {
        if (trial.member) {
          if (!observedLogin) signIn.push((await discoverySample(trial.locale, 'before-sign-in')).ready);
          const journey = await auth.signIn('alice', { context, sessionOnly: true });
          await journey.continueOnPage().close();
          if (!observedLogin) signIn.push((await discoverySample(trial.locale, 'after-sign-in')).ready);
          observedLogin = true;
          const source = await context.newPage();
          const cdp = await context.newCDPSession(source);
          await cdp.send('Network.clearBrowserCache');
          await source.close();
        }
        samples.push(await observe(context, trial, 1));
        if (matrix && trial.input !== 'none') samples.push(await observe(context, trial, 2));
        // Additional warm-cache replays are separate from the matched cold/repeat pairs.
        if (trial.path === 'home' && !phone && !trial.member && !trial.compression && trial.input === 'early')
          for (let i = 0; i < replays; i++) samples.push(await observe(context, trial, i + 3));
      } finally {
        await context.close();
      }
    }
    if (matrix) {
      await stack.syncKernelRequests();
      const rows = stack.kernelRequests();
      let covered = 0;
      for (const [index, interval] of intervals.entries()) {
        const requests = rows.slice(interval.start, interval.stop).flatMap((row) => {
          if (row.fixtureRequest || row.url !== '/v1/subjects:search') return [];
          const attempt = row.discoveryAttempt;
          let phase = 'unclassified';
          if (attempt && interval.intent !== undefined) {
            phase = 'waiting';
            if (attempt.received < interval.intent) phase = 'before-submit';
            else if (interval.result !== undefined && attempt.received >= interval.result) phase = 'after-result';
          }
          return [
            {
              phase,
              actor: attempt?.actor,
              sameAsPrevious: attempt?.repeat,
              hasText: attempt?.hasText,
              continuation: attempt?.continuation,
              status: row.responseStatus ?? null,
              ms: row.discovery?.elapsedMs,
            },
          ];
        });
        covered += requests.length;
        console.info('search-startup-settled', JSON.stringify({ index, requests }));
      }
      const total = rows.filter((row) => !row.fixtureRequest && row.url === '/v1/subjects:search').length;
      console.info('search-startup-outside', JSON.stringify({ total, covered, outside: total - covered }));
    }
    await stack.injectKernelFailureOnce({
      method: 'GET',
      path: '/v1/feedItems',
      status: 503,
      body: JSON.stringify({ code: 'dependency_unavailable' }),
    });
    const fallback = await stack.request('/en');
    const html = await fallback.text();
    const publicRecovery =
      fallback.ok && html.includes('id="home-catalogue"') && !html.includes('data-feed-source="continue"');
    console.info('search-startup-recovery', JSON.stringify({ status: fallback.status, publicRecovery }));
    const recovery = registration ? await registrationRecovery() : undefined;
    if (matrix) await cacheProof();
    expect({
      publicRecovery,
      signIn,
      recovery,
      failed: samples
        .filter((entry) => !entry.ok)
        .map(({ path, device, member, input, visit, stage, compression }) => ({
          path,
          device,
          member,
          input,
          visit,
          stage,
          compression,
        })),
    }).toEqual({
      publicRecovery: true,
      signIn: matrix ? [true, true] : [],
      recovery: registration ? 'recovered' : undefined,
      failed: [],
    });
  },
  lifecycle,
);
