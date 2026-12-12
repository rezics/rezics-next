import { expect } from 'bun:test';
import type { BrowserContext, Locator, Page, Request, Response } from 'playwright';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { correction, createCorrection } from './character-correction-fixture.ts';
import { nativeTest } from './lifecycle.ts';
import { citation } from './linked-reading-fixture.ts';
import { startNativeWebStack, type NativeKernelRequest, type NativeWebStack } from './stack.ts';

const network = { offline: false, latency: 40, downloadThroughput: 10_000_000 / 8, uploadThroughput: 2_000_000 / 8 };
const views = [
  { phone: false, member: false },
  { phone: true, member: true },
  ...(process.env.NATIVE_WEB_CONTENT_MATRIX === '1'
    ? [
        { phone: true, member: false },
        { phone: false, member: true },
      ]
    : []),
];
const steps = {
  accepted: ['history', 'inherited'],
  published: ['history', 'value', 'inherited', 'pinned', 'local-value'],
  withdrawn: ['history', 'value', 'inherited', 'global', 'pinned', 'local-value'],
} as const;
type Phase = keyof typeof steps;
type Step = (typeof steps)[Phase][number];
type View = (typeof views)[number];
type Fixture = Awaited<ReturnType<typeof createCorrection>>;
type Receipt = {
  view: View;
  phase: Phase;
  step: Step;
  issued: boolean;
  ok: boolean;
  start?: number;
  stop?: number;
};
const withdrawnEvidence = [correction.value, correction.reference, correction.attribution];
const visible = (target: Locator) => target.first().waitFor({ state: 'visible' });

async function openReader(auth: NativeAuthStack, stack: NativeWebStack, view: View) {
  const { phone, member } = view;
  const context = await auth.newContext(member ? 'bob' : 'anonymous', {
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 850 },
    isMobile: phone,
    hasTouch: phone,
  });
  try {
    if (member) {
      await stack.authPersona('bob', 'renew');
      const session = await auth.signIn('bob', { context, sessionOnly: true });
      await session.continueOnPage().close();
    }
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.clearBrowserCache');
    await cdp.send('Network.emulateNetworkConditions', network);
    page.setDefaultTimeout(20_000);
    await page.addInitScript(() => {
      if (window !== top || !/\/changes\/?$/u.test(location.pathname)) return;
      performance.setResourceTimingBufferSize(4096);
      performance.addEventListener('resourcetimingbufferfull', () => performance.mark('w2-full'), { once: true });
      performance.mark('w2-document');
      if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) return;
      let remaining = 128;
      const monitor = new PerformanceObserver((list) => {
        for (const item of list.getEntries()) {
          if (remaining-- === 0) {
            performance.mark('w2-full');
            monitor.disconnect();
            return;
          }
          performance.measure('w2-busy', { start: item.startTime, duration: item.duration });
        }
      });
      monitor.observe({ type: 'longtask', buffered: true });
      performance.mark('w2-monitor');
    });
    return { context, page };
  } catch (error) {
    await context.close();
    throw error;
  }
}

function pathFor(fixture: Fixture, step: Step) {
  const root = fixture.character.path;
  if (step === 'history') return root + '/changes?revision=' + fixture.revision;
  if (step === 'value' || step === 'local-value') {
    const local = step === 'local-value';
    const query = new URLSearchParams({
      property: correction.property,
      statement: local ? fixture.initial : fixture.candidate,
      context: local ? fixture.local.contextId : GLOBAL_CONTEXT,
    });
    if (local) query.set('realm', fixture.local.realmId);
    return root + '/value?' + query;
  }
  const realm = step === 'global' ? undefined : step === 'pinned' ? fixture.local : fixture.inherited;
  return root + '/sources' + (realm ? '?realm=' + realm.realmId : '');
}

