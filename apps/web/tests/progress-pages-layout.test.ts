import { afterAll, expect, test as bunTest } from 'bun:test';
import { id, json, makeSession, problem, progressSessionFixture, stamp, subjectId } from './support/progress-sessions';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';
import type { Page } from 'playwright';

import { chooseBrowserSelect } from './support/browser-select';
import { libraryBrowserSuite } from './support/library-browser';
const timeout = 300_000;
const scopes = ['openid'];

const website = await websiteIssuer(scopes);

const logNote = 'A quiet chapter.\n\n  ' + 'unbroken'.repeat(55);
const subject = { id: subjectId, label: 'Night watch', type: 'book', types: ['schema:Book'] };
const definitionsRelease = {
  types: {
    book: {
      labels: { en: 'Book', 'zh-Hans': '图书' },
      library: { profileId: 'book-reading' },
    },
  },
  libraryProfiles: {
    'book-reading': {
      id: 'book-reading',
      entryStateSet: {
        id: 'book-reading-states',
        states: [{ id: 'in_progress', labels: { en: 'Active', 'zh-Hans': '进行中' }, role: 'active' }],
      },
      progress: {
        allowed: [
          {
            mode: 'scalar_amount',
            units: [
              {
                id: 'page',
                labels: { en: 'Page', 'zh-Hans': '页' },
                totalPolicy: 'optional',
                identity: { kind: 'none' },
                structure: { kind: 'none' },
              },
              {
                id: 'chapter',
                labels: { en: 'Chapter', 'zh-Hans': '章' },
                identity: { kind: 'none' },
                structure: { kind: 'none' },
              },
            ],
          },
          {
            mode: 'cursor_position',
            units: [
              {
                id: 'chapter',
                labels: { en: 'Chapter', 'zh-Hans': '章' },
                minimum: '0',
                maximum: '999',
                totalPolicy: 'forbidden',
                identity: { kind: 'none' },
                structure: { kind: 'none' },
              },
            ],
          },
          {
            mode: 'completed_units',
            units: [
              {
                id: 'episode',
                labels: { en: 'Episode', 'zh-Hans': '集' },
                totalPolicy: 'forbidden',
                identity: { kind: 'session_local' },
                structure: { kind: 'none' },
              },
            ],
          },
        ],
      },
      importSources: [],
    },
  },
  properties: {},
};
const cover = {
  media: id(900),
  width: 640,
  height: 960,
  placeholder: { thumbhash: '', color: '#547080' },
  variants: [{ format: 'webp', width: 640 }],
  focalPoint: null,
  credit: null,
};
const extraReads: string[] = [];
let publicExposureReads = 0;
const publicExposureReadTimes: number[] = [];
let viewerExposureReads = 0;
let viewerExposureGroups = ['reading_progress'];
const coveredSubject = { ...subject, cover };
const { calls, sessions, clear, handle } = progressSessionFixture({
  subject: coveredSubject,
  actor: website.actor,
  allowUnfiltered: true,
  presentation(item) {
    const pair = definitionsRelease.libraryProfiles['book-reading'].progress.allowed
      .find((choice) => choice.mode === item.mode)
      ?.units.find((unit) => unit.id === item.unit);
    return pair
      ? {
          meaning: 'known',
          unitLabel: pair.labels.en,
          unitLabelLanguage: 'en',
          structure: 'unverified',
          recording: {
            state: 'supported',
            inputRules: {
              ...('minimum' in pair ? { min: pair.minimum, max: pair.maximum } : {}),
              step: 'any',
              total: pair.totalPolicy ?? 'optional',
            },
          },
        }
      : undefined;
  },
});

