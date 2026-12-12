import { afterAll, expect, test as bunTest } from 'bun:test';
import {
  id,
  json,
  problem,
  progressSessionFixture,
  stamp,
  subjectId,
  type ProgressState,
} from './support/progress-sessions';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';
import type { Page } from 'playwright';
import definitions from '../src/kernel/recorded/definitions-release.json';
import { libraryBrowserSuite } from './support/library-browser';

const timeout = 300_000;
const scopes = ['openid'];
const pageLimit = '100';

const website = await websiteIssuer(scopes);

const subject = { id: subjectId, label: 'Night watch', type: 'bf:Instance' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type PublishedLog = {
  id: string;
  accountId: string;
  subjectId: string;
  sessionState: ProgressState;
  startedAt: string;
  completedAt: string | null;
  note: string | null;
  publishedAt: string;
};

const publishedLogs = new Map<string, PublishedLog>();
const { calls, sessions, seed, pageOf, observe, handle } = progressSessionFixture({ subject, actor: website.actor });
function reset() {
  publishedLogs.clear();
  seed();
}

const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/v1/definitions/active')
      return json({ digest: definitions.digest });
    if (
      request.method === 'GET' &&
      url.pathname === `/v1/definitions/releases/${encodeURIComponent(definitions.digest)}`
    )
      return json(definitions);
    if (url.pathname === '/v1/platform/exposure') return json({ admitted: ['reading_progress'] });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    if (url.pathname.startsWith('/v1/progressSessions')) return handle(request, url);
    if (!url.pathname.startsWith('/v1/publishedLogs')) return json(problem(404, 'not_found'), 404, true);
    const { body, full, bounded } = await observe(request, url);
    if (request.method !== 'GET' && !website.actor(request))
      return json(problem(401, 'authentication_required'), 401, true);

    const fullLog = (item: PublishedLog) => ({
      ...item,
      ...(full
        ? {
            subject: item.subjectId === subject.id ? subject : null,
            account: { id: item.accountId, handle: `@${item.accountId}`, displayName: item.accountId },
          }
        : {}),
    });
    if (url.pathname === '/v1/publishedLogs' && request.method === 'GET') {
      const accountId = url.searchParams.get('accountId');
      if (!accountId) return json(problem(404, 'not_found'), 404, true);
      const rows = [...publishedLogs.values()]
        .filter((item) => item.accountId === accountId)
        .sort((left, right) => right.publishedAt.localeCompare(left.publishedAt));
      const page = pageOf(rows, url.searchParams.get('cursor'), bounded, `publishedLogs:${accountId}`);
      if (page.stale) return json(problem(409, 'stale_cursor'), 409, true);
      return json({ publishedLogs: page.slice.map(fullLog), next: page.next });
    }
    const oneLog = /^\/v1\/publishedLogs\/([^/]+)$/.exec(url.pathname);
    if (oneLog && request.method === 'GET') {
      const item = publishedLogs.get(oneLog[1]!);
      return item ? json({ publishedLog: fullLog(item) }) : json(problem(404, 'not_found'), 404, true);
    }
    if (url.pathname === '/v1/publishedLogs' && request.method === 'POST') {
      const key = request.headers.get('idempotency-key');
      if (!key) return json(problem(400, 'invalid_request'), 400, true);
      const draft = body as { sessionId?: string; note?: string | null } | null;
      const item = draft?.sessionId ? sessions.get(draft.sessionId) : undefined;
      if (!item) return json(problem(404, 'not_found'), 404, true);
      const owner = website.actor(request);
      if (!owner) return json(problem(401, 'authentication_required'), 401, true);
      const log: PublishedLog = {
        id: id(1000 + publishedLogs.size + 1),
        accountId: owner,
        subjectId: item.subjectId,
        sessionState: item.state,
        startedAt: item.startedAt,
        completedAt: item.completedAt,
        note: draft?.note?.trim() || null,
        publishedAt: `2026-05-01T00:00:${String(publishedLogs.size + 1).padStart(2, '0')}.000Z`,
      };
      publishedLogs.set(log.id, log);
      return json({ publishedLog: log }, 201);
    }
    if (oneLog && request.method === 'DELETE') {
      const item = publishedLogs.get(oneLog[1]!);
      if (!item) return json(problem(404, 'not_found'), 404, true);
      const owner = website.actor(request);
      if (owner !== item.accountId) return json(problem(404, 'not_found'), 404, true);
      if (!request.headers.get('idempotency-key')) return json(problem(400, 'invalid_request'), 400, true);
      publishedLogs.delete(item.id);
      return json({ publishedLog: item });
    }

    return json(problem(404, 'not_found'), 404, true);
  },
});