async function explanation(page: Page, fixture: Fixture, { step, phase }: Receipt) {
  if (step === 'history') {
    const panel = page.locator('[data-slot="subject-changes"]');
    if (phase === 'withdrawn') {
      await visible(panel.getByText('This information is not available.', { exact: true }));
      return;
    }
    await visible(panel.getByRole('heading', { name: 'Revision ' + fixture.revision, exact: true }));
    await visible(panel.getByText('A value was proposed. A proposal does not publish it.', { exact: true }));
    const reading = panel.getByRole('region', { name: 'Current facts' });
    await visible(reading.getByText('Suggestion accepted in this Context. Selection is still a separate decision.'));
    await visible(
      reading.getByText(
        phase === 'published'
          ? 'Selected in the current Context view.'
          : 'This statement is not the selected value. It may have changed or be concealed.',
        { exact: true },
      ),
    );
    return;
  }
  if (step === 'value' || step === 'local-value') {
    const panel = page.locator('[data-slot="value-explanation"]');
    if (step === 'local-value') {
      const preview = panel.locator('[data-content-item-slot="preview"]');
      await visible(preview.getByRole('link', { name: 'https://example.org/tide-archive/mara', exact: true }));
      await visible(panel.getByRole('link', { name: citation, exact: true }));
      await visible(panel.locator(`a[href*="/sources?realm=${fixture.local.realmId}"]`));
      expect(await panel.getByRole('alert').count()).toBe(0);
      for (const token of withdrawnEvidence) expect(await panel.getByText(token).count()).toBe(0);
      return;
    }
    if (phase === 'withdrawn') {
      await visible(
        panel.getByText(
          /^(This statement is not the selected value\. It may have changed or be concealed\.|This value is unavailable or concealed\.|This selection is unresolved\. No value is chosen here\.)$/,
        ),
      );
      expect(await panel.locator('[data-content-item-slot="preview"]').count()).toBe(0);
      return;
    }
    await visible(panel.locator('[data-content-item-slot="preview"]'));
    await visible(panel.getByText(correction.reference));
    return;
  }
  const panel = page.locator('[data-slot="subject-sources-detail"]');
  if (step !== 'pinned' && phase === 'withdrawn') {
    await visible(panel.getByText('No selected facts are available to explain. You can return to the subject.'));
    expect(await panel.locator('[data-slot="source-statement"]').count()).toBe(0);
    return;
  }
  const current = step === 'inherited' && phase === 'published';
  const statement = panel.locator('[data-slot="source-statement"]');
  await visible(statement.filter({ hasText: current ? correction.reference : citation }));
  expect(await statement.filter({ hasText: current ? citation : correction.reference }).count()).toBe(0);
  if (current) await visible(panel.getByText(correction.attribution));
  if (step === 'pinned') {
    const why = statement.filter({ hasText: citation }).getByRole('link', { name: 'Why this value', exact: true });
    await visible(why);
    expect(await why.getAttribute('href')).toBe(pathFor(fixture, 'local-value'));
  }
}

// Record clock domains independently. The host brackets the browser sample after
// both visibility clocks. No URL, query, DOM, identity or payload crosses this boundary.
async function observeHistory(page: Page, start: number) {
  const sent = performance.now() - start;
  const browser = await page.evaluate(() => {
    const marks = (name: string) => performance.getEntriesByName('w2-' + name, 'mark');
    const once = (name: string) => marks(name).length === 1 ? marks(name)[0]!.startTime : null;
    const [doc] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const scripts = resources.filter((resource) => {
      const url = new URL(resource.name, location.href);
      return url.origin === location.origin && /\.m?js$/u.test(url.pathname);
    });
    const list = once('list-start');
    function price(rows: PerformanceResourceTiming[]) {
      return rows.reduce((cost, row) => {
        cost.count++;
        cost.transfer += row.transferSize;
        cost.encoded += row.encodedBodySize;
        cost.decoded += row.decodedBodySize;
        cost.local += Number(row.transferSize === 0);
        cost.last = Math.max(cost.last, row.responseEnd);
        return cost;
      }, { count: 0, transfer: 0, encoded: 0, decoded: 0, local: 0, last: 0 });
    }
    const early = list === null ? null : price(scripts.filter((r) => r.responseEnd <= list));
    const busy = performance.getEntriesByName('w2-busy', 'measure');
    return {
      document: once('document'),
      response: doc?.responseStart,
      responseEnd: doc?.responseEnd,
      documentBytes: doc?.transferSize,
      interactive: doc?.domInteractive,
      client: once('client'),
      hydrated: once('hydrated'),
      list,
      listEnd: once('list-end'),
      detail: once('detail-start'),
      detailEnd: once('detail-end'),
      full: marks('full').length > 0 || resources.length >= 4096,
      all: price(scripts),
      early,
      crossing: list === null ? null : scripts.filter((r) => r.startTime < list && r.responseEnd > list).length,
      otherEarlyBytes: list === null || !early ? null : resources.reduce(
        (sum, r) => sum + (r.responseEnd <= list ? r.transferSize : 0), 0,
      ) - early.transfer,
      long: once('monitor') === null || list === null ? null : busy.reduce(
        (sum, r) => sum + Math.max(0, Math.min(list - r.startTime, r.duration)), 0,
      ),
      age: performance.now(),
    };
  });
  return { sent, received: performance.now() - start, browser };
}

