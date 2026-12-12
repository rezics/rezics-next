/**
 * Run with REZICS_WALK_DEFER_FRONTENDS=0 for catalogue search. The owner publishes two imported works
 * and a discussion. A guest browses them, registers from the Realm and joins as an ordinary reader.
 */
import { parseEnv } from 'node:util';
import { walkWebsiteIdentity } from './walk-website.ts';
import { walkAcceptanceId } from '../../../scripts/stack-run.ts';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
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
const evidenceDir = join(root, '.temp/vn-realm-walk');
const launchLocales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'fr', 'de', 'es'] as const;
const opening = 'This original note opens public discussion in the visual-novel Realm.';
const visualNovelType = 'wd:Q689445';
const selectedVndbWorks = ['v2002', 'v4'] as const;
const globalContext = '00000000-0000-8000-8000-000000000000';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Json = Record<string, unknown>;
type Origins = { web: string; issuer: string; kernel: string; native: string };
type Work = { id: string; source: string; externalId: string };
type Identities = {
  realmId: string;
  threadId: string;
  works: Work[];
  discoveryListed: boolean;
};
type Evidence = {
  sourceRevision: string;
  stack: Origins;
  seed: { path: string; workCount: number; showcasePlaceId: string | null };
  personas: string[];
  sequence: string[];
  native: Json[];
  pages: Json[];
};

function origin(variable: string): string {
  const value = process.env[variable];
  assert(value, `${variable} must be supplied by dev-stack.ts walk`);
  const url = new URL(value);
  if (url.origin !== value || url.protocol !== 'http:' || url.hostname !== '127.0.0.1')
    throw new Error(`${variable} must be a bare loopback HTTP origin`);
  return url.origin;
}

function origins(): Origins {
  return {
    web: origin('REZICS_LOCAL_STACK_WEB_ORIGIN'),
    issuer: origin('REZICS_LOCAL_STACK_ISSUER_ORIGIN'),
    kernel: origin('REZICS_LOCAL_STACK_KERNEL_ORIGIN'),
    native: origin('REZICS_LOCAL_STACK_NATIVE_ORIGIN'),
  };
}

async function seedCatalogue(stack: Origins) {
  // The stack host owns both the developer persona and Work. Forward JWKS only while Auth pages are deferred.
  const proxy = (await walkOriginListening(stack.issuer))
    ? undefined
    : Bun.serve({
        hostname: '127.0.0.1',
        port: Number(new URL(stack.issuer).port),
        fetch: (request) => fetch(walkIssuerForward(request, stack.native)),
      });
  try {
    const jwks = await fetch(issuerPublicJwksUrl(stack.issuer), { signal: AbortSignal.timeout(5_000) });
    assert(jwks.ok, 'The issuer must serve native Auth JWKS before seed');
    const child = Bun.spawn([process.execPath, '--smol', 'scripts/datasets/cross-media-seed.ts', '--dev'], {
      cwd: root,
      stdin: 'ignore',
      stdout: 'inherit',
      stderr: 'inherit',
      env: {
        ...process.env,
        ...parseEnv(await readFile(join(root, '.temp/local-stack/seed.env'), 'utf8')),
        AUTH_ORIGIN: stack.native,
        REZICS_LOCAL_STACK_ISSUER_ORIGIN: stack.issuer,
        KERNEL_ORIGIN: stack.kernel,
      },
    });
    assert.equal(await child.exited, 0, 'Cross-media seed failed');
  } finally {
    await proxy?.stop(true);
  }
  return JSON.parse(
    await readFile(join(root, '.temp/cross-media-seed/result.json'), 'utf8'),
  ) as CrossMediaSeedResult & { developmentShowcase: DevelopmentShowcaseReport };
}

