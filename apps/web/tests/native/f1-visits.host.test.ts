import { expect } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { FeedPage } from '@rezics/client';
import type { BrowserContext, Locator, Page } from 'playwright';
import { grantOrdinaryOwnerActions } from '../../../../services/importer/src/dev-fixtures/seed/ordinary-owner-grants.ts';
import { questionRealmOwnerScopes } from '../../scripts/first-public-scope-fixture.ts';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/contract/global-context.ts';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { prepareLibraryContinue } from './library-directory-readiness.ts';
import { prepareLibraryEntryCreator } from './library-navigation-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { publishCharacterThread } from './linked-reading-fixture.ts';
import { followAndReturn } from './linked-reading-following.ts';
import { fixtureKey, nativeFollowingJson } from './native-following-fixture.ts';
import { trustAccount } from './publish-attachment-reply-fixture.ts';
import { prepareNativeWebSearch } from './search-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('Home and Following return');
const network = { offline: false, latency: 40, downloadThroughput: 10_000_000 / 8, uploadThroughput: 2_000_000 / 8 };
type View = { device: 'desktop' | 'phone'; member: boolean };
type Thread = Awaited<ReturnType<typeof publishCharacterThread>>;
const devices = ['phone', 'desktop'] as const;
let stack: NativeWebStack;
let auth: NativeAuthStack;
const emit = (kind: string, data: object) => console.info('feed-visit-' + kind, JSON.stringify(data));
const home = '[data-home-feed-mounted="true"]';
const route = '/v1/feedItems';
const timings: { start: number; sampledStart: number; stop: number; slot: number; pending: number[] }[] = [];
const signIns: { start: number; stop: number }[] = [];
const done = new Set<number>();
const plan: { mode: string; device: View['device']; visit: number; action: string }[] = [];
const actions = ['open-home', 'home-settled', 'following', 'next', 'previous', 'thread', 'thread-upvote',
  'back-to-voted-thread', 'same-thread', 'repeat-back'];
for (const device of devices) {
  for (const mode of ['guest', 'member']) for (const visit of [1, 2]) {
    for (const action of mode === 'guest' ? actions.slice(0, 2) : actions)
      plan.push({ mode, device, visit, action });
  }
  plan.push({ mode: 'early', device, visit: 3, action: 'first-intent' });
}
for (const action of ['open-home', 'home-settled', 'following', 'removed-thread', 'unfollow', 'back-after-removal'])
  plan.push({ mode: 'sparse', device: 'desktop', visit: 1, action });

async function contextFor({ device, member }: View) {
  const phone = device === 'phone';
  const context = await auth.newContext(member ? 'bob' : 'anonymous', {
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 850 },
    isMobile: phone,
    hasTouch: phone,
  });
  if (member) {
    await stack.authPersona('bob', 'renew');
    const start = (await stack.sampleKernelRequests()).length;
    try {
      // The callback can navigate before the setup page closes. A route without a
      // Home loader avoids an unrelated anonymous read before the timed opening.
      const journey = await auth.signIn('bob', { context, sessionOnly: true, returnTo: '/en/catalogue/new' });
      await journey.continueOnPage().close();
    } finally {
      signIns.push({ start, stop: (await stack.sampleKernelRequests()).length });
    }
  }
  const source = await context.newPage();
  const cdp = await context.newCDPSession(source);
  await cdp.send('Network.clearBrowserCache');
  await source.close();
  return context;
}

