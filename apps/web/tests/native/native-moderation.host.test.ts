import { expect as bunExpect } from 'bun:test';
import { dirname, relative, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Locator, Page, Request, Response as BrowserResponse } from 'playwright';
import { releaseWebOutputEnv } from '../../scripts/bundled-web-startup.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest, settledWithin } from './lifecycle.ts';
import {
  nativeReportTurnstileSiteKey,
  nativeReportTurnstileToken,
  routeNativeReportVerification,
  startNativeModerationFixture,
  type NativeModerationFixture,
} from './native-moderation-fixture.ts';

let fixture: NativeModerationFixture | undefined;
const lifecycle = new NativeTestLifecycle('native moderation');

function expect(actual: unknown) {
  const locator = actual as Partial<Locator> | null;
  if (typeof locator?.innerText === 'function') {
    const contains = async (expected: string, negated = false) => {
      const deadline = Date.now() + 15_000;
      let text = '';
      while (Date.now() < deadline) {
        try {
          text = await locator.innerText!({ timeout: 250 });
        } catch {
          text = '';
        }
        if (text.includes(expected) !== negated) return;
        await Bun.sleep(50);
      }
      bunExpect(text.includes(expected)).toBe(!negated);
    };
    return {
      toContainText: (expected: string) => contains(expected),
      not: { toContainText: (expected: string) => contains(expected, true) },
    };
  }
  return bunExpect(actual);
}

nativeBeforeAll(lifecycle, 300_000, async () => {
  fixture = await startNativeModerationFixture();
});

nativeAfterAll(lifecycle, 300_000);

function pageFor(journey: Awaited<ReturnType<NativeModerationFixture['auth']['signIn']>>): Page {
  const page = journey.context.pages().at(-1);
  if (!page) throw new Error('Auth did not keep the served browser page open');
  return page;
}

function discussionQueue(placeId: string, queue: 'reports' | 'appeals') {
  return `/v1/publication-places/${placeId}/${queue}?kind=discussion&limit=20`;
}

function discussionWorkbench(current: NativeModerationFixture) {
  return `${current.stack.web}/en/moderation/workbench?place=${current.realmId}`;
}

function caseLink(page: Page, id: string) {
  return page.locator('[data-workbench-frame]').getByRole('link', { name: `Open case ${id}`, exact: true });
}

async function visit(page: Page, url: string): Promise<Awaited<ReturnType<Page['goto']>>> {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  return response;
}

type ReportBrowserStep = (name: string, action: (timeout: number) => Promise<unknown>) => Promise<void>;

async function observeReportBrowserSteps(
  page: Page,
  target: URL,
  budget: number,
  run: (step: ReportBrowserStep) => Promise<void>,
): Promise<void> {
  const started = performance.now();
  const requests: { method: string; path: string; status: number | 'pending' | 'failed' }[] = [];
  const queueAdvice: (typeof requests)[number]['status'][] = [];
  const note = (request: Request, status: (typeof requests)[number]['status']) => {
    const source = new URL(request.url());
    if (
      source.origin !== target.origin ||
      (request.resourceType() !== 'document' &&
        !source.pathname.startsWith('/_serverFn/') &&
        status !== 'failed' &&
        (typeof status !== 'number' || status < 400))
    )
      return;
    if (source.pathname.startsWith('/_serverFn/')) {
      const operation = Buffer.from(source.pathname.slice('/_serverFn/'.length), 'base64url').toString('utf8');
      if (operation.includes('loadCommunityQueueTargets')) {
        queueAdvice.push(status);
        if (queueAdvice.length > 8) queueAdvice.shift();
      }
    }
    requests.push({ method: request.method(), path: source.pathname, status });
    if (requests.length > 16) requests.shift();
  };
  const startedRequest = (request: Request) => note(request, 'pending');
  const replied = (response: BrowserResponse) => note(response.request(), response.status());
  const failedRequest = (request: Request) => note(request, 'failed');
  page.on('request', startedRequest);
  page.on('response', replied);
  page.on('requestfailed', failedRequest);
  let stage = 'start';
  try {
    await run(async (name, action) => {
      stage = name;
      await action(Math.max(1, budget - (performance.now() - started)));
    });
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : 'unknown error';
    const location = new URL(page.url());
    const scopeOperands = {
      scope: location.searchParams.has('scope'),
      container: location.searchParams.has('container'),
    };
    throw new Error(
      `Report route ${target.pathname} failed at ${stage} after ${Math.round(performance.now() - started)}ms (${name}). ` +
        `Current path ${location.pathname} and scope operand presence ${JSON.stringify(scopeOperands)}. ` +
        `Recent request statuses ${JSON.stringify(requests)}. ` +
        `Community report advice request statuses ${JSON.stringify(queueAdvice)}.`,
    );
  } finally {
    page.off('request', startedRequest);
    page.off('response', replied);
    page.off('requestfailed', failedRequest);
  }
}

async function visitReportRoute(
  page: Page,
  url: string,
  mounted?: Locator,
  follow?: {
    link: Locator;
    matches?: (url: URL) => boolean;
  },
): Promise<BrowserResponse | null> {
  const target = new URL(url);
  let document: BrowserResponse | null = null;
  await observeReportBrowserSteps(page, target, 120_000, async (step) => {
    if (follow) {
      await step('mounted scope link', (timeout) => follow.link.waitFor({ state: 'visible', timeout }));
      await step('follow link', (timeout) => follow.link.click({ timeout }));
    } else
      await step('document', async (timeout) => {
        document = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
      });
    await step('exact route', (timeout) =>
      page.waitForURL(
        (location) =>
          location.origin === target.origin && (follow?.matches?.(location) ?? location.pathname === target.pathname),
        { waitUntil: 'domcontentloaded', timeout },
      ),
    );
    await step('hydration', (timeout) => page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout }));
    if (mounted) await step('mounted control', (timeout) => mounted.waitFor({ state: 'visible', timeout }));
  });
  return document;
}

