import { libraryBrowserSuite } from './support/library-browser.ts';
import { afterAll, expect, test as bunTest } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';
import type { Locator, Page } from 'playwright';
import fixtures from '../src/kernel/fixtures.json';
import { createFakeKernelFetch } from '../src/kernel/fake.ts';

const timeout = 300_000;
const scopes = ['openid'];
// Use a subject whose Library slot includes progress, copies and public collections.
const subject = fixtures.subjects.find(({ type }) => type === 'schema:Movie')!;
const subjectId = subject.id;
const stamp = '2026-04-02T15:04:05.000Z';
const shelfId = '0192f3a0-6c1e-7b2a-9d4e-000000000101';
const fullShelfId = '0192f3a0-6c1e-7b2a-9d4e-000000000102';
const publicShelfId = '0192f3a0-6c1e-7b2a-9d4e-000000000103';

const website = await websiteIssuer(scopes);
let libraryEntry: {
  subjectId: string;
  state: string;
  revision: number;
  incarnationId?: string;
  createdAt: string;
  updatedAt: string;
} | null = null;
let members = new Set<string>();
let releaseWrite: (() => void) | undefined;
let writeGate: Promise<void> | undefined;
let refuseEntryWrite: 'closed' | undefined;
let calls: {
  method: string;
  path: string;
  query: string;
  body: unknown;
  key: string | null;
  authorization: string | null;
  csrfToken: string | null;
}[] = [];

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const problem = (status: number, code: string) => ({
  type: `https://rezics.com/problems/${code}`,
  title: code,
  status,
  code,
  retryable: false,
  effect_status: status === 409 ? 'not_applied' : 'not_applicable',
  request_id: randomUUID(),
});
function reset() {
  libraryEntry = null;
  members = new Set();
  calls = [];
  refuseEntryWrite = undefined;
  releaseWrite?.();
  releaseWrite = undefined;
  writeGate = undefined;
}
function holdEntryWrite() {
  writeGate = new Promise((resolve) => {
    releaseWrite = () => {
      releaseWrite = undefined;
      writeGate = undefined;
      resolve();
    };
  });
}