async function instrument(context: BrowserContext) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', network);
  page.setDefaultTimeout(35_000);
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(8192);
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        performance.measure('reading-task', { start: entry.startTime, duration: entry.duration });
    }).observe({ type: 'longtask', buffered: true });
    const observer = new MutationObserver(() => {
      if (!document.documentElement?.hasAttribute('data-hydrated')) return;
      performance.mark('reading-hydration');
      observer.disconnect();
    });
    observer.observe(document, { attributes: true, subtree: true, attributeFilter: ['data-hydrated'] });

    // Document-relative probe. No marks contain text, addresses, identifiers or input data.
    let last = '';
    const mark = (kind: number, detail: number[] = []) => {
      if (performance.getEntriesByName('feed-clock').length < 96)
        performance.mark('feed-clock', { detail: [kind, ...detail] });
    };
    const sample = () => {
      const root = document.querySelector('[data-home-feed-mounted="true"]');
      if (!root) {
        if (last) mark(6);
        last = '';
        return;
      }
      const buttons = root.querySelectorAll('nav button[aria-pressed]');
      const following = buttons[1];
      const busy = root.getAttribute('aria-busy') === 'true';
      const row = [Number(busy), Number(!!following), Number(following?.getAttribute('aria-disabled') === 'true'),
        Number(following?.getAttribute('aria-pressed') === 'true'), root.querySelectorAll('[data-feed-id]').length,
        Number(root.getAttribute('data-home-feed-state') === 'ready')];
      const key = row.join('/');
      if (key === last) return;
      last = key;
      mark(0, row);
      if (!busy) requestAnimationFrame(() => requestAnimationFrame(() => {
        if (key === last && root.isConnected) mark(1, row);
      }));
    };
    new MutationObserver(sample).observe(document, { attributes: true, subtree: true,
      attributeFilter: ['data-home-feed-mounted', 'data-home-feed-state', 'aria-disabled', 'aria-busy', 'aria-pressed'] });
    window.addEventListener('popstate', () => mark(2), true);
    window.addEventListener('click', (event) => {
      const node = event.target instanceof Element ? event.target : null;
      if (!node?.closest('[data-home-feed-mounted="true"]')) return;
      mark(node.closest('nav button[aria-pressed]') ? 3 : node.closest('a') ? 4 : 5);
    }, true);
  });
  return page;
}

async function visible(locator: Locator) {
  await locator.filter({ visible: true }).first().waitFor({ state: 'visible' });
}

async function ready(page: Page, member: boolean) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  if (member) {
    await page.locator('#account-menu-button').waitFor({ state: 'attached' });
    await visible(page.locator('#account-menu-button, #phone-account-menu-button'));
  }
  expect((await page.locator('#account-menu-button').count()) > 0).toBe(member);
}

async function open(page: Page, path: string) {
  const response = await page.goto(new URL(path, stack.web).href, { waitUntil: 'commit' });
  expect(response?.status()).toBe(200);
}


nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 150_000, async () => {
  emit('plan', { plan, network });
  await prepareNativeAuthMessages();
  await prepareNativeWebSearch('feed-return');
  stack = await startNativeWebStack({ bundledClient: true, semanticFirstPublicEditor: true,
    mixedDiscovery: true, observeFeedVisit: true });
  auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
});
nativeAfterAll(lifecycle, 180_000);

function put<T>(who: string, path: string, body?: object, method = 'POST') {
  return nativeFollowingJson<T>(stack, who, path, { method, key: fixtureKey(), ...(body ? { body } : {}) });
}

async function newRealm(title: string, character?: string) {
  const separate = character === undefined;
  const scopes = [...questionRealmOwnerScopes, 'realm:publish', ...(separate ? ['context:create'] : [])];
  const creator = await stack.authPersona('editor', scopes);
  const write = async <T>(path: string, body: object) => {
    const response = await stack.kernel(path, { method: 'POST', body: JSON.stringify(body),
      headers: { authorization: creator.authorization, 'content-type': 'application/json',
        'idempotency-key': JSON.stringify(fixtureKey()) } });
    expect(response.status).toBe(201);
    return await response.json() as T;
  };
  const contextId = separate
    ? (await write<{ context: { id: string } }>('/v1/contexts', { labels: { en: title } })).context.id
    : GLOBAL_CONTEXT;
  const { realm } = await write<{ realm: { realmId: string } }>('/v1/realms', { title, visibility: 'public', contextId });
  if (character !== undefined) {
    const { publication } = await write<{ publication: { subjectId: string; verdict: string } }>(
      '/v1/realms/' + realm.realmId + '/publications', { subjectId: character });
    expect(publication.subjectId === character && publication.verdict === 'adopt').toBe(true);
  }
  await put('bob', '/v1/follows/' + realm.realmId, undefined, 'PUT');
  return realm.realmId;
}