const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure') {
      if (!request.headers.has('authorization')) {
        publicExposureReads += 1;
        publicExposureReadTimes.push(Date.now());
        return json({ admitted: ['reading_progress'] });
      }
      viewerExposureReads += 1;
      return json({ admitted: viewerExposureGroups });
    }
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (url.pathname === '/v1/definitions/active') return json({ digest: 'layout' });
    if (url.pathname === '/v1/definitions/releases/layout')
      return json({ digest: 'layout', release: definitionsRelease });
    if (url.pathname === '/v1/subjects:suggest') {
      extraReads.push(url.pathname);
      return json({
        subjects: [
          {
            id: subject.id,
            type: subject.type,
            labels: { en: subject.label },
            facts: {},
            summary: { ...subject, label: { value: subject.label, language: 'en' }, cover, creativeWork: true },
          },
        ],
        as_of: stamp,
      });
    }
    if (url.pathname === '/v1/publishedLogs') {
      extraReads.push(url.pathname);
      return json({
        publishedLogs: [
          {
            id: id(700),
            accountId: 'alice',
            subjectId,
            sessionState: 'active',
            startedAt: stamp,
            completedAt: null,
            note: logNote,
            publishedAt: stamp,
            subject: coveredSubject,
            account: { handle: 'mira', displayName: 'Mira Okabe' },
          },
        ],
        next: null,
      });
    }
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    if (url.pathname.startsWith('/v1/progressSessions')) return handle(request, url);
    return json(problem(404, 'not_found'), 404, true);
  },
});

const { test, site, withBrowserContext, closeContext, cleanupSuite } = libraryBrowserSuite(
  bunTest,
  fake,
  { PUBLIC_ORIGIN: fake.url.origin, ...website.clientEnv },
  {
    javaScriptEnabled: false,
    warmUpPaths: [`/en/library/progress?subjectId=${subjectId}`, `/en/library/progress/${id(20)}`],
  },
);

let person: ReturnType<typeof website.signIn> | undefined;
async function open(
  path: string,
  javaScriptEnabled = true,
  waitUntil: 'domcontentloaded' | 'networkidle' = 'networkidle',
  hasTouch = false,
): Promise<{ page: Page; access: string }> {
  const origin = await site();
  person ??= website.signIn(origin, path);
  const auth = await person;
  const { value } = await withBrowserContext(
    {
      viewport: { width: 1280, height: 860 },
      reducedMotion: 'reduce',
      hasTouch,
      javaScriptEnabled,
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
      await page.route(
        (url) => url.pathname.startsWith('/media/'),
        (route) =>
          route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="960"><rect width="640" height="960" fill="#547080"/></svg>',
          }),
      );
      await page.goto(`${origin}${path}`, { waitUntil });
      if (javaScriptEnabled) await hydrated(page);
      return { page, access: auth.access };
    },
  );
  return value;
}
async function hydrated(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
}
afterAll(cleanupSuite);

function layoutSeed(size = 5) {
  clear();
  extraReads.length = 0;
  for (let index = 0; index < size; index += 1) {
    const item = makeSession(20 + index, 'cursor_position', 'chapter', {
      change: { locator: 'Part 2, chapter 14', position: '42' },
    });
    item.position = '42';
    item.locator = 'Part 2, chapter 14';
    sessions.set(item.id, item);
  }
}

const main = (page: Page) => page.locator('main');

