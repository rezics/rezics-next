import { expect } from 'bun:test';
import type { BrowserContext, Frame, Locator, Page } from 'playwright';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { prepareFollowing, followAndReturn } from './linked-reading-following.ts';
import { voteOnReply } from './linked-reading-reaction.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';
import {
  adoptCharacter,
  citation,
  createCharacterAndCredit,
  prepareLinkedReading,
  seedReplyWindow,
  withdrawCharacter,
  type ReadingFixture,
  type ReplyWindow,
} from './linked-reading-fixture.ts';

const lifecycle = new NativeTestLifecycle('linked Character and discussion');
const contentMatrix = process.env.NATIVE_WEB_CONTENT_MATRIX === '1';
const characterOnly = !contentMatrix && process.env.NATIVE_WEB_CHARACTER_MATRIX === '1';
const matrix = contentMatrix || characterOnly;
const network = { offline: false, latency: 40, downloadThroughput: 10_000_000 / 8, uploadThroughput: 2_000_000 / 8 };
const views = [
  { device: 'desktop', member: false },
  { device: 'phone', member: true },
  ...(matrix
    ? ([
        { device: 'desktop', member: true },
        { device: 'phone', member: false },
      ] as const)
    : []),
] as const;
type View = (typeof views)[number];
let stack: NativeWebStack;
let auth: NativeAuthStack;
let fixture: ReadingFixture;
let windows: ReplyWindow[];

async function contextFor({ device, member }: View) {
  const phone = device === 'phone';
  const context = await auth.newContext(member ? 'bob' : 'anonymous', {
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 850 },
    isMobile: phone,
    hasTouch: phone,
  });
  if (member) {
    await stack.authPersona('bob', 'renew');
    const journey = await auth.signIn('bob', { context, sessionOnly: true });
    await journey.continueOnPage().close();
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
    // Observe a link replacement between press and release without pausing the gesture for a
    // layout measurement. Record gesture phases and known UI regions without text or addresses.
    let down: WeakRef<HTMLAnchorElement> | undefined;
    let source: WeakRef<Element> | undefined;
    let gesture = 0;
    const region = (element: Element | null) => {
      const slot = element?.closest('[data-slot]')?.getAttribute('data-slot');
      return slot && /^(?:cover(?:-[a-z-]+)?|relation-stream|subject-streams|page-context|view-tabs)$/.test(slot)
        ? slot
        : 'other';
    };
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) {
      window.addEventListener(
        type,
        (event) => {
          if (!event.isTrusted || !(event.target instanceof Element)) return;
          const target = event.target;
          const link = target.closest<HTMLAnchorElement>('a[href]');
          const stream = target.closest('[data-slot="relation-stream"]');
          if (type === 'pointerdown') {
            down = link ? new WeakRef(link) : undefined;
            source = stream ? new WeakRef(stream) : undefined;
            gesture++;
          }
          const id = gesture;
          const pressed = down?.deref();
          const original = source?.deref();
          const mark = (phase: string) => {
            const point =
              phase === 'settled' && event instanceof MouseEvent
                ? document.elementFromPoint(event.clientX, event.clientY)
                : null;
            performance.mark('reading-gesture', {
              detail: {
                id,
                type,
                phase,
                hydrated: document.documentElement.hasAttribute('data-hydrated'),
                anchor: !!link,
                subject: !!link?.pathname.includes('/subjects/'),
                via: !!link && new URLSearchParams(link.search).has('via'),
                slot: region(target),
                focus: region(document.activeElement),
                focusOnStreamGroup:
                  document.activeElement?.matches('div[role="group"][tabindex="-1"]') === true &&
                  !!document.activeElement.querySelector('[data-slot="relation-stream"]'),
                point: point && region(point),
                stream: !!stream,
                streamConnected: original?.isConnected ?? false,
                sameStream: !!original && stream === original,
                pressedConnected: pressed?.isConnected ?? false,
                sameAnchor: !!pressed && link === pressed,
                replaced:
                  !!pressed &&
                  !pressed.isConnected &&
                  Array.from(document.links).some((node) => node.href === pressed.href),
                targetConnected: target.isConnected,
                dialog: !!target.closest('dialog, [role="dialog"], [role="menu"]'),
                prevented: event.defaultPrevented,
              },
            });
          };
          mark('capture');
          if (type === 'click') setTimeout(() => mark('settled'), 0);
        },
        { capture: true, passive: true },
      );
    }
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

const lastDocument = new WeakMap<Page, number>();