// A second adoption would also be a Following activity. Use one independent untagged
// discussion so the two twenty-Thread pages and the single surviving row are provable.
async function publishSurvivor(placeId: string) {
  const title = 'Surviving discussion';
  const response = await stack.kernel('/v1/threads', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(fixtureKey()) },
    body: JSON.stringify({
      placeId, subjectIds: [], title, body: fromPlainText('Which route does Mara take?'),
      licence: 'CC0-1.0', visibility: 'published',
    }),
  }, 'alice');
  expect(response.status).toBe(201);
  const { thread } = await response.json() as { thread: Thread };
  expect(thread.title === title && !!thread.id && !!thread.firstPost.id).toBe(true);
  return thread;
}

async function delivered(expected: Thread[], publicId?: string) {
  const started = performance.now();
  let calls = 0;
  let ready = false;
  const observed = {
    first: 0, second: 0, notReady: 0, short: 0, nonThread: 0, wrongOrder: 0, noNext: 0, firstValid: 0, secondValid: 0,
  };
  const get = async (stream: 'following' | 'home', cursor?: string) => {
    calls++;
    const query = new URLSearchParams({ stream, limit: '20' });
    if (cursor) query.set('cursor', cursor);
    const response = await stack.kernel(route + '?' + query, { headers: { 'accept-language': 'en' } },
      stream === 'home' ? 'anonymous' : 'bob');
    if (response.status !== 200) throw new Error('Native lane refused');
    return await response.json() as FeedPage;
  };
  const matches = (page: FeedPage, offset: number) => {
    observed[offset === 0 ? 'first' : 'second']++;
    if (page.sources.following !== 'ready') observed.notReady++;
    else if (page.feedItems.length !== 20) observed.short++;
    else if (page.feedItems.some((r) => r.source !== 'following' || r.key.kind !== 'thread')) observed.nonThread++;
    else if (page.feedItems.some((r, i) => r.key.id !== expected[i + offset]?.id)) observed.wrongOrder++;
    else {
      observed[offset === 0 ? 'firstValid' : 'secondValid']++;
      if (offset === 0 && !page.next) observed.noNext++;
      return true;
    }
    return false;
  };
  try {
    while (performance.now() - started < 180_000) {
      const first = await get('following');
      if (matches(first, 0) && first.next && matches(await get('following', first.next), 20)) {
        const guest = publicId ? await get('home') : undefined;
        if (!guest || (guest.sources.discovery === 'ready' && guest.feedItems.some((r) => r.key.id === publicId))) {
          ready = true;
          return;
        }
      }
      await Bun.sleep(750);
    }
    throw new Error('Native delivery did not settle');
  } finally {
    emit('setup', { ready, calls, initial: !!publicId, elapsed: performance.now() - started, observed });
  }
}

async function prepare(signal: AbortSignal) {
  emit('phase', { stage: 'admit' });
  await put('governor', '/v1/platform/exposure/reading_progress:open');
  const bob = await stack.authPersona('bob');
  const entry = await prepareLibraryEntryCreator(stack, 'bob', bob.authorization);
  const book = await entry('A tide worker reading log');
  emit('phase', { stage: 'continue' });
  await prepareLibraryContinue(stack, bob.accountId, signal);
  const subject = async (type: string, en: string) =>
    (await put<{ subject: { id: string } }>('editor', '/v1/subjects', { type, labels: { en } })).subject.id;
  emit('phase', { stage: 'public' });
  const publicId = await subject('schema:Book', 'A tide public gazette');
  const character = await subject('wd:Q95074', 'Tide reader');
  const actor = await stack.authPersona('alice');
  await trustAccount(stack, actor.accountId);
  await grantOrdinaryOwnerActions({
    accountId: (await stack.authPersona('editor')).accountId,
    actions: ['realm:create'],
    async post({ path, idempotencyKey, body }) {
      const response = await stack.kernel(path, { method: 'POST', body: JSON.stringify(body),
        headers: { 'idempotency-key': JSON.stringify(idempotencyKey), 'content-type': 'application/json' } }, 'governor');
      await response.body?.cancel();
      return { status: response.status, text: '' };
    },
  });
  emit('phase', { stage: 'follow' });
  const realm = await newRealm('Tide library', character);
  emit('phase', { stage: 'publish' });
  const posts: Thread[] = [];
  for (let i = 0; i < 40; i++)
    posts.unshift(await publishCharacterThread(stack, realm, character, 'Tide conversation ' + (i + 1)));
  emit('phase', { stage: 'delivery' });
  await delivered(posts, publicId);
  return { posts, book, publicId, realm };
}