// The auth provider and the site dev-server setup follow posting.test.ts.
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure')
      return json({ admitted: ['personal_library', 'library_entry.delete', 'reading_progress', 'collections'] });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const body =
      request.method === 'GET' || request.method === 'DELETE'
        ? null
        : await request
            .clone()
            .json()
            .catch(() => null);
    calls.push({
      method: request.method,
      path: url.pathname,
      query: url.search,
      body,
      key: request.headers.get('idempotency-key'),
      authorization: request.headers.get('authorization'),
      csrfToken: request.headers.get('x-csrf-token'),
    });
    if (
      writeGate &&
      (request.method === 'PUT' || request.method === 'DELETE') &&
      url.pathname === `/v1/libraryEntries/${subjectId}`
    )
      await writeGate;
    const subjectRead = createFakeKernelFetch(fixtures as never);
    if (request.method === 'GET' && url.pathname === `/v1/subjects/${subjectId}`) return subjectRead(request);
    if (request.method === 'POST' && url.pathname === '/v1/pages:read') return subjectRead(request);
    if (request.method === 'GET' && url.pathname === `/v1/subjects/${subjectId}/ratings`)
      return json({
        question: url.searchParams.get('question'),
        subject: subjectId,
        figures: url.searchParams.getAll('population').map((population) => ({ population, count: 0 })),
      });
    if (request.method === 'GET' && url.pathname === `/v1/subjects/${subjectId}/source-statistics`) return json([]);
    if (request.method === 'GET' && /^\/v1\/subjects\/[^/]+\/ratings\/[^/]+\/vote$/.test(url.pathname))
      return json(problem(404, 'not_found'), 404);
    if (url.pathname === `/v1/libraryEntries/${subjectId}`) {
      if (request.method === 'GET')
        return libraryEntry
          ? json({
              libraryEntry: {
                ...libraryEntry,
                subject: { id: subjectId, type: subject.type, label: subject.labels.en },
              },
            })
          : json(problem(404, 'not_found'), 404);
      if (request.method === 'PUT') {
        if (refuseEntryWrite === 'closed') {
          refuseEntryWrite = undefined;
          return json(problem(403, 'platform_closed'), 403);
        }
        const value = body as { state?: string; revision?: number } | null;
        if (libraryEntry && value?.revision !== libraryEntry.revision) return json(problem(409, 'conflict'), 409);
        libraryEntry = {
          subjectId,
          state: value?.state ?? 'planned',
          revision: (libraryEntry?.revision ?? 0) + 1,
          createdAt: libraryEntry?.createdAt ?? stamp,
          updatedAt: stamp,
        };
        return json(
          {
            libraryEntry: { ...libraryEntry, subject: { id: subjectId, type: subject.type, label: subject.labels.en } },
          },
          value?.revision === undefined ? 201 : 200,
        );
      }
      if (request.method === 'DELETE') {
        if (refuseEntryWrite === 'closed') {
          refuseEntryWrite = undefined;
          return json(problem(403, 'platform_closed'), 403);
        }
        const revision = Number(url.searchParams.get('revision'));
        if (
          !libraryEntry ||
          revision !== libraryEntry.revision ||
          (libraryEntry.incarnationId !== undefined &&
            url.searchParams.get('incarnationId') !== libraryEntry.incarnationId)
        )
          return json(problem(409, 'conflict'), 409);
        libraryEntry = null;
        return new Response(null, { status: 204 });
      }
    }
    if (url.pathname === '/v1/collections' && request.method === 'GET') {
      return json({
        collections: [
          {
            id: shelfId,
            curatorAccountId: 'alice',
            title: 'My shelf',
            description: null,
            visibility: 'private',
            revision: 1,
            memberCount: members.has(shelfId) ? 1 : 0,
            createdAt: stamp,
            updatedAt: stamp,
            curator: { id: 'alice', handle: 'ada', displayName: 'Ada Lovelace' },
          },
          {
            id: fullShelfId,
            curatorAccountId: 'alice',
            title: 'Full shelf',
            description: null,
            visibility: 'private',
            revision: 1,
            memberCount: 5000,
            createdAt: stamp,
            updatedAt: stamp,
            curator: { id: 'alice', handle: 'ada', displayName: 'Ada Lovelace' },
          },
        ],
        next: null,
      });
    }
    const memberCollection = /^\/v1\/collections\/([^/]+)\/members$/.exec(url.pathname)?.[1];
    if (memberCollection && request.method === 'POST') {
      if (memberCollection === fullShelfId) return json(problem(409, 'collection_full'), 409);
      members.add(memberCollection);
      return json({ member: { id: randomUUID(), subjectId, note: null, addedAt: stamp } }, 201);
    }
    if (url.pathname === `/v1/subjects/${subjectId}/collections` && request.method === 'GET')
      return json({
        collections: [
          {
            id: publicShelfId,
            curatorAccountId: 'bob',
            title: 'Shared shelf',
            multiplicity: 3,
            curator: { id: 'bob', handle: 'grace', displayName: 'Grace Hopper' },
          },
        ],
        count: { value: 1, exact: true },
        next: null,
      });
    return json(problem(404, 'not_found'), 404);
  },
});

const { test, site, withBrowserContext, closeContext, cleanupSuite } = libraryBrowserSuite(
  bunTest,
  fake,
  website.clientEnv,
);

async function open(path: string, signedIn = true): Promise<{ page: Page; origin: string }> {
  const sessionCookie = signedIn ? (await website.signIn(await site(), path)).session : undefined;
  const origin = await site();
  const { value } = await withBrowserContext(
    {
      viewport: { width: 1280, height: 860 },
      reducedMotion: 'reduce',
      javaScriptEnabled: true,
    },
    async (context) => {
      if (sessionCookie)
        await context.addCookies([
          {
            name: session,
            value: sessionCookie,
            domain: '127.0.0.1',
            path: '/',
            httpOnly: true,
            secure: true,
            sameSite: 'Lax',
          },
        ]);
      const page = await context.newPage();
      const browserErrors: string[] = [];
      page.on('pageerror', (error) => browserErrors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') browserErrors.push(message.text());
      });
      page.on('requestfailed', (request) =>
        browserErrors.push(`${request.url()}: ${request.failure()?.errorText ?? 'failed'}`),
      );
      page.setDefaultTimeout(5_000);
      page.setDefaultNavigationTimeout(120_000);
      await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      try {
        await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
        await page.locator(signedIn ? '#account-menu-button' : '[data-shell-sign-in]').waitFor({ timeout: 120_000 });
      } catch (error) {
        throw new Error(
          `${String(error)}; page=${await page.locator('body').innerText()}; browser=${browserErrors.join(' | ')}`,
        );
      }
      return { page, origin };
    },
  );
  return value;
}
async function eventually(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 10_000;
  while (!(await check()) && Date.now() < deadline) await Bun.sleep(50);
  expect(await check()).toBe(true);
}
function librarySlot(page: Page) {
  return page.locator('section[aria-label="Library"]');
}
function stateControl(slot: Locator) {
  return slot.getByRole('combobox', { name: 'Library state' });
}
async function pick(page: Page, select: Locator, name: string) {
  await select.click();
  await page.getByRole('option', { name, exact: true }).click();
}
afterAll(cleanupSuite);

