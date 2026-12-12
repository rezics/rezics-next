import { expect } from 'bun:test';
import type { Locator, Page } from 'playwright';
import { expect as view } from 'playwright/test';
import { requestLanguages } from '../../src/kernel/languages.ts';
import { searchLoaderDeps } from '../../src/search/search-params.ts';
import { discoveryRequest } from '../../src/search/search-request.ts';
import { threadLocation } from '../../src/threads/thread-href.ts';
import type { ResolvedNotice } from '../../src/inbox/inbox-decode.ts';
import { nativeTest } from './lifecycle.ts';
import { prepareNativeWebSearch } from './search-fixture.ts';
import {
  startNativeNotificationFixture, INBOX_DESKTOP_VIEWPORT, INBOX_PHONE_VIEWPORT,
  type NativeNotificationFixture as Fixture,
} from './native-notifications-fixture.ts';

// Independent native observation. No Goal walk, seeded inbox rows, response interception or exposure changes.
const cells = [
  ['desktop', false], ['desktop', true], ['phone', true], ['phone', false],
] as const;
const arrivals = ['open-sign-in', 'submit-sign-in', 'hydrate-website', 'next', 'reply', 'back'];
const title = 'Reading together';
const total = 32;
const clock = () => performance.now();
const frame = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
const rowFor = (page: Page, id: string) => page.locator('[data-inbox-rows] [data-notice-id="' + id + '"]');
const root = (f: Fixture) => '/v1/accounts/' + f.aliceId + '/notifications';

async function prepare(f: Fixture) {
  // Keep the two setup shells from refreshing another account's count during the observations.
  await Promise.all([f.aliceJourney.continueOnPage().close(), f.bobJourney.continueOnPage().close()]);
  const thread = await f.createThread('alice', title);
  const threadWithTitle = { id: thread.id, title };
  const texts = new Map<string, string>();
  for (let i = 0; i < total; i++) {
    const text = 'Discussion reply number ' + (i + 1);
    const post = await f.createPost('bob', thread, { parentId: thread.firstPostId, text });
    texts.set(post.id, text);
  }
  const posted = clock();
  const pages = async () => {
    const first = await f.readInbox(f.aliceId, 'alice', { selection: 'all' });
    const second = first.next
      ? await f.readInbox(f.aliceId, 'alice', { selection: 'all', cursor: first.next })
      : undefined;
    if (first.items.length !== 20 || second?.items.length !== total - 20 || second.next !== null) return;
    const rows = first.items.concat(second.items);
    expect(new Set(rows.map((r) => r.id)).size).toBe(total);
    expect(new Set(rows.map((r) => r.postId)).size).toBe(total);
    expect(rows.every((r) => r.kind === 'reply' && r.actorId === f.bobId && r.threadId === thread.id &&
      r.unread && !!r.postId && texts.has(r.postId) && r.href === threadLocation('en', threadWithTitle, undefined, r.postId))).toBe(true);
    return { first: first.items, second: second.items };
  };
  let windows = await pages();
  while (!windows && clock() - posted < 30_000) {
    await Bun.sleep(250);
    windows = await pages();
  }
  if (!windows) throw new Error('Incomplete ordinary Inbox delivery');
  const deliveryMs = clock() - posted;
  for (const [actor, status] of [['anonymous', 401], ['bob', 404]] as const) {
    const result = await f.stack.kernel(root(f) + '?limit=20', {}, actor);
    expect(result.status).toBe(status);
    await result.arrayBuffer();
  }
  await exactCount(f, total);

  const q = 'Seashorelantern';
  const published = await f.stack.kernel('/v1/subjects', {
    method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
    body: JSON.stringify({ type: 'schema:Book', labels: { en: q } }),
  }, 'editor');
  expect(published.status).toBe(201);
  const book = ((await published.json()) as { subject: { id: string } }).subject.id;
  const body = JSON.stringify(discoveryRequest(searchLoaderDeps({ q }), requestLanguages('en')));
  const search = async () => {
    let status = 0;
    try {
      // Same native public listener as Web. Keep the fixture control channel off the foreground clock.
      const result = await fetch(new URL('/v1/subjects:search', f.stack.kernelOrigin), {
        method: 'POST', headers: { 'content-type': 'application/json' }, body,
        signal: AbortSignal.timeout(10_000), redirect: 'manual',
      });
      status = result.status;
      const data = await result.json() as {
        next: string | null;
        hits: { key: { id: string; owner: string }; summary: { kind: string } }[];
      };
      const hit = data.hits?.[0];
      const exact = status === 200 && data.next === null && data.hits.length === 1 &&
        hit?.key.owner === 'semantic' && hit.key.id === book && hit.summary.kind === 'subject';
      return { status, exact };
    } catch {
      return { status, exact: false };
    }
  };
  let probes = 0;
  const publishedAt = clock();
  while (clock() - publishedAt < 180_000) {
    probes++;
    if ((await search()).exact) {
      console.info('j7-ready', JSON.stringify({ deliveryMs, probes, publicationProbeMs: clock() - publishedAt }));
      return { ...windows, texts, thread, search };
    }
    await Bun.sleep(500);
  }
  throw new Error('Public Search was unavailable during setup');
}