type Proof = { order: string; rows: number; lanes: number[]; next: boolean; valid: boolean };
const snapshots = new Map<number, Proof>();
const ok = new Set<number>();

async function inspect(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-home-feed-mounted="true"]');
    const state = root?.getAttribute('data-home-feed-state') ?? '';
    const lanes = (root?.getAttribute('data-feed-source-state') ?? '').split(' ');
    const rows = [...(root?.querySelectorAll<HTMLElement>('[data-feed-id]') ?? [])]
      .map((r) => [r.dataset.feedSource, r.dataset.feedId]);
    const perf = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const tasks = performance.getEntriesByName('reading-task');
    const measured = performance.getEntriesByName('feed-clock') as PerformanceMark[];
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    return {
      rows,
      data: {
        at: Math.round(performance.now()), ttfb: perf?.responseStart ?? null,
        hydrated: performance.getEntriesByName('reading-hydration')[0]?.startTime ?? null,
        state: ['ready', 'loading', 'request', 'auth', 'denied', 'closed', 'cursor', 'deadline', 'unavailable'].indexOf(state),
        busy: root?.getAttribute('aria-busy') === 'true',
        lanes: ['continue', 'following', 'discovery'].map((lane) => {
          const value = lanes.find((v) => v.startsWith(lane + ':'));
          return !value ? 0 : ['not_requested', 'ready', 'preparing', 'unavailable'].indexOf(value.split(':')[1]!);
        }),
        count: rows.length, next: !!root?.querySelector('[data-feed-has-next="true"]'),
        activeResults: !!root?.querySelector('[data-feed-result-state]:focus'),
        following: root?.querySelectorAll('nav button[aria-pressed]')[1]?.getAttribute('aria-pressed') === 'true',
        tasks: tasks.length, longest: Math.round(Math.max(0, ...tasks.map((t) => t.duration))),
        scripts: resources.filter((r) => /\.m?js$/.test(new URL(r.name).pathname))
          .reduce((n, r) => n + r.transferSize, 0),
        // Resource spans can include session work. Keep them separate from Kernel handler time.
        reads: resources.filter((r) => r.initiatorType === 'fetch').slice(-10)
          .map((r) => [Math.round(r.startTime), Math.round(r.responseStart), Math.round(r.responseEnd), r.transferSize]),
        events: measured.slice(-16).map((r) => [Math.round(r.startTime), ...(r.detail as number[])]),
        capped: measured.length === 96,
      },
    };
  });
}

async function settleHome(page: Page, member: boolean, book: string, publicId: string) {
  await page.waitForFunction(({ selector, member }) => {
    const root = document.querySelector(selector);
    if (!root || root.getAttribute('aria-busy') !== 'false') return false;
    if (root.getAttribute('data-home-feed-state') !== 'ready') return true;
    return !member || !!root.getAttribute('data-feed-source-state')?.includes('following:');
  }, { selector: home, member });
  const mounted = page.locator(home);
  if ((await mounted.getAttribute('data-home-feed-state')) !== 'ready') return;
  // A response may legitimately be partial. Charge it separately at settlement.
  const lanes = (await mounted.getAttribute('data-feed-source-state')) ?? '';
  if (lanes.includes('discovery:ready')) {
    expect(await mounted.locator('[data-feed-source="discovery"] a[href*="/subjects/' + publicId + '/"]').count()).toBeGreaterThan(0);
  }
  if (member && lanes.includes('continue:ready'))
    expect(await mounted.locator('[data-feed-id="continue:' + book + '"]').count()).toBe(1);
  if (!member) {
    expect(await mounted.locator('[data-feed-source]:not([data-feed-source="discovery"])').count()).toBe(0);
    expect(await mounted.getByRole('button', { name: 'Following', exact: true }).count()).toBe(0);
  }
}