async function diagnostics(page: Page, gestures: boolean, f2: boolean, address?: string) {
  const previous = lastDocument.get(page);
  lastDocument.delete(page);
  const { documentStart, ...snapshot } = await page.evaluate(({ includeGestures, measureThread, expected }) => {
    const safeDetail = (value: unknown): number[] =>
      Array.isArray(value) && value.length === 4 && value.every((v) => Number.isInteger(v) && v >= 0 && v <= 21)
        ? value
        : [];
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const scripts = resources.filter((entry) => /\.m?js$/.test(new URL(entry.name).pathname));
    const tasks = performance.getEntriesByName('reading-task');
    const focus = document.activeElement;
    const anchored = expected ? document.getElementById('post-' + expected) : null;
    const geometry = anchored?.getBoundingClientRect();
    return {
      route: location.pathname.replace(/[a-f0-9-]{32,}/g, ':id'),
      documentStart: performance.timeOrigin,
      discussionClock: measureThread
        ? {
            sampled: Math.round(performance.now()),
            destination: expected ? {
              hydrated: document.documentElement.hasAttribute('data-hydrated'),
              readyPhase: ['loading', 'interactive', 'complete'].indexOf(document.readyState),
              located: !!anchored && location.hash === '#post-' + expected &&
                new URL(location.href).searchParams.get('post') === expected,
              focused: !!anchored && (focus === anchored || anchored.contains(focus)),
              visible: !!geometry && geometry.bottom > 0 && geometry.top < innerHeight && geometry.height > 0,
              top: geometry ? Math.round(geometry.top) : null,
              enabled: !!anchored?.querySelector('button[data-slot="reaction-vote-button"]:enabled:not([aria-disabled="true"])'),
            } : undefined,
            // Navigation times, focus and observed intersections remain distinct from text and controls.
            addressEvents: performance
              .getEntriesByType('mark')
              .filter(({ name }) => ['f2-parse', 'f2-show', 'f2-restore', 'f2-pop', 'f2-focus', 'f2-inside', 'f2-outside'].includes(name))
              .slice(-24)
              .map(({name, startTime}) => [
                ['f2-parse', 'f2-show', 'f2-restore', 'f2-pop', 'f2-focus', 'f2-inside', 'f2-outside'].indexOf(name),
                Math.round(startTime),
              ]),
            events: performance
              .getEntriesByType('mark')
              .filter(({ name }) => ['f2-click', 'f2-pop', 'f2-mount', 'f2-control'].includes(name))
              .slice(-16)
              .map((m) => [
                ['f2-click', 'f2-pop', 'f2-mount', 'f2-control'].indexOf(m.name),
                Math.round(m.startTime),
                ...safeDetail((m as PerformanceMark).detail),
              ]),
            reads: (performance.getEntriesByName('f2-request', 'measure') as PerformanceMeasure[])
              .slice(-6)
              .map((q) => {
                const end = q.startTime + q.duration;
                const matching = resources.filter((r) => r.initiatorType === 'fetch' && r.startTime >= q.startTime && r.responseEnd <= end);
                const only = matching.length === 1 ? matching[0] : undefined;
                return [
                  Math.round(q.startTime), Math.round(end), ...safeDetail(q.detail), matching.length,
                  ...(only ? [Math.round(only.startTime), Math.round(only.responseStart), Math.round(only.responseEnd), only.transferSize] : []),
                ];
              }),
          }
        : undefined,
      ttfb: navigation?.responseStart,
      hydration: performance.getEntriesByName('reading-hydration')[0]?.startTime,
      gestures: includeGestures
        ? performance
            .getEntriesByName('reading-gesture', 'mark')
            .slice(-8)
            .map((entry) => ({ at: entry.startTime, ...(entry as PerformanceMark).detail }))
        : undefined,
      html: navigation?.encodedBodySize,
      resources: resources.length,
      scriptCount: scripts.length,
      scriptBytes: scripts.reduce((n, r) => n + r.encodedBodySize, 0),
      scriptTransfer: scripts.reduce((n, r) => n + r.transferSize, 0),
      transfer: resources.reduce((n, r) => n + r.transferSize, navigation?.transferSize ?? 0),
      elements: document.getElementsByTagName('*').length,
      posts: document.querySelectorAll('[data-slot="post-reading-frame"]').length,
      contextNavigation: !!document.querySelector('[data-slot="page-context"]'),
      disclosure: document.querySelector<HTMLDetailsElement>('[data-slot="reading-overview-tools"]')?.open,
      longTasks: tasks.length,
      longestTask: Math.max(0, ...tasks.map((t) => t.duration)),
      focus: focus?.tagName,
      focusOnStreamGroup:
        focus?.matches('div[role="group"][tabindex="-1"]') === true &&
        !!focus.querySelector('[data-slot="relation-stream"]'),
      linkedAnchor: !!location.hash && !!document.getElementById(location.hash.slice(1)),
      views: [
        ...new Set(
          Array.from(
            document.querySelectorAll<HTMLAnchorElement>('a[href*="/subjects/"]'),
            (node) => node.pathname.split('/')[5],
          ).filter((v) => v && /^[a-z-]{1,30}$/u.test(v)),
        ),
      ].slice(0, 20),
      account: !!document.querySelector('#account-menu-button'),
      following: document.querySelectorAll('[data-feed-source="following"]').length,
      selectedVotes: document.querySelectorAll('[data-slot="reaction-vote-button"][aria-pressed="true"]').length,
      sources: document.querySelectorAll('[data-slot="source-property"]').length,
    };
  }, { includeGestures: gestures, measureThread: f2, expected: address });
  lastDocument.set(page, documentStart);
  return { ...snapshot, sameDocument: previous === undefined ? null : previous === documentStart };
}