async function kernel(
  stack: Origins,
  method: 'GET' | 'POST',
  path: string,
  options: { bearer?: string; body?: unknown; query?: Record<string, string> } = {},
): Promise<{ status: number; value: Json }> {
  const url = new URL(path, stack.kernel);
  for (const [name, value] of Object.entries(options.query ?? {})) url.searchParams.set(name, value);
  const response = await fetch(url, {
    method,
    signal: AbortSignal.timeout(30_000),
    headers: {
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
      ...(options.bearer ? { authorization: `Bearer ${options.bearer}` } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  return { status: response.status, value: text ? (JSON.parse(text) as Json) : {} };
}

function requireOk(result: { status: number; value: Json }, label: string, expected = 200): Json {
  if (result.status !== expected) throw new Error(`${label} returned HTTP ${result.status}`);
  return result.value;
}

function asId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !uuid.test(value)) throw new Error(`${label} is not a native identity`);
  return value;
}

async function developerIdentity(stack: Origins) {
  const keys = JSON.parse(await readFile(join(root, '.temp/local-stack/keys.json'), 'utf8')) as { password: string };
  return walkWebsiteIdentity(stack, { email: 'developer@rezics.test', password: keys.password });
}

function selectedWorks(seed: CrossMediaSeedResult): Work[] {
  return selectedVndbWorks.map((externalId) => {
    const reading = seed.readings.find(
      (row) => row.source === 'vndb' && row.selection === 'selected' && row.externalId === externalId,
    );
    assert(
      reading && reading.subject.subject.type === visualNovelType,
      `Missing imported VNDB reading for ${externalId}`,
    );
    return { id: asId(reading.subject.subject.id, externalId), source: 'vndb', externalId };
  });
}

async function provisionRealm(
  stack: Origins,
  { bearer, accountId }: { bearer: string; accountId: string },
  works: Work[],
): Promise<Omit<Identities, 'discoveryListed'>> {
  const { fromPlainText } = await import('@rezics/document');
  const realm = requireOk(
    await kernel(stack, 'POST', '/v1/realms', {
      bearer,
      body: {
        title: 'Visual Novels',
        summary: 'Seeded visual-novel catalogue and discussion',
        visibility: 'public',
        contextId: globalContext,
      },
    }),
    'realm create',
    201,
  ).realm as Json;
  const realmId = asId(realm.realmId, 'realm');
  assert.equal(realm.contextId, globalContext);
  for (const work of works) {
    const { publication } = requireOk(
      await kernel(stack, 'POST', `/v1/realms/${realmId}/publications`, {
        bearer,
        body: { subjectId: work.id },
      }),
      `publish ${work.externalId}`,
      201,
    );
    const adopted = publication as Json;
    assert(adopted.realmId === realmId && adopted.subjectId === work.id && adopted.verdict === 'adopt');
  }
  const thread = requireOk(
    await kernel(stack, 'POST', '/v1/threads', {
      bearer,
      body: {
        placeId: realmId,
        subjectId: works[0]!.id,
        title: 'Opening the seeded visual-novel catalogue',
        body: fromPlainText(opening),
        licence: 'CC-BY-4.0',
        visibility: 'published',
      },
    }),
    'thread create',
    201,
  ).thread as Json;
  const firstPost = thread.firstPost as Json;
  assert(thread.placeId === realmId && thread.kind === 'discussion' && thread.visibility === 'published');
  assert(firstPost.authorId === accountId && firstPost.licence === 'CC-BY-4.0');
  assert(Array.isArray(firstPost.subjectIds) && firstPost.subjectIds.includes(works[0]!.id));
  return {
    realmId,
    threadId: asId(thread.id, 'thread'),
    works,
  };
}

async function directoryIncludes(stack: Origins, realmId: string) {
  // Popular and Trending rank completed UTC days, which exclude this new Realm.
  const { realms } = requireOk(
    await kernel(stack, 'GET', '/v1/realms/discovery', { query: { sort: 'all', limit: '20' } }),
    'Realm directory',
  );
  assert(Array.isArray(realms));
  return realms.some((realm) => realm.realmId === realmId);
}

async function waitForHome(stack: Origins, realmId: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  let home = await kernel(stack, 'GET', `/v1/realms/${realmId}/home`, { query: { languages: 'en' } });
  while (home.status === 503 && Date.now() < deadline) {
    await Bun.sleep(2_000);
    home = await kernel(stack, 'GET', `/v1/realms/${realmId}/home`, { query: { languages: 'en' } });
  }
  const page = requireOk(home, 'Anonymous Realm home');
  assert((page.realm as Json).realmId === realmId && (page.viewer as Json).state === 'anonymous');
  assert.equal((page.actions as Json).state, 'sign-in');
}

function loopbackOnly(route: import('playwright').Route) {
  const url = new URL(route.request().url());
  return url.hostname === '127.0.0.1' || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort();
}

async function walkPersonas(stack: Origins, identities: Identities, evidence: Evidence): Promise<string> {
  const { chromium } = await import('playwright');
  const expect = (await import('playwright/test')).expect.configure({ timeout: 45_000 });
  const { submitWalkRegistration } = await import('./walk-website-browser.ts');
  const { realmId, threadId, works } = identities;
  return withWalkResources(async (own) => {
    const browser = await chromium.launch({ headless: true });
    own('VN Realm browser', () => browser.close());
    const page = await browser.newPage({ locale: 'en-US' });
    page.setDefaultTimeout(60_000);
    await page.route('**/*', loopbackOnly);
    const realmPath = (locale: string) => `/${locale}/realms/${realmId}`;
    const home = stack.web + realmPath('en');
    const catalogue = home + '?view=catalogue';
    const membership = page.locator('[data-slot="realm-membership"]');
    const thread = page.locator(
      `[data-slot="realm-discussion-feed"] [data-thread-id="${threadId}"] a[data-content-item-link="realm-discussion-link"]`,
    );
    const capture = async (
      persona: 'anonymous' | 'realm-member',
      locale: (typeof launchLocales)[number],
      width: number,
      theme: 'light' | 'dark',
    ) => {
      await page.context().addCookies([{ name: 'rezics_theme', value: theme, url: stack.web }]);
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ colorScheme: theme });
      const path = realmPath(locale);
      const response = await page.goto(stack.web + path, { waitUntil: 'domcontentloaded' });
      if (response?.status() !== 200) throw new Error(`${persona} ${locale} Realm page HTTP ${response?.status()}`);
      await expect(page.locator('html[data-hydrated]')).toHaveAttribute('lang', locale);
      await expect(thread).toBeVisible();
      const state = persona === 'anonymous' ? 'anonymous' : 'member';
      await expect(membership).toHaveAttribute('data-member-state', state);
      await page.locator(`main a[href="${path}?view=catalogue"]`).click();
      await expect(page).toHaveURL(stack.web + path + '?view=catalogue');
      await expect(page.locator('[data-slot="realm-catalogue-navigation"]')).toBeVisible();
      const heading = page.locator('#realm-catalogue-works');
      await expect(heading).toBeVisible();
      const messages = await Bun.file(join(root, 'apps/web/messages', locale + '.json')).json();
      await expect(heading).toHaveText(messages.realm_catalogue_works_heading);
      evidence.pages.push({
        persona,
        locale,
        width,
        theme,
        path,
        membership: state,
        threadId,
        worksHeading: await heading.innerText(),
      });
    };

    for (const locale of launchLocales) if (locale !== 'en') await capture('anonymous', locale, 1440, 'light');
    for (const width of [390, 1280, 1440])
      for (const theme of ['light', 'dark'] as const) await capture('anonymous', 'en', width, theme);
    evidence.sequence.push('anonymous-open-realm');

    const workId = works[0]!.id;
    const subject = page.locator(`#search-results a[data-slot="list-row-link"][href^="/en/subjects/${workId}/"]`);
    // A fresh Realm can precede the search projection. Retry only this read.
    await expect
      .poll(
        async () => {
          await page.locator('#search-results:not([aria-busy="true"])').waitFor({ state: 'attached' });
          if (await subject.isVisible()) return true;
          await page.reload({ waitUntil: 'domcontentloaded' });
          return false;
        },
        { intervals: [2_000, 4_000, 8_000] },
      )
      .toBe(true);
    const checkScope = (params: URLSearchParams) => {
      const filter = params.get('filter');
      assert(filter);
      assert.deepEqual(JSON.parse(filter), { realm: { id: realmId } });
    };
    await subject.click();
    await page.waitForURL((url) => url.origin === stack.web && url.pathname.startsWith(`/en/subjects/${workId}/`));
    const via = new URL(page.url()).searchParams.get('via');
    assert(via);
    const returnUrl = new URL(via, stack.web);
    assert(
      returnUrl.origin === stack.web && returnUrl.pathname === realmPath('en') && returnUrl.hash === '#search-results',
    );
    checkScope(returnUrl.searchParams);
    await expect(page.locator('main [data-slot="reading-community"] a[data-view="discussion"]')).toBeVisible();
    evidence.sequence.push('anonymous-open-work');
    await page.goBack();
    await expect(page).toHaveURL(catalogue);
    await expect(subject).toBeVisible();
    evidence.sequence.push('anonymous-return');
    const more = page.locator('[data-search-windows]').getByRole('link', { name: 'More results', exact: true });
    if (await more.isVisible()) {
      await more.click();
      await page.waitForURL(
        (url) =>
          url.pathname === realmPath('en') && url.searchParams.has('searchCursor') && url.hash === '#search-results',
      );
      checkScope(new URL(page.url()).searchParams);
      await expect(page.locator('#search-results')).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(catalogue);
      evidence.sequence.push('anonymous-continue-works');
    }
    await page
      .locator('[data-slot="realm-catalogue-navigation"]')
      .getByRole('link', { name: 'Browse all works', exact: true })
      .click();
    await page.waitForURL((url) => url.href.startsWith(catalogue + '#search?'));
    checkScope(new URLSearchParams(new URL(page.url()).hash.slice('#search?'.length)));
    await expect(page.locator('[data-search-overlay-panel]')).toBeVisible();
    evidence.sequence.push('anonymous-browse-catalogue');
    await page.goBack();
    await expect(page).toHaveURL(catalogue);
    await expect(page.locator('[data-search-overlay-panel]')).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(home);
    await thread.click();
    await page.waitForURL((url) => url.origin === stack.web && url.pathname.startsWith(`/en/threads/${threadId}/`));
    await expect(page.locator('[data-slot="post-reading-frame"]')).toContainText(opening);
    evidence.sequence.push('anonymous-open-thread');
    await page.goBack();
    await expect(page).toHaveURL(home);
    await expect(thread).toBeVisible();
    await expect(membership).toHaveAttribute('data-member-state', 'anonymous');
    const join = membership.getByRole('button', { name: 'Join', exact: true });
    await join.click();
    const dialog = page.getByRole('dialog', { name: 'Join REZICS' });
    const signIn = `/auth/sign-in?return_to=${encodeURIComponent(realmPath('en'))}`;
    await expect(dialog.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute('href', signIn);
    const create = dialog.getByRole('link', { name: 'Create account', exact: true });
    await expect(create).toHaveAttribute('href', signIn + '&screen=signup');
    evidence.sequence.push('anonymous-membership-sign-in');
    const handle = `vnwalk${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`;
    const reader = { handle, email: `${handle}@example.test`, password: `Member-${crypto.randomUUID()}` };
    let accountId: string;
    try {
      await create.click();
      await page.waitForURL((url) => url.origin === stack.issuer && url.pathname === '/signup');
      accountId = await submitWalkRegistration(page, stack, reader, stack.web);
      await page.waitForURL(home);
    } catch {
      // Never include form values or authorization redirects in walk output.
      throw new Error('Realm registration did not return to the initiating page');
    }
    evidence.sequence.push('ordinary-signup-return');
    await expect(membership).toHaveAttribute('data-member-state', 'none');
    await expect(membership).toHaveAttribute('data-native-advice', 'admitted');
    evidence.pages.push({ persona: 'ordinary-member', locale: 'en', path: realmPath('en'), membership: 'none' });
    await join.click();
    await expect(membership).toHaveAttribute('data-member-state', 'member', { timeout: 60_000 });
    evidence.sequence.push('ordinary-join');
    await capture('realm-member', 'en', 1440, 'dark');
    evidence.sequence.push('realm-member-readback');
    return accountId;
  });
}

const sourceRevision = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: root }).stdout.toString().trim();
const stack = origins();
await mkdir(evidenceDir, { recursive: true });
const evidence: Evidence = {
  sourceRevision,
  stack,
  seed: { path: '.temp/cross-media-seed/result.json', workCount: 0, showcasePlaceId: null },
  personas: ['anonymous', 'ordinary-member', 'realm-member'],
  sequence: [],
  native: [],
  pages: [],
};