async function ordered(page: Page, expected: Thread[]) {
  const mounted = page.locator(home + '[aria-busy="false"][data-home-feed-state="ready"][data-feed-source-state="following:ready"]');
  await mounted.waitFor({ state: 'visible' });
  expect(await mounted.getByRole('button', { name: 'Following', exact: true }).getAttribute('aria-pressed')).toBe('true');
  const ids = await mounted.locator('[data-feed-source="following"]').evaluateAll((rows) =>
    rows.map((r) => r.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]')?.pathname.split('/threads/')[1]?.split('/')[0]));
  expect(ids.length === expected.length && ids.every((id, i) => id === expected[i]?.id)).toBe(true);
}

async function frame(page: Page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function visit(page: Page, mode: string, device: View['device'], visit: number,
  fixture: Awaited<ReturnType<typeof prepare>>, posts: Thread[]) {
  const member = mode !== 'guest';
  const mounted = page.locator(home);
  const following = mounted.getByRole('button', { name: 'Following', exact: true });
  const first = posts.slice(0, 20);
  let pageErrors = 0;
  page.on('pageerror', () => pageErrors++);
  const step = async (action: string, run: () => Promise<void>) => {
    const slot = plan.findIndex((r) => r.mode === mode && r.device === device && r.visit === visit && r.action === action);
    if (slot < 0 || done.has(slot)) throw new Error('Unexpected feed visit');
    done.add(slot);
    const sampledStart = (await stack.sampleKernelRequests()).length;
    // The Home read may start while the browser reports first account readiness.
    // Keep the issuing interval and record that gap, without moving either action clock.
    const prior = timings.at(-1);
    const start = action === 'home-settled' && prior?.slot === slot - 1 ? prior.stop : sampledStart;
    const started = performance.now();
    let elapsed: number | undefined;
    try {
      await run();
      elapsed = performance.now() - started;
      if (['following', 'previous', 'back-to-voted-thread', 'repeat-back', 'first-intent'].includes(action))
        await ordered(page, first);
      if (action === 'next') {
        await ordered(page, posts.slice(20, 40));
        await page.locator(home + ' [data-feed-result-state]:focus').waitFor({ state: 'visible' });
      }
      if (!pageErrors) ok.add(slot);
    } finally {
      const wall = performance.now() - started;
      const sampled = await stack.sampleKernelRequests();
      timings.push({ start, sampledStart, stop: sampled.length, slot, pending: sampled.slice(start)
        .flatMap((r, i) => !r.fixtureRequest && r.responseStatus === undefined ? [start + i] : []) });
      const observation = await inspect(page).catch(() => null);
      if (observation) {
        const { rows, data } = observation;
        const order = new Bun.CryptoHasher('sha256').update(JSON.stringify(rows)).digest('hex');
        snapshots.set(slot, { order, rows: data.count, lanes: data.lanes, next: data.next,
          valid: data.state === 0 && !data.busy && data.following === (action !== 'home-settled') });
      }
      emit('step', { slot, ok: ok.has(slot), pageErrors, elapsed: elapsed ?? wall, wall, sample: observation?.data ?? null });
    }
  };

  const enter = async () => {
    await open(page, '/en');
    await ready(page, member);
  };
  if (mode === 'early')
    return step('first-intent', async () => {
      await enter();
      await following.click();
      await ordered(page, first);
    });
  await step('open-home', enter);
  // A refused default Home cannot cancel the separately admitted Following visit.
  await step('home-settled', () => settleHome(page, member, fixture.book.id, fixture.publicId)).catch(() => {});
  if (!member) return;
  const sparse = mode === 'sparse';
  if (sparse) await step('following', async () => { await following.click(); await ordered(page, first); });
  else await followAndReturn(stack, page, posts, device, visit, step);
  const target = first[sparse ? 1 : (device === 'phone' ? 10 : 14) + visit]!;
  const item = mounted.locator('[data-feed-source="following"]').filter({
    has: page.getByRole('link', { name: target.title, exact: true }),
  });
  const link = item.getByRole('link', { name: target.title, exact: true });
  await link.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  if (device === 'desktop') await link.focus();
  await frame(page);
  const position = () => link.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return { focus: node === document.activeElement, top: box.top, inView: box.bottom > 0 && box.top < innerHeight };
  });
  const before = await position();
  await step(sparse ? 'removed-thread' : 'same-thread', async () => {
    if (device === 'desktop') await link.press('Enter');
    else await link.tap();
    await page.waitForURL((url) => url.pathname.includes('/threads/' + target.id + '/'));
    await page.locator('#post-' + target.firstPost.id).waitFor({ state: 'visible' });
  });
  if (sparse)
    await step('unfollow', async () => {
      const removed = await put<{ follow: { targetId: string; state: string } }>(
        'bob', '/v1/follows/' + fixture.realm, undefined, 'DELETE');
      expect(removed.follow.targetId === fixture.realm && removed.follow.state === 'unfollowed').toBe(true);
    });
  await step(sparse ? 'back-after-removal' : 'repeat-back', async () => {
    await page.goBack({ waitUntil: 'commit' });
    await ordered(page, sparse ? first.slice(0, 1) : first);
    await frame(page);
    if (sparse) {
      expect(await link.count()).toBe(0);
      expect(await mounted.locator('[data-feed-id] a:focus').count()).toBe(0);
    } else {
      const after = await position();
      emit('anchor', { device, visit, before, after, delta: after.top - before.top });
      expect(before.inView && after.inView && (!before.focus || after.focus)).toBe(true);
      expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(8);
      await item.locator('button[aria-label^="Upvote"][aria-pressed="true"]').first().waitFor({ state: 'visible' });
    }
  });
}

