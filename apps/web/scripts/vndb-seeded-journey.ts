/** Actual Subject → Global discussion → thread → author contribution walk, inside dev-stack.ts walk. */
import { parseEnv } from 'node:util';
import { walkWebsiteIdentity } from './walk-website.ts';
import { walkAcceptanceId } from '../../../scripts/stack-run.ts';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Browser, Page } from 'playwright';
import type { CrossMediaSeedResult } from '../../../services/importer/src/dev-fixtures/seed/cross-media-seed.ts';
import type { DevelopmentShowcaseReport } from '../../../scripts/datasets/cross-media-seed.ts';
import {
  releaseWalkFileCache,
  walkIssuerForward,
  walkOriginListening,
  withWalkResources,
} from '../../../scripts/walk-stack.ts';
import { issuerPublicJwksUrl, startSeededFrontends } from '../../../services/auth/scripts/dev-stack.ts';

const root = resolve(import.meta.dir, '../../..');
const evidence = resolve(root, '.temp/vndb-journey');
const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'fr', 'de', 'es'] as const;
const stack = {
  web: requiredOrigin('REZICS_LOCAL_STACK_WEB_ORIGIN'),
  issuer: requiredOrigin('REZICS_LOCAL_STACK_ISSUER_ORIGIN'),
  native: requiredOrigin('REZICS_LOCAL_STACK_NATIVE_ORIGIN'),
  kernel: requiredOrigin('REZICS_LOCAL_STACK_KERNEL_ORIGIN'),
};
const bun = process.env.REZICS_WALK_SMOL === '1' ? [process.execPath, '--smol'] : ['bun'];
let chromium!: (typeof import('playwright'))['chromium'];
let expect!: (typeof import('playwright/test'))['expect'];
const report: {
  revision: string;
  browser: string;
  phases: string[];
  visits: { url: string; locale: string; width: number; theme: string }[];
  identities?: { subjectId: string; placeId: string; threadId: string; postId: string };
  profileReturn?: string;
  error?: string;
} = {
  revision: (await Bun.$`git rev-parse HEAD`.cwd(root).text()).trim(),
  browser: 'Playwright on the attempt-owned walk stack',
  phases: [],
  visits: [],
};

function requiredOrigin(name: string): string {
  const value = process.env[name];
  assert(value, `${name} must be supplied by dev-stack.ts walk`);
  const url = new URL(value);
  assert.equal(url.protocol, 'http:');
  assert.equal(url.hostname, '127.0.0.1');
  assert(url.origin === value, 'Walk origins must be bare loopback origins');
  return url.origin;
}

async function run(command: string[], env = process.env): Promise<void> {
  const child = Bun.spawn(command, { cwd: root, env, stdin: 'ignore', stdout: 'inherit', stderr: 'inherit' });
  assert.equal(await child.exited, 0, `${command.join(' ')} failed`);
}

/** Kernel fetches JWKS at the public issuer origin; native Auth already serves it. */
function issuerProxy(): ReturnType<typeof Bun.serve> {
  return Bun.serve({
    hostname: '127.0.0.1',
    port: Number(new URL(stack.issuer).port),
    fetch(request) {
      return fetch(walkIssuerForward(request, stack.native));
    },
  });
}

function data<T>(response: { data: T | null; error: unknown; status: number }, label: string): T {
  assert(!response.error && response.data !== null, `${label}: HTTP ${response.status}`);
  return response.data;
}

async function capture(page: Page, name: string): Promise<void> {
  assert((await page.title()).trim().length > 0, 'Page has no identity');
  await expect(page.locator('main')).toBeVisible();
  await expect(page.locator('vite-error-overlay')).toHaveCount(0);
  const image = resolve(evidence, `${name}.png`);
  const text = resolve(evidence, `${name}.txt`);
  await page.screenshot({ path: image, type: 'png', animations: 'disabled', scale: 'css' });
  await writeFile(text, await page.locator('main').innerText(), { mode: 0o600 });
}

const chromiumArgs = [
  '--disable-dev-shm-usage',
  '--mute-audio',
  '--no-first-run',
  '--disable-gpu',
  '--disable-software-rasterizer',
  '--renderer-process-limit=1',
  '--disable-site-isolation-trials',
  '--disable-extensions',
  '--disable-background-networking',
  '--disable-sync',
  '--disable-default-apps',
  '--disable-hang-monitor',
  '--disable-popup-blocking',
  '--disable-prompt-on-repost',
  '--metrics-recording-only',
  '--no-default-browser-check',
  '--disable-component-update',
  '--js-flags=--max-old-space-size=192',
];

