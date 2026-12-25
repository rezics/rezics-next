import releaseRecording from '../src/kernel/recorded/definitions-release.json';
import { libraryBrowserSuite } from './support/library-browser.ts';
import { afterAll, expect, test as bunTest } from 'bun:test';
import { id, json, problem, progressSessionFixture, stamp, subjectId } from './support/progress-sessions';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';
import type { Page } from 'playwright';

const timeout = 300_000;
const scopes = ['openid'];
const pageLimit = '100';

const website = await websiteIssuer(scopes);

const subject = { id: subjectId, label: 'Night watch', type: 'book' };
const quotedUuid = /^"[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"$/i;
const {
  calls,
  sessions,
  seed: reset,
  observe,
  handle,
} = progressSessionFixture({
  subject,
  actor: website.actor,
  presentation: (item) => ({
    meaning: 'known',
    structure: 'unverified',
    unitLabel: item.unit,
    unitLabelLanguage: 'en',
    unitCountForms: { one: item.unit, other: `${item.unit}s` },
    recording: { state: 'supported', inputRules: { step: 'any', total: 'optional' } },
  }),
});

function diverge(sessionId: string) {
  const item = sessions.get(sessionId);
  if (!item) throw new Error(`missing session ${sessionId}`);
  item.revision += 1;
}
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure') return json({ admitted: ['reading_progress'] });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (request.method === 'GET' && url.pathname === '/v1/definitions/active') return json({ digest: 'progress-test' });
    if (request.method === 'GET' && url.pathname === '/v1/definitions/releases/progress-test')
      return json({
        digest: 'progress-test',
        release: {
          types: { book: { library: { profileId: 'legacy-fixed-v1' } } },
          properties: {},
          libraryProfiles: { 'legacy-fixed-v1': releaseRecording.release.libraryProfiles['legacy-fixed-v1'] },
        },
      });
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    if (url.pathname.startsWith('/v1/progressSessions')) return handle(request, url);
    if (url.pathname === '/v1/publishedLogs') {
      const { full } = await observe(request, url);
      if (!website.actor(request)) return json(problem(401, 'authentication_required'), 401, true);
      if (request.method === 'GET' && full && url.searchParams.get('accountId') === 'alice')
        return json({ publishedLogs: [], next: null });
    }
    return json(problem(404, 'not_found'), 404, true);
  },
});

const { test, site, withBrowserContext, closeContext, cleanupSuite } = libraryBrowserSuite(
  bunTest,
  fake,
  website.clientEnv,
);

let person: Promise<{ session: string; access: string }> | undefined;
async function open(path: string): Promise<{ page: Page; access: string }> {
  person ??= site().then((origin) => website.signIn(origin, path));
  const auth = await person;
  const origin = await site();
  const { value } = await withBrowserContext(
    {
      viewport: { width: 1280, height: 860 },
      reducedMotion: 'reduce',
      javaScriptEnabled: true,
    },
    async (context) => {
      await context.addCookies([
        {
          name: session,
          value: auth.session,
          domain: '127.0.0.1',
          path: '/',
          httpOnly: true,
          secure: true,
          sameSite: 'Lax',
        },
      ]);
      const page = await context.newPage();
      await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      await hydrated(page);
      if (path.includes('/progress/')) await waitForSession(page);
      return { page, access: auth.access };
    },
  );
  return value;
}
async function hydrated(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
}
async function waitForSession(page: Page) {
  try {
    await page.locator('main [data-progress-state]').waitFor({ timeout: 15_000 });
  } catch (error) {
    const reads = calls.filter((call) => call.method === 'GET').map(({ path, view }) => [path, view]);
    throw new Error(
      `Progress detail at ${new URL(page.url()).pathname}: ${await page.locator('#main-content').innerText()}
Reads: ${JSON.stringify(reads)}`,
      { cause: error },
    );
  }
}
afterAll(cleanupSuite);

const creates = () => calls.filter((call) => call.method === 'POST' && call.path === '/v1/progressSessions');
const writesFor = (suffix: string) => calls.filter((call) => call.method === 'POST' && call.path.endsWith(suffix));