type Seed = Awaited<ReturnType<typeof prepare>>;

async function exactCount(f: Fixture, count: number) {
  const value = await f.readCount(f.aliceId, 'alice');
  expect(value.basis === 'current-visible-unread' && !value.capped && value.count === count).toBe(true);
}

function inboxAddress(page: Page, f: Fixture) {
  const url = page.url();
  const base = new URL('/en/inbox', f.stack.web).href;
  expect(url === base || url === base + '?selection=all').toBe(true);
  return url;
}

async function badge(page: Page, count: number) {
  const summary = page.getByRole('status', { name: 'Unread summary', exact: true });
  await view(summary).toHaveAttribute('aria-busy', 'false');
  await view(summary).toHaveText(count + ' unread notifications');
}

async function sameWindow(page: Page, rows: ResolvedNotice[]) {
  const notices = page.locator('[data-inbox-rows] [data-notice-id]');
  await view(notices).toHaveCount(rows.length, { timeout: 15_000 });
  const correct = await notices.evaluateAll((nodes, expected) => nodes.length === expected.length && nodes.every((node, index) => {
    const item = expected[index];
    return !!item && node.getAttribute('data-notice-id') === item.id &&
      node.getAttribute('data-unread') === 'true' && node.getAttribute('data-kind') === 'reply' &&
      node.getAttribute('data-actor-id') === item.actor &&
      node.querySelector('[data-content-item-slot="title"] a')?.getAttribute('href') === item.href;
  }), rows.map((row) => ({ id: row.id, actor: row.actorId, href: row.href })));
  expect(correct).toBe(true);
}

async function reveal(row: Locator) {
  const summary = row.locator('xpath=ancestor::details[@data-inbox-conversation and not(@open)]/summary');
  if (await summary.count()) await summary.click();
  await row.waitFor({ state: 'visible' });
  await view(row.locator('button[data-inbox-notice-action]')).toBeEnabled();
}

async function position(row: Locator) {
  return row.evaluate((node) => {
    const action = node.querySelector('button[data-inbox-notice-action]:enabled');
    const box = action?.getBoundingClientRect();
    return { top: node.getBoundingClientRect().top, scroll: scrollY,
      visible: !!box && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight,
      focused: !!action && document.activeElement === action };
  });
}

async function readReply(page: Page, seed: Seed, notice: ResolvedNotice, origin: string) {
  await page.keyboard.press('Enter');
  await page.waitForURL(new URL(notice.href!, origin).href);
  const body = page.locator('#post-' + notice.postId).getByText(seed.texts.get(notice.postId!)!, { exact: true });
  await body.waitFor();
  await view(body).toBeInViewport();
  await page.locator('#account-menu-button').waitFor({ state: 'attached' });
  await frame(page);
  await view(body).toBeInViewport();
}