async function report() {
  await stack.syncKernelRequests();
  const requests = stack.kernelRequests();
  const feeds = requests.flatMap((r, index) => {
    if (r.fixtureRequest || r.method !== 'GET' || r.url.split('?')[0] !== route) return [];
    const w = timings.find(({ start, stop }) => start <= index && index < stop);
    const query = new URL(r.url, stack.kernelOrigin).searchParams;
    const values = query.getAll('stream');
    const stream = !values.length ? 'home' : values.length === 1 && ['home', 'following'].includes(values[0]!)
      ? values[0]! : 'other';
    const info = {
      // Remain unclaimed and count as extra even if an untimed sign-in caused the request.
      signIn: signIns.some(({ start, stop }) => start <= index && index < stop),
      slot: w?.slot ?? -1, gap: !!w && index < w.sampledStart, stream, member: !!r.authorization, cursor: query.has('cursor'),
      eligible: query.get('limit') === '20' && [...query.keys()].every((k) => ['stream','limit','cursor'].includes(k)),
      status: r.responseStatus ?? null, pending: w?.pending.includes(index) ?? null,
      handler: r.feedHandleMs ?? null, comparison: r.feedProofMs ?? null,
      priceVersion: 1, price: r.feedCost?.spans ?? null, priceLost: r.feedCost?.overflow ?? null,
      lanes: r.feedProof?.lanes ?? null, rows: r.feedProof?.rows ?? null,
      next: r.feedProof?.next ?? null, privacy: r.feedProof?.privacy ?? false,
    };
    emit('request', info);
    return [{ info, order: r.feedProof?.order }];
  });
  let incomplete = 0;
  const claimed = new Set<number>();
  for (const [slot, trial] of plan.entries()) {
    const { action, mode } = trial;
    let complete = ok.has(slot);
    const mixed = action === 'home-settled';
    const early = action === 'first-intent';
    const proof = mixed || early || ['following', 'next', 'previous', 'back-to-voted-thread', 'repeat-back', 'back-after-removal'].includes(action);
    if (proof) {
      const window = feeds.filter(({ info }) => info.slot === slot || (mixed && info.slot === slot - 1));
      const current = window.filter(({ info: r }) =>
        r.stream === (mixed ? 'home' : 'following') && r.member === (mode !== 'guest') && r.cursor === (action === 'next'));
      const publicReads = window.filter(({ info: r }) => r.stream === 'home' && !r.member && !r.cursor);
      const wanted = mixed ? (mode === 'guest' ? [0,0,1] : [1,1,1]) : [0,1,0];
      const snap = snapshots.get(slot);
      const only = current.length === 1 ? current[0] : undefined;
      const order = !!only?.order && only.order === snap?.order;
      const lanes = !!only && wanted.every((v, i) => v === only.info.lanes?.[i] && v === snap?.lanes[i]);
      const transport = window.every(({ info: r }) => r.eligible && r.status === 200 && r.handler !== null && r.privacy);
      const guest = !mixed && !early || (publicReads.length === 1 &&
        [0,0,1].every((v, i) => v === publicReads[0]!.info.lanes?.[i]));
      const count = early ? [2,3].includes(window.length) && window.every(({ info: r }) =>
        r.stream === 'following' ? !r.cursor && r.member : r.stream === 'home' && !r.cursor)
        : window.length === (mixed && mode !== 'guest' ? 2 : 1);
      complete = complete && !!snap?.valid && order && lanes && transport && guest && count &&
        only?.info.next === snap?.next && only?.info.rows === snap?.rows;
      if (done.has(slot)) {
        claimed.add(slot);
        if (mixed) claimed.add(slot - 1);
      }
      emit('proof', { slot, complete, order, lanes, transport, guest, count, received: window.length,
        privateHome: window.filter(({ info: r }) => r.member && r.stream === 'home').length });
    }
    if (!complete) incomplete++;
  }
  const extra = feeds.filter(({ info }) => !claimed.has(info.slot)).length;
  emit('totals', { planned: plan.length, issued: done.size, success: ok.size, missing: plan.length - done.size,
    incomplete, extra, calls: feeds.length });
  return incomplete + extra;
}