async function openStartForm(page: Page) {
  const form = page.locator('details[data-progress-start]');
  if (!(await form.evaluate((element) => (element as HTMLDetailsElement).open))) await form.locator('summary').click();
}

async function chooseMode(page: Page, mode: string, unit: string, total?: string) {
  await page.getByRole('radio', { name: mode, exact: true }).click();
  await page.getByRole('combobox', { name: 'Unit', exact: true }).click();
  await page.getByRole('option', { name: unit, exact: true }).click();
  if (total !== undefined) await page.getByRole('textbox', { name: 'Total', exact: true }).fill(total);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
}
function expectReads(sessionId: string, access: string) {
  const reads = calls.filter(
    (call) =>
      call.method === 'GET' &&
      call.path.startsWith(`/v1/progressSessions/${sessionId}`) &&
      !call.path.endsWith('/journal'),
  );
  const paths = reads.map((call) => call.path);
  expect([...new Set(paths)].sort()).toEqual(
    [
      `/v1/progressSessions/${sessionId}`,
      `/v1/progressSessions/${sessionId}/changes`,
      `/v1/progressSessions/${sessionId}/completedUnits`,
    ].sort(),
  );
  // Each loader (route entry or fresh viewer observation) reads one point and both history windows.
  const pointReads = reads.filter((call) => call.path === `/v1/progressSessions/${sessionId}`).length;
  expect(pointReads).toBeLessThanOrEqual(2);
  expect(reads.filter((call) => call.path.endsWith('/changes'))).toHaveLength(pointReads);
  expect(reads.filter((call) => call.path.endsWith('/completedUnits'))).toHaveLength(pointReads);
  expect(reads.every((call) => call.view === 'FULL' && call.authorization === `Bearer ${access}`)).toBe(true);
  expect(reads.find((call) => call.path.endsWith('/changes'))?.limit).toBe(pageLimit);
  expect(reads.find((call) => call.path.endsWith('/completedUnits'))?.limit).toBe(pageLimit);
}