// All timestamps share one monotonic driver clock. Queries never block the following driver action.
async function visit(f: Fixture, seed: Seed, ordinal: number, [device, overlap]: (typeof cells)[number]) {
  const { stack, auth } = f;
  await stack.authPersona('alice', 'renew');
  const context = await auth.newContext('alice', {
    viewport: device === 'desktop' ? INBOX_DESKTOP_VIEWPORT : INBOX_PHONE_VIEWPORT,
  });
  const baseline = (await stack.sampleKernelRequests()).length;
  const t0 = clock();
  const elapsed = () => clock() - t0;
  const marks: Record<string, number> = {};
  const searches: Promise<{ at: string; from: number; until: number; status: number; exact: boolean }>[] = [];
  let stage = 'start';
  const mark = (point: string) => {
    stage = point;
    const from = elapsed();
    marks[point] = from;
    if (overlap && arrivals.includes(point))
      searches.push(seed.search().then((result) => ({ at: point, from, until: elapsed(), ...result })));
  };
  let failure: string | null = null;
  let geometry: { focused: boolean; visible: boolean; topDelta: number; scrollDelta: number } | null = null;
  const target = seed.second[6]!;
  try {
    const signed = await auth.signIn('alice', { context, returnTo: '/en/inbox', onStage: mark });
    const page = signed.continueOnPage();
    mark('signed');
    expect((await signed.response()).status()).toBe(200);
    const inbox = inboxAddress(page, f);
    await sameWindow(page, seed.first);
    await badge(page, total);
    const more = page.getByRole('button', { name: 'Load more', exact: true });
    await view(more).toBeEnabled();
    await frame(page);
    mark('first');
    mark('next');
    await more.click();
    await sameWindow(page, seed.second);
    mark('next-loaded');
    const row = rowFor(page, target.id);
    await reveal(row);
    const link = row.locator('[data-content-item-slot="title"] a');
    await row.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await link.focus();
    await frame(page);
    await view(link).toBeFocused();
    const before = await position(row);
    expect(before.visible).toBe(true);
    mark('reply');
    await readReply(page, seed, target, stack.web);
    mark('reply-visible');
    mark('back');
    await page.goBack({ waitUntil: 'commit' });
    await page.waitForURL(inbox);
    await sameWindow(page, seed.second);
    mark('back-loaded');
    await page.getByText('Returned to this notification.', { exact: true }).waitFor();
    await badge(page, total);
    await frame(page);
    const after = await position(row);
    geometry = { focused: after.focused, visible: after.visible,
      topDelta: after.top - before.top, scrollDelta: after.scroll - before.scroll };
    mark('returned');
  } catch {
    failure = stage;
    marks.failed = elapsed();
  } finally {
    await context.close();
  }
  const background = await Promise.all(searches);
  const requests = (await stack.sampleKernelRequests()).slice(baseline).filter((r) => !r.fixtureRequest);
  const native = requests.filter((r) => r.url.startsWith(root(f)));
  const otherViewer = requests.some((r) => /^\/v1\/accounts\/[^/]+\/notifications/.test(r.url) && !r.url.startsWith(root(f)));
  const targetFailures = requests.filter((r) =>
    (r.url.startsWith('/v1/threads/' + seed.thread.id) || r.url.startsWith('/v1/posts/' + target.postId) ||
     r.url.startsWith(root(f))) && (r.responseStatus === undefined || r.responseStatus >= 400)).length;
  const reads = native.filter((r) => r.method === 'GET' && r.url.split('?')[0] === root(f));
  const writes = native.filter((r) => r.method !== 'GET').length;
  const cursor = (index: number) => new URL(reads[index]?.url ?? '/', stack.kernelOrigin).searchParams.get('cursor');
  const exactReads = reads.length === 3 && reads.every((r) => {
    const fields = new URL(r.url, stack.kernelOrigin).searchParams;
    return r.responseStatus === 200 && fields.get('limit') === '20' && fields.get('selection') === 'all' && !fields.has('kind');
  }) &&
    !cursor(0) && !!cursor(1) && cursor(1) === cursor(2) && reads[1]?.url === reads[2]?.url;
  const countReads = native.filter((r) => r.url.split('?')[0] === root(f) + '/count').length;
  const searchOk = background.length === (overlap ? arrivals.length : 0) && background.every((s) => s.exact);
  const usable = failure === null && !otherViewer && !targetFailures && exactReads && !writes && !!geometry?.visible && geometry.focused;
  const preserved = usable && geometry !== null && Math.abs(geometry.topDelta) <= 1 && Math.abs(geometry.scrollDelta) <= 1;
  console.info('j7-visit', JSON.stringify({ ordinal, device, overlap, marks, failure, geometry, usable, preserved,
    reads: reads.length, exactReads, writes, otherViewer, targetFailures, countReads, background, searchOk }));
  return preserved && searchOk;
}