async function launchBrowser(): Promise<Browser> {
  await mkdir('/tmp/rw', { recursive: true, mode: 0o700 });
  return chromium.launch({
    headless: true,
    env: { ...process.env, TMPDIR: '/tmp/rw' },
    args: chromiumArgs,
  });
}

async function withBrowser<T>(run: (browser: Browser) => Promise<T>): Promise<T> {
  const browser = await launchBrowser();
  try {
    return await run(browser);
  } finally {
    await browser.close();
  }
}

async function withPage<T>(
  browser: Browser,
  options: { width: number; theme: 'light' | 'dark' },
  run: (page: Page) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.width <= 390 ? 844 : 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    colorScheme: options.theme,
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    page.setDefaultNavigationTimeout(90_000);
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== '127.0.0.1' || ['image', 'media'].includes(route.request().resourceType()))
        return route.abort();
      return route.continue();
    });
    return await run(page);
  } finally {
    await context.close();
  }
}

async function openOverview(page: Page, locale: string, subjectId: string, route: string) {
  const response = await page.goto(`${stack.web}/${locale}${route}`, { waitUntil: 'domcontentloaded' });
  assert.equal(response?.status(), 200);
  const overview = new URL(page.url());
  assert(overview.origin === stack.web && overview.pathname.startsWith(`/${locale}/subjects/${subjectId}/`));
  const discussion = page.locator('main [data-slot="reading-community"] a[data-view="discussion"]');
  await expect(discussion).toBeVisible();
  const path = `${overview.pathname}/discussion`;
  await expect(discussion).toHaveAttribute('href', path);
  return { discussion, path };
}

