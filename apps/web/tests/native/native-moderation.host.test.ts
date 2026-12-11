import { expect as bunExpect } from 'bun:test';
import { relative, resolve } from 'node:path';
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

async function waitForCommunityReport(
  current: NativeModerationFixture,
  kind: 'board' | 'space' | 'realm',
  targetId: string,
  reportId: string,
) {
  const path = `/v1/${kind}s/${targetId}/reports?limit=20`;
  const persona = kind === 'board' ? 'appeal-moderator' : 'moderator';
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const page = await nativeJson<{ reports: { id: string }[] }>(await current.stack.kernel(path, {}, persona), path);
    if (page.reports.some(({ id }) => id === reportId)) return;
    await Bun.sleep(250);
  }
  throw new Error(`The selected ${kind} queue did not receive its report`);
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
    management?: { url: string; trigger: Locator; panel: Locator };
  },
): Promise<BrowserResponse | null> {
  const target = new URL(url);
  let document: BrowserResponse | null = null;
  await observeReportBrowserSteps(page, target, 120_000, async (step) => {
    if (follow) {
      if (follow.management) {
        const { url, trigger, panel } = follow.management;
        await step('community document', (timeout) => page.goto(url, { waitUntil: 'domcontentloaded', timeout }));
        await step('exact community route', (timeout) =>
          page.waitForURL(url, { waitUntil: 'domcontentloaded', timeout }),
        );
        await step('community hydration', (timeout) =>
          page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout }),
        );
        await step('open community management', (timeout) => trigger.click({ timeout }));
        await step('mounted community management', (timeout) => panel.waitFor({ state: 'visible', timeout }));
      }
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

async function waitForDecisionId(): Promise<string> {
  const current = fixture!;
  const accountId = current.identities['moderation-author'].accountId;
  const path = `/v1/accounts/${accountId}/notifications?limit=50`;
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const response = await current.stack.kernel(path, {}, 'moderation-author');
    if (response.ok) {
      const body = (await response.json()) as {
        items: { kind: string; decisionId: string | null; postId: string | null }[];
      };
      const notice = body.items.find(
        (item) => item.kind === 'moderation_decision' && item.postId === current.postId && item.decisionId,
      );
      if (notice?.decisionId) return notice.decisionId;
    }
    await Bun.sleep(250);
  }
  throw new Error(`No native decision notice was delivered to ${accountId} within 20 seconds`);
}

async function waitForReport(postId: string): Promise<{
  reports: {
    id: string;
    target: { kind: string; id: string };
    reason: string;
    evidence: string | null;
  }[];
}> {
  const current = fixture!;
  const path = `/v1/posts/${postId}/reports?limit=20`;
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const response = await current.stack.kernel(path, {}, 'moderator');
    const text = await response.text();
    if (!response.ok) throw new Error(`GET ${path}: ${response.status} ${text}`);
    const page = JSON.parse(text) as {
      reports: {
        id: string;
        target: { kind: string; id: string };
        reason: string;
        evidence: string | null;
      }[];
    };
    if (page.reports.some((report) => report.target.id === postId)) return page;
    await Bun.sleep(250);
  }
  throw new Error(`The report projection for post ${postId} was not available within 20 seconds`);
}