// Requests can complete after the visitor sees the new window. Keep their original interval
// by position in the native observer, even when the next page opens on the same URL.
const intervals: { start: number; stop: number; pending: number[] }[] = [];

async function settleIntervals() {
  await stack.syncKernelRequests();
  const requests = stack.kernelRequests();
  const covered = new Set<number>();
  let refusedPages = 0;
  const settled = intervals.map(({ start, stop, pending }) => {
    const counts = { calls: 0, open: 0, failed: 0, lateResponses: 0, lateFailures: 0, refusedPages: 0 };
    for (let i = start; i < stop; i++) {
      const request = requests[i];
      if (!request || covered.has(i)) throw new Error('Missing or overlapping linked-reading interval');
      if (request.fixtureRequest) continue;
      covered.add(i);
      counts.calls++;
      if (request.responseStatus === undefined) {
        counts.open++;
        continue;
      }
      const late = pending.includes(i);
      if (late) counts.lateResponses++;
      if (request.responseStatus < 400) continue;
      counts.failed++;
      if (late) counts.lateFailures++;
      if (request.method === 'GET' && request.url.split('?')[0]?.endsWith('/reading-page')) {
        counts.refusedPages++;
        refusedPages++;
      }
    }
    return counts;
  });
  for (let start = 0; start < settled.length; start += 32)
    console.info('linked-reading-settled', JSON.stringify({ start, windows: settled.slice(start, start + 32) }));
  // Read once after settlement. Native spans overlap browser reads and belong to their start interval.
  for (const [index, r] of requests.entries()) {
    if (r.fixtureRequest || r.method !== 'GET' || !r.url.startsWith('/v1/threads/')) continue;
    const path = r.url.split('?')[0]!;
    const kind = path.endsWith('/reading-page') ? 'page' : path.endsWith('/location') ? 'location'
      : /^\/v1\/threads\/[^/]+$/.test(path) ? 'title' : 'other';
    const interval = intervals.findIndex(({ start, stop }) => start <= index && index < stop);
    console.info('linked-reading-f2-handler', JSON.stringify({
      interval, kind, member: Boolean(r.authorization), elapsed: r.threadHandleMs ?? null,
      status: r.responseStatus ?? null, late: interval < 0 ? null : intervals[interval]!.pending.includes(index),
    }));
  }
  // Attribute the final response to the request's original window without retaining the URL or credential.
  const feed = new Map<string, number>();
  for (const [index, request] of requests.entries()) {
    if (request.fixtureRequest || request.method !== 'GET' || request.url.split('?')[0] !== '/v1/feedItems') continue;
    const params = new URL(request.url, stack.kernelOrigin).searchParams;
    const streams = params.getAll('stream');
    const [selected] = streams;
    const known = selected === 'following' || selected === 'home';
    const stream = !streams.length ? 'default' : streams.length === 1 && known ? selected : 'other';
    const window = intervals.findIndex(({ start, stop }) => index >= start && index < stop);
    const observation = {
      window,
      stream,
      member: Boolean(request.authorization),
      continuation: params.has('cursor'),
      status: request.responseStatus ?? null,
      pendingAtSample: window < 0 ? null : intervals[window]!.pending.includes(index),
    };
    const group = JSON.stringify(observation);
    feed.set(group, (feed.get(group) ?? 0) + 1);
  }
  for (const [group, count] of feed)
    console.info('linked-reading-feed', JSON.stringify({ ...JSON.parse(group), count }));
  console.info(
    'linked-reading-feed-total',
    JSON.stringify({ groups: feed.size, calls: [...feed.values()].reduce((total, n) => total + n, 0) }),
  );
  const outside = requests.filter((r, index) => !r.fixtureRequest && !covered.has(index));
  console.info(
    'linked-reading-outside',
    JSON.stringify({
      covered: covered.size,
      outside: outside.length,
      failed: outside.filter((r) => (r.responseStatus ?? 0) >= 400).length,
      open: outside.filter((r) => r.responseStatus === undefined).length,
    }),
  );
  return refusedPages;
}