assert(walkAcceptanceId(process.env), 'Run through the controller-owned dev-stack.ts walk');
await mkdir(evidence, { recursive: true });
let stage = 'seed publication';
try {
  // The walk host has already provisioned the persona and started Work before Kernel readiness.
  const jwks = await fetch(`${stack.native}/.well-known/jwks.json`, { signal: AbortSignal.timeout(5_000) });
  assert(jwks.ok, `Native Auth JWKS must answer before seed: HTTP ${jwks.status}`);
  const proxy = (await walkOriginListening(stack.issuer)) ? undefined : issuerProxy();
  try {
    const issuerJwks = await fetch(issuerPublicJwksUrl(stack.issuer), { signal: AbortSignal.timeout(5_000) });
    assert(issuerJwks.ok, `Issuer JWKS through native Auth must answer before seed: HTTP ${issuerJwks.status}`);
    await run([...bun, 'scripts/datasets/cross-media-seed.ts', '--dev'], {
      ...process.env,
      ...parseEnv(await readFile(resolve(root, '.temp/local-stack/seed.env'), 'utf8')),
      AUTH_ORIGIN: stack.native,
      REZICS_LOCAL_STACK_ISSUER_ORIGIN: stack.issuer,
      KERNEL_ORIGIN: stack.kernel,
    });
  } finally {
    await proxy?.stop(true);
  }
  const seed = JSON.parse(
    await readFile(resolve(root, '.temp/cross-media-seed/result.json'), 'utf8'),
  ) as CrossMediaSeedResult & { developmentShowcase: DevelopmentShowcaseReport };
  assert.equal(seed.developmentShowcase.state, 'complete', 'Actual seed publication must complete');
  const community = seed.developmentShowcase.community;
  assert(community.state === 'published', 'Seed community was not published');
  const { subjectId } = community.source;
  const { placeId } = community;
  const selected = seed.readings.find((row) => row.selection === 'selected' && row.subject.subject.id === subjectId);
  assert(selected, 'Publication source must be one of the actual native readings');
  stage = 'anonymous discussion entry';
  const composePath = `/en/subjects/${subjectId}/publish/${placeId}/discussion`;
  const { createKernelClient } = await import('@rezics/client');
  const client = createKernelClient(stack.kernel);
  const anonymous = data(
    await client.subjects({ id: subjectId }).community.get({
      query: { kind: 'all', limit: '20' },
    }),
    'selected Subject entry',
  );
  assert(anonymous.entry.state === 'current', 'Anonymous Subject discussion entry is unavailable');
  assert.deepEqual(anonymous.entry.request, { subjectId, placeId, kind: 'discussion' });
  assert.equal(anonymous.entry.actions.createThread, 'sign-in');
  assert(anonymous.entries.some((row) => row.kind === 'discussion' && row.thread.id === community.thread.threadId));
  report.phases.push('actual-publication-and-native-entry');
  releaseWalkFileCache();

  stage = 'frontend startup';
  await withWalkResources(async (own) => {
    const frontends = await startSeededFrontends();
    own('VNDB frontends', () => frontends.stop());
    ({ chromium } = await import('playwright'));
    expect = (await import('playwright/test')).expect.configure({ timeout: 45_000 });
    const { finishWalkSignIn } = await import('./walk-website-browser.ts');
    await withBrowser(async (browser) => {
      for (const locale of locales) {
        for (const [width, theme] of [
          [390, 'light'],
          [1440, 'dark'],
        ] as const) {
          await withPage(browser, { width, theme }, async (page) => {
            stage = `anonymous ${locale} overview at ${width}px`;
            await openOverview(page, locale, subjectId, selected.route);
            await capture(page, `anonymous-${locale}-${width}-${theme}`);
            report.visits.push({ url: page.url(), locale, width, theme });
          });
        }
      }
    });

    await withBrowser(async (browser) =>
      withPage(browser, { width: 1440, theme: 'light' }, async (page) => {
        let errors = 0;
        page.on('pageerror', () => {
          errors++;
        });
        stage = 'Subject discussion and Global composer link';
        const { discussion, path } = await openOverview(page, 'en', subjectId, selected.route);
        await discussion.click();
        await expect(page).toHaveURL(stack.web + path);
        const feed = page.locator('#subject-community-feed');
        const threadLink = (id: string) => feed.locator(`a[data-slot="list-row-link"][href^="/en/threads/${id}/"]`);
        await expect(threadLink(community.thread.threadId)).toBeVisible();
        const start = page.getByRole('link', { name: 'Start a discussion', exact: true });
        const href = await start.getAttribute('href');
        assert(href);
        const compose = new URL(href, stack.web);
        assert.equal(compose.origin, stack.web);
        assert.equal(compose.pathname, composePath);
        const regionReturn = `${path}#subject-community-feed`;
        assert.equal(compose.searchParams.get('returnTo'), regionReturn);
        const keys = JSON.parse(await readFile(resolve(root, '.temp/local-stack/keys.json'), 'utf8')) as {
          password: string;
        };
        const developer = { email: 'developer@rezics.test', password: keys.password };
        stage = 'Website sign-in and exact Subject composer return';
        await start.click();
        await finishWalkSignIn(page, stack, developer, compose.pathname + compose.search);
        await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
        stage = 'publish and read the discussion';
        const title = `A discussion from the supplied Subject ${Date.now()}`;
        const body = 'An original contribution from this exact Subject region.';
        await page.locator('#thread-title').fill(title);
        await page.getByRole('textbox', { name: 'Thread body', exact: true }).fill(body);
        await page.getByRole('button', { name: 'Send', exact: true }).click();
        const published = /^\/en\/threads\/([0-9a-f-]{36})\//u;
        await page.waitForURL((url) => url.origin === stack.web && published.test(url.pathname));
        const threadId = published.exec(new URL(page.url()).pathname)![1]!;
        const { bearer, accountId } = await walkWebsiteIdentity(stack, developer);
        const headers = { authorization: `Bearer ${bearer}` };
        const created = data(await client.threads({ id: threadId }).get({ headers }), 'independent created thread');
        assert.equal(created.thread.id, threadId);
        assert.equal(created.thread.kind, 'discussion');
        assert.equal(created.thread.visibility, 'published');
        assert.equal(created.thread.placeId, placeId);
        const { firstPost } = created.thread;
        assert(firstPost.availability === 'available', 'The newly published opening post must be readable');
        assert.equal(firstPost.authorId, accountId);
        assert(firstPost.subjectIds.includes(subjectId));
        assert(JSON.stringify(firstPost.body).includes(JSON.stringify(body)));
        assert(firstPost.licence);
        assert.equal(created.thread.title, title);
        const postId = firstPost.id;
        report.identities = { subjectId, placeId, threadId, postId };
        await expect(page.locator('[data-slot="thread-subject-return"]')).toHaveAttribute('href', regionReturn);
        await capture(page, 'acknowledged-thread');
        await page.locator('[data-slot="thread-subject-return"]').click();
        await expect(page).toHaveURL(`${stack.web}${regionReturn}`);
        const publishedLink = threadLink(threadId);
        await expect(publishedLink).toHaveAccessibleName(title);
        await expect(publishedLink).toBeVisible();
        report.phases.push('subject-sign-in-preset-acknowledgement-exact-region');

        stage = 'opening author and profile Discussion';
        await publishedLink.click();
        const authorLink = page.locator(`#post-${postId} [data-slot="post-reading-identity"] a[href="/en/@developer"]`);
        await authorLink.click();
        const discussionsLink = page.locator('[data-slot="view-tabs"] a[data-view="discussion"]');
        await expect(discussionsLink).toHaveAttribute('href', '/en/@developer/discussion');
        await discussionsLink.click();
        await expect(page).toHaveURL(`${stack.web}/en/@developer/discussion`);
        const metadata = page.locator(`[data-profile-contribution-id="${threadId}"]`);
        await expect(metadata).toBeVisible();
        const row = metadata.locator('xpath=ancestor::li[1]');
        const occurrence = await metadata.getAttribute('data-profile-contribution-occurrence');
        assert(occurrence, 'The surviving profile row must have its exact occurrence');
        const profileReturn = new URL(page.url());
        profileReturn.searchParams.set('journey', 'participation');
        profileReturn.hash = `profile-contribution-${threadId}`;
        await page.goto(profileReturn.href);
        report.profileReturn = `${profileReturn.pathname}${profileReturn.search}${profileReturn.hash}`;
        await expect(metadata).toHaveAttribute('data-profile-contribution-occurrence', occurrence);
        stage = 'profile watch';
        await row.getByRole('button', { name: 'Watch', exact: true }).click();
        await expect(row.getByRole('button', { name: 'Stop watching', exact: true })).toBeVisible();
        assert.equal(
          data(await client.threads({ id: threadId }).watch.get({ headers }), 'independent watch').watching,
          true,
        );
        stage = 'profile vote and clear';
        const upvote = row.getByRole('button', { name: /^Upvote(?: |$)/u });
        await expect(upvote).toHaveAttribute('aria-pressed', 'false');
        for (const pressed of [true, false]) {
          await upvote.click();
          await expect(upvote).toHaveAttribute('aria-pressed', String(pressed));
          await expect
            .poll(
              async () =>
                data(await client.threads({ id: threadId }).get({ headers }), 'independent vote').thread.viewerReaction,
            )
            .toBe(pressed ? 'upvote' : null);
        }
        stage = 'profile report receipt';
        await row.getByRole('button', { name: 'More actions', exact: true }).click();
        await page.getByRole('menuitem', { name: 'Report', exact: true }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('radio', { name: /^Spam/ }).click();
        await dialog.getByLabel('Additional details', { exact: true }).fill('Private participation journey report.');
        await dialog.getByRole('button', { name: 'Submit report', exact: true }).click();
        await expect(page.getByText('Thank you for your report.', { exact: true })).toBeVisible();
        await expect
          .poll(async () => {
            const history = data(await client.reports.me.get({ headers, query: {} }), 'independent reporter history');
            return (
              history.state === 'ready' &&
              history.entries.some(
                (entry) =>
                  entry.target.kind === 'thread' &&
                  entry.target.id === threadId &&
                  entry.reason === 'spam' &&
                  entry.viewer.ownsReport,
              )
            );
          })
          .toBe(true);
        await page.keyboard.press('Escape');
        stage = 'profile reply';
        const replyText = `Reply from the original profile occurrence ${Date.now()}`;
        await row.getByRole('textbox', { name: 'Reply', exact: true }).fill(replyText);
        await row.getByRole('button', { name: 'Send', exact: true }).click();
        await expect
          .poll(async () => {
            const posts = data(await client.threads({ id: threadId }).posts.get({ headers }), 'independent reply');
            return posts.posts.some(
              (post) =>
                post.availability === 'available' &&
                post.parentId === postId &&
                post.authorId === accountId &&
                JSON.stringify(post.body).includes(JSON.stringify(replyText)),
            );
          })
          .toBe(true);
        await expect(page).toHaveURL(profileReturn.href);
        await capture(page, 'profile-actions-acknowledged');
        stage = 'exact profile occurrence and focus restoration';
        const readLink = row.locator('a[data-slot="list-row-link"]');
        await readLink.click();
        await page.waitForURL((url) => url.origin === stack.web && url.pathname.startsWith(`/en/threads/${threadId}/`));
        await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
        await page.goBack();
        await expect(page).toHaveURL(profileReturn.href);
        await expect(metadata).toHaveAttribute('data-profile-contribution-occurrence', occurrence);
        await expect(readLink).toBeFocused();
        await capture(page, 'exact-profile-occurrence-return');
        assert.equal(errors, 0, 'Browser runtime errors');
        report.phases.push('profile-watch-reaction-set-clear-report-reply-durable-readbacks-and-return');
      }),
    );
  });
} catch {
  // A browser exception can include an authorization URL or a form value.
  report.error = `VNDB walk failed during ${stage}`;
  throw new Error(report.error);
} finally {
  await writeFile(resolve(evidence, 'journey.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
}