async function waitForReportOutcome(
  postId: string,
  reportId: string,
  outcome: 'actioned' | 'dismissed',
): Promise<void> {
  const current = fixture!;
  const path = `/v1/posts/${postId}/reports?limit=20`;
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const response = await current.stack.kernel(path, {}, 'moderator');
    const text = await response.text();
    if (!response.ok) throw new Error(`GET ${path}: ${response.status} ${text}`);
    const page = JSON.parse(text) as { reports: { id: string; outcome: string | null }[] };
    const report = page.reports.find((item) => item.id === reportId);
    if (report?.outcome === outcome) return;
    await Bun.sleep(250);
  }
  throw new Error(`The native report ${reportId} did not reach ${outcome} within 20 seconds`);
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
  'readable Board and Realm pages submit their exact target and community queues keep Space reports separate',
  240_000,
  async () => {
    const current = fixture!;
    const journey = await current.auth.signIn('moderation-alice', {
      context: await current.auth.newContext('moderation-alice'),
      sessionOnly: true,
    });
    const page = journey.continueOnPage();
    const cases = [
      {
        path: `/en/audiences/${current.boardId}`,
        name: 'Board actions',
        label: 'Report this board',
        kind: 'board',
        id: current.boardId,
      },
      {
        path: `/en/realms/${current.realmId}`,
        name: 'More actions',
        label: 'Report this Realm',
        kind: 'realm',
        id: current.realmId,
      },
    ] as const;
    const receipts = new Map<'board' | 'space' | 'realm', string>();
    try {
      const spaceReport = await nativeJson<{ reportId: string }>(
        await current.stack.kernel(
          '/v1/reports',
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'idempotency-key': JSON.stringify(crypto.randomUUID()),
            },
            body: JSON.stringify({
              target: { kind: 'space', id: current.spaceId },
              reason: 'spam',
              botToken: nativeReportTurnstileToken,
            }),
          },
          'moderation-alice',
        ),
        '/v1/reports',
      );
      receipts.set('space', spaceReport.reportId);
      for (const { path, name, label, kind, id } of cases) {
        const header = kind === 'board' ? page : page.locator('[data-slot="community-home-actions"]');
        const actions = header.getByRole('button', { name, exact: true }).and(page.locator(':enabled'));
        const document = await visitReportRoute(page, current.stack.web + path, actions);
        const reportAction = await openReportTargetMenu(page, name, label, document, header);
        if (kind === 'board') {
          bunExpect(await page.getByRole('menuitem', { name: 'Moderator workbench', exact: true }).count()).toBe(0);
        } else {
          bunExpect(await page.getByRole('menuitem', { name: 'Report this Space', exact: true }).count()).toBe(0);
        }
        await reportAction.press('Enter');
        const dialog = page.getByRole('dialog', { name: label });
        await dialog.getByRole('radio', { name: 'Spam', exact: true }).check();
        const submit = dialog.getByRole('button', { name: 'Submit report', exact: true });
        await submit.click();
        await dialog.getByRole('status', { name: 'Thank you for your report.', exact: true }).waitFor();
        const receipt = page.getByRole('link', { name: 'View report status' });
        await page.keyboard.press('Escape');
        const href = await receipt.getAttribute('href');
        const reportId = href?.split('/').at(-1);
        if (!reportId || [...receipts.values()].includes(reportId))
          throw new Error(`Expected a distinct receipt for ${kind}`);
        receipts.set(kind, reportId);
        await visitReportRoute(
          page,
          `${current.stack.web}/en/moderation/reports/${reportId}`,
          page.getByRole('article', { name: 'Your report', exact: true }),
          { link: receipt },
        );
        const outcome = await nativeJson<{
          report: { target: { kind: string; id: string }; revisionId: string | null };
        }>(await current.stack.kernel(`/v1/reports/${reportId}`, {}, 'moderation-alice'), `/v1/reports/${reportId}`);
        bunExpect(outcome.report.target).toEqual({ kind, id });
        bunExpect(outcome.report.revisionId).toBeNull();
      }
      const reporterCookies = await journey.context.cookies(current.stack.web);
      await journey.context.close();
      const boardReportId = receipts.get('board')!;
      await waitForCommunityReport(current, 'board', current.boardId, boardReportId);
      const boardJourney = await current.auth.signIn('appeal-moderator', {
        context: await current.auth.newContext('appeal-moderator'),
        sessionOnly: true,
      });
      const boardModerator = boardJourney.continueOnPage();
      try {
        const actions = boardModerator
          .getByRole('button', { name: 'Board actions', exact: true })
          .and(boardModerator.locator(':enabled'));
        await visitReportRoute(boardModerator, `${current.stack.web}/en/audiences/${current.boardId}`, actions);
        await actions.click();
        const queuePath = '/en/moderation/workbench';
        const matchesBoard = (url: URL, key: 'board' | 'boardId') =>
          url.searchParams.get(key) === current.boardId &&
          !url.searchParams.has('scope') &&
          !url.searchParams.has('container');
        const queue = boardModerator.locator('[data-workbench-frame]').filter({
          hasText: current.boardId,
          has: boardModerator.getByText('Queue access checked', { exact: true }),
        });
        const report = queue.getByRole('link', { name: `Open case ${boardReportId}`, exact: true });
        await visitReportRoute(boardModerator, current.stack.web + queuePath, report, {
          link: boardModerator.getByRole('menuitem', { name: 'Moderator workbench', exact: true }),
          matches: (url) => url.pathname === queuePath && matchesBoard(url, 'board'),
        });
        for (const other of [receipts.get('space')!, receipts.get('realm')!])
          bunExpect(await queue.getByRole('link', { name: `Open case ${other}`, exact: true }).count()).toBe(0);
        const casePath = `/en/moderation/cases/${boardReportId}`;
        const review = boardModerator.getByRole('article').filter({ hasText: boardReportId });
        await visitReportRoute(
          boardModerator,
          current.stack.web + casePath,
          review.getByRole('button', { name: 'Review report', exact: true }),
          { link: report, matches: (url) => url.pathname === casePath && matchesBoard(url, 'boardId') },
        );
        await openReportReview(boardModerator, review);
        await review.getByRole('button', { name: 'Dismiss', exact: true }).click();
        await expect(review).toContainText('Dismissed');
      } finally {
        await boardJourney.context.close();
      }
      const moderatorJourney = await current.auth.signIn('moderator', {
        context: await current.auth.newContext('moderator'),
        sessionOnly: true,
      });
      const moderator = moderatorJourney.continueOnPage();
      try {
        for (const [kind, targetId, label] of [
          ['space', current.spaceId, 'Reports about this Space'],
          ['realm', current.realmId, 'Reports about this Realm'],
        ] as const) {
          const reportId = receipts.get(kind)!;
          const otherReportId = receipts.get(kind === 'space' ? 'realm' : 'space')!;
          const matchesScope = (url: URL) =>
            url.searchParams.get('scope') === kind && url.searchParams.get('container') === targetId;
          const matchesQueue = (url: URL) => url.pathname === '/en/moderation/workbench' && matchesScope(url);
          const queueUrl = `${current.stack.web}/en/moderation/workbench`;
          await waitForCommunityReport(current, kind, targetId, reportId);
          const scope = moderator.locator('[data-workbench-frame]').filter({
            hasText: targetId,
            has: moderator.getByText('Queue access checked', { exact: true }),
          });
          const report = scope.getByRole('link', { name: new RegExp(reportId) });
          const panel = moderator.locator('[data-slot="community-management-workspace"]');
          const link = panel.getByRole('link', { name: label, exact: true });
          await visitReportRoute(moderator, queueUrl, report, {
            link,
            matches: matchesQueue,
            management: {
              url: `${current.stack.web}/en/realms/${current.realmId}`,
              trigger: moderator.getByRole('button', { name: 'Manage community', exact: true }),
              panel,
            },
          });
          bunExpect(await moderator.getByRole('link', { name: new RegExp(otherReportId) }).count()).toBe(0);
          bunExpect(await moderator.getByRole('link', { name: new RegExp(receipts.get('board')!) }).count()).toBe(0);
          const casePath = `/en/moderation/cases/${reportId}`;
          const review = moderator.getByRole('article').filter({ hasText: reportId });
          await visitReportRoute(
            moderator,
            current.stack.web + casePath,
            review.getByRole('button', { name: 'Review report', exact: true }),
            { link: report, matches: (url) => url.pathname === casePath && matchesScope(url) },
          );
          await openReportReview(moderator, review);
          bunExpect(await review.getByRole('button', { name: 'Take down', exact: true }).count()).toBe(0);
          await review.getByRole('button', { name: 'Dismiss', exact: true }).click();
          await expect(review).toContainText('Dismissed');
          await visitReportRoute(moderator, queueUrl, scope.getByText('Queue access checked', { exact: true }), {
            link: moderator.getByRole('link', { name: 'Return to this queue', exact: true }),
            matches: matchesQueue,
          });
        }
        await visitReportRoute(
          moderator,
          `${current.stack.web}/en/moderation/workbench?realm=${current.realmId}`,
          moderator.getByRole('heading', { name: 'Moderator workbench', exact: true }),
        );
        bunExpect(new URL(moderator.url()).searchParams.get('scope')).toBeNull();
        bunExpect(await moderator.getByRole('link', { name: new RegExp(receipts.get('realm')!) }).count()).toBe(0);
      } finally {
        await moderatorJourney.context.close();
      }
      const receiptContext = await current.auth.newContext('moderation-alice');
      try {
        await receiptContext.addCookies(reporterCookies);
        const receiptPage = await receiptContext.newPage();
        const status = receiptPage.getByRole('article', { name: 'Your report', exact: true });
        for (const reportId of receipts.values()) {
          await visitReportRoute(receiptPage, `${current.stack.web}/en/moderation/reports/${reportId}`, status);
          await expect(status).toContainText('Dismissed');
        }
      } finally {
        await receiptContext.close();
      }
    } finally {
      if (!page.isClosed()) await journey.context.close();
    }
  },
);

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