test(
  'a person starts a progress session in each mode (amount, cursor position, completed units) with a unit and optional total',
  async () => {
    reset();
    const { page, access } = await open(`/en/library/progress?subjectId=${subjectId}`);
    try {
      expect(await page.getByRole('heading', { level: 1, name: 'Progress', exact: true }).innerText()).toBe('Progress');
      await openStartForm(page);
      expect(await page.getByRole('combobox', { name: 'Subject', exact: true }).inputValue()).toBe(subject.label);
      expect(await page.locator('input[type=hidden][name=subjectId]').inputValue()).toBe(subjectId);
      const listed = calls.filter((call) => call.method === 'GET' && call.path === '/v1/progressSessions');
      expect(listed.length).toBeGreaterThan(0);
      expect(
        listed.every(
          (call) =>
            call.view === 'FULL' &&
            call.limit === pageLimit &&
            call.subjectId === subjectId &&
            call.authorization === `Bearer ${access}`,
        ),
      ).toBe(true);
      expect(listed[0]).toMatchObject({
        view: 'FULL',
        limit: pageLimit,
        subjectId,
        authorization: `Bearer ${access}`,
      });

      await chooseMode(page, 'Amount', 'page', '240');
      await page.waitForURL(/\/en\/library\/progress\/0192f3a0-/);
      await waitForSession(page);
      const amountId = new URL(page.url()).pathname.split('/').at(-1)!;
      expect(creates()[0]).toMatchObject({
        body: { subjectId, mode: 'scalar_amount', unit: 'page', total: '240' },
        authorization: `Bearer ${access}`,
      });
      expect(creates()[0]?.key).toMatch(quotedUuid);
      expect(await page.locator('main').innerText()).toContain('Night watch');
      await page.getByText('Unit and recording details', { exact: true }).click();
      await page.getByText('scalar_amount', { exact: true }).waitFor();
      expect(await page.locator('main').innerText()).toContain('page');
      expect(await page.locator('main').innerText()).toContain('240');
      expect(await page.locator('main [data-progress-state]').getAttribute('data-progress-state')).toBe('active');
      expectReads(amountId, access);

      await page.goto(`${await site()}/en/library/progress?subjectId=${subjectId}`, { waitUntil: 'networkidle' });
      await hydrated(page);
      await openStartForm(page);
      await chooseMode(page, 'Reading place', 'chapter');
      await page.waitForURL(/\/en\/library\/progress\/0192f3a0-/);
      await waitForSession(page);
      const cursorId = new URL(page.url()).pathname.split('/').at(-1)!;
      expect(cursorId).not.toBe(amountId);
      expect(creates()[1]?.body).toEqual({ subjectId, mode: 'cursor_position', unit: 'chapter' });
      expect(creates()[1]?.key).toMatch(quotedUuid);
      expect(creates()[1]?.key).not.toBe(creates()[0]?.key);
      await page.getByText('Unit and recording details', { exact: true }).click();
      await page.getByText('cursor_position', { exact: true }).waitFor();
      expect(await page.locator('main').innerText()).toContain('chapter');
      expect(await page.locator('main').innerText()).not.toContain('240');
      expectReads(cursorId, access);

      await page.goto(`${await site()}/en/library/progress?subjectId=${subjectId}`, { waitUntil: 'networkidle' });
      await hydrated(page);
      await openStartForm(page);
      await chooseMode(page, 'Completed units', 'episode');
      await page.waitForURL(/\/en\/library\/progress\/0192f3a0-/);
      await waitForSession(page);
      const unitsId = new URL(page.url()).pathname.split('/').at(-1)!;
      expect(unitsId).not.toBe(amountId);
      expect(unitsId).not.toBe(cursorId);
      expect(creates().map((call) => call.body)).toEqual([
        { subjectId, mode: 'scalar_amount', unit: 'page', total: '240' },
        { subjectId, mode: 'cursor_position', unit: 'chapter' },
        { subjectId, mode: 'completed_units', unit: 'episode' },
      ]);
      expect(new Set(creates().map((call) => call.key)).size).toBe(3);
      await page.getByText('Unit and recording details', { exact: true }).click();
      await page.getByText('completed_units', { exact: true }).waitFor();
      expect(await page.locator('main').innerText()).toContain('episode');
      expect(sessions.get(unitsId)?.state).toBe('active');
      expect(sessions.get(unitsId)?.total).toBeNull();
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'a person records progress, and a stale session revision keeps the input and explains it',
  async () => {
    reset();
    const current = id(20);
    const { page, access } = await open(`/en/library/progress/${current}`);
    try {
      await page.getByRole('button', { name: 'Update progress', exact: true }).click();
      await page.getByRole('textbox', { name: 'Amount', exact: true }).fill('50');
      await page.getByRole('button', { name: 'Record', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm progress correction', exact: true }).click();
      await page.locator('main').getByText('50 / 200 pages', { exact: true }).waitFor();
      expect(sessions.get(current)).toMatchObject({ amount: '50', state: 'active', revision: 2, completedAt: null });
      const saved = writesFor(`/${current}:record`);
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({
        body: { revision: 1, amount: '50' },
        authorization: `Bearer ${access}`,
      });
      expect(saved[0]?.key).toMatch(quotedUuid);
      expect(Object.keys(saved[0]?.body as object).sort()).toEqual(['amount', 'revision']);
      expect(await page.getByRole('region', { name: 'Change history', exact: true }).innerText()).toMatch(/\b50\b/);

      const seen = sessions.get(current)!.revision;
      diverge(current);
      await page.getByRole('button', { name: 'Update progress', exact: true }).click();
      await page.getByRole('textbox', { name: 'Amount', exact: true }).fill('80');
      await page.getByRole('button', { name: 'Record', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm progress correction', exact: true }).click();
      const conflict = page.getByRole('dialog').getByRole('alert').filter({ hasText: 'older version' });
      await conflict.waitFor();
      expect(await conflict.innerText()).toContain('still here');
      expect(await page.getByRole('textbox', { name: 'Amount', exact: true }).inputValue()).toBe('80');
      expect(await page.locator('main').innerText()).toContain('50 / 200 pages');
      expect(await page.locator('main').innerText()).not.toContain('80 / 200 pages');
      expect(sessions.get(current)).toMatchObject({ amount: '50', revision: seen + 1, state: 'active' });
      const stale = writesFor(`/${current}:record`);
      expect(stale).toHaveLength(2);
      expect(stale[1]?.body).toEqual({ revision: seen, amount: '80' });
      expect(stale[1]?.key).toMatch(quotedUuid);
      expect(calls.some((call) => call.path.endsWith(':complete') || call.path.endsWith(':abandon'))).toBe(false);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'completed units are added and removed in batches of at most one hundred',
  async () => {
    reset();
    const current = id(22);
    const batch = Array.from({ length: 100 }, (_, index) => `ep-${String(index + 1).padStart(3, '0')}`);
    const { page, access } = await open(`/en/library/progress/${current}`);
    try {
      await page.getByRole('button', { name: 'Update progress', exact: true }).click();
      const units = page.getByRole('region', { name: 'Completed units', exact: true });
      await page.getByRole('textbox', { name: 'Add units', exact: true }).fill(batch.join('\n'));
      await page.getByRole('button', { name: 'Add units', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm progress correction', exact: true }).click();
      await units.getByText('ep-001', { exact: true }).waitFor();
      await units.getByText('ep-100', { exact: true }).waitFor();
      const added = writesFor(`/${current}:record`);
      expect(added).toHaveLength(1);
      expect(added[0]?.body).toEqual({ revision: 1, add: batch });
      expect(added[0]?.authorization).toBe(`Bearer ${access}`);
      expect(added[0]?.key).toMatch(quotedUuid);
      expect(sessions.get(current)?.completedUnitCount).toBe(100);

      const before = writesFor(':record').length;
      await page.getByRole('button', { name: 'Update progress', exact: true }).click();
      await page.getByRole('textbox', { name: 'Add units', exact: true }).fill([...batch, 'ep-101'].join('\n'));
      await page.getByRole('button', { name: 'Add units', exact: true }).click();
      await page.getByRole('dialog').getByRole('alert').filter({ hasText: 'at most 100 units' }).waitFor();
      expect(await page.getByRole('textbox', { name: 'Add units', exact: true }).inputValue()).toContain('ep-101');
      expect(writesFor(':record')).toHaveLength(before);
      expect(sessions.get(current)?.completedUnitCount).toBe(100);

      await page.getByRole('textbox', { name: 'Remove units', exact: true }).fill(batch.join('\n'));
      await page.getByRole('button', { name: 'Remove units', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm progress correction', exact: true }).click();
      // The rejected add draft remains open after the independently reviewed removal.
      const addDraft = page.getByRole('textbox', { name: 'Add units', exact: true });
      await page.locator('[role="dialog"] fieldset:enabled textarea').first().waitFor();
      expect(await addDraft.inputValue()).toContain('ep-101');
      await addDraft.fill('');
      expect(await page.getByRole('textbox', { name: 'Remove units', exact: true }).inputValue()).toBe('');
      await page.keyboard.press('Escape');
      await units.getByText('No units have been completed yet.', { exact: true }).waitFor();
      expect(await units.getByText('ep-001', { exact: true }).count()).toBe(0);
      const removed = writesFor(`/${current}:record`);
      expect(removed).toHaveLength(2);
      expect(removed[1]?.body).toEqual({ revision: 2, remove: batch });
      expect(Object.keys(removed[1]?.body as object)).not.toContain('add');
      expect(removed[1]?.key).toMatch(quotedUuid);
      expect(removed[1]?.key).not.toBe(removed[0]?.key);
      expect(sessions.get(current)?.completedUnitCount).toBe(0);
      expect(sessions.get(current)?.units).toEqual([]);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'a person completes or abandons a session, and sees its change history',
  async () => {
    reset();
    const completed = id(23);
    const abandoned = id(24);
    const { page, access } = await open(`/en/library/progress/${completed}`);
    try {
      const history = page.getByRole('region', { name: 'Change history', exact: true });
      expect(await history.innerText()).toMatch(/\b4\b/);
      expect(writesFor(':complete')).toHaveLength(0);
      await page.getByRole('button', { name: 'Complete', exact: true }).click();
      expect(writesFor(':complete')).toHaveLength(0);
      await page.getByRole('button', { name: 'Confirm completion', exact: true }).click();
      await page.locator('main [data-progress-state="completed"]').waitFor();
      expect(sessions.get(completed)).toMatchObject({ state: 'completed', completedAt: stamp, revision: 3 });
      expect(writesFor(`/${completed}:complete`)).toHaveLength(1);
      expect(writesFor(`/${completed}:complete`)[0]).toMatchObject({
        body: { revision: 2 },
        authorization: `Bearer ${access}`,
      });
      expect(writesFor(`/${completed}:complete`)[0]?.key).toMatch(quotedUuid);
      expect(await history.innerText()).toMatch(/\b4\b/);

      await page.getByRole('link', { name: 'Start another session', exact: true }).click();
      await page.waitForURL(/\/en\/library\/progress\?/);
      await hydrated(page);
      await openStartForm(page);
      expect(await page.locator('main').innerText()).toContain('Completed');
      expect(await page.getByRole('combobox', { name: 'Subject', exact: true }).inputValue()).toBe(subject.label);
      expect(await page.locator('input[type=hidden][name=subjectId]').inputValue()).toBe(subjectId);
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      await page.waitForURL(/\/en\/library\/progress\/0192f3a0-/);
      const restarted = new URL(page.url()).pathname.split('/').at(-1)!;
      expect(restarted).not.toBe(completed);
      expect(sessions.get(restarted)?.state).toBe('active');
      expect(sessions.get(completed)?.state).toBe('completed');
      expect(creates().at(-1)?.body).toMatchObject({ subjectId, mode: 'scalar_amount', unit: 'page' });

      await page.goto(`${await site()}/en/library/progress/${abandoned}`, { waitUntil: 'networkidle' });
      await hydrated(page);
      const abandonedHistory = page.getByRole('region', { name: 'Change history', exact: true });
      expect(await abandonedHistory.innerText()).toMatch(/\b9\b/);
      expect(writesFor(':abandon')).toHaveLength(0);
      await page.getByRole('button', { name: 'Abandon', exact: true }).click();
      expect(writesFor(':abandon')).toHaveLength(0);
      await page.getByRole('button', { name: 'Confirm abandon', exact: true }).click();
      await page.locator('main [data-progress-state="abandoned"]').waitFor();
      expect(sessions.get(abandoned)).toMatchObject({ state: 'abandoned', completedAt: null });
      expect(writesFor(`/${abandoned}:abandon`)[0]).toMatchObject({
        body: { revision: 2 },
        authorization: `Bearer ${access}`,
      });
      expect(await abandonedHistory.innerText()).toMatch(/\b9\b/);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'elapsed minutes never complete a session by themselves',
  async () => {
    reset();
    const current = id(21);
    const { page, access } = await open(`/en/library/progress/${current}`);
    try {
      await page.getByRole('button', { name: 'Update progress', exact: true }).click();
      await page.getByRole('textbox', { name: 'Amount', exact: true }).fill('120');
      await page.getByRole('button', { name: 'Record', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm progress correction', exact: true }).click();
      await page.locator('main').getByText('120 / 120 minutes', { exact: true }).waitFor();
      expect(await page.locator('main [data-progress-state]').getAttribute('data-progress-state')).toBe('active');
      expect(await page.locator('main [data-progress-state]').innerText()).toBe('Active');
      expect(sessions.get(current)).toMatchObject({ amount: '120', state: 'active', completedAt: null, revision: 2 });
      const recorded = writesFor(`/${current}:record`);
      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({
        body: { revision: 1, amount: '120' },
        authorization: `Bearer ${access}`,
      });
      expect(calls.some((call) => call.path.endsWith(':complete') || call.path.endsWith(':abandon'))).toBe(false);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

bunTest('a retired browser suite releases its listener once and refuses new work', async () => {
  let stops = 0;
  const retired = libraryBrowserSuite(
    bunTest,
    {
      url: fake.url,
      stop() {
        stops++;
      },
    },
    {},
  );
  await Promise.all([retired.cleanupSuite(), retired.cleanupSuite()]);
  expect(stops).toBe(1);
  await expect(retired.site()).rejects.toThrow('Site startup requested after suite teardown began');
  await expect(retired.withBrowserContext({}, async () => {})).rejects.toThrow(
    'Browser launch requested after suite teardown began',
  );
});