test(
  'a signed-in person without an entry reviews the supplied state before saving it once',
  async () => {
    reset();
    const { page } = await open(`/en/subjects/${subjectId}`);
    try {
      const slot = librarySlot(page);
      const select = stateControl(slot);
      expect(await select.innerText()).toContain('Add to library');
      expect(await select.innerText()).not.toContain('Planned');
      expect(await slot.getByRole('button', { name: 'Save', exact: true }).count()).toBe(0);
      expect(await slot.getByRole('button', { name: 'Clear', exact: true }).count()).toBe(0);
      await select.click();
      const options = page.getByRole('listbox').getByRole('option');
      expect(
        await options.evaluateAll((nodes) =>
          nodes.some(
            (node) => node.getAttribute('aria-selected') === 'true' || node.getAttribute('data-state') === 'checked',
          ),
        ),
      ).toBe(false);
      expect(await page.getByRole('option', { name: 'Remove from library', exact: true }).count()).toBe(0);
      holdEntryWrite();
      await page.getByRole('option', { name: 'In progress', exact: true }).click();
      const review = slot.locator('[data-entry-state-review-card]');
      await review.waitFor({ state: 'visible' });
      expect(await review.innerText()).toContain('No personal entry');
      expect(await review.innerText()).toContain(subject.labels.en);
      expect(await review.innerText()).toContain(subjectId);
      expect(await review.innerText()).toContain('In progress');
      expect(
        calls.filter((call) => call.method === 'PUT' && call.path === `/v1/libraryEntries/${subjectId}`),
      ).toHaveLength(0);
      await page.setViewportSize({ width: 390, height: 844 });
      expect(await review.getByRole('button', { name: 'Save state', exact: true }).isVisible()).toBe(true);
      expect(await review.getByRole('button', { name: 'Discard choice', exact: true }).isVisible()).toBe(true);
      await page.setViewportSize({ width: 1280, height: 860 });
      const save = review.getByRole('button', { name: 'Save state', exact: true });
      await save.evaluate((button) => {
        (button as HTMLButtonElement).click();
        (button as HTMLButtonElement).click();
      });
      // The control can show busy before the kernel records the write, so wait for both.
      await eventually(async () => {
        const recorded =
          calls.filter((call) => call.method === 'PUT' && call.path === `/v1/libraryEntries/${subjectId}`).length === 1;
        return recorded && (await select.getAttribute('aria-busy')) === 'true' && (await select.isDisabled());
      });
      releaseWrite?.();
      await eventually(
        async () =>
          libraryEntry?.state === 'in_progress' &&
          libraryEntry.revision === 1 &&
          (await select.innerText()).includes('In progress') &&
          (await select.getAttribute('aria-busy')) !== 'true' &&
          !(await select.isDisabled()),
      );
      const put = calls.find((call) => call.method === 'PUT' && call.path === `/v1/libraryEntries/${subjectId}`)!;
      expect(put.key).toMatch(/^[0-9a-f-]{36}$/i);
      expect(put.body).toEqual({ state: 'in_progress' });
      expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
    } finally {
      releaseWrite?.();
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'a signed-in person changes or removes their library state from the same control, and a refused change goes back and says why',
  async () => {
    reset();
    libraryEntry = { subjectId, state: 'planned', revision: 1, createdAt: stamp, updatedAt: stamp };
    const { page } = await open(`/en/subjects/${subjectId}`);
    try {
      const slot = librarySlot(page);
      const select = stateControl(slot);
      expect(await select.innerText()).toContain('Planned');
      expect(await select.innerText()).not.toContain('Add to library');
      expect(await slot.getByRole('button', { name: 'Save', exact: true }).count()).toBe(0);
      expect(await slot.getByRole('button', { name: 'Clear', exact: true }).count()).toBe(0);

      refuseEntryWrite = 'closed';
      await pick(page, select, 'Dropped');
      expect(await slot.locator('[data-entry-state-review-card]').innerText()).toContain('Planned');
      expect(await slot.locator('[data-entry-state-review-card]').innerText()).toContain('Dropped');
      expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
      await slot.locator('[data-entry-state-review-card]').getByRole('button', { name: 'Save state' }).click();
      await eventually(
        async () =>
          (await slot.getByRole('alert').count()) > 0 &&
          (await slot.getByRole('alert').innerText()) === 'This part of REZICS is not open yet.',
      );
      expect(libraryEntry).toMatchObject({ state: 'planned', revision: 1 });
      expect(await select.innerText()).toContain('Planned');
      expect(await select.innerText()).not.toContain('Dropped');
      const refused = calls.find((call) => call.method === 'PUT' && call.path === `/v1/libraryEntries/${subjectId}`)!;
      expect(refused.body).toEqual({ state: 'dropped', revision: 1 });
      expect(refused.key).toMatch(/^[0-9a-f-]{36}$/i);
      const retry = slot.getByRole('button', { name: 'Retry state update', exact: true });
      await retry.click();
      await eventually(async () => libraryEntry?.state === 'dropped' && libraryEntry.revision === 2);
      const retried = calls.filter((call) => call.method === 'PUT' && call.path === `/v1/libraryEntries/${subjectId}`);
      expect(retried).toHaveLength(2);
      expect(retried[1]?.key).toBe(refused.key);
      expect(retried[1]?.body).toEqual(refused.body);

      calls.length = 0;
      await page.getByRole('button', { name: 'Review current state', exact: true }).click();
      const unchanged = slot.locator('[data-entry-state-review-card]');
      expect(await unchanged.innerText()).toContain('Dropped');
      await unchanged.getByRole('button', { name: 'Confirm no change', exact: true }).click();
      expect(await slot.locator('[data-entry-state-no-change-result]').innerText()).toBe(
        'No change made. No request was sent.',
      );
      expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);

      await pick(page, select, 'In progress');
      const corrected = slot.locator('[data-entry-state-review-card]');
      await corrected.getByRole('button', { name: 'Save state', exact: true }).click();
      await eventually(
        async () =>
          libraryEntry?.state === 'in_progress' &&
          libraryEntry.revision === 3 &&
          (await select.innerText()).includes('In progress'),
      );
      const put = calls.find((call) => call.method === 'PUT' && call.path === `/v1/libraryEntries/${subjectId}`)!;
      expect(put.key).toMatch(/^[0-9a-f-]{36}$/i);
      expect(put.body).toEqual({ state: 'in_progress', revision: 1 });

      await select.click();
      const list = page.getByRole('listbox');
      const names = await list.getByRole('option').allInnerTexts();
      expect(names.at(-1)).toBe('Remove from library');
      expect(await list.locator('[data-slot=select-separator]').count()).toBe(1);
      await page.keyboard.press('Escape');

      libraryEntry = { ...libraryEntry!, state: 'completed', revision: 8, updatedAt: stamp };
      calls.length = 0;
      await pick(page, select, 'Paused');
      const conflictReview = slot.locator('[data-entry-state-review-card]');
      expect(await conflictReview.innerText()).toContain('In progress');
      expect(await conflictReview.innerText()).toContain('Paused');
      await conflictReview.getByRole('button', { name: 'Save state', exact: true }).click();
      await eventually(async () => (await select.innerText()).includes('Completed'));
      expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
        `PUT /v1/libraryEntries/${subjectId}`,
        `GET /v1/libraryEntries/${subjectId}`,
      ]);
      expect(calls[0]?.body).toEqual({ state: 'paused', revision: 3 });
      expect(calls[0]?.key).toMatch(/^[0-9a-f-]{36}$/i);
      expect(new URLSearchParams(calls[1]?.query).get('view')).toBe('FULL');
      expect(calls[1]?.authorization).toMatch(/^Bearer /);
      expect(libraryEntry).toMatchObject({ state: 'completed', revision: 8 });
      expect(await slot.getByRole('alert').innerText()).toBe('This entry changed elsewhere.');
      expect(await select.innerText()).not.toContain('Paused');
      const conflict = slot.locator('[data-entry-state-conflict]');
      expect(await conflict.innerText()).toContain('Completed');
      expect(await conflict.innerText()).toContain('Paused');
      await conflict.getByRole('button', { name: 'Review this choice again', exact: true }).click();
      const freshReview = slot.locator('[data-entry-state-review-card]');
      expect(await freshReview.innerText()).toContain('Completed');
      expect(await freshReview.innerText()).toContain('Paused');
      expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
      await freshReview.getByRole('button', { name: 'Save state', exact: true }).click();
      await eventually(async () => libraryEntry?.state === 'paused' && libraryEntry.revision === 9);

      calls.length = 0;
      await pick(page, select, 'Remove from library');
      const removalReview = slot.locator('[data-entry-removal-review]');
      await removalReview.waitFor({ state: 'visible' });
      expect(await removalReview.innerText()).toContain(subject.labels.en);
      expect(await removalReview.innerText()).toContain('Paused');
      expect(await removalReview.innerText()).toContain("only this Entry's reading state");
      expect(calls.filter((call) => call.method === 'DELETE' || call.method === 'PUT')).toHaveLength(0);
      await page.setViewportSize({ width: 390, height: 844 });
      expect(await removalReview.getByRole('button', { name: 'Keep this Entry', exact: true }).isVisible()).toBe(true);
      expect(await removalReview.getByRole('button', { name: 'Remove from library', exact: true }).isVisible()).toBe(
        true,
      );
      await page.setViewportSize({ width: 1280, height: 860 });
      expect(
        await removalReview
          .getByRole('heading', { name: 'Review Entry removal', exact: true })
          .evaluate((heading) => heading === document.activeElement),
      ).toBe(true);
      await removalReview.getByRole('button', { name: 'Keep this Entry', exact: true }).click();
      expect(await select.evaluate((trigger) => trigger === document.activeElement)).toBe(true);
      expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);

      await pick(page, select, 'Remove from library');
      const reopenedReview = slot.locator('[data-entry-removal-review]');
      await reopenedReview.waitFor({ state: 'visible' });
      expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
      await reopenedReview.getByRole('button', { name: 'Remove from library', exact: true }).click();
      await eventually(async () => libraryEntry === null && (await select.innerText()).includes('Add to library'));
      const remove = calls.find((call) => call.method === 'DELETE' && call.path === `/v1/libraryEntries/${subjectId}`)!;
      expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1);
      expect(remove.key).toMatch(/^[0-9a-f-]{36}$/i);
      expect(remove.query).toContain('revision=9');
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'an uncertain removal keeps its original request for retry and reports a legacy no-receipt clear honestly',
  async () => {
    reset();
    libraryEntry = {
      subjectId,
      state: 'planned',
      revision: 6,
      incarnationId: 'entry-incarnation-6',
      createdAt: stamp,
      updatedAt: stamp,
    };
    refuseEntryWrite = 'closed';
    const { page } = await open(`/en/subjects/${subjectId}`);
    try {
      const slot = librarySlot(page);
      const select = stateControl(slot);
      await pick(page, select, 'Remove from library');
      const review = slot.locator('[data-entry-removal-review]');
      await review.getByRole('button', { name: 'Remove from library', exact: true }).click();
      const retry = slot.locator('[data-entry-removal-retry]');
      await retry.waitFor({ state: 'visible' });
      expect(await slot.getByRole('status').innerText()).toContain('Removal is not confirmed');
      expect(libraryEntry).toMatchObject({ state: 'planned', revision: 6, incarnationId: 'entry-incarnation-6' });
      const first = calls.find((call) => call.method === 'DELETE' && call.path === `/v1/libraryEntries/${subjectId}`)!;
      expect(new URLSearchParams(first.query).get('revision')).toBe('6');
      expect(new URLSearchParams(first.query).get('incarnationId')).toBe('entry-incarnation-6');

      await retry.click();
      await eventually(async () => libraryEntry === null);
      const removals = calls.filter(
        (call) => call.method === 'DELETE' && call.path === `/v1/libraryEntries/${subjectId}`,
      );
      expect(removals).toHaveLength(2);
      expect(removals[1]?.key).toBe(removals[0]?.key);
      expect(removals[1]?.query).toBe(removals[0]?.query);
      expect(removals[1]?.body).toBe(removals[0]?.body);
      expect(removals[1]?.authorization).toBe(removals[0]?.authorization);
      expect(removals[1]?.csrfToken).toBe(removals[0]?.csrfToken);
      expect(await slot.getByRole('status').innerText()).toContain('No Undo receipt was supplied');
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'a person adds the subject to one of their collections, and a full collection is explained',
  async () => {
    reset();
    const { page } = await open(`/en/subjects/${subjectId}`);
    try {
      await page.getByRole('button', { name: /add to collection/i }).click();
      const menu = page.getByRole('dialog', { name: /add to collection/i });
      await menu.getByRole('button', { name: /load collections/i }).click();
      await menu.getByRole('button', { name: /^Inspect my shelf$/i }).click();
      await menu.getByRole('button', { name: 'Choose this collection', exact: true }).click();
      await menu.getByRole('button', { name: 'Add to this collection', exact: true }).click();
      await eventually(() => members.has(shelfId));
      const write = calls.find(
        (call) => call.method === 'POST' && call.path.endsWith(`/collections/${shelfId}/members`),
      )!;
      expect(write.key).toMatch(/^"[0-9a-f-]{36}"$/i);
      expect(write.body).toEqual({ subjectId });
      await menu.getByRole('button', { name: /^Inspect full shelf$/i }).click();
      await menu.getByRole('button', { name: 'Choose this collection', exact: true }).click();
      await menu.getByRole('button', { name: 'Add to this collection', exact: true }).click();
      await eventually(async () => /5,?000/.test(await page.getByRole('alert').innerText()));
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'the subject page lists the public collections that include it, with how many times',
  async () => {
    reset();
    const { page } = await open(`/en/subjects/${subjectId}`, false);
    try {
      const popover = page.locator('details[data-public-collections]');
      expect(await popover.locator('summary').innerText()).toContain('1');
      await popover.locator('summary').click();
      expect(await popover.innerText()).toContain('Shared shelf');
      expect(await popover.innerText()).toContain('Grace Hopper');
      expect(await popover.innerText()).toContain('3');
      const read = calls.find(
        (call) => call.method === 'GET' && call.path === `/v1/subjects/${subjectId}/collections`,
      )!;
      expect(new URLSearchParams(read.query).get('view')).toBe('FULL');
      expect(new URLSearchParams(read.query).get('limit')).toBe('20');
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'the collection chooser holds progress, copies and the public list together',
  async () => {
    reset();
    const { page, origin } = await open(`/en/subjects/${subjectId}`);
    try {
      expect(await page.locator('[data-library-subject-links], [data-slot="subject-library-options"]').count()).toBe(0);
      await page.getByRole('button', { name: /add to collection/i }).click();
      const chooser = page.getByRole('dialog', { name: /add to collection/i });
      const links = chooser.locator('[data-library-subject-links]');
      expect(await links.getByRole('link', { name: /start progress/i }).getAttribute('href')).toBe(
        `/library/progress?subjectId=${subjectId}`,
      );
      expect(await links.getByRole('link', { name: /your copies/i }).getAttribute('href')).toBe(
        `/library/copies?subjectId=${subjectId}`,
      );
      const publicList = chooser.locator('[data-public-collections]');
      await publicList.locator('summary').click();
      expect(await publicList.innerText()).toContain('Shared shelf');
      expect(new URL(page.url()).origin).toBe(origin);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'signed out, the slot shows the public collections and offers sign-in for the rest',
  async () => {
    reset();
    const { page } = await open(`/en/subjects/${subjectId}`, false);
    try {
      expect(await page.locator('details[data-public-collections] summary').innerText()).toContain('1');
      const signInLink = page.locator('[data-library-sign-in]');
      expect(await signInLink.getAttribute('href')).toMatch(/\/auth\/sign-in\?return_to=/);
      expect(await page.locator('[data-library-entry]').count()).toBe(0);
      const publicRead = calls.find((call) => call.path === `/v1/subjects/${subjectId}/collections`)!;
      expect(publicRead.authorization).toBeNull();
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);