function historyOwners(fixture: Fixture, records: readonly NativeKernelRequest[]) {
  const rows = records.filter((row) => !row.fixtureRequest);
  if (rows.length > 64) return null;
  const origin = Math.min(...rows.map((row) => row.correction?.start ?? Infinity));
  const subject = '/v1/subjects/' + fixture.character.id;
  const revisions = subject + '/revisions';
  return rows.map((row) => {
    const path = row.url.split('?', 1)[0];
    const kind = row.method === 'POST' && path === '/v1/viewerActions' ? 'actions'
      : row.method !== 'GET' ? 'other'
      : path === subject ? 'subject'
      : path === revisions ? 'list'
      : path === revisions + '/' + fixture.revision ? 'detail'
      : 'other';
    const time = row.correction;
    return {
      kind,
      status: row.responseStatus ?? null,
      at: time ? time.start - origin : null,
      ms: time?.end !== undefined ? time.end - time.start : null,
    };
  });
}

async function visit(
  stack: NativeWebStack,
  fixture: Fixture,
  page: Page,
  receipt: Receipt,
  acknowledged?: number,
) {
  const { phase, step, view } = receipt;
  // Keep late reads with the document that issued them. A replacement navigation
  // can discard a response body even though its HTTP status was already observed.
  const pending = new Set<Request>();
  const relevant = (request: Request) => ['document', 'xhr', 'fetch'].includes(request.resourceType());
  let started = 0;
  let unattributed = 0;
  let aborted = 0;
  let lost = 0;
  let missing = 0;
  let unfinished = 0;
  let bodies = 0;
  let inspected = 0;
  let exposed = 0;
  function onRequest(request: Request) {
    if (!relevant(request)) return;
    pending.add(request);
    started++;
  }
  function onFinished(request: Request) {
    pending.delete(request);
  }
  function onFailure(request: Request) {
    if (pending.delete(request)) aborted++;
  }
  function observe(response: Response) {
    if (phase !== 'withdrawn' || !relevant(response.request())) return;
    if (response.status() === 204 || (response.status() >= 300 && response.status() < 400)) return;
    if (!pending.has(response.request())) unattributed++;
    bodies++;
    void response.text().then(
      (text) => {
        if (withdrawnEvidence.some((value) => text.includes(value))) exposed++;
        inspected++;
      },
      (error: unknown) => {
        if (response.request().failure()) lost++;
        else if (error instanceof Error && /No resource|No data|evicted/i.test(error.message)) missing++;
        else unfinished++;
        inspected++;
      },
    );
  }
  receipt.start = (await stack.sampleKernelRequests()).length;
  page.on('request', onRequest);
  page.on('requestfinished', onFinished);
  page.on('requestfailed', onFailure);
  page.on('response', observe);
  let status = 0;
  let stage = 'document';
  let visibleMs: number | undefined;
  let readyMs: number | undefined;
  let unread = 0;
  let domLeak = false;
  receipt.issued = true;
  const start = performance.now();
  try {
    const response = await page.goto(new URL(pathFor(fixture, step), stack.web).href, { waitUntil: 'commit' });
    status = response?.status() ?? 0;
    expect(status).toBe(200);
    stage = 'explanation';
    await explanation(page, fixture, receipt);
    visibleMs = performance.now() - start;
    stage = 'reader';
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    if (view.member) await visible(page.locator('#account-menu-button:visible, #phone-account-menu-button:visible'));
    expect((await page.locator('#account-menu-button').count()) > 0).toBe(view.member);
    await explanation(page, fixture, receipt);
    readyMs = performance.now() - start;
    stage = 'complete';
  } finally {
    const elapsed = performance.now() - start;
    // This drain is outside both visibility clocks. Include the requests and its
    // elapsed time in the ledger, including any timeout or unread response.
    const until = performance.now() + 5_000;
    let quiet = false;
    let snapshotRestarts = 0;
    let clock: Awaited<ReturnType<typeof observeHistory>> | undefined;
    let owners: ReturnType<typeof historyOwners> = null;
    try {
      do {
        const prior = started;
        const settled = () => pending.size === 0 && started === prior && bodies === inspected;
        // Use the host clock so a backgrounded reader cannot stall the receipt.
        await Bun.sleep(2 * network.latency);
        if (!settled() && performance.now() < until) continue;
        if (phase === 'withdrawn') {
          const content = await page.content().catch(() => undefined);
          if (content === undefined) unread++;
          else domLeak ||= withdrawnEvidence.some((part) => content.includes(part));
        }
        // Snapshotting the DOM and the Kernel log both yield to late browser traffic.
        // A new request belongs to this document even when it also finishes during the snapshot.
        if (step === 'history') clock = await observeHistory(page, start).catch(() => undefined);
        const sampled = await stack.sampleKernelRequests();
        receipt.stop = sampled.length;
        if (step === 'history') owners = historyOwners(fixture, sampled.slice(receipt.start, receipt.stop));
        quiet = settled();
        if (!quiet) snapshotRestarts++;
      } while (!quiet && performance.now() < until);
    } catch {
      quiet = false;
    } finally {
      page.off('request', onRequest);
      page.off('requestfinished', onFinished);
      page.off('requestfailed', onFailure);
      page.off('response', observe);
    }
    const drainMs = performance.now() - start - elapsed;
    unread += lost + missing + unfinished + (bodies - inspected);
    quiet &&= pending.size === 0 && unattributed === 0;
    if (receipt.stop === undefined) receipt.stop = (await stack.sampleKernelRequests()).length;
    receipt.ok = stage === 'complete' && quiet && !domLeak && exposed === 0 && unread === 0;
    console.info(
      'correction-visit',
      JSON.stringify({
        phase,
        step,
        view,
        stage,
        status,
        visibleMs,
        readyMs,
        elapsed,
        ok: receipt.ok,
        supported: true,
        fromAckAtStart: acknowledged === undefined ? undefined : start - acknowledged,
        bodies,
        drainMs,
        snapshotRestarts,
        unattributed,
        ...(step === 'history' ? { history: { clock: clock ?? null, owners } } : {}),
        started,
        aborted,
        pending: pending.size,
        quiet,
        lost,
        missing,
        unfinished,
        exposed,
        unread,
        domLeak,
      }),
    );
  }
}