async function submitPostReport(
  fixture: NativeModerationFixture,
  page: Page,
  dialog: Locator,
  evidence: string,
): Promise<void> {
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
      evidencePresent: boolean;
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
      evidencePresent: body?.includes(evidence) === true,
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
          return path !== undefined && exactAction(path);
        },
        { timeout: 15_000 },
      ),
      submit.press('Enter', { timeout: 15_000 }),
    ]);
    bunExpect(receipt.status()).toBe(200);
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
        'W32 served Post report submission',
        JSON.stringify({
          stage,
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

    const postActions = alicePage.locator(`#post-${current.postId}`).getByRole('button', { name: 'More actions' });
    await postActions.click();
    await alicePage.getByRole('menuitem', { name: 'Report', exact: true }).click();
    const reportDialog = alicePage.getByRole('dialog', { name: 'Report this content', exact: true });
    await reportDialog.getByRole('radio', { name: 'Other', exact: true }).check();
    await reportDialog.getByRole('textbox', { name: 'Additional details', exact: true }).fill(reportEvidence);
    await submitPostReport(current, alicePage, reportDialog, reportEvidence);
    const reportLink = alicePage.locator(`#post-${current.postId}`).getByRole('link', {
      name: 'View report status',
      exact: true,
    });
    try {
      await reportLink.waitFor({ state: 'visible', timeout: 15_000 });
    } catch (cause) {
      const alerts = await reportDialog.getByRole('alert').allTextContents();
      throw new Error(`No visible report receipt after submission. Report dialog alerts: ${JSON.stringify(alerts)}`, {
        cause,
      });
    }
    const preModerationPost = await current.stack.kernel(`/v1/posts/${current.postId}`, {}, 'moderation-alice');
    expect(preModerationPost.status).toBe(200);
    const reportPath = `/v1/posts/${current.postId}/reports?limit=20`;
    const reportPage = await waitForReport(current.postId);
    const report = reportPage.reports.find((item) => item.target.id === current.postId);
    expect(report).toMatchObject({
      target: { kind: 'post', id: current.postId },
      reason: 'other',
      evidence: reportEvidence,
    });
    if (!report) throw new Error('The native report queue omitted Alice’s report');
    const receiptPath = `/en/moderation/reports/${report.id}`;
    bunExpect(await reportLink.getAttribute('href')).toBe(receiptPath);
    if (await reportDialog.isVisible()) {
      await alicePage.keyboard.press('Escape');
      await reportDialog.waitFor({ state: 'hidden', timeout: 15_000 });
    }
    const reporterReceipt = alicePage.getByRole('article', { name: 'Your report', exact: true });
    await visitReportRoute(alicePage, current.stack.web + receiptPath, reporterReceipt, { link: reportLink });
    await expect(reporterReceipt).toContainText(reportEvidence);
    await alicePage.close();

    const ordinaryQueue = await current.stack.kernel(reportPath, {}, 'outsider');
    const anonymousQueue = await current.stack.kernel(reportPath);
    expect(ordinaryQueue.status).not.toBe(200);
    expect(anonymousQueue.status).not.toBe(200);
    expect(await ordinaryQueue.text()).not.toContain(reportEvidence);
    expect(await anonymousQueue.text()).not.toContain(reportEvidence);
    // Both Boards share a Realm. Use the moderator whose grant is limited to the selected Board.
    const unrelatedQueue = await current.stack.kernel(
      `/v1/posts/${current.unrelatedPostId}/reports?limit=20`,
      {},
      'appeal-moderator',
    );
    expect(unrelatedQueue.status).not.toBe(200);
    const privateReport = await current.stack.kernel(`/v1/reports/${report.id}`, {}, 'outsider');
    expect(privateReport.status).not.toBe(200);
    expect(await privateReport.text()).not.toContain(reportEvidence);
    const anonymousReport = await current.stack.kernel(`/v1/reports/${report.id}`);
    expect(anonymousReport.status).not.toBe(200);
    expect(await anonymousReport.text()).not.toContain(reportEvidence);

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
    expect(anonymousDecision.status).not.toBe(200);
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
      `W32 sibling Board takedown HTTP ${unrelatedDecision.status}; reader Post HTTP ${unrelatedPost.status}`,
    );

    const outsiderJourney = await current.auth.signIn('outsider');
    const outsiderPage = pageFor(outsiderJourney);
    const servedReportsUrl = `${current.stack.web}/en/audiences/${current.boardId}/moderation`;
    const servedPostReportsUrl = `${servedReportsUrl}?post=${current.postId}`;
    await visit(outsiderPage, servedPostReportsUrl);
    expect(await outsiderPage.getByText(reportEvidence, { exact: true }).count()).toBe(0);
    expect((await outsiderPage.locator('body').innerText()).toLowerCase()).not.toContain('personal information');
    expect(await outsiderPage.getByRole('button', { name: 'Review report', exact: true }).count()).toBe(0);
    await outsiderPage.close();
    const anonymousPage = await (await current.auth.context('anonymous')).newPage();
    await visit(anonymousPage, servedPostReportsUrl);
    expect(await anonymousPage.getByText(reportEvidence, { exact: true }).count()).toBe(0);
    await anonymousPage.close();

    const reportCard = (page: Page) =>
      page
        .getByRole('article', { name: 'Moderation reports', exact: true })
        .getByRole('article')
        .filter({ hasText: report.id });
    const appealModerator = await current.auth.signIn('appeal-moderator');
    const appealModeratorReportPage = pageFor(appealModerator);
    await visit(appealModeratorReportPage, servedPostReportsUrl);
    const appealModeratorReport = reportCard(appealModeratorReportPage);
    await appealModeratorReport.getByText('Submitted evidence', { exact: true }).click();
    await expect(appealModeratorReport).toContainText(reportEvidence);
    await appealModeratorReportPage.close();

    const moderator = await current.auth.signIn('moderator');
    const moderatorPage = pageFor(moderator);
    await visit(moderatorPage, servedPostReportsUrl);
    const moderatorReport = reportCard(moderatorPage);
    await moderatorReport.getByText('Submitted evidence', { exact: true }).click();
    await expect(moderatorReport).toContainText(reportEvidence);
    await openReportReview(moderatorPage, moderatorReport);
    const review = moderatorReport.getByRole('form', { name: 'Review report', exact: true });
    const nativeStart = current.stack.kernelRequests().length;
    await review.getByLabel('Reason', { exact: true }).fill(decisionReason);
    const takeDown = review.getByRole('button', { name: 'Take down', exact: true });
    const decisionSubmission = moderatorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).origin === new URL(current.stack.web).origin,
    );
    await takeDown.focus();
    await takeDown.press('Enter');
    const decisionReceipt = await decisionSubmission;
    const decisionReceiptBody = await decisionReceipt.text().catch((error: unknown) => {
      const detail = error instanceof Error ? error.message : String(error);
      return `response body unavailable after served page reload: ${detail}`;
    });
    const withheldPostAfterDecision = await current.stack.kernel(`/v1/posts/${current.postId}`, {}, 'moderation-alice');
    const decisionRequests = current.stack
      .kernelRequests()
      .slice(nativeStart)
      .filter((request) => request.method === 'POST');
    console.info(
      'served moderation decision response',
      JSON.stringify({
        url: decisionReceipt.url(),
        status: decisionReceipt.status(),
        body: decisionReceiptBody,
        withheldPostStatus: withheldPostAfterDecision.status,
        nativeRequests: decisionRequests.map(({ method, url, failure }) => ({
          method,
          url,
          ...(failure ? { failure } : {}),
        })),
      }),
    );
    expect(decisionReceipt.status()).toBe(200);
    expect(withheldPostAfterDecision.status).not.toBe(200);
    await waitForReportOutcome(current.postId, report.id, 'actioned');
    await reload(moderatorPage);
    await expect(moderatorReport).toContainText('Actioned');
    await moderatorPage.close();

    const decisionId = await waitForDecisionId();
    const author = await current.auth.signIn('moderation-author');
    const authorPage = pageFor(author);
    const decisionUrl = `${current.stack.web}/en/moderation/decisions/${decisionId}`;
    const authorTarget = await current.stack.kernel(`/v1/posts/${current.postId}`, {}, 'moderation-author');
    console.info('native moderation author target read', JSON.stringify({ status: authorTarget.status }));
    const decisionPageStart = current.stack.kernelRequests().length;
    const decisionPageResponse = await visit(authorPage, decisionUrl);
    const decisionPageRequests = current.stack.kernelRequests().slice(decisionPageStart);
    console.info(
      'served moderation decision page receipt',
      JSON.stringify({
        status: decisionPageResponse?.status(),
        nativeRequests: decisionPageRequests.map(({ method, url, failure }) => ({
          method,
          url,
          ...(failure ? { failure } : {}),
        })),
        body: await authorPage.locator('body').innerText(),
      }),
    );
    expect(decisionPageResponse?.status()).toBe(200);
    await expect(authorPage.locator('body')).toContainText(decisionReason);
    await expect(authorPage.locator('body')).toContainText('This content is withheld.');
    await expect(authorPage.locator('body')).not.toContainText('A visible reply that Alice can report.');

    const decisionRead = await current.stack.kernel(`/v1/moderation-decisions/${decisionId}`, {}, 'moderation-author');
    expect(decisionRead.status).toBe(200);
    const withheldDecision = await decisionRead.json();
    console.info('native moderation decision receipt', JSON.stringify(withheldDecision));
    expect(withheldDecision).toMatchObject({
      id: decisionId,
      targetKind: 'post',
      targetId: current.postId,
      statement: decisionReason,
    });
    const withheldPost = await current.stack.kernel(`/v1/posts/${current.postId}`, {}, 'moderation-alice');
    console.info(
      'native moderation withheld target recording',
      JSON.stringify({ postId: current.postId, status: withheldPost.status }),
    );
    expect(withheldPost.status).not.toBe(200);
    const withheldReaderPage = await alice.context.newPage();
    await visit(withheldReaderPage, threadUrl);
    expect(await withheldReaderPage.locator('body').innerText()).not.toContain(
      'A visible reply that Alice can report.',
    );
    await withheldReaderPage.close();

    const staleAuthorPage = await (await current.auth.context('moderation-author')).newPage();
    await visit(staleAuthorPage, decisionUrl);
    await authorPage.getByLabel('Explain why you are appealing', { exact: true }).fill(appealStatement);
    const appealSubmission = authorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).origin === new URL(current.stack.web).origin,
    );
    await authorPage.getByRole('button', { name: 'Submit appeal', exact: true }).click();
    expect((await appealSubmission).status()).toBe(200);
    await expect(authorPage.locator('body')).toContainText('Your appeal is pending');
    await staleAuthorPage
      .getByLabel('Explain why you are appealing', { exact: true })
      .fill('A duplicate appeal attempt.');
    await staleAuthorPage.getByRole('button', { name: 'Submit appeal', exact: true }).click();
    await expect(staleAuthorPage.locator('body')).toContainText('Your appeal is pending');
    await expect(staleAuthorPage.getByRole('alert')).toContainText(
      'The appeal was not accepted because it conflicts with the current decision or appeal.',
    );
    await staleAuthorPage.close();
    await authorPage.close();
    const pendingDecisionResponse = await current.stack.kernel(
      `/v1/moderation-decisions/${decisionId}`,
      {},
      'moderation-author',
    );
    const pendingDecision = await nativeJson<{
      appeal: { id: string; outcome: null; statement: null; resolvedAt: null } | null;
    }>(pendingDecisionResponse, `/v1/moderation-decisions/${decisionId}`);
    expect(pendingDecision.appeal).toMatchObject({ outcome: null });
    const appealId = pendingDecision.appeal!.id;
    const duplicateAppealFailures = current.stack
      .kernelRequests()
      .filter(
        (request) =>
          request.method === 'POST' &&
          request.url === `/v1/moderation-decisions/${decisionId}:appeal` &&
          request.failure?.status === 409,
      );
    expect(duplicateAppealFailures.length).toBeGreaterThan(0);

    const appealQueuePath = `/v1/audiences/${current.boardId}/appeals?limit=20`;
    const appealQueueResponse = await current.stack.kernel(appealQueuePath, {}, 'appeal-moderator');
    const appealQueueText = await appealQueueResponse.text();
    const appealQueue = appealQueueText ? JSON.parse(appealQueueText) : {};
    const pendingQueueItem = (appealQueue.appeals as Record<string, unknown>[] | undefined)?.find(
      (item) => item.id === appealId,
    );
    console.info('native moderation pending appeal recording', JSON.stringify(pendingQueueItem));
    const pendingQueueDecision = pendingQueueItem?.decision as
      | { statement?: string; target?: { kind?: string; id?: string } }
      | undefined;
    if (
      appealQueueResponse.status !== 200 ||
      typeof pendingQueueDecision?.statement !== 'string' ||
      pendingQueueDecision.target?.kind !== 'post' ||
      pendingQueueDecision.target.id !== current.postId
    )
      throw new Error(
        `GET ${appealQueuePath} returned ${appealQueueResponse.status} ${appealQueueText}; expected one native appeal with same-page decision statement and post target`,
      );
    expect(pendingQueueDecision.statement).toBe(decisionReason);
    expect(pendingQueueItem?.statement).toBe(appealStatement);
    expect(pendingQueueItem?.canResolve).toBe(true);
    const privateAppealsForOutsider = await current.stack.kernel(appealQueuePath, {}, 'outsider');
    const privateAppealsForAnonymous = await current.stack.kernel(appealQueuePath);
    expect(privateAppealsForOutsider.status).not.toBe(200);
    expect(privateAppealsForAnonymous.status).not.toBe(200);
    for (const response of [privateAppealsForOutsider, privateAppealsForAnonymous]) {
      const body = await response.text();
      expect(body).not.toContain(appealStatement);
      expect(body).not.toContain(decisionReason);
      expect(body).not.toContain(reportEvidence);
    }
    for (const persona of ['outsider', undefined] as const) {
      const unauthorizedAppealResolution = await current.stack.kernel(
        `/v1/moderation-appeals/${appealId}:resolve`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
          body: JSON.stringify({ outcome: 'reverse', statement: 'Unauthorized resolution attempt.' }),
        },
        persona,
      );
      expect(unauthorizedAppealResolution.status).not.toBe(200);
      expect(await unauthorizedAppealResolution.text()).not.toContain(appealStatement);
    }
    const outsiderAppealsPage = await outsiderJourney.context.newPage();
    await visit(outsiderAppealsPage, `${servedReportsUrl}?tab=appeals`);
    const outsiderAppealsText = await outsiderAppealsPage.locator('body').innerText();
    expect(outsiderAppealsText).not.toContain(appealStatement);
    expect(outsiderAppealsText).not.toContain(decisionReason);
    await outsiderAppealsPage.close();

    const reportsRoute = new URL(servedReportsUrl);
    const appealModeratorPage = await appealModerator.context.newPage();
    await visit(appealModeratorPage, servedPostReportsUrl);
    await Promise.all([
      appealModeratorPage.waitForURL(
        (url) =>
          url.origin === reportsRoute.origin &&
          url.pathname === reportsRoute.pathname &&
          url.searchParams.get('tab') === 'appeals' &&
          url.searchParams.get('post') === current.postId,
      ),
      appealModeratorPage.getByRole('link', { name: 'Appeals', exact: true }).click(),
    ]);
    await appealModeratorPage.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    const appealCard = (page: Page) =>
      page
        .getByRole('article', { name: 'Moderation appeals', exact: true })
        .getByRole('article')
        .filter({ hasText: appealId });
    const selectedAppeal = appealCard(appealModeratorPage);
    await expect(selectedAppeal).toContainText(appealStatement);
    await expect(selectedAppeal).toContainText(decisionReason);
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
      const requests = (await current.stack.sampleKernelRequests()).slice(before);
      const appealPageRequests = requests.filter(
        (request) => request.method === 'GET' && request.url.startsWith(`/v1/audiences/${current.boardId}/appeals?`),
      ).length;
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
    await selectedAppeal.getByLabel('Statement to the author', { exact: true }).fill(resolutionStatement);
    const reverseDecision = selectedAppeal.getByRole('button', { name: 'Reverse', exact: true });
    await reverseDecision.focus();
    await reverseDecision.press('Enter');
    const resolution = selectedAppeal.getByRole('status').filter({ hasText: 'Decision reversed' });
    await expect(resolution).toContainText(resolutionStatement);
    await appealModeratorPage.getByRole('button', { name: 'Refresh current state', exact: true }).click();
    await expect(appealModeratorPage.locator('body')).toContainText('There are no appeals on this page.');
    await expect(appealModeratorPage.locator('body')).not.toContainText(appealStatement);
    await appealModeratorPage.close();
    const staleAppeal = appealCard(staleAppealPage);
    await staleAppeal.getByLabel('Statement to the author', { exact: true }).fill('A second stale appeal resolution.');
    const staleReverse = staleAppeal.getByRole('button', { name: 'Reverse', exact: true });
    await staleReverse.click();
    await expect(staleAppeal.getByRole('alert')).toContainText('This appeal was already resolved.');
    expect(await staleReverse.count()).toBe(0);
    await staleAppealPage.close();
    const resolvedResponse = await current.stack.kernel(
      `/v1/moderation-decisions/${decisionId}`,
      {},
      'moderation-author',
    );
    const resolvedDecision = await nativeJson<{
      appeal: { id: string; outcome: string; statement: string; resolvedAt: string };
    }>(resolvedResponse, `/v1/moderation-decisions/${decisionId}`);
    const resolutionConflicts = current.stack
      .kernelRequests()
      .filter(
        (request) =>
          request.method === 'POST' &&
          request.url === `/v1/moderation-appeals/${appealId}:resolve` &&
          request.failure?.status === 409,
      );
    expect(resolutionConflicts.length).toBeGreaterThan(0);

    expect(resolvedDecision.appeal).toMatchObject({
      id: appealId,
      outcome: 'reversed',
      statement: resolutionStatement,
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

    const finalAppealsResponse = await current.stack.kernel(
      `/v1/audiences/${current.boardId}/appeals?limit=20`,
      {},
      'appeal-moderator',
    );
    const finalAppealsText = await finalAppealsResponse.text();
    const finalAppeals = finalAppealsText ? JSON.parse(finalAppealsText) : {};
    const finalAppeal = (finalAppeals.appeals as Record<string, unknown>[] | undefined)?.find(
      (item) => item.id === appealId,
    );
    expect(finalAppealsResponse.status).toBe(200);
    expect(finalAppeal).toBeUndefined();
    expect(JSON.stringify(finalAppeals)).not.toContain('PRIVATE_REPORT_SENTINEL');
  },
  lifecycle,
);