async function openReportTargetMenu(
  page: Page,
  name: string,
  label: string,
  ssr: BrowserResponse | null,
  scope: Page | Locator = page,
) {
  const actions = scope.getByRole('button', { name, exact: true }).and(page.locator(':enabled'));
  const item = page.getByRole('menuitem', { name: label, exact: true });
  const snapshot = () =>
    page
      .evaluate(
        ({ triggerName, itemName }) => {
          const trigger = [...document.querySelectorAll('button[aria-label]')].find(
            (button) => button.getAttribute('aria-label') === triggerName,
          );
          const items = [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent?.trim());
          return {
            hydrated: document.documentElement.hasAttribute('data-hydrated'),
            signedInShell: !!document.getElementById('account-menu-button'),
            sessionPending: !!document.querySelector('[data-session-pending]'),
            navigationKey: typeof history.state?.__TSR_key === 'string' ? (history.state.__TSR_key as string) : null,
            triggerPresent: !!trigger,
            triggerDisabled: trigger?.matches(':disabled') ?? false,
            triggerBusy: trigger?.getAttribute('aria-busy') === 'true',
            triggerExpanded: trigger?.getAttribute('aria-expanded') === 'true',
            triggerOwnsFocus: document.activeElement === trigger,
            menuOpen: !!document.querySelector('[role="menu"]'),
            copyItem: items.includes('Copy link'),
            discussionsItem: items.includes('Discussions'),
            reportItem: items.includes(itemName),
          };
        },
        { triggerName: name, itemName: label },
      )
      .catch(() => null);
  const before = await snapshot();
  try {
    await observeReportBrowserSteps(page, new URL(page.url()), 15_000, async (step) => {
      await step('open target actions', (timeout) => actions.press('Enter', { timeout }));
      await step('mounted report item', (timeout) => item.waitFor({ state: 'visible', timeout }));
    });
  } catch (cause) {
    const after = await snapshot();
    const documentHasFixtureSitekey = await ssr?.text().then(
      (body) => body.includes(nativeReportTurnstileSiteKey),
      () => null,
    );
    const diagnostic = {
      documentStatus: ssr?.status() ?? null,
      documentHasFixtureSitekey: documentHasFixtureSitekey ?? null,
      navigationKeyStable:
        before?.navigationKey && after?.navigationKey ? before.navigationKey === after.navigationKey : null,
      before: before && { ...before, navigationKey: undefined },
      after: after && { ...after, navigationKey: undefined },
    };
    throw new Error(`${name} did not show the report item. ${JSON.stringify(diagnostic)}`, { cause });
  }
  return item;
}

async function openReportReview(page: Page, report: Locator): Promise<void> {
  const disclosure = report.getByRole('button', { name: 'Review report', exact: true });
  const enabled = disclosure.and(page.locator(':enabled'));
  const expanded = disclosure.and(page.locator('button[aria-expanded="true"]'));
  await observeReportBrowserSteps(page, new URL(page.url()), 15_000, async (step) => {
    await step('enabled report review', (timeout) => enabled.waitFor({ state: 'visible', timeout }));
    await step('open report review', (timeout) => enabled.click({ timeout }));
    await step('expanded report review', (timeout) => expanded.waitFor({ state: 'visible', timeout }));
  });
}

async function reload(page: Page): Promise<void> {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
}

async function nativeJson<T>(response: Response, path: string): Promise<T> {
  const body = await response.text();
  if (!response.ok) throw new Error(`GET ${path}: ${response.status} ${body}`);
  return JSON.parse(body) as T;
}

async function waitForDecisionNotice(current: NativeModerationFixture) {
  const accountId = current.identities['moderation-author'].accountId;
  const path = `/v1/accounts/${accountId}/notifications?limit=50`;
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const { items } = await nativeJson<{
      items: { id: string; kind: string; decisionId: string | null; postId: string | null }[];
    }>(await current.stack.kernel(path, {}, 'moderation-author'), path);
    const notice = items.find((item) => item.kind === 'moderation_decision' && item.postId === current.postId);
    if (notice?.decisionId) {
      bunExpect(notice).toMatchObject({
        threadId: current.threadId,
        actorId: null,
        actions: { open: { kind: 'moderation_decision', decisionId: notice.decisionId } },
      });
      return {
        noticeId: notice.id,
        decisionId: notice.decisionId,
        path: `/v1/accounts/${accountId}/notifications/${notice.id}`,
      };
    }
    await Bun.sleep(250);
  }
  throw new Error(`No author decision notice for post ${current.postId} within 20 seconds`);
}

type NativeReport = {
  id: string;
  target: { kind: string; id: string };
  revisionId: string | null;
  reason: string;
  reporterId: string | null;
  evidence: string | null;
  outcome: string | null;
};

async function reportQueue(current: NativeModerationFixture, path: string) {
  const { reports } = await nativeJson<{ reports: NativeReport[] }>(
    await current.stack.kernel(path, {}, 'moderator'),
    path,
  );
  return reports;
}

async function waitForReport(
  current: NativeModerationFixture,
  path: string,
  reportId: string,
  outcome: 'actioned' | 'dismissed' | null = null,
) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const report = (await reportQueue(current, path)).find((item) => item.id === reportId);
    if (report?.outcome === outcome) return report;
    await Bun.sleep(250);
  }
  throw new Error(`Report ${reportId} did not reach ${outcome ?? 'pending'} in ${path} within 20 seconds`);
}

nativeTest('a catalogue moderator finds the Global reports queue through the staff entry', 120_000, async () => {
  const current = fixture!;
  const journey = await current.auth.signIn('editor');
  const page = pageFor(journey);
  try {
    await visit(page, `${current.stack.web}/en/platform/staff`);
    const tools = page.getByRole('region', { name: 'Staff tools', exact: true });
    const catalogue = tools.getByRole('link', { name: 'Open catalogue reports', exact: true });
    await catalogue.waitFor();
    bunExpect(await tools.getByRole('link', { name: 'Review account verifications' }).count()).toBe(0);
    await catalogue.click();
    await page.waitForURL('**/moderation/catalogue');
    await page.getByRole('heading', { name: 'Moderation reports', exact: true }).waitFor();
  } finally {
    await page.close();
  }
});