nativeTest('explain one correction before selection, after selection and after withdrawal', 2_100_000, async () => {
  const plan: Receipt[] = (Object.keys(steps) as Phase[]).flatMap((phase) =>
    views.flatMap((view) => steps[phase].map((step) => ({ phase, step, view, issued: false, ok: false }))),
  );
  console.info('correction-plan', JSON.stringify({ steps, views, network, localExplanation: true, count: plan.length }));
  await prepareNativeAuthMessages();
  const stack = await startNativeWebStack({ bundledClient: true, semanticFirstPublicEditor: true });
  let auth: NativeAuthStack | undefined;
  const readers = new Map<View, { context: BrowserContext; page: Page }>();
  try {
    auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
    const fixture = await createCorrection(stack);
    for (const view of views) {
      try {
        readers.set(view, await openReader(auth, stack, view));
      } catch {
        console.info('correction-reader-failure', JSON.stringify(view));
      }
    }
    for (const phase of Object.keys(steps) as Phase[]) {
      const ack =
        phase === 'published' ? await fixture.publish() : phase === 'withdrawn' ? await fixture.withdraw() : undefined;
      for (const receipt of plan.filter((entry) => entry.phase === phase)) {
        const reader = readers.get(receipt.view);
        if (!reader) continue;
        try {
          await visit(stack, fixture, reader.page, receipt, ack);
        } catch {
          // Keep the original in the plan and let unrelated views finish.
          receipt.ok = false;
        }
      }
    }
    expect(plan.filter((entry) => entry.ok).length).toBe(plan.length);
  } finally {
    try {
      await Promise.allSettled([...readers.values()].map((reader) => reader.context.close()));
      const requests = await stack.sampleKernelRequests();
      const ledger = plan.map(({ start, stop, ...entry }) => {
        const slice = start === undefined ? [] : requests.slice(start, stop).filter((r) => !r.fixtureRequest);
        return {
          ...entry,
          supported: true,
          requests: slice.length,
          refused: slice.filter((r) => (r.responseStatus ?? 0) >= 400).length,
          pending: slice.filter((r) => r.responseStatus === undefined).length,
        };
      });
      const publicRequests = requests.filter((r) => !r.fixtureRequest);
      for (const row of ledger) console.info('correction-slot', JSON.stringify(row));
      console.info(
        'correction-ledger',
        JSON.stringify({
          total: publicRequests.length,
          refused: publicRequests.filter((r) => (r.responseStatus ?? 0) >= 400).length,
          pending: publicRequests.filter((r) => r.responseStatus === undefined).length,
          gap: publicRequests.length - ledger.reduce((count, row) => count + row.requests, 0),
        }),
      );
    } finally {
      try {
        await auth?.stop();
      } finally {
        await stack.stop();
      }
    }
  }
});