async function timed(
  page: Page,
  trial: Record<string, string | number | boolean>,
  action: string,
  run: () => Promise<void>,
  address?: string,
) {
  const requestStart = (await stack.sampleKernelRequests()).length;
  const start = performance.now();
  let ok = false;
  try {
    await run();
    ok = true;
  } finally {
    const elapsed = performance.now() - start;
    const sampled = await stack.sampleKernelRequests();
    const windowRequests = sampled.slice(requestStart);
    const interval = intervals.length;
    intervals.push({
      start: requestStart,
      stop: sampled.length,
      pending: windowRequests.flatMap((r, offset) =>
        !r.fixtureRequest && r.responseStatus === undefined ? [requestStart + offset] : [],
      ),
    });
    const requests = windowRequests.filter((r) => !r.fixtureRequest);
    const refused = requests.filter((request) => (request.responseStatus ?? 0) >= 400);
    const document = await diagnostics(page, !ok || action === 'linked-work' || action === 'appearances', trial.journey === 'F2', address).catch(
      () => null,
    );
    const threadPaths =
      trial.journey === 'F2'
        ? requests
            .filter((r) => r.method === 'GET' && r.url.startsWith('/v1/threads/'))
            .map((r) => ({
              route: r.url
                .split('?')[0]!
                .replace(/[a-f0-9-]{32,}/g, ':id')
                .slice(0, 120),
              account: !!r.authorization,
              status: r.responseStatus,
            }))
        : undefined;
    const deniedWindow =
      ok && threadPaths?.some((r) => r.route.endsWith('/reading-page') && r.status !== undefined && r.status >= 400);
    console.info(
      'linked-reading-step',
      JSON.stringify({
        ...trial,
        interval,
        action,
        ok: ok && !deniedWindow,
        threadPaths,
        elapsed,
        document,
        requests: requests.length,
        threadReads: requests.filter((r) => r.method === 'GET' && /^\/v1\/threads\/[^/?]+(?:\?|$)/.test(r.url)).length,
        locations: requests.filter((r) => r.url.split('?')[0]?.endsWith('/location')).length,
        readingPages: requests.filter((r) => r.url.split('?')[0]?.endsWith('/reading-page')).length,
        failures: refused.map((r) => r.responseStatus),
        ...((!ok || refused.length > 0) && {
          paths: (ok ? refused : requests).slice(0, 30).map((r) => ({
            method: r.method,
            route: r.url
              .split('?')[0]!
              .replace(/[a-f0-9-]{32,}/g, ':id')
              .slice(0, 100),
            status: r.responseStatus,
          })),
        }),
      }),
    );
    if (deniedWindow) throw new Error('A reading-page response refused the selected window');
  }
}

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 300_000, async () => {
  console.info(
    'linked-reading-plan',
    JSON.stringify({
      network,
      views,
      visits: matrix ? 2 : 1,
      windows: characterOnly ? 0 : matrix ? 2 : 1,
      following: !characterOnly,
      voting: !characterOnly,
      secondRealm: true,
    }),
  );
  await prepareNativeAuthMessages();
  stack = await startNativeWebStack({ bundledClient: true, semanticFirstPublicEditor: true });
  auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
  const catalogue = await createCharacterAndCredit(stack);
  const guest = await contextFor(views[0]);
  try {
    const page = await instrument(guest);
    await timed(page, { ...views[0], journey: 'W1', visit: 1 }, 'before-adoption', async () => {
      await open(page, catalogue.character.path);
      await visible(page.getByText(catalogue.character.label, { exact: true }));
      await ready(page, false);
    });
  } finally {
    await guest.close();
  }
  fixture = await prepareLinkedReading(stack, catalogue);
  windows = characterOnly ? [] : [await seedReplyWindow(stack, fixture.thread, 0)];
  if (contentMatrix) windows.push(await seedReplyWindow(stack, fixture.thread, 60));
});
nativeAfterAll(lifecycle, 180_000);