nativeTest(
  'a Realm report stays separate from discussions at the same place through dismissal and reporter readback',
  240_000,
  async () => {
    const current = fixture!;
    const realmUrl = `${current.stack.web}/en/realms/${current.realmId}`;
    const journey = await current.auth.signIn('moderation-alice', {
      context: await current.auth.newContext('moderation-alice'),
      sessionOnly: true,
    });
    const page = journey.continueOnPage();
    try {
      await routeNativeReportVerification(page);
      const header = page.locator('[data-slot="community-home-actions"]');
      const actions = header.getByRole('button', { name: 'More actions', exact: true }).and(page.locator(':enabled'));
      const document = await visitReportRoute(page, realmUrl, actions);
      const label = 'Report this Realm';
      const reportAction = await openReportTargetMenu(page, 'More actions', label, document, header);
      bunExpect(await page.getByRole('menuitem', { name: 'Report this Space', exact: true }).count()).toBe(0);
      await reportAction.press('Enter');
      const dialog = page.getByRole('dialog', { name: label, exact: true });
      await dialog.getByRole('radio', { name: 'Spam', exact: true }).check();
      const target = { kind: 'realm', id: current.realmId } as const;
      const reportId = await submitReport(current, page, dialog, { target, reason: 'spam' });
      const receiptPath = `/en/moderation/reports/${reportId}`;
      const status = page.getByRole('article', { name: 'Your report', exact: true });
      await followReportReceipt(page, dialog, header, current.stack.web, reportId);
      await expect(status).toContainText('Pending review');

      const realmReports = `/v1/realms/${current.realmId}/reports?limit=20`;
      const report = await waitForReport(current, realmReports, reportId);
      bunExpect(report).toMatchObject({ target, revisionId: null, reason: 'spam' });
      const discussions = await reportQueue(current, discussionQueue(current.realmId, 'reports'));
      bunExpect(discussions.map(({ id }) => id)).not.toContain(reportId);

      // The Realm's own report link must select the container, even when it also hosts discussions.
      const moderatorJourney = await current.auth.signIn('moderator', {
        context: await current.auth.newContext('moderator'),
        sessionOnly: true,
      });
      const moderator = moderatorJourney.continueOnPage();
      try {
        const queueUrl = `${current.stack.web}/en/moderation/workbench`;
        const matchesScope = (url: URL) =>
          url.searchParams.get('scope') === 'realm' &&
          url.searchParams.get('container') === current.realmId &&
          !url.searchParams.has('place');
        const matchesQueue = (url: URL) => url.pathname === '/en/moderation/workbench' && matchesScope(url);
        const link = moderator.getByRole('link', { name: 'Reports about this Realm', exact: true });
        await visitReportRoute(moderator, realmUrl, link);
        const open = caseLink(moderator, reportId);
        await visitReportRoute(moderator, queueUrl, open, { link, matches: matchesQueue });
        const casePath = `/en/moderation/cases/${reportId}`;
        const review = moderator.getByRole('article').filter({ hasText: reportId });
        await visitReportRoute(
          moderator,
          current.stack.web + casePath,
          review.getByRole('button', { name: 'Review report', exact: true }),
          { link: open, matches: (url) => url.pathname === casePath && matchesScope(url) },
        );
        await openReportReview(moderator, review);
        bunExpect(await review.getByRole('button', { name: 'Take down', exact: true }).count()).toBe(0);
        await review.getByRole('button', { name: 'Dismiss', exact: true }).click();
        await expect(review).toContainText('Dismissed');
        await waitForReport(current, realmReports, reportId, 'dismissed');
        await visitReportRoute(moderator, queueUrl, moderator.getByText('Queue access checked', { exact: true }), {
          link: moderator.getByRole('link', { name: 'Return to this queue', exact: true }),
          matches: matchesQueue,
        });
        bunExpect(await open.count()).toBe(0);
        await visitReportRoute(
          moderator,
          `${queueUrl}?realm=${current.realmId}`,
          moderator.getByRole('heading', { name: 'Moderator workbench', exact: true }),
        );
        bunExpect(new URL(moderator.url()).searchParams.get('scope')).toBeNull();
        bunExpect(await open.count()).toBe(0);
      } finally {
        await moderatorJourney.context.close();
      }
      await visitReportRoute(page, current.stack.web + receiptPath, status);
      await expect(status).toContainText('Dismissed');
    } finally {
      await journey.context.close();
    }
  },
  lifecycle,
);

// TanStack Start encodes requests and responses differently. Use the codec installed by the served client.
const reactStart = Bun.resolveSync('@tanstack/react-start/client-rpc', import.meta.dir);
const startClientCore = Bun.resolveSync('@tanstack/start-client-core', dirname(reactStart));
const { fromJSON, fromCrossJSON } = await import(Bun.resolveSync('seroval', dirname(startClientCore)));

function matchesCommand(request: Request, expected: object) {
  try {
    const { data } = fromJSON(request.postDataJSON());
    const { idempotencyKey, ...operands } = data;
    return (
      typeof idempotencyKey === 'string' &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(idempotencyKey) &&
      isDeepStrictEqual(operands, expected)
    );
  } catch {
    return false;
  }
}

async function commandResult(response: BrowserResponse) {
  bunExpect(response.status()).toBe(200);
  bunExpect(await response.headerValue('x-tss-serialized')).toBe('true');
  return fromCrossJSON(await response.json(), {}).result;
}

async function submitModerationCommand(page: Page, button: Locator, expected: object) {
  const origin = new URL(page.url()).origin;
  const [response] = await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      const request = response.request();
      return (
        request.method() === 'POST' &&
        url.origin === origin &&
        url.pathname.startsWith('/_serverFn/') &&
        matchesCommand(request, expected)
      );
    }),
    button.press('Enter'),
  ]);
  return commandResult(response);
}

const reportActionSource = 'src/report/actions.ts';
const reportActionHandler = 'sendReport_createServerFn_handler';

function reportActionIds(): ReadonlySet<string> {
  const files = [reportActionSource];
  const bundleRoot =
    process.env[releaseWebOutputEnv] ?? resolve(import.meta.dir, '../../../../.temp/native-web-state/compiled-web');
  files.push(relative(bundleRoot, resolve(import.meta.dir, '../..', reportActionSource)));
  // TanStack Start hashes the Vite-root-relative file and handler name in a build.
  return new Set(
    files.map((file) => new Bun.CryptoHasher('sha256').update(`${file}--${reportActionHandler}`).digest('hex')),
  );
}