nativeTest('F1 full Home, impatient switch, repeated history and a sparse return', 1_200_000, async (signal) => {
  let failures = 0;
  const attempt = async (run: () => Promise<void>) => {
    try { await run(); } catch { failures++; }
  };
  await attempt(async () => {
    const fixture = await prepare(signal);
    const session = async (mode: string, device: View['device'], posts: Thread[]) => {
      const context = await contextFor({ member: mode !== 'guest', device });
      try {
        for (const n of mode === 'sparse' ? [1] : [1, 2]) {
          await attempt(async () => {
            const page = await instrument(context);
            try { await visit(page, mode, device, n, fixture, posts); } finally { await page.close(); }
          });
        }
        if (mode === 'member') await attempt(async () => {
          const page = await instrument(context);
          try { await visit(page, 'early', device, 3, fixture, posts); } finally { await page.close(); }
        });
      } finally { await context.close(); }
    };
    for (const device of devices) {
      await attempt(() => session('guest', device, fixture.posts));
      await attempt(() => session('member', device, fixture.posts));
    }
    for (const actor of ['editor', 'alice', 'bob']) await stack.authPersona(actor, 'renew');
    emit('phase', { stage: 'sparse' });
    const other = await newRealm('Tide returns');
    const survivor = await publishSurvivor(other);
    const sparse = [survivor, ...fixture.posts];
    await delivered(sparse);
    await session('sparse', 'desktop', sparse);
  });
  const lost = await report();
  expect({ failures, lost }).toEqual({ failures: 0, lost: 0 });
}, lifecycle);