// The only acknowledgement and withdrawal follow all paired observations on the disposable fixture.
async function controls(f: Fixture, seed: Seed) {
  const { auth, stack } = f;
  await stack.authPersona('alice', 'renew');
  await stack.authPersona('governor', 'renew');
  const context = await auth.newContext('alice');
  try {
    const page = (await auth.signIn('alice', { context, returnTo: '/en/inbox' })).continueOnPage();
    await sameWindow(page, seed.first);
    await badge(page, total);
    const inbox = inboxAddress(page, f);
    const chosen = seed.first[3]!;
    const row = rowFor(page, chosen.id);
    await reveal(row);
    const baseline = (await stack.sampleKernelRequests()).length;
    const start = clock();
    await row.getByRole('button', { name: 'Mark this notification as read', exact: true }).click();
    await view(row).toHaveAttribute('data-unread', 'false');
    const localMs = clock() - start;
    await badge(page, total - 1);
    const summaryMs = clock() - start;
    const writes = (await stack.sampleKernelRequests()).slice(baseline)
      .filter((r) => !r.fixtureRequest && r.method === 'POST' && r.url.startsWith(root(f)));
    expect(writes.length === 1 && writes[0]?.url === root(f) + '/' + chosen.id + ':markSeen' &&
      writes[0]?.responseStatus === 204 && !!writes[0]?.idempotencyKey).toBe(true);
    const fresh = await f.readInbox(f.aliceId, 'alice', { selection: 'all' });
    expect(fresh.items.length === 20 && fresh.items.every((r, i) =>
      r.id === seed.first[i]?.id && r.unread === (r.id !== chosen.id))).toBe(true);
    await exactCount(f, total - 1);
    console.info('j7-ack', JSON.stringify({ localMs, summaryMs, throughReadbackMs: clock() - start }));

    const selected = seed.first[6]!;
    const origin = rowFor(page, selected.id);
    await reveal(origin);
    await origin.locator('[data-content-item-slot="title"] a').focus();
    await readReply(page, seed, selected, stack.web);
    await f.takeDownThread(seed.thread, 'Moderation review');
    const back = clock();
    await page.goBack({ waitUntil: 'commit' });
    await page.waitForURL(inbox);
    await page.getByText('This notification is no longer shown here. The page shows current results.', { exact: true }).waitFor();
    await frame(page);
    await view(page.getByRole('heading', { level: 1, name: 'Inbox', exact: true })).toBeFocused();
    await view(page.getByRole('button', { name: 'Refresh from first page', exact: true })).toBeVisible();
    expect(await origin.count()).toBe(0);
    expect(await page.locator('[data-notice-id][data-kind="reply"]').count()).toBe(0);
    const missingMs = clock() - back;
    const current = await stack.kernel(root(f) + '/' + selected.id, {}, 'alice');
    expect(current.status).toBe(404);
    await current.arrayBuffer();
    console.info('j7-withdrawal', JSON.stringify({ missingMs }));
  } finally {
    await context.close();
  }
}

nativeTest('ordinary signed Inbox return while a guest searches', 1_080_000, async () => {
  console.info('j7-plan', JSON.stringify({ cells, arrivals, total }));
  await prepareNativeWebSearch('inbox-return');
  const f = await startNativeNotificationFixture({ bundledClient: true, mixedDiscovery: true });
  try {
    const seed = await prepare(f);
    const visits: boolean[] = [];
    for (const [index, cell] of cells.entries()) visits.push(await visit(f, seed, index, cell));
    await controls(f, seed);
    expect(visits.every(Boolean)).toBe(true);
  } finally {
    await f.close();
  }
});