function isReportAction(id: string, builtIds: ReadonlySet<string>): boolean {
  if (builtIds.has(id)) return true;
  // Development encodes the extracted file locator and the export instead.
  if (!/^[a-zA-Z0-9_-]{1,1024}$/.test(id)) return false;
  try {
    const { file, export: name } = JSON.parse(Buffer.from(id, 'base64url').toString()) as {
      file?: unknown;
      export?: unknown;
    };
    if (name !== reportActionHandler || typeof file !== 'string') return false;
    const source = file.split('?')[0];
    return source === reportActionSource || source?.endsWith(`/${reportActionSource}`) === true;
  } catch {
    return false;
  }
}

async function submitReport(
  fixture: NativeModerationFixture,
  page: Page,
  dialog: Locator,
  expected:
    | { target: { kind: 'post'; id: string }; revisionId: string; reason: 'other'; evidence: string }
    | { target: { kind: 'realm'; id: string }; reason: 'spam' },
): Promise<string> {
  const payload = { ...expected, botToken: nativeReportTurnstileToken };
  let reportId: string | undefined;
  const website = new URL(fixture.stack.web).origin;
  const builtIds = reportActionIds();
  const serverPrefix = '/_serverFn/';
  const route = (request: Request) => {
    const url = new URL(request.url());
    if (request.method() === 'POST' && url.origin === website && url.pathname.startsWith(serverPrefix))
      return url.pathname;
  };
  const exactAction = (path: string) => isReportAction(path.slice(serverPrefix.length), builtIds);
  const requests = new Map<
    Request,
    {
      path: string;
      reportAction: boolean;
      bodyAvailable: boolean;
      payloadMatches: boolean;
      fixtureTokenPresent: boolean;
      status: number | 'pending' | 'failed';
    }
  >();
  const requestStarted = (request: Request) => {
    const path = route(request);
    if (!path || requests.size >= 8) return;
    const body = request.postData();
    requests.set(request, {
      path,
      reportAction: exactAction(path),
      bodyAvailable: body !== null,
      payloadMatches: matchesCommand(request, payload),
      fixtureTokenPresent: body?.includes(nativeReportTurnstileToken) === true,
      status: 'pending',
    });
  };
  const updateStatus = (request: Request, status: number | 'failed') => {
    const observed = requests.get(request);
    if (observed) observed.status = status;
  };
  const responseReceived = (response: BrowserResponse) => updateStatus(response.request(), response.status());
  const requestFailed = (request: Request) => updateStatus(request, 'failed');

  const beforeReport = (await fixture.stack.sampleKernelRequests()).length;
  const widget = dialog.getByRole('group', { name: 'Verification', exact: true });
  const rendered = widget.locator('[data-native-report-widget]');
  const delivered = rendered.and(page.locator('[data-native-report-token="delivered"]'));
  const submit = dialog.getByRole('button', { name: 'Submit report', exact: true }).and(page.locator(':enabled'));
  let stage = 'verification widget';
  let widgetKey: string | null = null;
  let tokenDelivered = false;
  let submitEnabled = false;
  let kernel: { status: number | 'pending'; failed: boolean }[] | undefined;
  page.on('request', requestStarted);
  page.on('response', responseReceived);
  page.on('requestfailed', requestFailed);
  try {
    await rendered.waitFor({ state: 'attached', timeout: 15_000 });
    widgetKey = await rendered.getAttribute('data-native-report-widget', { timeout: 15_000 });
    bunExpect(widgetKey).toBe('expected-key');
    stage = 'verification token';
    await delivered.waitFor({ state: 'attached', timeout: 15_000 });
    tokenDelivered = true;
    stage = 'enabled Submit report';
    await submit.waitFor({ state: 'visible', timeout: 15_000 });
    submitEnabled = true;
    stage = 'report action response';
    const [receipt] = await Promise.all([
      page.waitForResponse(
        (response) => {
          const path = route(response.request());
          return path !== undefined && exactAction(path) && matchesCommand(response.request(), payload);
        },
        { timeout: 15_000 },
      ),
      submit.press('Enter', { timeout: 15_000 }),
    ]);
    stage = 'report acknowledgement';
    const result = await commandResult(receipt);
    bunExpect(result).toMatchObject({ ok: true, reportId: bunExpect.any(String) });
    reportId = result.reportId;
    stage = 'report action settled';
  } finally {
    try {
      // Sample independently even when the browser never sees a response. Keep pending and unavailable distinct.
      const snapshot = await settledWithin(fixture.stack.sampleKernelRequests(), 5_000).catch(() => undefined);
      kernel = snapshot
        ?.slice(beforeReport)
        .filter((request) => !request.fixtureRequest && request.method === 'POST' && request.url === '/v1/reports')
        .map((request) => ({ status: request.responseStatus ?? 'pending', failed: request.failure !== undefined }));
      console.info(
        'W32 served report submission',
        JSON.stringify({
          stage,
          target: expected.target,
          reportId,
          widgetKey,
          tokenDelivered,
          submitEnabled,
          website: [...requests.values()],
          kernel: kernel ?? 'unavailable',
        }),
      );
    } finally {
      page.off('request', requestStarted);
      page.off('response', responseReceived);
      page.off('requestfailed', requestFailed);
    }
  }
  bunExpect(kernel).toEqual([{ status: 201, failed: false }]);
  if (!reportId) throw new Error('The Website returned no report ID');
  return reportId;
}

async function followReportReceipt(page: Page, dialog: Locator, scope: Locator, web: string, reportId: string) {
  const path = `/en/moderation/reports/${reportId}`;
  if (await dialog.isVisible()) {
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden', timeout: 15_000 });
  }
  const link = scope.getByRole('link', { name: 'View report status', exact: true });
  await link.waitFor({ state: 'visible', timeout: 15_000 });
  bunExpect(await link.getAttribute('href')).toBe(path);
  const receipt = page.getByRole('article', { name: 'Your report', exact: true });
  await visitReportRoute(page, web + path, receipt, { link });
  return receipt;
}