async function openView(page: Page, id: string, name: string) {
  // The supplied-names disclosure also links to Sources, with a different return address.
  // Use the Character's own sources action and the ordinary Subject tabs for related views.
  const link =
    name === 'sources'
      ? page
          .locator(`a[href*="/subjects/${id}/"][href*="/sources"]`)
          .filter({ hasText: 'Explain selected facts and sources' })
      : page.locator(`[data-slot="view-tabs"] a[href*="/subjects/${id}/"][data-view="${name}"]`);
  await link.first().waitFor({ state: 'attached' });
  const shown = link.filter({ visible: true }).first();
  // More contains only the anchor, while the reading tools can contain the complete navigation.
  const destination = name === 'sources' ? link : page.locator(`a[href*="/subjects/${id}/"][data-view="${name}"]`);
  const disclosure = page.locator('details:not([open])').filter({ has: destination, visible: true }).first();
  const closed = !(await shown.isVisible()) && (await disclosure.count()) > 0;
  const original = closed ? await disclosure.elementHandle() : null;
  try {
    if (closed) await disclosure.locator(':scope > summary').click();
    // A phone's sticky toolbar can cover links at either edge after opening an overflow disclosure.
    await shown.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
    await shown.click();
  } catch (error) {
    console.info(
      'linked-reading-view',
      JSON.stringify({
        name,
        closed,
        present: await link.count(),
        visible: await shown.isVisible(),
        retained: await original?.evaluate((node) => node.isConnected).catch(() => false),
      }),
    );
    throw error;
  } finally {
    await original?.dispose();
  }
  await page.waitForURL((url) => url.pathname.endsWith('/' + name));
}

async function readCharacter(page: Page, view: View, visit: number) {
  const { character, work, cast } = fixture;
  const trial = { ...view, journey: 'W1', visit };
  const heading = page.getByText(character.label, { exact: true });
  await timed(page, trial, 'after-adoption', async () => {
    await open(page, character.path);
    await visible(heading);
    await ready(page, view.member);
  });
  await timed(page, trial, 'source', async () => {
    await openView(page, character.id, 'sources');
    await visible(page.locator('[data-slot="source-property"]').filter({ hasText: citation }));
  });
  await timed(page, trial, 'back-to-character', async () => {
    await page.goBack({ waitUntil: 'commit' });
    await page.waitForURL((url) => url.pathname === character.path);
    await visible(heading);
  });
  const workLink = page.locator(`main a[href*="/subjects/${work.id}/"]:visible`).first();
  await timed(page, trial, 'appearances', async () => {
    await openView(page, character.id, 'appearances');
    await visible(workLink);
  });
  const section = page.url();
  const move = { ...trial, clicked: false, targetReached: false, navigations: 0, targetNavigations: 0 };
  const onNavigation = (frame: Frame) => {
    if (frame !== page.mainFrame()) return;
    move.navigations++;
    if (new URL(frame.url()).pathname === work.path) move.targetNavigations++;
  };
  page.on('framenavigated', onNavigation);
  try {
    await timed(page, move, 'linked-work', async () => {
      await workLink.click();
      move.clicked = true;
      await page.waitForURL((url) => url.pathname === work.path);
      move.targetReached = true;
      await visible(page.getByText(work.label, { exact: true }));
    });
  } finally {
    page.off('framenavigated', onNavigation);
  }
  await timed(page, trial, 'characters', async () => {
    await openView(page, work.id, 'characters');
    await visible(page.locator(`main a[href*="/subjects/${character.id}/"]`));
  });
  await timed(page, trial, 'cast-credit', async () => {
    await page.goBack({ waitUntil: 'commit' });
    await page.waitForURL((url) => url.pathname === work.path);
    await openView(page, work.id, 'credits');
    const roles = page.locator('[data-slot="subject-streams"]');
    const actor = roles.getByRole('link', { name: /^(?:cast|voice actors?|voice credits?)$/i });
    if (await roles.isVisible()) {
      console.info(
        'linked-reading-credits',
        JSON.stringify({ roles: await roles.getByRole('link').allTextContents() }),
      );
      if ((await actor.getAttribute('aria-current')) !== 'page') {
        await actor.click();
        await page.waitForURL((url) => url.searchParams.has('node'));
      }
    }
    const castLink = page.locator(`main a[href*="/subjects/${cast.id}/"]`);
    const gate = page.getByRole('button', { name: 'Show spoilers', exact: true });
    if (!(await castLink.first().isVisible()) && (await gate.first().isVisible())) await gate.first().click();
    await visible(castLink);
  });
  await timed(page, trial, 'return-to-appearances', async () => {
    if (new URL(page.url()).searchParams.has('node')) {
      await page.goBack({ waitUntil: 'commit' });
      await page.waitForURL((url) => url.pathname.endsWith('/credits') && !url.searchParams.has('node'));
    }
    await page.goBack({ waitUntil: 'commit' });
    await page.waitForURL((url) => url.pathname === work.path);
    await page.goBack({ waitUntil: 'commit' });
    await page.waitForURL(section);
    await visible(workLink);
  });
}