const { test, site, withBrowserContext, closeContext, cleanupSuite } = libraryBrowserSuite(
  bunTest,
  fake,
  { PUBLIC_ORIGIN: 'http://127.0.0.1:0', ...website.clientEnv },
  { firstPath: '/@vite/client', warmUpPaths: ['/en/no-such-page'] },
);

const people = new Map<string, ReturnType<typeof website.signIn>>();
const browserErrors = new WeakMap<Page, string[]>();
function trackBrowserErrors(page: Page) {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('requestfailed', (request) =>
    errors.push(`${request.method()} ${request.url()}: ${request.failure()?.errorText ?? 'failed'}`),
  );
}
async function open(path: string, sub = 'alice'): Promise<{ page: Page; access: string }> {
  let person = people.get(sub);
  if (!person) {
    person = site().then((origin) => website.signIn(origin, path, sub));
    people.set(sub, person);
  }
  const auth = await person;
  return { page: await visit(path, auth.session), access: auth.access };
}

async function visit(path: string, cookie?: string): Promise<Page> {
  const origin = await site();
  const { value } = await withBrowserContext(
    { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' },
    async (context) => {
      if (cookie)
        await context.addCookies([
          {
            name: session,
            value: cookie,
            domain: '127.0.0.1',
            path: '/',
            httpOnly: true,
            secure: true,
            sameSite: 'Lax',
          },
        ]);
      const page = await context.newPage();
      trackBrowserErrors(page);
      await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      await hydrated(page);
      return page;
    },
  );
  return value;
}

async function hydrated(page: Page) {
  try {
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  } catch (error) {
    const body = (
      await page
        .locator('body')
        .innerText()
        .catch(() => '')
    ).slice(0, 2_000);
    throw new Error(
      `page did not hydrate (${page.url()}): ${body}; browser errors: ${browserErrors.get(page)?.join('; ') || '(none)'}; ${String(error)}`,
    );
  }
}
afterAll(cleanupSuite);

const writesTo = (path: string) => calls.filter((call) => call.path === path && call.method !== 'GET');
const logListReads = () => calls.filter((call) => call.method === 'GET' && call.path === '/v1/publishedLogs');
function decodedKey(value: string | null): string {
  const decoded = JSON.parse(value ?? 'null') as string;
  expect(value).toBe(JSON.stringify(decoded));
  expect(decoded).toMatch(uuid);
  return decoded;
}

function seedLogs(count: number) {
  publishedLogs.clear();
  for (let index = 0; index < count; index += 1) {
    const publishedAt = new Date(Date.parse(stamp) + index * 60_000).toISOString();
    const log: PublishedLog = {
      id: id(200 + index),
      accountId: 'alice',
      subjectId,
      sessionState: index % 2 === 0 ? 'active' : 'completed',
      startedAt: stamp,
      completedAt: index % 2 === 0 ? null : publishedAt,
      note: `Published log ${String(index + 1).padStart(3, '0')}`,
      publishedAt,
    };
    publishedLogs.set(log.id, log);
  }
}

test(
  'a person publishes a log from their session with an optional note, and anyone can read it',
  async () => {
    reset();
    const sessionId = id(20);
    const { page } = await open(`/en/library/progress/${sessionId}`);
    try {
      await page.locator('summary:has(#publish-log-heading)').click();
      await page.getByRole('textbox', { name: 'Publish note', exact: true }).fill('A public reading milestone');
      await page.getByRole('button', { name: 'Publish log', exact: true }).click();
      await page.waitForURL(/\/en\/logs\//);
      const logId = new URL(page.url()).pathname.split('/').at(-1)!;
      expect(publishedLogs.get(logId)).toMatchObject({
        accountId: 'alice',
        subjectId,
        sessionState: 'active',
        startedAt: stamp,
        completedAt: null,
        note: 'A public reading milestone',
      });
      expect(writesTo('/v1/publishedLogs')).toHaveLength(1);
      const publish = writesTo('/v1/publishedLogs')[0]!;
      expect(decodedKey(publish.key)).toBeTruthy();
      expect(publish).toMatchObject({
        body: { sessionId, note: 'A public reading milestone' },
        authorization: expect.stringMatching(/^Bearer access-/),
      });

      const anonymous = await visit(`/en/logs/${logId}`);
      try {
        const content = await anonymous.locator('main').innerText();
        expect(content).toContain('alice');
        expect(content).toContain('Night watch');
        expect(content).toContain('Active');
        expect(content).toContain('A public reading milestone');
        const times = await anonymous
          .locator('time')
          .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('datetime')));
        expect(times).toContain(stamp);
        const read = calls.find(
          (call) => call.method === 'GET' && call.path === `/v1/publishedLogs/${logId}` && call.authorization === null,
        );
        expect(read).toMatchObject({ view: 'FULL', authorization: null });
      } finally {
        await closeContext(anonymous.context());
      }
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'a published log does not change when its session changes later',
  async () => {
    reset();
    const sessionId = id(20);
    const { page } = await open(`/en/library/progress/${sessionId}`);
    try {
      await page.locator('summary:has(#publish-log-heading)').click();
      await page.getByRole('button', { name: 'Publish log', exact: true }).click();
      await page.waitForURL(/\/en\/logs\//);
      const logId = new URL(page.url()).pathname.split('/').at(-1)!;
      const saved = publishedLogs.get(logId)!;
      const current = sessions.get(sessionId)!;
      current.state = 'completed';
      current.completedAt = '2026-06-01T00:00:00.000Z';
      current.startedAt = '2026-01-01T00:00:00.000Z';
      current.amount = '200';
      current.revision += 1;

      const anonymous = await visit(`/en/logs/${logId}`);
      try {
        const content = await anonymous.locator('main').innerText();
        expect(content).toContain('Active');
        expect(content).not.toContain('Completed');
        const times = await anonymous
          .locator('time')
          .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('datetime')));
        expect(times).toContain(stamp);
        expect(times).not.toContain('2026-06-01T00:00:00.000Z');
        expect(publishedLogs.get(logId)).toEqual(saved);
      } finally {
        await closeContext(anonymous.context());
      }
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'only its owner can delete a log',
  async () => {
    reset();
    const { page: author } = await open(`/en/library/progress/${id(20)}`);
    let logId = '';
    try {
      await author.locator('summary:has(#publish-log-heading)').click();
      await author.getByRole('button', { name: 'Publish log', exact: true }).click();
      await author.waitForURL(/\/en\/logs\//);
      logId = new URL(author.url()).pathname.split('/').at(-1)!;
    } finally {
      await closeContext(author.context());
    }

    const { page: visitor, access: visitorAccess } = await open(`/en/logs/${logId}`, 'bob');
    try {
      expect(await visitor.getByRole('button', { name: 'Delete log', exact: true }).count()).toBe(0);
      const denied = await fetch(`${fake.url.origin}/v1/publishedLogs/${logId}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${visitorAccess}`, 'idempotency-key': crypto.randomUUID() },
      });
      expect(denied.status).toBe(404);
      expect(publishedLogs.has(logId)).toBe(true);
    } finally {
      await closeContext(visitor.context());
    }

    const { page: owner } = await open(`/en/logs/${logId}`, 'alice');
    try {
      const beforeOwnerDelete = writesTo(`/v1/publishedLogs/${logId}`).length;
      await owner.getByRole('button', { name: 'Delete log', exact: true }).click();
      expect(writesTo(`/v1/publishedLogs/${logId}`)).toHaveLength(beforeOwnerDelete);
      await owner.getByRole('button', { name: 'Confirm delete', exact: true }).click();
      await owner.getByText('This log has been deleted.', { exact: true }).waitFor();
      const deletion = writesTo(`/v1/publishedLogs/${logId}`);
      expect(deletion).toHaveLength(beforeOwnerDelete + 1);
      expect(decodedKey(deletion.at(-1)!.key)).toBeTruthy();
      expect(publishedLogs.has(logId)).toBe(false);
    } finally {
      await closeContext(owner.context());
    }
  },
  timeout,
);

test(
  "a person's published logs are listed newest first, paged",
  async () => {
    reset();
    seedLogs(101);
    const { page } = await open(`/en/library/progress/${id(20)}`);
    try {
      const list = page.getByRole('region', { name: 'Published logs', exact: true });
      await list.getByText('Published log 101', { exact: true }).waitFor();
      await list.getByText('Published log 002', { exact: true }).waitFor();
      expect(await list.getByText('Published log 001', { exact: true }).count()).toBe(0);
      const firstPageContent = await list.innerText();
      expect(firstPageContent.indexOf('Published log 101')).toBeLessThan(firstPageContent.indexOf('Published log 002'));
      let read = logListReads().at(-1)!;
      expect(read).toMatchObject({
        view: 'FULL',
        limit: pageLimit,
        authorization: expect.stringMatching(/^Bearer /),
        accountId: 'alice',
        cursor: null,
      });

      await list.getByRole('link', { name: 'More published logs', exact: true }).click();
      await list.getByText('Published log 001', { exact: true }).waitFor();
      read = logListReads().at(-1)!;
      expect(read?.cursor).toBeTruthy();
      expect(read?.limit).toBe(pageLimit);
      expect(logListReads()).toHaveLength(2);
      expect(await list.getByText('Published log 101', { exact: true }).count()).toBe(0);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);