async function verifyPendingAppeal(page: Page, conflict: boolean) {
  const pending = page.getByText('Your appeal is pending review.', { exact: true });
  const retry = page.getByRole('button', { name: 'Retry current decision', exact: true });
  await pending.or(retry).waitFor({ state: 'visible', timeout: 15_000 });
  if (await retry.isVisible()) {
    // A changed native observation retires the private visit. Only a fresh read can restore its decision.
    await expect(page.getByRole('alert')).toContainText('This decision is unavailable for your current sign-in.');
    await retry.click();
  } else if (conflict) {
    await expect(page.getByRole('alert')).toContainText(
      'The appeal was not accepted because it conflicts with the current decision or appeal.',
    );
  }
  await pending.waitFor({ state: 'visible', timeout: 15_000 });
  bunExpect(await page.getByRole('button', { name: 'Submit appeal', exact: true }).count()).toBe(0);
}

async function checkBrowserCommand(current: NativeModerationFixture, start: number, path: string, status: number) {
  const requests = (await current.stack.sampleKernelRequests())
    .slice(start)
    .filter((request) => !request.fixtureRequest && request.method === 'POST' && request.url === path);
  bunExpect(requests.map((request) => request.responseStatus)).toEqual([status]);
}

async function checkRefusal(response: Response, ...privateValues: string[]) {
  bunExpect([401, 403, 404]).toContain(response.status);
  const text = await response.text();
  for (const value of privateValues) bunExpect(text).not.toContain(value);
}