async function selectedCharacter(
  page: Page,
  view: View,
  status: 'active' | 'withdrawn' | 'global',
  selection?: ReadingFixture['adoption'],
) {
  const { character } = fixture;
  const path = selection ? `${character.path}?realm=${selection.realmId}` : character.path;
  await open(page, path);
  await visible(page.getByText(character.label, { exact: true }));
  await ready(page, view.member);
  expect(new URL(page.url()).pathname).toBe(character.path);
  const nav = page.locator('[data-slot="page-context"]');
  if (!selection) {
    expect(await nav.count()).toBe(0);
    return;
  }
  // The reading overview keeps Context controls and Sources in its native Details disclosure.
  const closed = page.locator('details[data-slot="reading-overview-tools"]:not([open])').filter({ has: nav });
  if (await closed.count()) await closed.locator(':scope > summary').click();
  await visible(nav);
  const selected = status === 'active';
  await visible(nav.getByText(selected ? `Reading in ${selection.title}` : 'Reading Global', { exact: true }));
  const realmLink = nav.locator(`a[href="/en/realms/${selection.realmId}"]`);
  expect(await realmLink.count()).toBe(selected ? 1 : 0);
  if (!selected) {
    await visible(nav.getByText('This selection shows the current Global reading.', { exact: true }));
    expect(await nav.getByText(selection.title, { exact: false }).count()).toBe(0);
  }
}

async function readDiscussion(page: Page, view: View, visit: number) {
  const { discussionPath, thread } = fixture;
  await timed(page, { ...view, journey: 'W1', visit }, 'realm-discussion', async () => {
    await open(page, discussionPath);
    const link = page.locator(`a[href*="/threads/${thread.id}/"]:visible`).first();
    await link.click();
    await page.waitForURL((url) => url.pathname.includes(`/threads/${thread.id}/`));
    await visible(page.locator(`#post-${thread.firstPost.id}`));
  });
}

