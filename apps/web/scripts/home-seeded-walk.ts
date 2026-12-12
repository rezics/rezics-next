/**
 * Seeded Home walk. Runs inside `dev-stack.ts walk`: the developer persona and the supported cross-media seed supply
 * actual public Collections, works and a Global thread; an ordinary reader signs up through the served Auth page; and
 * anonymous, reader and replacement sessions are walked through Web's own pages. Every write is an ordinary native
 * command with a fresh idempotency key. Evidence contains identities, routes and visible facts, never secrets.
 */
import type { FeedPage } from '@rezics/client';
import { openAccountMenu } from '../tests/support/account-menu.ts';
import { QUESTION as standardQuestion } from '../src/ratings/question-ids.ts';
import { registerWalkReader, signInWalkReader } from './walk-website-browser.ts';
import { readWalkShowcase, walkSeedEnvironment, waitForSeedIdentity } from './walk-showcase.ts';
import { walkWebsiteIdentity } from './walk-website.ts';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { withWalkResources } from '../../../scripts/walk-stack.ts';
import { startSeededFrontends } from '../../../services/auth/scripts/dev-stack.ts';

const root = resolve(import.meta.dir, '../../..');
const evidenceDir = join(root, '.temp/home-walk');
const collectionTimeout = 480_000;

type Json = Record<string, unknown>;
type Stack = { web: string; issuer: string; kernel: string };
type Step = { name: string; url?: string; observed?: unknown; status?: number };

function loopback(variable: string): string {
  const value = process.env[variable];
  if (value === undefined) throw new Error(`${variable} is required inside dev-stack walk`);
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') throw new Error(`${variable} must be loopback HTTP`);
  return url.origin;
}

function stackOrigins(): Stack {
  return {
    web: loopback('REZICS_LOCAL_STACK_WEB_ORIGIN'),
    issuer: loopback('REZICS_LOCAL_STACK_ISSUER_ORIGIN'),
    kernel: loopback('REZICS_LOCAL_STACK_KERNEL_ORIGIN'),
  };
}