nativeTest(
  'native moderation reports, decisions and appeals stay private, scoped and receipt-backed through served pages',
  300_000,
  async () => {
    const current = fixture!;
    const reportEvidence = 'PRIVATE_REPORT_SENTINEL_native-report-details';
    const appealStatement =
      'I did not intend to share identifying information. Please review the decision independently.';
    const decisionReason = 'The visible reply exposed personal information.';
    const resolutionStatement = 'Independent moderator review reverses the decision.';

    const alice = await current.auth.signIn('moderation-alice');
    const alicePage = pageFor(alice);
    await routeNativeReportVerification(alicePage);
    const threadUrl = `${current.stack.web}/en/threads/${current.threadId}`;
    await visit(alicePage, threadUrl);
    await expect(alicePage.locator(`#post-${current.postId}`)).toContainText('A visible reply that Alice can report.');
    expect((await alice.requestHeaders()).every((headers) => !headers.has('authorization'))).toBe(true);
    expect(
      (await current.auth.context('moderation-alice').then((context) => context.cookies(current.stack.web))).some(
        ({ name }) => name === '__Host-rezics_session',
      ),
    ).toBe(true);

    // Alice reports the visible revision. Match the actual form, Website receipt and native Post queue by ID.
    const postPath = `/v1/posts/${current.postId}`;
    const { post } = await nativeJson<{ post: { id: string; revisionId: string } }>(
      await current.stack.kernel(postPath, {}, 'moderation-alice'),
      postPath,
    );
    bunExpect(post.id).toBe(current.postId);
    const reply = alicePage.locator(`#post-${current.postId}`);
    await reply.getByRole('button', { name: 'More actions', exact: true }).click();
    await alicePage.getByRole('menuitem', { name: 'Report', exact: true }).click();
    const reportDialog = alicePage.getByRole('dialog', { name: 'Report this content', exact: true });
    await reportDialog.getByRole('radio', { name: 'Other', exact: true }).check();
    await reportDialog.getByRole('textbox', { name: 'Additional details', exact: true }).fill(reportEvidence);
    const submission = {
      target: { kind: 'post', id: current.postId },
      revisionId: post.revisionId,
      reason: 'other',
      evidence: reportEvidence,
    } as const;
    const reportId = await submitReport(current, alicePage, reportDialog, submission);
    const reportPath = `${postPath}/reports?limit=20`;
    const report = await waitForReport(current, reportPath, reportId);
    bunExpect(report).toMatchObject({ ...submission, reporterId: current.identities['moderation-alice'].accountId });
    const reporterReceipt = await followReportReceipt(alicePage, reportDialog, reply, current.stack.web, reportId);
    await expect(reporterReceipt).toContainText(reportEvidence);
    await expect(reporterReceipt).toContainText('Pending review');
    await alicePage.close();

    // The public discussion does not disclose the private case to readers or anonymous visitors.
    const discussionReports = discussionQueue(current.realmId, 'reports');
    await waitForReport(current, discussionReports, reportId);
    const realmReports = await reportQueue(current, `/v1/realms/${current.realmId}/reports?limit=20`);
    bunExpect(realmReports.map(({ id }) => id)).not.toContain(reportId);
    for (const persona of ['outsider', undefined] as const) {
      for (const path of [reportPath, discussionReports, `/v1/reports/${reportId}`]) {
        await checkRefusal(await current.stack.kernel(path, {}, persona), reportEvidence);
      }
    }
    for (const path of [
      discussionQueue(current.unrelatedRealmId, 'reports'),
      `/v1/posts/${current.unrelatedPostId}/reports?limit=20`,
    ])
      await checkRefusal(await current.stack.kernel(path, {}, 'appeal-moderator'), reportEvidence);

    const unauthorizedDecision = await current.stack.kernel(
      `/v1/posts/${current.postId}:takeDown`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
        body: JSON.stringify({ reason: decisionReason }),
      },
      'outsider',
    );
    expect(unauthorizedDecision.status).toBe(403);
    const anonymousDecision = await current.stack.kernel(`/v1/posts/${current.postId}:takeDown`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
      body: JSON.stringify({ reason: decisionReason }),
    });
    await checkRefusal(anonymousDecision, decisionReason);
    const unrelatedDecision = await current.stack.kernel(
      `/v1/posts/${current.unrelatedPostId}:takeDown`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
        body: JSON.stringify({ reason: decisionReason }),
      },
      'appeal-moderator',
    );
    expect(unrelatedDecision.status).toBe(403);
    const unrelatedPost = await current.stack.kernel(`/v1/posts/${current.unrelatedPostId}`, {}, 'moderation-alice');
    expect(unrelatedPost.status).toBe(200);
    console.info(
      `W32 unrelated Realm takedown HTTP ${unrelatedDecision.status}; reader Post HTTP ${unrelatedPost.status}`,
    );

    const outsiderJourney = await current.auth.signIn('outsider');
    const outsiderPage = pageFor(outsiderJourney);
    // Follow the Workbench link for this exact report. The case route captures the place as boardId.
    const workbench = discussionWorkbench(current);
    const casePath = `/en/moderation/cases/${reportId}`;
    const moderator = await current.auth.signIn('moderator');
    const moderatorPage = pageFor(moderator);
    const openCase = caseLink(moderatorPage, reportId);
    await visitReportRoute(moderatorPage, workbench, openCase);
    const caseHref = await openCase.getAttribute('href');
    if (!caseHref) throw new Error(`Missing case link for report ${reportId}`);
    const caseUrl = new URL(caseHref, current.stack.web);
    bunExpect(caseUrl.pathname).toBe(casePath);
    bunExpect(caseUrl.searchParams.get('boardId')).toBe(current.realmId);
    bunExpect(caseUrl.searchParams.get('publicationKind')).toBeNull();
    const anonymousPage = await (await current.auth.context('anonymous')).newPage();
    for (const reader of [outsiderPage, anonymousPage]) {
      await visit(reader, caseUrl.href);
      bunExpect(await reader.locator('body').textContent()).not.toContain(reportEvidence);
      bunExpect(await reader.getByRole('button', { name: 'Review report', exact: true }).count()).toBe(0);
      await reader.close();
    }
    const reportCard = (page: Page) => page.getByRole('article').filter({ hasText: reportId });
    const appealModerator = await current.auth.signIn('appeal-moderator');
    const appealModeratorReportPage = pageFor(appealModerator);
    await visit(appealModeratorReportPage, caseUrl.href);
    const appealModeratorReport = reportCard(appealModeratorReportPage);
    await appealModeratorReport.getByText('Submitted evidence', { exact: true }).click();
    await expect(appealModeratorReport).toContainText(reportEvidence);
    await appealModeratorReportPage.close();

    const moderatorReport = reportCard(moderatorPage);
    const evidence = moderatorReport.getByText('Submitted evidence', { exact: true });
    await visitReportRoute(moderatorPage, caseUrl.href, evidence, { link: openCase });
    await evidence.click();
    await expect(moderatorReport).toContainText(reportEvidence);
    await openReportReview(moderatorPage, moderatorReport);
    const review = moderatorReport.getByRole('form', { name: 'Review report', exact: true });
    await review.getByLabel('Reason', { exact: true }).fill(decisionReason);
    const takeDown = review.getByRole('button', { name: 'Take down', exact: true });
    const nativeStart = (await current.stack.sampleKernelRequests()).length;
    const decisionReceipt = await submitModerationCommand(moderatorPage, takeDown, {
      action: 'take-down',
      reportId,
      targetKind: 'post',
      targetId: current.postId,
      expectedRevisionId: post.revisionId,
      reason: decisionReason,
    });
    bunExpect(decisionReceipt).toEqual({ ok: true });
    await checkBrowserCommand(current, nativeStart, `${postPath}:takeDown`, 200);
    await waitForReport(current, reportPath, reportId, 'actioned');
    await reload(moderatorPage);
    await expect(moderatorReport).toContainText('Actioned');
    await moderatorPage.close();
    console.info('W32 actioned report', JSON.stringify({ reportId, postId: current.postId, place: current.realmId }));

    // Only the intended author can open this private notification. Follow its real Inbox destination.
    const { noticeId, decisionId, path: noticePath } = await waitForDecisionNotice(current);
    const decisionPath = `/v1/moderation-decisions/${decisionId}`;
    const notice = await nativeJson(await current.stack.kernel(noticePath, {}, 'moderation-author'), noticePath);
    bunExpect(notice).toMatchObject({
      notice: {
        id: noticeId,
        decisionId,
        threadId: current.threadId,
        postId: current.postId,
        target: { state: 'withheld', threadId: null, postId: null, boardId: null, threadTitle: null, boardTitle: null },
      },
    });
    console.info('W32 author notice', JSON.stringify({ reportId, noticeId, decisionId }));
    for (const persona of ['outsider', 'moderation-alice', undefined] as const) {
      await checkRefusal(await current.stack.kernel(noticePath, {}, persona), decisionId, decisionReason);
      await checkRefusal(await current.stack.kernel(decisionPath, {}, persona), decisionReason);
    }
    const author = await current.auth.signIn('moderation-author');
    const authorPage = pageFor(author);
    const decisionUrl = `${current.stack.web}/en/moderation/decisions/${decisionId}`;
    const openAuthorNotice = async (page: Page) => {
      const noticeRow = page.locator(`[data-notice-id="${noticeId}"][data-kind="moderation_decision"]`);
      const noticeLink = noticeRow.locator('[data-content-item-slot="title"] a');
      await visitReportRoute(page, `${current.stack.web}/en/inbox`, noticeLink);
      const renderedNotice = await noticeRow.innerHTML();
      for (const withheld of [current.threadId, current.postId, 'Visible moderation report target', reportEvidence])
        bunExpect(renderedNotice).not.toContain(withheld);
      bunExpect(await noticeLink.getAttribute('href')).toBe(`/en/moderation/decisions/${decisionId}`);
      await visitReportRoute(page, decisionUrl, page.getByText(decisionReason, { exact: true }), {
        link: noticeLink,
      });
    };
    await openAuthorNotice(authorPage);
    await expect(authorPage.locator('body')).toContainText('The affected item is hidden.');
    const privatePage = await authorPage.locator('body').textContent();
    bunExpect(privatePage).not.toContain('A visible reply that Alice can report.');
    bunExpect(privatePage).not.toContain(reportEvidence);
    const decisionRead = await current.stack.kernel(decisionPath, {}, 'moderation-author');
    bunExpect(await nativeJson(decisionRead, decisionPath)).toMatchObject({
      id: decisionId,
      targetKind: 'post',
      targetId: current.postId,
      statement: decisionReason,
      viewer: { affectedAuthor: true, appeal: { state: 'permitted' } },
      targetContext: { state: 'concealed' },
      appeal: null,
    });
    const withheldPost = await current.stack.kernel(postPath, {}, 'moderation-alice');
    bunExpect(withheldPost.status).toBe(404);
    const withheldReaderPage = await alice.context.newPage();
    await visit(withheldReaderPage, threadUrl);
    expect(await withheldReaderPage.locator('body').innerText()).not.toContain(
      'A visible reply that Alice can report.',
    );
    await withheldReaderPage.close();

    // Prepare both drafts while the decision still permits appeals. Hydration alone does not admit a form.
    const staleAuthorPage = await author.context.newPage();
    await openAuthorNotice(staleAuthorPage);
    const duplicate = { id: decisionId, statement: 'A duplicate appeal attempt.' };
    await staleAuthorPage.getByLabel('Explain why you are appealing', { exact: true }).fill(duplicate.statement);
    const submitDuplicate = staleAuthorPage.getByRole('button', { name: 'Submit appeal', exact: true });
    await submitDuplicate.and(staleAuthorPage.locator(':enabled')).waitFor({ state: 'visible' });
    await authorPage.getByLabel('Explain why you are appealing', { exact: true }).fill(appealStatement);
    const beforeAppeal = (await current.stack.sampleKernelRequests()).length;
    const appealSubmission = await submitModerationCommand(
      authorPage,
      authorPage.getByRole('button', { name: 'Submit appeal', exact: true }),
      { id: decisionId, statement: appealStatement },
    );
    bunExpect(appealSubmission).toMatchObject({
      state: 'acknowledged',
      readback: {
        state: 'available',
        decision: { id: decisionId, appeal: { id: bunExpect.any(String), outcome: null } },
      },
    });
    const submittedAppealId = appealSubmission.readback.decision.appeal.id;
    await checkBrowserCommand(current, beforeAppeal, `${decisionPath}:appeal`, 201);
    await verifyPendingAppeal(authorPage, false);
    console.info('W32 accepted appeal', JSON.stringify({ decisionId, appealId: submittedAppealId }));
    const beforeDuplicate = (await current.stack.sampleKernelRequests()).length;
    const conflict = await submitModerationCommand(staleAuthorPage, submitDuplicate, duplicate);
    bunExpect(conflict).toMatchObject({
      state: 'conflict',
      readback: { state: 'available', decision: { id: decisionId, appeal: { id: submittedAppealId, outcome: null } } },
    });
    await verifyPendingAppeal(staleAuthorPage, true);
    await staleAuthorPage.close();
    await authorPage.close();
    await checkBrowserCommand(current, beforeDuplicate, `${decisionPath}:appeal`, 409);
    const pendingDecision = await nativeJson<{ appeal: { id: string; outcome: null } }>(
      await current.stack.kernel(decisionPath, {}, 'moderation-author'),
      decisionPath,
    );
    bunExpect(pendingDecision).toMatchObject({ id: decisionId, appeal: { id: submittedAppealId, outcome: null } });
    const appealId = pendingDecision.appeal.id;
    console.info('W32 rejected duplicate appeal', JSON.stringify({ reportId, decisionId, appealId }));

    // The deciding moderator can inspect the appeal but cannot resolve their own decision.
    const appealQueuePath = discussionQueue(current.realmId, 'appeals');
    for (const persona of ['moderator', 'appeal-moderator'] as const) {
      const { appeals } = await nativeJson<{ appeals: { id: string }[] }>(
        await current.stack.kernel(appealQueuePath, {}, persona),
        appealQueuePath,
      );
      const pending = appeals.find((item) => item.id === appealId);
      bunExpect(pending).toMatchObject({
        id: appealId,
        decisionId,
        statement: appealStatement,
        decision: { statement: decisionReason, target: submission.target },
        canResolve: persona === 'appeal-moderator',
      });
      bunExpect(JSON.stringify(appeals)).not.toContain(reportEvidence);
    }
    const resolvePath = `/v1/moderation-appeals/${appealId}:resolve`;
    for (const persona of ['outsider', undefined] as const)
      await checkRefusal(
        await current.stack.kernel(appealQueuePath, {}, persona),
        appealStatement,
        decisionReason,
        reportEvidence,
      );
    await checkRefusal(
      await current.stack.kernel(discussionQueue(current.unrelatedRealmId, 'appeals'), {}, 'appeal-moderator'),
      appealStatement,
      decisionReason,
    );
    for (const persona of ['moderator', 'outsider', undefined] as const) {
      const unauthorizedAppealResolution = await current.stack.kernel(
        resolvePath,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
          body: JSON.stringify({ outcome: 'reverse', statement: 'Unauthorized resolution attempt.' }),
        },
        persona,
      );
      if (persona === 'moderator') bunExpect(unauthorizedAppealResolution.status).toBe(403);
      await checkRefusal(unauthorizedAppealResolution, appealStatement);
    }

    // Select the independent reviewer's exact appeal, not just the pending page containing its row.
    const appealModeratorPage = await appealModerator.context.newPage();
    await visitReportRoute(appealModeratorPage, workbench);
    await appealModeratorPage.getByRole('link', { name: 'Pending appeals', exact: true }).click();
    const openAppeal = caseLink(appealModeratorPage, appealId);
    const appealCard = (page: Page) =>
      page.locator('[data-workbench-frame]').getByRole('article').filter({ hasText: appealId });
    const selectedAppeal = appealCard(appealModeratorPage);
    await visitReportRoute(appealModeratorPage, workbench, selectedAppeal, {
      link: openAppeal,
      matches: (url) =>
        url.pathname === '/en/moderation/workbench' &&
        url.searchParams.get('place') === current.realmId &&
        url.searchParams.get('queue') === 'appeals' &&
        url.searchParams.get('case') === appealId &&
        !url.searchParams.has('publicationKind'),
    });
    await expect(selectedAppeal).toContainText(appealStatement);
    await expect(selectedAppeal).toContainText(decisionReason);
    const outsiderAppealsPage = await outsiderJourney.context.newPage();
    await visit(outsiderAppealsPage, appealModeratorPage.url());
    const outsiderAppealsText = await outsiderAppealsPage.locator('body').textContent();
    bunExpect(outsiderAppealsText).not.toContain(appealStatement);
    bunExpect(outsiderAppealsText).not.toContain(decisionReason);
    bunExpect(await outsiderAppealsPage.getByRole('button', { name: 'Reverse', exact: true }).count()).toBe(0);
    await outsiderAppealsPage.close();

    const growth = [] as {
      unrelatedPosts: number;
      appealPageRequests: number;
      targetReads: number;
      decisionReads: number;
    }[];
    for (const [unrelatedPosts, additional] of [
      [1, 0],
      [8, 7],
      [64, 56],
    ] as const) {
      if (additional) await current.addUnrelatedPosts(additional);
      const before = (await current.stack.sampleKernelRequests()).length;
      await reload(appealModeratorPage);
      await expect(selectedAppeal).toContainText(appealStatement);
      const requests = (await current.stack.sampleKernelRequests())
        .slice(before)
        .filter((request) => !request.fixtureRequest);
      const reads = requests.filter(
        (request) =>
          request.method === 'GET' &&
          request.url.startsWith('/v1/publication-places/') &&
          request.url.includes('/appeals?'),
      );
      const appealPageRequests = reads.length;
      bunExpect(
        reads.map(({ url, responseStatus }) => {
          const { pathname, searchParams } = new URL(url, current.stack.web);
          return { pathname, kind: searchParams.get('kind'), inspect: searchParams.get('inspect'), responseStatus };
        }),
      ).toEqual([
        {
          pathname: `/v1/publication-places/${current.realmId}/appeals`,
          kind: 'discussion',
          inspect: appealId,
          responseStatus: 200,
        },
      ]);
      const targetReads = requests.filter(
        (request) => request.method === 'GET' && request.url === `/v1/posts/${current.postId}`,
      ).length;
      const decisionReads = requests.filter(
        (request) => request.method === 'GET' && request.url.startsWith('/v1/moderation-decisions/'),
      ).length;
      growth.push({ unrelatedPosts, appealPageRequests, targetReads, decisionReads });
    }
    expect(growth).toEqual([
      { unrelatedPosts: 1, appealPageRequests: 1, targetReads: 0, decisionReads: 0 },
      { unrelatedPosts: 8, appealPageRequests: 1, targetReads: 0, decisionReads: 0 },
      { unrelatedPosts: 64, appealPageRequests: 1, targetReads: 0, decisionReads: 0 },
    ]);

    const staleAppealPage = await appealModerator.context.newPage();
    await visit(staleAppealPage, appealModeratorPage.url());
    const staleAppeal = appealCard(staleAppealPage);
    await staleAppeal.getByLabel('Statement to the author', { exact: true }).fill('A second stale appeal resolution.');
    const staleReverse = staleAppeal.getByRole('button', { name: 'Reverse', exact: true });
    await staleReverse.and(staleAppealPage.locator(':enabled')).waitFor({ state: 'visible' });
    await selectedAppeal.getByLabel('Statement to the author', { exact: true }).fill(resolutionStatement);
    const reverseDecision = selectedAppeal.getByRole('button', { name: 'Reverse', exact: true });
    const beforeResolution = (await current.stack.sampleKernelRequests()).length;
    await reverseDecision.focus();
    await reverseDecision.press('Enter');
    const resolution = selectedAppeal.getByRole('status').filter({ hasText: 'Decision reversed' });
    await expect(resolution).toContainText(resolutionStatement);
    await checkBrowserCommand(current, beforeResolution, resolvePath, 200);
    await selectedAppeal.getByRole('link', { name: 'Return to this queue', exact: true }).click();
    await expect(appealModeratorPage.locator('body')).toContainText('There are no cases on this page.');
    await expect(appealModeratorPage.locator('body')).not.toContainText(appealStatement);
    await appealModeratorPage.close();
    const beforeStaleResolution = (await current.stack.sampleKernelRequests()).length;
    await staleReverse.click();
    await expect(staleAppeal.getByRole('alert')).toContainText('This appeal was already resolved.');
    expect(await staleReverse.count()).toBe(0);
    await staleAppealPage.close();
    await checkBrowserCommand(current, beforeStaleResolution, resolvePath, 409);

    // The same decision now carries the independent resolution. The original report remains actioned.
    const resolvedDecision = await nativeJson(
      await current.stack.kernel(decisionPath, {}, 'moderation-author'),
      decisionPath,
    );
    bunExpect(resolvedDecision).toMatchObject({
      id: decisionId,
      targetKind: 'post',
      targetId: current.postId,
      appeal: { id: appealId, outcome: 'reversed', statement: resolutionStatement, resolvedAt: bunExpect.any(String) },
    });
    const finalAuthorPage = await author.context.newPage();
    await visit(finalAuthorPage, decisionUrl);
    await expect(finalAuthorPage.locator('body')).toContainText('The decision was reversed.');
    await expect(finalAuthorPage.locator('body')).toContainText(resolutionStatement);
    await finalAuthorPage.close();
    const restoredPost = await current.stack.kernel(`/v1/posts/${current.postId}`, {}, 'moderation-alice');
    expect(restoredPost.status).toBe(200);
    expect(JSON.stringify(await restoredPost.json())).toContain('A visible reply that Alice can report.');
    const restoredReaderPage = await alice.context.newPage();
    await visit(restoredReaderPage, threadUrl);
    await expect(restoredReaderPage.locator(`#post-${current.postId}`)).toContainText(
      'A visible reply that Alice can report.',
    );
    await restoredReaderPage.close();

    const finalAppeals = await nativeJson<{ appeals: { id: string }[] }>(
      await current.stack.kernel(appealQueuePath, {}, 'appeal-moderator'),
      appealQueuePath,
    );
    bunExpect(finalAppeals.appeals.map(({ id }) => id)).not.toContain(appealId);
    bunExpect(JSON.stringify(finalAppeals)).not.toContain(reportEvidence);
    const reporterPage = await alice.context.newPage();
    const finalReceipt = reporterPage.getByRole('article', { name: 'Your report', exact: true });
    await visitReportRoute(reporterPage, `${current.stack.web}/en/moderation/reports/${reportId}`, finalReceipt);
    await expect(finalReceipt).toContainText('Actioned');
    await expect(finalReceipt).toContainText(reportEvidence);
    const receiptText = await finalReceipt.textContent();
    for (const privateValue of [decisionReason, appealStatement, resolutionStatement])
      bunExpect(receiptText).not.toContain(privateValue);
    await reporterPage.close();
    console.info(
      'W32 reversed decision and restored Post',
      JSON.stringify({ reportId, decisionId, appealId, postId: current.postId }),
    );
  },
  lifecycle,
);