async function readReply(page: Page, view: View, visit: number, window: ReplyWindow, history: number) {
  await page.addInitScript(() => {
    globalThis.window.addEventListener('click', (event) => {
      if (event.isTrusted && event.target instanceof Element && event.target.closest('a[href]'))
        performance.mark('f2-click');
    }, { capture: true, passive: true });
    const view = globalThis.window;
    const address = () => {
      const post = new URLSearchParams(view.location.search).get('post');
      if (!post || view.location.hash !== '#post-' + post) return null;
      return document.getElementById('post-' + post);
    };
    let observed: Element | null = null;
    const observer = new IntersectionObserver((entries) => {
      for (const item of entries) {
        if (item.target !== observed || observed !== address()) continue;
        const rect = item.boundingClientRect;
        performance.mark(rect.height > 0 && rect.bottom > 0 && rect.top < view.innerHeight ? 'f2-inside' : 'f2-outside',
          { startTime: item.time });
      }
    });
    const attach = () => {
      const target = address();
      if (target === observed) return;
      observer.disconnect();
      observed = target;
      if (target) observer.observe(target);
    };
    const reset = () => {
      observer.disconnect();
      observed = null;
    };
    document.addEventListener('DOMContentLoaded', () => {
      performance.mark('f2-parse');
      attach();
    });
    view.addEventListener('pageshow', (e) => {
      performance.mark(e.persisted ? 'f2-restore' : 'f2-show');
      attach();
    });
    view.addEventListener('pagehide', reset);
    view.addEventListener('popstate', () => {
      performance.mark('f2-pop');
      reset();
      attach();
    });
    view.addEventListener('focusin', (e) => {
      attach();
      if (observed && e.target instanceof Node && observed.contains(e.target)) performance.mark('f2-focus');
    }, true);
    new PerformanceObserver((list) => {
      if (list.getEntriesByName('f2-mount').length) attach();
    }).observe({ type: 'mark' });
    // An allowlisted event is sent before a native departure can lose the source-document marks.
    for (const code of ['fallback', 'account', 'public', 'dispatch'])
      view.addEventListener('f2-parent-' + code, () => console.debug('f2-parent-' + code));
    view.addEventListener('click', (e) => {
      if (e.isTrusted && e.target instanceof Element && e.target.closest('[data-slot="reply-context"] a[href]'))
        console.debug(e.defaultPrevented ? 'f2-parent-consumed' : 'f2-parent-native');
    }, { passive: true });
  });
  const trial = { ...view, journey: 'F2', visit, history };
  const post = page.locator(`#post-${window.target.id}`);
  const parent = page.locator(`#post-${window.parent.id}`);
  await timed(page, trial, 'exact-reply', async () => {
    await open(page, window.path);
    await visible(post.getByText(window.targetText, { exact: true }));
    await ready(page, view.member);
    await page.waitForFunction((id) => {
      const rect = document.getElementById(id)?.getBoundingClientRect();
      return rect && rect.bottom > 0 && rect.top < window.innerHeight;
    }, `post-${window.target.id}`);
    const ids = await page
      .locator('[data-slot="thread-reading"] [id^="post-"]')
      .evaluateAll((items) => items.map((item) => item.id.slice(5)));
    expect(ids.filter((id) => window.expected.includes(id))).toEqual(window.expected.slice(0, 20));
    expect(await parent.count()).toBe(0);
  }, window.target.id);
  await timed(page, trial, 'parent-context', async () => {
    await post.getByRole('button', { name: 'View parent post', exact: true }).click();
    await visible(post.getByText(window.parentText, { exact: true }));
  }, window.target.id);
  const parentTrial = { ...trial, fallback: 0, account: 0, public: 0, dispatch: 0, consumed: 0, native: 0, textMs: -1 };
  const record = (message: import('playwright').ConsoleMessage) => {
    if (message.type() !== 'debug') return;
    const text = message.text();
    for (const key of ['fallback', 'account', 'public', 'dispatch', 'consumed', 'native'] as const)
      if (text === 'f2-parent-' + key) parentTrial[key]++;
  };
  page.on('console', record);
  try {
    await timed(page, parentTrial, 'earlier-parent', async () => {
      const start = performance.now();
      await post.getByRole('link', { name: 'Go to the parent post', exact: true }).click();
      await visible(parent.getByText(window.parentText, { exact: true }));
      parentTrial.textMs = performance.now() - start;
    }, window.parent.id);
  } finally {
    page.off('console', record);
  }
  const firstReturn = { ...trial, textMs: -1 };
  await timed(page, firstReturn, 'back-to-reply', async () => {
    const start = performance.now();
    await page.goBack({ waitUntil: 'commit' });
    await page.waitForURL((url) => url.searchParams.get('post') === window.target.id);
    await visible(post.getByText(window.targetText, { exact: true }));
    firstReturn.textMs = performance.now() - start;
  }, window.target.id);
  const memberReady = (row: Locator) =>
    visible(row.locator('button[data-slot="reaction-vote-button"]:enabled:not([aria-disabled="true"])'));
  let documentStart: number | undefined;
  // Keep the original signed control requirement. Also price time to exact
  // text from the navigation itself, including the actionability wait.
  const navigation = () => ({ ...trial, textMs: -1, controlsAfterTextMs: view.member ? -1 : 0 });
  const nextTrial = { ...navigation(), memberWaitBeforeNext: view.member ? -1 : 0 };
  await timed(page, nextTrial, 'next-window', async () => {
    if (view.member) {
      const waitStart = performance.now();
      await memberReady(post);
      nextTrial.memberWaitBeforeNext = performance.now() - waitStart;
      documentStart = await page.evaluate(() => performance.timeOrigin);
    }
    const start = performance.now();
    await page.getByRole('link', { name: 'Next page', exact: true }).click();
    const next = page.locator(`#post-${window.expected[20]}`);
    await visible(next.getByText(window.nextText, { exact: true }));
    const seen = performance.now();
    nextTrial.textMs = seen - start;
    if (view.member) {
      await memberReady(next);
      nextTrial.controlsAfterTextMs = performance.now() - seen;
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart);
    }
    expect(await post.count()).toBe(0);
  });
  const back = navigation();
  await timed(page, back, 'return-to-reply', async () => {
    const start = performance.now();
    await page.goBack({ waitUntil: 'commit' });
    await page.waitForURL((url) => url.searchParams.get('post') === window.target.id);
    await visible(post.getByText(window.targetText, { exact: true }));
    const seen = performance.now();
    back.textMs = seen - start;
    if (view.member) {
      await memberReady(post);
      back.controlsAfterTextMs = performance.now() - seen;
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart);
    }
  }, window.target.id);
}