test(
  "the progress index shows each session as one row: cover, title, type label, state and a ProgressRow; the row links to its session and the subject page is in the row's menu",
  async () => {
    layoutSeed();
    sessions.get(id(20))!.position = null; // Keep this row in locator mode so it displays the locator text.
    const { page } = await open(`/en/library/progress?subjectId=${subjectId}`);
    try {
      const rows = main(page).locator('ol > li');
      expect(await rows.count()).toBe(5);
      const row = rows.filter({ has: page.locator('a[href$="/library/progress/' + id(20) + '"]') });
      expect(await row.locator('[data-slot="cover"]').count()).toBe(1);
      expect(await row.innerText()).toContain('Book');
      expect(await row.getByText('Active', { exact: true }).count()).toBe(1);
      expect(await row.getByText('Part 2, chapter 14', { exact: true }).count()).toBe(1);
      expect(await row.getByRole('progressbar').count()).toBe(0);
      expect(await row.getByRole('link').count()).toBe(1);
      expect(await row.getByRole('link').getAttribute('href')).toContain(`/library/progress/${id(20)}`);
      expect(await row.getByRole('link').innerText()).toContain('Night watch');
      const start = main(page).locator('[data-progress-start] > summary');
      expect(await start.innerText()).toBe('Start tracking');
      expect(
        await start.evaluate((el) =>
          Boolean(el.compareDocumentPosition(document.querySelector('main ol')!) & Node.DOCUMENT_POSITION_FOLLOWING),
        ),
      ).toBe(true);
      await row.getByRole('button', { name: 'More actions', exact: true }).click();
      expect(
        await page.getByRole('menuitem', { name: 'Open subject page', exact: true }).getAttribute('href'),
      ).toContain(subjectId);
      await page.keyboard.press('Escape');
      await row.getByRole('link').click();
      await page.waitForURL(new RegExp(`/library/progress/${id(20)}`));
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'Stay after browser Back preserves the progress editor through history compensation',
  async () => {
    layoutSeed(1);
    const { page } = await open(`/en/library/progress?subjectId=${subjectId}`);
    try {
      await main(page).locator(`a[href$="/library/progress/${id(20)}"]`).first().click();
      await main(page).getByRole('button', { name: 'Update progress', exact: true }).click();
      const position = page.getByRole('textbox', { name: 'Position', exact: true });
      await position.fill('43');
      await page.evaluate(() => window.history.back());
      await page.getByRole('alertdialog').getByRole('button', { name: 'Stay', exact: true }).click();
      await page.waitForURL(new RegExp(`/library/progress/${id(20)}`));
      expect(await position.inputValue()).toBe('43');
      await page.keyboard.press('Escape');
      await page.getByRole('alertdialog').getByRole('button', { name: 'Discard changes' }).click();
      await position.waitFor({ state: 'hidden' });
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'the start picker resolves the selected subject by name and submits its default pair without exposing the id',
  async () => {
    layoutSeed();
    const { page } = await open(`/en/library/progress?subjectId=${subjectId}`);
    try {
      await main(page).locator('[data-progress-start] > summary').press('Enter');
      const picker = main(page).getByRole('combobox', { name: 'Subject', exact: true });
      expect(await picker.inputValue()).toBe('Night watch');
      expect(await main(page).locator('input[name="subjectId"][type="hidden"]').inputValue()).toBe(subjectId);
      expect(await main(page).innerText()).not.toContain(subjectId);
      expect(
        await page
          .locator('input:not([type="hidden"]):not([aria-hidden="true"]):visible')
          .evaluateAll((els) => els.some((el) => (el as HTMLInputElement).value.includes('0192f3a0'))),
      ).toBe(false);
      const before = extraReads.length;
      await picker.fill('Nig');
      await picker.fill('Night');
      await page.getByRole('option', { name: /Night watch/ }).click();
      expect(extraReads.slice(before)).toEqual(['/v1/subjects:suggest']);
      const unit = main(page).getByRole('combobox', { name: 'Unit', exact: true });
      await unit.waitFor();
      expect(await unit.innerText()).toContain('Page');
      expect(await main(page).getByRole('radio', { name: 'Amount', exact: true }).isChecked()).toBe(true);
      await main(page).getByRole('textbox', { name: 'Total', exact: true }).fill('240');
      await main(page).getByRole('button', { name: 'Start', exact: true }).click();
      await page.waitForURL(new RegExp(`/library/progress/${id(80)}`));
      expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
        subjectId,
        mode: 'scalar_amount',
        unit: 'page',
        total: '240',
      });
      await page.goto(`${await site()}/en/library/progress?subjectId=${id(999)}`, { waitUntil: 'networkidle' });
      await hydrated(page);
      expect(await main(page).getByRole('combobox', { name: 'Subject', exact: true }).inputValue()).toBe('');
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'choosing a unit in the progress start form submits that unit',
  async () => {
    layoutSeed();
    const { page } = await open(`/en/library/progress?subjectId=${subjectId}`);
    try {
      await main(page).locator('[data-progress-start] > summary').press('Enter');
      const unit = main(page).getByRole('combobox', { name: 'Unit', exact: true });
      await chooseBrowserSelect(unit, 'Chapter');
      await main(page).getByRole('textbox', { name: 'Total', exact: true }).fill('240');
      await main(page).getByRole('button', { name: 'Start', exact: true }).click();
      await page.waitForURL(new RegExp(`/library/progress/${id(80)}`));
      expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
        subjectId,
        mode: 'scalar_amount',
        unit: 'chapter',
        total: '240',
      });
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'touch can reach the session menu without following the row, and pagination has room for a fingertip',
  async () => {
    layoutSeed();
    const path = '/en/library/progress?subjectId=' + subjectId;
    const { page } = await open(path, true, 'networkidle', true);
    try {
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      const menu = main(page)
        .locator('li')
        .filter({ has: page.locator('a[href$="/library/progress/' + id(20) + '"]') })
        .getByRole('button', { name: 'More actions' });
      const refresh = main(page).getByRole('button', { name: 'Refresh', exact: true });
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 860 });
        for (const control of [refresh, menu]) {
          await control.scrollIntoViewIfNeeded();
          const reachable = await control.evaluate((node) => {
            const box = node.getBoundingClientRect();
            const x = box.x + box.width / 2;
            const y = box.y + box.height / 2;
            return [-21, 21].every(
              (offset) =>
                node.contains(document.elementFromPoint(x, y + offset)) &&
                node.contains(document.elementFromPoint(x + offset, y)),
            );
          });
          expect(reachable).toBe(true);
        }
      }
      const box = (await menu.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 - 21);
      const sheet = page.getByRole('dialog', { name: 'More actions' });
      await sheet.getByText('Open subject page', { exact: true }).waitFor();
      expect(new URL(page.url()).pathname).toBe('/en/library/progress');
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'progress row and session Work titles use the interface font',
  async () => {
    layoutSeed();
    const { page: indexPage } = await open(`/en/library/progress?subjectId=${subjectId}`);
    try {
      const rowTitle = main(indexPage).locator('a[href$="/library/progress/' + id(20) + '"]');
      const rowFont = await rowTitle.evaluate((element) => getComputedStyle(element).fontFamily);
      const interfaceFont = await indexPage.locator('body').evaluate((element) => getComputedStyle(element).fontFamily);
      const titleFont = await indexPage.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--font-work-serif').trim(),
      );
      expect(rowFont).toBe(interfaceFont);
      expect(rowFont).not.toBe(titleFont);
    } finally {
      await closeContext(indexPage.context());
    }

    const { page: sessionPage } = await open(`/en/library/progress/${id(20)}`);
    try {
      const headingTitle = main(sessionPage).getByRole('link', { name: 'Night watch', exact: true });
      const headingFont = await headingTitle.evaluate((element) => getComputedStyle(element).fontFamily);
      const interfaceFont = await sessionPage
        .locator('body')
        .evaluate((element) => getComputedStyle(element).fontFamily);
      const titleFont = await sessionPage.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--font-work-serif').trim(),
      );
      expect(headingFont).toBe(interfaceFont);
      expect(headingFont).not.toBe(titleFont);
    } finally {
      await closeContext(sessionPage.context());
    }
  },
  timeout,
);

test('Unit and Total share the same field geometry at phone and desktop widths', async () => {
  layoutSeed();
  const { page } = await open(`/en/library/progress?subjectId=${subjectId}`, true, 'domcontentloaded');
  try {
    await main(page).locator('[data-progress-start] > summary').click();
    const unit = main(page).getByRole('combobox', { name: 'Unit', exact: true });
    expect(await unit.innerText()).toContain('Page');
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 860 });
      const geometry = await page.evaluate(() => {
        const unit = document.querySelector('#progress-unit')!;
        const total = document.querySelector('#progress-total')!;
        const unitLabel = document.querySelector('label[for="progress-unit"]')!;
        const totalLabel = document.querySelector('label[for="progress-total"]')!;
        const style = (element: Element) => {
          const rect = element.getBoundingClientRect();
          const css = getComputedStyle(element);
          return { top: rect.top, height: rect.height, radius: css.borderRadius, background: css.backgroundColor };
        };
        return { unit: style(unit), total: style(total), unitLabel: style(unitLabel), totalLabel: style(totalLabel) };
      });
      expect(geometry.unit).toEqual(geometry.total);
      expect(geometry.unitLabel.top).toBe(geometry.totalLabel.top);
    }
  } finally {
    await closeContext(page.context());
  }
});