async function child(command: string[], name: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  await mkdir(evidenceDir, { recursive: true, mode: 0o700 });
  const log = Bun.file(join(evidenceDir, `${name}.log`));
  const handle = await log.writer();
  const proc = spawn(command[0]!, command.slice(1), { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout.on('data', (chunk: Buffer) => handle.write(chunk));
  proc.stderr.on('data', (chunk: Buffer) => handle.write(chunk));
  const code = await new Promise<number | null>((done) => proc.on('close', done));
  await handle.end();
  if (code !== 0) throw new Error(`${name} exited ${code}; see .temp/home-walk/${name}.log`);
}

async function kernel(
  stack: Stack,
  method: string,
  path: string,
  options: { bearer?: string; body?: unknown; query?: Record<string, string>; ifMatch?: string } = {},
): Promise<{ status: number; value: Json }> {
  const url = new URL(path, stack.kernel);
  for (const [name, value] of Object.entries(options.query ?? {})) url.searchParams.set(name, value);
  const response = await fetch(url, {
    method,
    signal: AbortSignal.timeout(60_000),
    headers: {
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
      ...(options.ifMatch ? { 'if-match': JSON.stringify(options.ifMatch) } : {}),
      ...(options.bearer ? { authorization: `Bearer ${options.bearer}` } : {}),
      'accept-language': 'en',
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  return { status: response.status, value: text ? (JSON.parse(text) as Json) : {} };
}

function requireOk(result: { status: number; value: Json }, label: string, expected = 200): Json {
  if (result.status !== expected)
    throw new Error(`${label} returned HTTP ${result.status}: ${JSON.stringify(result.value).slice(0, 600)}`);
  return result.value;
}

/** Choose an actual published occurrence from this anonymous Home window. */
async function waitForCollectionCard(
  stack: Stack,
  collections: Awaited<ReturnType<typeof readWalkShowcase>>['collections'],
) {
  const deadline = Date.now() + collectionTimeout;
  while (Date.now() < deadline) {
    const result = requireOk(
      await kernel(stack, 'GET', '/v1/feedItems', { query: { stream: 'home', limit: '20' } }),
      'public Home feed',
    );
    for (const item of result.feedItems as FeedPage['feedItems']) {
      if (item.source !== 'discovery' || item.destination.kind !== 'collection' || !('card' in item.summary)) continue;
      const collection = collections.find((entry) => entry.id === item.destination.id);
      const { curator, preview } = item.summary.card;
      if (!collection || curator.state !== 'available' || preview.state !== 'available') continue;
      const member = preview.members.find((row) => collection.memberIds.includes(row.subject.id));
      if (!member) continue;
      return { collection, item, member, label: curator.label };
    }
    await Bun.sleep(5000);
  }
  throw new Error('Home did not publish a seeded Collection and a matching member');
}

async function hydrated(page: Page): Promise<void> {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 180_000 });
}

async function main() {
  const stack = stackOrigins();
  await mkdir(evidenceDir, { recursive: true, mode: 0o700 });
  const steps: Step[] = [];

  await waitForSeedIdentity();
  const seedEnv = await walkSeedEnvironment();
  await child(['bun', 'scripts/datasets/cross-media-seed.ts', '--dev'], 'seed', seedEnv);
  // Web starts after seed publication. Release the pages owned by this visit before writing evidence.
  const observed = await withWalkResources(async (own) => {
    const frontends = await startSeededFrontends();
    own('Home frontends', () => frontends.stop());
    const showcase = await readWalkShowcase();
    steps.push({
      name: 'seed',
      observed: { workId: showcase.workId, placeId: showcase.placeId, collections: showcase.collections.length },
    });

    const keys = JSON.parse(await readFile(join(root, '.temp/local-stack/keys.json'), 'utf8')) as { password: string };
    const developer = await walkWebsiteIdentity(stack, { email: 'developer@rezics.test', password: keys.password });
    if (!showcase.collections.some((row) => row.memberIds.length))
      throw new Error('the seed published no Collection with members');
    const reader = {
      handle: `walk-${randomBytes(3).toString('hex')}`,
      email: `walk.reader.${randomBytes(4).toString('hex')}@rezics.test`,
      password: randomBytes(18).toString('base64url'),
    };

    // Chromium's Unix socket paths must fit a short root; the inherited temporary root may be too long.
    await mkdir('/tmp/rw', { recursive: true, mode: 0o700 });
    const browser: Browser = await chromium.launch({ headless: true, env: { ...process.env, TMPDIR: '/tmp/rw' } });
    own('Home browser', () => browser.close());
    const anonymous: BrowserContext = await browser.newContext({
      locale: 'en-US',
      viewport: { width: 1280, height: 900 },
    });
    const member: BrowserContext = await browser.newContext({
      locale: 'en-US',
      viewport: { width: 1280, height: 900 },
    });
    const signupPage = await member.newPage();
    const registeredId = await registerWalkReader(signupPage, stack, reader);
    steps.push({ name: 'reader signup', observed: { handle: reader.handle } });

    const { bearer: readerToken, accountId: readerId } = await walkWebsiteIdentity(stack, reader);
    if (readerId !== registeredId || readerId === developer.accountId)
      throw new Error('Home needs independent reader and replacement accounts');
    const written = await kernel(stack, 'PUT', `/v1/libraryEntries/${showcase.workId}`, {
      bearer: readerToken,
      body: { state: 'in_progress' },
    });
    if (written.status !== 200 && written.status !== 201)
      throw new Error(
        `reader library entry returned HTTP ${written.status}: ${JSON.stringify(written.value).slice(0, 600)}`,
      );
    const entry = written.value.libraryEntry as Json | undefined;
    if (entry?.subjectId !== showcase.workId || entry.state !== 'in_progress')
      throw new Error('The saved entry does not match the selected work');
    const vote = requireOk(
      await kernel(stack, 'PUT', `/v1/subjects/${showcase.workId}/ratings/${standardQuestion}/vote`, {
        bearer: readerToken,
        body: { units: 14 },
      }),
      'reader vote',
    );
    const reaction = requireOk(
      await kernel(stack, 'PUT', `/v1/threads/${showcase.threadId}/reaction`, {
        bearer: readerToken,
        body: { kind: 'upvote' },
      }),
      'reader reaction',
    );
    if (reaction.kind !== 'upvote') throw new Error('The reaction was not recorded');
    steps.push({
      name: 'reader writes',
      observed: { entry: entry.state, vote: vote.units, reaction: reaction.kind },
    });

    const {
      collection,
      item: feedItem,
      member: occurrence,
      label,
    } = await waitForCollectionCard(stack, showcase.collections);
    steps.push({ name: 'discovery card', observed: feedItem.destination });

    // Anonymous visitor: the installed Collection card, its curator and occurrence-bound preview links.
    const visitor = await anonymous.newPage();
    await visitor.goto(`${stack.web}/en/`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await hydrated(visitor);
    const row = visitor.locator(`li[data-feed-id="discovery:commerce:${collection.id}"]`);
    await row.waitFor({ state: 'visible', timeout: 180_000 });
    const memberLink = row.locator(`a[href*="/subjects/${occurrence.subject.id}"][href*="via="]`);
    if (!label || !(await row.innerText()).includes(label)) throw new Error('Collection curator missing');
    const homeUrl = visitor.url();
    await memberLink.first().click();
    await visitor.waitForURL(
      (url) =>
        url.pathname.includes('/subjects/' + occurrence.subject.id) &&
        url.searchParams.get('via')?.endsWith('#collection-member-' + occurrence.id) === true,
      { timeout: 120_000 },
    );
    steps.push({ name: 'member link', url: visitor.url() });
    await visitor.goBack({ waitUntil: 'domcontentloaded' });
    await hydrated(visitor);
    await visitor
      .locator(`li[data-feed-id="discovery:commerce:${collection.id}"]`)
      .waitFor({ state: 'visible', timeout: 120_000 });
    if (visitor.url() !== homeUrl) throw new Error('Back did not return to the original feed');
    steps.push({ name: 'anonymous return', url: visitor.url(), observed: { member: occurrence.id } });

    // Ordinary reader: personal facts for the admitted work, retained through a reload of the same page.
    await signInWalkReader(signupPage, stack, reader);
    const work = signupPage
      .locator('li[data-feed-id]')
      .filter({
        has: signupPage.locator(`a[href*="/subjects/${showcase.workId}/"][href*="slot=collections"]`),
      })
      .first();
    await work.getByRole('link', { name: 'Your Library', exact: true }).waitFor({ state: 'visible', timeout: 180_000 });
    const personalScore = work.locator('[data-slot="home-work-library-score"]');
    await personalScore.waitFor({ state: 'visible' });
    await signupPage.reload({ waitUntil: 'domcontentloaded' });
    await signupPage.locator('[data-home-feed-mounted="true"][aria-busy="false"]').waitFor({ timeout: 180_000 });
    const score = await personalScore.textContent();
    if (!score?.includes('7 / 10')) throw new Error(`reader score was ${JSON.stringify(score)}, expected 7 / 10`);
    steps.push({ name: 'reader personal facts', url: signupPage.url(), observed: { score } });

    // Session replacement: sign-out withdraws the reader's facts; the developer sees none of them.
    const menu = await openAccountMenu(signupPage);
    const signedOut = signupPage.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url() === stack.web + '/auth/sign-out',
    );
    await menu.getByRole('button', { name: 'Sign out', exact: true }).click();
    if ((await signedOut).status() !== 303) throw new Error('Home sign-out was refused');
    await signupPage.waitForURL((url) => url.origin === stack.web && url.pathname === '/en', {
      waitUntil: 'domcontentloaded',
      timeout: 180_000,
    });
    await signupPage.locator('[data-home-feed-mounted="true"][aria-busy="false"]').waitFor({ timeout: 180_000 });
    await signupPage.getByRole('banner').getByRole('button', { name: 'Account', exact: true }).click();
    await signupPage
      .getByRole('group', { name: 'Account', exact: true })
      .getByRole('link', { name: 'Sign in', exact: true })
      .waitFor();
    if ((await signupPage.locator('[data-slot="home-work-library-score"]').count()) !== 0)
      throw new Error('reader facts remained after sign-out');
    steps.push({ name: 'sign-out retirement' });
    await signInWalkReader(signupPage, stack, { email: 'developer@rezics.test', password: keys.password });
    await signupPage
      .locator('[data-home-feed-mounted="true"][aria-busy="false"][data-feed-source-state~="continue:ready"]')
      .waitFor({ timeout: 180_000 });
    if (await work.locator('[data-slot="home-work-library-score"]').filter({ hasText: '7 / 10' }).count())
      throw new Error('developer session displayed the reader score');
    steps.push({ name: 'replacement session', observed: { independent: readerId !== developer.accountId } });
    return { collection: collection.id, work: showcase.workId, thread: showcase.threadId };
  });
  await writeFile(join(evidenceDir, 'evidence.json'), JSON.stringify({ stack, steps, ...observed }, null, 2) + '\n', {
    mode: 0o600,
  });
  console.log(`home walk complete: ${steps.length} steps recorded in .temp/home-walk/evidence.json`);
}

await main();