if (!walkAcceptanceId(process.env))
  throw new Error('This walk runs on a controller-owned walk stack with native and browser acceptance');

const passing = join(evidenceDir, 'passing.json');
await rm(passing, { force: true });
const seed = await seedCatalogue(stack);
releaseWalkFileCache();
assert.equal(seed.developmentShowcase.state, 'complete', 'Actual seed publication must complete');
const community = seed.developmentShowcase.community;
assert(community.state === 'published', 'Seeded Global discussion is missing');
evidence.sequence.push('persona', 'seed');
evidence.seed.showcasePlaceId = community.placeId;
const works = selectedWorks(seed);
evidence.seed.workCount = works.length;
evidence.native.push({
  seedExit: 0,
  showcasePlaceId: evidence.seed.showcasePlaceId,
  works: works.map((work) => ({ source: work.source, externalId: work.externalId })),
});
// Start Web after import and leave any host-owned issuer running.
const identities = await withWalkResources(async (own) => {
  const frontends = await startSeededFrontends();
  own('VN Realm frontends', () => frontends.stop());

  const owner = await developerIdentity(stack);
  const created = await provisionRealm(stack, owner, works);
  await waitForHome(stack, created.realmId);
  const discussion = await kernel(stack, 'GET', `/v1/publication-places/${created.realmId}/threads`, {
    query: { kind: 'discussion', sort: 'newest', limit: '20' },
  });
  const current = requireOk(discussion, 'Realm discussions');
  assert.equal(current.placeId, created.realmId);
  if (!Array.isArray(current.threads) || !current.threads.some((item) => item.id === created.threadId))
    throw new Error('Realm discussions omitted the exact seeded thread');
  const publications = await kernel(stack, 'GET', `/v1/realms/${created.realmId}/publicationShelf`, {
    query: { languages: 'en' },
  });
  const { items } = requireOk(publications, 'Realm publication shelf');
  assert(Array.isArray(items));
  for (const work of works)
    assert(
      items.some(
        ({ publication, summary }) =>
          publication.realmId === created.realmId &&
          publication.subjectId === work.id &&
          publication.verdict === 'adopt' &&
          summary.id === work.id,
      ),
      `Publication shelf omitted ${work.externalId}`,
    );
  evidence.native.push({
    home: { status: 200 },
    discussions: { status: discussion.status, threadId: created.threadId },
    publications: { status: publications.status, count: items.length },
  });
  const discoveryListed = await directoryIncludes(stack, created.realmId);
  const identities: Identities = { ...created, discoveryListed };
  evidence.native.push({
    identities: {
      realmId: identities.realmId,
      threadId: identities.threadId,
      discoveryListed,
    },
  });
  await writeFile(join(evidenceDir, 'identities.json'), `${JSON.stringify(identities, null, 2)}\n`);
  const accountId = await walkPersonas(stack, identities, evidence);
  assert(accountId !== owner.accountId, 'The joining reader must be independent of the Realm owner');
  const manager = await developerIdentity(stack);
  assert(manager.accountId === owner.accountId);
  const inspect = async () =>
    requireOk(
      await kernel(stack, 'GET', `/v1/realms/${identities.realmId}/members`, {
        bearer: manager.bearer,
        query: { accountId },
      }),
      'Selected Realm member',
    );
  const deadline = Date.now() + 30_000;
  let roster = await inspect();
  while (roster.state === 'preparing' && Date.now() < deadline) {
    await Bun.sleep(1_000);
    roster = await inspect();
  }
  assert(
    roster.state === 'ready' &&
      roster.realmId === identities.realmId &&
      (roster.viewer as Json)?.accountId === owner.accountId,
  );
  const selected = roster.selected as Json | null;
  assert(
    selected?.accountId === accountId && selected.membership === 'member' && selected.banState === 'clear',
    'Owner must see the exact unbanned member',
  );
  evidence.native.push({
    members: { status: 200, membership: selected.membership, selectedReaderMatched: true },
  });
  return identities;
});
await writeFile(passing, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(
  `vn-realm-walk: realm=${identities.realmId} discovery=${identities.discoveryListed} works=${works.length} sequence=${evidence.sequence.join(',')}`,
);