test('the progress form stays closed after hydration when viewer exposure omits its group', async () => {
  layoutSeed();
  const readsBefore = viewerExposureReads;
  viewerExposureGroups = ['unrelated'];
  const { page } = await open(`/en/library/progress?subjectId=${subjectId}`);
  try {
    expect(viewerExposureReads).toBeGreaterThan(readsBefore);
    await main(page).locator('[data-progress-start]').waitFor({ state: 'hidden' });
    expect(await main(page).getByRole('button', { name: 'Start', exact: true }).count()).toBe(0);
  } finally {
    viewerExposureGroups = ['reading_progress'];
    await closeContext(page.context());
  }
});

test(
  'session history separates locator and position, and the credited log opens once with an expandable note',
  async () => {
    layoutSeed();
    const { page } = await open(`/en/library/progress/${id(20)}`);
    try {
      const header = main(page).locator('article > header');
      expect(await header.locator('[data-slot="cover"] img').getAttribute('src')).toContain(cover.media);
      expect(await header.getByText('Active', { exact: true }).count()).toBe(1);
      expect(await header.getByText('Part 2, chapter 14', { exact: true }).count()).toBe(1);
      expect(await header.getByRole('progressbar').count()).toBe(0);
      for (const name of ['Session actions', 'Change history', 'Completed units', 'Published logs']) {
        expect(await main(page).getByRole('heading', { level: 2, name, exact: true }).count()).toBe(1);
      }
      expect(await main(page).locator('summary #publish-log-heading').textContent()).toBe('Publish a reading log');
      expect(await main(page).getByRole('button', { name: 'Update progress', exact: true }).count()).toBe(1);
      const changes = main(page).getByRole('region', { name: 'Change history', exact: true });
      const timestamp = changes.locator('time');
      expect(await timestamp.getAttribute('datetime')).toBe(stamp);
      expect(await timestamp.getAttribute('title')).toBeTruthy();
      expect(await timestamp.innerText()).toBeTruthy();
      expect(await timestamp.innerText()).not.toBe(await timestamp.getAttribute('title'));
      expect(await changes.locator('dt').allTextContents()).toEqual(['Locator', 'Position']);
      expect(await changes.locator('dd').allTextContents()).toEqual(['Part 2, chapter 14', '42']);
      expect(await main(page).getByRole('textbox', { name: 'Locator', exact: true }).count()).toBe(0);
      const empty = main(page).getByRole('region', { name: 'Completed units', exact: true });
      expect(await empty.innerText()).toContain('No units have been completed yet.');
      expect(await empty.innerText()).not.toContain('No progress sessions');
      const gap = await empty.evaluate(
        (el) => el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom,
      );
      expect(gap).toBeGreaterThanOrEqual(16);
      expect(await main(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const published = main(page).getByRole('region', { name: 'Published logs', exact: true });
      const log = published.getByRole('listitem');
      const author = 'Mira Okabe @mira';
      const title = log.getByRole('heading', { name: author, exact: true });
      const titleBox = await title.boundingBox();
      expect(titleBox!.height).toBeGreaterThan(1);
      expect(await log.locator('time').getAttribute('datetime')).toBe(stamp);
      expect(await log.locator('[data-slot="cover"]').count()).toBe(0);
      expect(await log.getByText('Night watch', { exact: true }).count()).toBe(0);
      const link = log.getByRole('link');
      expect(await link.getAttribute('href')).toBe('/en/logs/' + id(700));
      const note = log.getByText('A quiet chapter.');
      expect(await note.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      await log.getByRole('button', { name: 'Read full note' }).click();
      expect(await note.innerText()).toBe(logNote);
      expect(await note.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(
        true,
      );
      await main(page).getByRole('button', { name: 'Update progress', exact: true }).click();
      expect(await page.getByRole('heading', { name: 'Update progress', exact: true }).count()).toBe(1);
      expect(await page.getByRole('textbox', { name: 'Locator', exact: true }).inputValue()).toBe('Part 2, chapter 14');
      const position = page.getByRole('textbox', { name: 'Position', exact: true });
      expect(await position.inputValue()).toBe('42');
      expect(await position.evaluate((input: HTMLInputElement) => [input.min, input.max, input.step])).toEqual([
        '0',
        '999',
        'any',
      ]);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'both pages render without JavaScript, preserve bounded progress reads across the existing row fixtures, and keep suggestion reads bounded per settled keystroke',
  async () => {
    const publicReadsBefore = publicExposureReads;
    const startedAt = Date.now();
    for (const size of [10, 1_000, 10_000]) {
      layoutSeed(size);
      // Fresh sign-in isolates the SSR/hydration read caches at every size.
      person = undefined;
      const { page } = await open(`/en/library/progress?subjectId=${subjectId}`);
      try {
        expect(calls.filter((call) => call.method === 'GET').map((call) => call.path)).toEqual([
          '/v1/progressSessions',
        ]);
        await main(page).locator('[data-progress-start] > summary').press('Enter');
        const picker = main(page).getByRole('combobox', { name: 'Subject', exact: true });
        await picker.fill('Night');
        await page.getByRole('option', { name: /Night watch/ }).waitFor();
        expect(extraReads).toEqual(['/v1/subjects:suggest']);
        calls.length = 0;
        extraReads.length = 0;
        await page.goto(`${await site()}/en/library/progress/${id(20)}`, { waitUntil: 'networkidle' });
        await hydrated(page);
        expect(
          calls
            .filter((call) => call.method === 'GET')
            .map((call) => call.path)
            .sort(),
        ).toEqual(
          [
            `/v1/progressSessions/${id(20)}`,
            `/v1/progressSessions/${id(20)}/changes`,
            `/v1/progressSessions/${id(20)}/completedUnits`,
            `/v1/progressSessions/${id(20)}/journal`,
          ].sort(),
        );
        expect(extraReads).toEqual(['/v1/publishedLogs']);
      } finally {
        await closeContext(page.context());
      }
      for (const path of [`/en/library/progress?subjectId=${subjectId}`, `/en/library/progress/${id(20)}`]) {
        person = undefined;
        const { page: plain } = await open(path, false);
        try {
          expect(await main(plain).getByRole('heading', { level: 1 }).count()).toBe(1);
          expect(await main(plain).innerText()).toContain('Night watch');
          if (path.includes('?')) {
            await main(plain).locator('[data-progress-start] > summary').press('Enter');
            expect(await main(plain).getByRole('combobox', { name: 'Subject', exact: true }).count()).toBe(1);
            const unit = main(plain).getByRole('combobox', { name: 'Unit', exact: true });
            expect(await unit.innerText()).toContain('Page');
          } else
            expect(
              await main(plain).getByRole('region', { name: 'Change history', exact: true }).locator('time').count(),
            ).toBe(1);
        } finally {
          await closeContext(plain.context());
        }
      }
    }
    const scaleDuration = Date.now() - startedAt;
    expect(publicExposureReads - publicReadsBefore).toBeLessThanOrEqual(Math.floor(scaleDuration / 60_000) + 1);
    for (let index = 1; index < publicExposureReadTimes.length; index += 1)
      expect(publicExposureReadTimes[index]! - publicExposureReadTimes[index - 1]!).toBeGreaterThanOrEqual(60_000);
  },
  timeout,
);
