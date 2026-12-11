import { randomUUID } from 'node:crypto';
import { expect } from 'bun:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { prepareBookCatalogueSearch } from './book-catalogue-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('production Search startup');
const matrix = process.env.NATIVE_WEB_STARTUP_MATRIX === '1';
const titles = { en: 'Nightfall', 'zh-Hant': '星河入夢' };
const network = { offline: false, latency: 40, downloadThroughput: 10_000_000 / 8, uploadThroughput: 2_000_000 / 8 };
const shell = '[data-shell-header-search]';
const field = shell + ' input[name="q"]';
const hydrated = 'html[data-hydrated]';
let stack: NativeWebStack;
let browser: Browser;
let auth: NativeAuthStack;
let subjectId: string;

// The search fixture is ready only once the ordinary public page and the discovery index agree on its identity.
nativeBeforeAll(lifecycle, 720_000, async () => {
  if (matrix) await prepareNativeAuthMessages();
  await prepareBookCatalogueSearch();
  stack = await startNativeWebStack({ bundledClient: true, mixedDiscovery: true });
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
  const deadline = performance.now() + 180_000;
  while (pending.size && performance.now() < deadline) {
    for (const locale of pending) {
      const discovery = await stack.kernel('/v1/subjects:search', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: titles[locale], languages: [locale], representation: 'discovery-v1', limit: 20 }),
      });
      const body = (await discovery.json()) as { hits?: { key: { id: string } }[] };
      if (discovery.ok && body.hits?.some((hit) => hit.key.id === subjectId)) pending.delete(locale);
    }
    if (pending.size) await Bun.sleep(500);
  }
  console.info('search-startup-ready', JSON.stringify({ pending: [...pending] }));
  expect([...pending]).toEqual([]);
  const home = await stack.request('/en');
  expect(home.status).toBe(200);
  expect((await home.text()).includes('data-feed-id=')).toBe(true);
  browser = await chromium.launch();
  lifecycle.register({ label: 'Search Chromium', close: () => browser.close() });
  if (matrix) auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
  console.info('search-startup-browser', JSON.stringify({ version: browser.version(), network, cpuThrottle: 1 }));
});
nativeAfterAll(lifecycle, 180_000);

type Trial = {
  path: 'home' | 'books';
  device: 'desktop' | 'phone';
  member: boolean;
  input: 'early' | 'ready' | 'enter' | 'none';
  locale: keyof typeof titles;
};
type Marks = {
  hydration?: number;
  lcp?: number;
  overflow: boolean;
  compositionStart: number;
  compositionEnd: number;
  submits: number;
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
  await page.addInitScript((selector) => {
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
          if (name === 'submit') marks.submits++;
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
  }, shell);
  return cdp;
}

async function sample(page: Page) {
  return page.evaluate((selector) => {
    const marks = window.searchStartup;
    const entries = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter(
      (entry) => /\.m?js$/.test(new URL(entry.name).pathname) && entry.responseEnd <= (marks.hydration ?? 0),
    );
    const input = document.querySelector<HTMLInputElement>(selector);
    return {
      ...marks,
      ttfb: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).responseStart,
      scripts: entries.length,
      encoded: entries.reduce((total, entry) => total + entry.encodedBodySize, 0),
      transfer: entries.reduce((total, entry) => total + entry.transferSize, 0),
      decoded: entries.reduce((total, entry) => total + entry.decodedBodySize, 0),
      focused: input === document.activeElement,
      value: input?.value,
      signedIn: !!document.getElementById('account-menu-button'),
    };
  }, field);
}

async function observe(context: BrowserContext, trial: Trial, visit: number) {
  const page = await context.newPage();
  const cdp = await instrument(page);
  const locator = page.locator(field);
  const phone = trial.device === 'phone';
  const text = titles[trial.locale];
  const errors: string[] = [];
  const report: Record<string, unknown> = { ...trial, visit, ok: false };
  const step = (stage: string) => {
    report.stage = stage;
  };
  page.on('pageerror', (error) => errors.push(error.name));
  let navigations = 0;
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations++;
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
    const response = await page.goto(new URL(path, stack.web).href, { waitUntil: 'commit', timeout: 60_000 });
    if (response?.status() !== 200) throw new Error('document status ' + response?.status());
    if (trial.input === 'none') {
      const timing = await measurements();
      const pageReady =
        trial.path === 'home' ? '[data-home-feed-mounted=true] [data-feed-id]' : 'main [data-slot=book-catalogue]';
      await page.locator(pageReady).first().waitFor({ state: 'visible' });
      report.ok = !!timing.scripts && errors.length === 0;
      return report;
    }
    if (trial.input === 'ready') await measurements();
    step('tap');
    const target = phone ? page.locator(shell + ' .header-search-trigger') : locator;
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
        report.held = held.value === text && held.focused;
      }
      await cdp.send('Input.insertText', { text });
    } else await page.keyboard.type(text);
    if (trial.input !== 'enter') await measurements();
    const draft = await sample(page);
    report.draft = draft;
    if (!draft.focused || draft.value !== text) return report;
    step('submit');
    const start = performance.now();
    await page.keyboard.press('Enter');
    const result = page
      .locator(`[data-search-overlay-results] a[href*="/subjects/${encodeURIComponent(subjectId)}"]`)
      .first();
    await result.waitFor({ state: 'visible', timeout: 30_000 });
    report.submissionMs = performance.now() - start;
    report.query = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('q');
    const after = await sample(page);
    report.after = after;
    report.ok =
      report.query === text &&
      errors.length === 0 &&
      report.held !== false &&
      (trial.locale === 'en' ||
        (draft.compositionStart === 1 && (draft.compositionEnd === 1 || draft.value === text))) &&
      (navigations > 1 || after.submits === 1);
    step('result');
  } catch (error) {
    report.error = error instanceof Error ? error.message.split('\n')[0] : 'unknown';
    report.final = await sample(page).catch(() => null);
  } finally {
    Object.assign(report, { navigations, errors });
    console.info('search-startup-sample', JSON.stringify(report));
    await page.close();
  }
  return report;
}

nativeTest(
  'the first Search tap and composition survive hydration and reach the intended Book',
  1_200_000,
  async () => {
    const trials: Trial[] = [];
    for (const path of ['home', 'books'] as const) {
      if (matrix)
        for (let i = 0; i < 3; i++)
          trials.push({ path, device: 'desktop', member: false, input: 'none', locale: 'en' });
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
    console.info('search-startup-plan', JSON.stringify({ trials, repeat: matrix }));
    for (const trial of trials) {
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
          const journey = await auth.signIn('alice', { context, sessionOnly: true });
          await journey.continueOnPage().close();
          const source = await context.newPage();
          const cdp = await context.newCDPSession(source);
          await cdp.send('Network.clearBrowserCache');
          await source.close();
        }
        samples.push(await observe(context, trial, 1));
        if (matrix && trial.input !== 'none') samples.push(await observe(context, trial, 2));
      } finally {
        await context.close();
      }
    }
    expect(
      samples
        .filter((entry) => !entry.ok)
        .map(({ path, device, member, input, visit, stage }) => ({ path, device, member, input, visit, stage })),
    ).toEqual([]);
  },
  lifecycle,
);