// One lifecycle owns the native services. Keep unrelated attempts observable even when a previous route fails.
nativeTest(
  characterOnly
    ? 'the same Character retains both community readings until one Realm withdraws'
    : 'the same Character, thread and vote survive public and member navigation',
  matrix ? 2_400_000 : 900_000,
  async () => {
    const failures: string[] = [];
    const attempt = async (name: string, run: () => Promise<void>) => {
      try {
        await run();
      } catch (error) {
        const failure =
          error instanceof Error ? error.message.slice(0, 200) + ' ' + error.message.slice(-340) : 'failure';
        failures.push(name + ': ' + failure);
        console.info('linked-reading-failure', JSON.stringify({ name, failure }));
      }
    };
    const withPages = async (
      view: View,
      name: string,
      read: (page: Page, visit: number) => Promise<void>,
      visits = matrix ? 2 : 1,
    ) => {
      await attempt(name + ' session', async () => {
        const context = await contextFor(view);
        try {
          for (let visit = 1; visit <= visits; visit++) {
            await attempt(name + ' visit ' + visit, async () => {
              const page = await instrument(context);
              const errors: string[] = [];
              page.on('pageerror', (error) => errors.push(error.name));
              try {
                await read(page, visit);
                expect(errors).toEqual([]);
              } finally {
                await page.close();
              }
            });
          }
        } finally {
          await context.close();
        }
      });
    };
    for (const view of views) {
      const name = view.device + (view.member ? ' member' : ' guest');
      await withPages(view, 'W1 ' + name, async (page, visit) => {
        await attempt('W1 ' + name + ' reference ' + visit, () => readCharacter(page, view, visit));
        await readDiscussion(page, view, visit);
      });
      for (const [index, window] of windows.entries()) {
        await withPages(view, 'F2 ' + name + ' history ' + index, (page, visit) =>
          readReply(page, view, visit, window, index),
        );
      }
      if (!characterOnly && view.member) {
        await withPages(
          view,
          'R ' + name,
          async (page) => {
            const target = view.device === 'desktop' ? windows[0]! : windows.at(-1)!;
            await open(page, target.path);
            await ready(page, true);
            await timed(page, { ...view, journey: 'R' }, 'set-change-clear', () =>
              voteOnReply(stack, page, target.target.id, view.device),
            );
          },
          1,
        );
      }
    }
    // Populate the private feed after all public and discussion timings.
    if (!characterOnly)
      await attempt('F1 inbox', async () => {
        const published = await prepareFollowing(stack, fixture);
        for (const view of views.filter(({ member }) => member)) {
          await withPages(view, 'F1 ' + view.device, async (page, visit) => {
            const trial = { ...view, journey: 'F1', visit };
            const step = (name: string, run: () => Promise<void>) => timed(page, trial, name, run);
            await step('open-home', async () => {
              await open(page, '/en');
              await ready(page, true);
            });
            await followAndReturn(stack, page, published, view.device, visit, step);
          });
        }
      });
    // Keep changes to the selected Realm out of the matched thread and feed timings.
    await attempt('W1 two Realms', async () => {
      for (const actor of ['governor', 'editor']) await stack.authPersona(actor, 'renew');
      const second = await adoptCharacter(stack, fixture, 'Tide archive notes', true);
      expect(second.contextId).not.toBe(fixture.adoption.contextId);
      for (const withdrawn of [false, true]) {
        if (withdrawn) {
          await stack.authPersona('editor', 'renew');
          await withdrawCharacter(stack, fixture.adoption.publication);
          expect((await fixture.current()).statements).toEqual(fixture.original.statements);
        }
        for (const view of views) {
          const name = 'W1 contexts ' + view.device + (view.member ? ' member' : ' guest');
          await withPages(
            view,
            name,
            async (page) => {
              const trial = { ...view, journey: 'W1-context', visit: withdrawn ? 2 : 1 };
              const check = (action: string, run: () => Promise<void>) =>
                attempt(name + ' ' + action, () => timed(page, trial, action, run));
              await check(withdrawn ? 'fallback' : 'original', () =>
                selectedCharacter(page, view, withdrawn ? 'withdrawn' : 'active', fixture.adoption),
              );
              await check(withdrawn ? 'retained' : 'second', () => selectedCharacter(page, view, 'active', second));
              if (withdrawn) await check('global', () => selectedCharacter(page, view, 'global'));
            },
            1,
          );
        }
      }
    });
    const refusedPages = await settleIntervals();
    expect(failures).toEqual([]);
    expect(refusedPages).toBe(0);
  },
  lifecycle,
);
