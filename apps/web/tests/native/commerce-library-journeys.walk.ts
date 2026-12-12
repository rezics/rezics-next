#!/usr/bin/env bun
/**
 * Seeded first-public Commerce and Library walk. Run under `dev-stack.ts walk`.
 * Evidence records native commands and served pages for each journey.
 * Evidence stays under `.temp/commerce-walk/`.
 *
 * Kernel /v1/definitions/active must return a digest, identity-epoch topology
 * remaining must be zero, then an importer fence and a subject write must
 * succeed, before seed. Leftover seed journals are retired first. Verify
 * private access after hydration, including anonymous sign-in and concealment.
 */
import en from '../../messages/en.json';
import { waitForSignedInAccountMenu } from '../support/account-menu.ts';
import { registerWalkReader, signInWalkReader } from '../../scripts/walk-website-browser.ts';
import { readWalkShowcase, walkSeedEnvironment, waitForSeedIdentity } from '../../scripts/walk-showcase.ts';
import { walkWebsiteIdentity } from '../../scripts/walk-website.ts';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { startSeededFrontends } from '../../../../services/auth/scripts/dev-stack.ts';
import {
  createAccountTokenProvider,
  CredentialServiceError,
  IMPORTER_SCOPES,
} from '../../../../services/importer/src/api/credentials.ts';
import { createImportTransport, ImportTransportError } from '../../../../services/importer/src/api/import-client.ts';
import {
  createWalkKernel,
  FIRST_PUBLIC_JOURNEYS,
  publicFields,
  runJourney,
  summarizeWalk,
  type JourneyWalkRow,
  type WalkIdentities,
} from '../../../../services/kernel/test/commerce/support/goal-journey-walk.ts';

const root = resolve(import.meta.dir, '../../../..');
const evidenceDir = join(root, '.temp/commerce-walk');
const buyerJourneys = new Set(['purchase', 'owned-use', 'payment-repair', 'financial-lifecycle']);
const sellerJourneys = new Set(['offer-management', 'creator-money']);

type Stack = { web: string; issuer: string; kernel: string };
type Json = Record<string, unknown>;
type Viewer = 'owner' | 'other' | 'anonymous';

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
  if (code !== 0) throw new Error(`${name} exited ${code}: ${await logTail(name)}`);
}

async function logTail(name: string): Promise<string> {
  try {
    const lines = (await readFile(join(evidenceDir, `${name}.log`), 'utf8')).trim().split('\n').filter(Boolean);
    return lines.slice(-16).join(' | ').slice(0, 800) || '(empty log)';
  } catch {
    return '(missing log)';
  }
}

async function waitUntilActiveRelease(origin: string, ms = 1_200_000): Promise<void> {
  const url = `${origin}/v1/definitions/active`;
  const deadline = Date.now() + ms;
  let last = 'no response';
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
      if (response.ok) {
        const body = (await response.json()) as { digest?: unknown };
        if (typeof body.digest === 'string' && body.digest.length > 0) return;
        last = `HTTP ${response.status} without digest`;
      } else {
        last = `HTTP ${response.status}`;
      }
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    await Bun.sleep(1_000);
  }
  throw new Error(`Kernel /v1/definitions/active not ready: ${last}`);
}

async function waitUntilImportReady(kernel: string, env: Record<string, string>, ms = 1_200_000): Promise<void> {
  for (const name of [
    'REZICS_DEV_PERSONA_ACCOUNT_KEY',
    'REZICS_DEV_PERSONA_ACCOUNT',
    'REZICS_DEV_PERSONA_CLIENT',
    'AUTH_ORIGIN',
  ] as const) {
    if (!env[name]) throw new Error(`seed.env missing ${name}`);
  }
  const tokenProvider = await createAccountTokenProvider({
    accountKeyPath: env.REZICS_DEV_PERSONA_ACCOUNT_KEY,
    account: env.REZICS_DEV_PERSONA_ACCOUNT,
    client: env.REZICS_DEV_PERSONA_CLIENT,
    authOrigin: env.AUTH_ORIGIN,
    scopes: [...IMPORTER_SCOPES, 'subject:read', 'context:accept', 'context:adopt'],
  });
  const transport = createImportTransport({ origin: kernel, tokenProvider });
  const deadline = Date.now() + ms;
  let last = 'no response';
  while (Date.now() < deadline) {
    try {
      await transport.fence({
        source: 'rezics_reviewed_vocabulary',
        externalId: 'walk-import-ready',
        fieldGroup: 'facts',
      });
      const token = await tokenProvider();
      const response = await fetch(`${kernel}/v1/subjects`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json',
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(`walk-ready-${crypto.randomUUID()}`),
        },
        body: JSON.stringify({ type: 'skos:ConceptScheme', labels: { en: 'Walk import ready' } }),
        signal: AbortSignal.timeout(10_000),
        cache: 'no-store',
      });
      if (response.status === 201) return;
      last = `HTTP ${response.status}`;
    } catch (error) {
      if (error instanceof ImportTransportError) last = transportDetail(error);
      else if (error instanceof CredentialServiceError) last = error.message;
      else last = error instanceof Error ? error.message : String(error);
    }
    await Bun.sleep(1_000);
  }
  throw new Error(`import writes not ready: ${last}`);
}

function transportDetail(error: ImportTransportError): string {
  return [
    error.message,
    error.status !== undefined ? `HTTP ${error.status}` : undefined,
    error.code,
    error.phase,
    error.cause instanceof Error
      ? `${error.cause.name}: ${error.cause.message}`
      : error.cause !== undefined
        ? String(error.cause)
        : undefined,
  ]
    .filter(Boolean)
    .join(' ');
}

function sourceRevision(): string {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
}

function localize(path: string): string {
  return path.startsWith('/en/') ? path : `/en${path.startsWith('/') ? path : `/${path}`}`;
}

function privatePath(path: string): boolean {
  return (
    path.startsWith('/library') ||
    path.startsWith('/creator') ||
    path.startsWith('/orders') ||
    path.startsWith('/entitlements') ||
    path.startsWith('/settings')
  );
}

function expandPath(path: string, identities: WalkIdentities): string {
  const ids: Record<string, string | undefined> = {
    '/offers/:id': identities.offer?.id,
    '/orders/:id': identities.orderId,
    '/collections/:id': identities.ownedCollectionId ?? identities.collectionId,
    '/library/progress/:id': identities.sessionId,
    '/logs/:id': identities.publishedLogId,
  };
  const id = ids[path];
  return id ? path.replace(':id', id) : path;
}

class VisitFailure extends Error {}

async function openPage(page: Page, stack: Stack, path: string, viewer: Viewer, identities: WalkIdentities) {
  const expected = localize(path);
  const response = await page.goto(stack.web + expected, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  const url = new URL(page.url());
  // A sign-in redirect carries authorization parameters. Never record the query or fragment.
  const status = response?.status();
  const observed = { url: url.origin + url.pathname, status };
  if (viewer === 'anonymous' && privatePath(path)) {
    if (
      (url.origin === stack.issuer && url.pathname === '/login' && status === 200) ||
      (url.origin === stack.web && (url.pathname === '/auth/sign-in' || status === 401 || status === 403))
    )
      return { ...observed, access: 'signed out' };
    throw new VisitFailure(`anonymous reached ${status} ${observed.url}`);
  }
  const samePath =
    url.pathname === expected ||
    url.pathname === expected + '/' ||
    (path.startsWith('/subjects/') && url.pathname.startsWith(expected + '/'));
  if (url.origin !== stack.web || !samePath) throw new VisitFailure(`unexpected destination ${observed.url}`);

  // The public loader conceals a private Collection even from its owner. Only a
  // fresh session read can recover it. A foreign order stays concealed throughout.
  const collection = path === `/collections/${identities.ownedCollectionId}`;
  const foreignOrder = viewer === 'other' && path === `/orders/${identities.orderId}`;
  if (status !== 200 && !(status === 404 && (collection || foreignOrder)))
    throw new VisitFailure(`HTTP ${status} ${observed.url}`);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  if (viewer !== 'anonymous') await waitForSignedInAccountMenu(page);
  const main = page.locator('main');
  await main.waitFor({ timeout: 120_000 });
  if (foreignOrder || (collection && viewer !== 'owner')) {
    await main.locator('[data-route-state="missing"]').waitFor();
    const title = identities.ownedCollectionTitle;
    if (collection && title && (await main.textContent())?.includes(title))
      throw new VisitFailure('concealed Collection title disclosed');
    if (foreignOrder && (await main.getByRole('link', { name: en.benefit_open_reader }).count()))
      throw new VisitFailure('edition reader on concealed order');
    return { ...observed, access: 'concealed' };
  }
  if (collection) {
    if (!identities.ownedCollectionTitle) throw new VisitFailure('missing Collection title');
    await main.getByRole('heading', { name: identities.ownedCollectionTitle, exact: true }).waitFor();
  }
  if (viewer === 'other' && path === `/entitlements/${identities.entitlementId}`) {
    await main.getByRole('alert').getByText(en.entitlements_denied, { exact: true }).waitFor();
    if (await main.getByRole('link', { name: en.benefit_open_reader }).count())
      throw new VisitFailure('edition reader on denied entitlement');
    return { ...observed, access: 'denied' };
  }
  if (path === '/orders' || path === '/entitlements') {
    const id = path === '/orders' ? identities.orderId : identities.entitlementId;
    const detail = main.locator(`a[href="${expected}/${id}"]`);
    if (viewer === 'owner') await detail.first().waitFor();
    else {
      await main.getByText(path === '/orders' ? en.orders_empty : en.entitlements_empty, { exact: true }).waitFor();
      if (await detail.count()) throw new VisitFailure('foreign buyer record disclosed');
    }
  }
  const offer = identities.offer;
  if (offer && (path === '/creator/offers' || path === '/creator/sales')) {
    const offers = path === '/creator/offers';
    const row = offers
      ? main.locator(`a[href="/en/offers/${offer.id}"]`).first()
      : main.getByRole('heading', { name: offer.body.title, exact: true });
    if (viewer === 'owner') await row.waitFor();
    else {
      // Sales report partial projection coverage even when no rows are visible.
      const notice = offers ? en.creator_offers_empty : en.creator_sales_preparing;
      const denied = offers ? en.creator_offers_denied : en.creator_sales_denied;
      await main.getByText(notice, { exact: true }).or(main.getByText(denied, { exact: true })).waitFor();
      if (await row.count()) throw new VisitFailure('foreign seller record disclosed');
    }
  }
  if (offer && path === `/offers/${offer.id}`) {
    await main.getByRole('heading', { name: offer.body.title, exact: true }).waitFor();
    if ((await main.textContent())?.includes(offer.text)) throw new VisitFailure('protected body on public offer');
  }
  const heading = await main.locator('h1, h2').first().innerText();
  if (await main.locator('[data-route-state]').count()) throw new VisitFailure('route recovery instead of page');
  return { ...observed, heading, title: await page.title() };
}

async function visitEdition(page: Page, stack: Stack, path: string, offer: NonNullable<WalkIdentities['offer']>) {
  const readerPath = localize(`/editions/${offer.body.contentEditionId}`);
  const open = page.getByRole('link', { name: en.benefit_open_reader, exact: true });
  if ((await open.getAttribute('href')) !== readerPath) throw new VisitFailure('wrong edition reader');
  await open.click();
  await page.waitForURL(stack.web + readerPath);
  await page.locator('main').getByText(offer.text, { exact: true }).waitFor();
  const name = path.startsWith('/orders/') ? en.content_edition_return_order : en.content_edition_return_entitlement;
  const back = page.getByRole('link', { name, exact: true }).first();
  if ((await back.getAttribute('href')) !== localize(path)) throw new VisitFailure('wrong buyer return');
  await back.click();
  await page.waitForURL(stack.web + localize(path));
  await open.waitFor();
  return { readerPath, returnedTo: localize(path) };
}

function failSetup(
  revision: string,
  utc: string,
  elapsedSeconds: number,
  stage: string,
  error: unknown,
): JourneyWalkRow[] {
  const observed = error instanceof Error ? error.message : String(error);
  return FIRST_PUBLIC_JOURNEYS.map((journey) => ({
    journey: journey.id,
    title: journey.title,
    result: 'FAIL' as const,
    revision,
    utc,
    elapsedSeconds: Math.max(1, elapsedSeconds),
    persona: 'setup',
    firstDiffering: { command: stage, expected: 'admitted seeded walk setup', observed },
    evidence: `.temp/commerce-walk/results.json`,
    steps: [],
    pages: [...journey.pages],
  }));
}

function assignedEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) if (value !== undefined) values[name] = value;
  return values;
}

async function seedCatalog(stack: Stack, env: Record<string, string>): Promise<void> {
  await mkdir(evidenceDir, { recursive: true, mode: 0o700 });
  await writeFile(
    join(evidenceDir, 'seed-origins.log'),
    `KERNEL_ORIGIN=${env.KERNEL_ORIGIN}\nAUTH_ORIGIN=${env.AUTH_ORIGIN}\nKERNEL_PORT=${env.KERNEL_PORT}\n`,
    { mode: 0o600 },
  );
  const command = ['bun', '--no-env-file', 'scripts/datasets/cross-media-seed.ts', '--dev'];
  try {
    await child(command, 'seed', env);
  } catch (first) {
    const observed = first instanceof Error ? first.message : String(first);
    if (!/Import transport request failed/i.test(observed)) throw first;
    await waitForSeedIdentity();
    await waitUntilImportReady(stack.kernel, env);
    await child(command, 'seed-retry', env);
  }
}

async function reviewJourneyPages(
  spec: (typeof FIRST_PUBLIC_JOURNEYS)[number],
  templates: readonly string[],
  identities: WalkIdentities,
  stack: Stack,
  viewers: Record<Viewer, BrowserContext>,
): Promise<{
  pages: { path: string; viewer: Viewer; observed: unknown }[];
  failure?: JourneyWalkRow['firstDiffering'];
}> {
  const pages: { path: string; viewer: Viewer; observed: unknown }[] = [];
  const visits: { viewer: Viewer; phone?: boolean }[] = [];
  for (const viewer of spec.personas) {
    if (viewer === 'owner' || viewer === 'other' || viewer === 'anonymous') visits.push({ viewer });
  }
  if (spec.id === 'everything-and-filters' || spec.id === 'offer-management')
    visits.push({ viewer: 'owner', phone: true });
  for (const { viewer, phone } of visits) {
    const page = await viewers[viewer].newPage();
    let command = `served page as ${viewer}`;
    try {
      if (phone) await page.setViewportSize({ width: 390, height: 844 });
      for (const template of phone ? templates.slice(0, 1) : templates) {
        const path = expandPath(template, identities);
        const visit = { path: phone ? `${path}#phone-390` : path, viewer };
        command = `GET ${localize(visit.path)} as ${viewer}`;
        if (path.includes(':id')) throw new VisitFailure('missing native identity');
        const observed = await openPage(page, stack, path, viewer, identities);
        pages.push({ ...visit, observed });
        if (
          spec.id === 'owned-use' &&
          viewer === 'owner' &&
          (path === `/orders/${identities.orderId}` || path === `/entitlements/${identities.entitlementId}`)
        ) {
          command = `open edition and return to ${localize(path)}`;
          if (!identities.offer) throw new VisitFailure('missing purchased edition');
          const reader = await visitEdition(page, stack, path, identities.offer);
          pages.push({ path: reader.readerPath, viewer, observed: reader });
        }
      }
    } catch (error) {
      // Playwright errors can include a protected text locator or a full authorization URL.
      return {
        pages,
        failure: {
          command,
          expected: 'intended served page and viewer access',
          observed:
            error instanceof VisitFailure ? error.message : error instanceof Error ? error.name : 'visit failed',
        },
      };
    } finally {
      await page.close();
    }
  }
  return { pages };
}

async function main() {
  const stack = stackOrigins();
  const revision = sourceRevision();
  const started = Date.now();
  const utc = new Date().toISOString();
  await mkdir(evidenceDir, { recursive: true, mode: 0o700 });
  await mkdir('/tmp/rw', { recursive: true, mode: 0o700 });

  const rows: JourneyWalkRow[] = [];
  let frontends: Awaited<ReturnType<typeof startSeededFrontends>> | undefined;
  let browser: Browser | undefined;
  try {
    await waitUntilActiveRelease(stack.kernel);
    await waitForSeedIdentity();
    const env = assignedEnv({ ...(await walkSeedEnvironment()), KERNEL_PORT: new URL(stack.kernel).port });
    await waitUntilImportReady(stack.kernel, env);
    await seedCatalog(stack, env);
    frontends = await startSeededFrontends();
    const showcase = await readWalkShowcase();
    let password: string;
    try {
      password = JSON.parse(await readFile(join(root, '.temp/local-stack/keys.json'), 'utf8')).password;
      if (typeof password !== 'string' || !password) throw new Error();
    } catch {
      throw new Error('Missing or invalid walk developer credentials');
    }
    browser = await chromium.launch({ headless: true, env: { ...process.env, TMPDIR: '/tmp/rw' } });
    const anonymousContext = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
    const identities: WalkIdentities = {
      workId: showcase.workId,
      ...(showcase.collections[0] ? { collectionId: showcase.collections[0].id } : {}),
    };

    // Public/anonymous pages run before any website sign-in.
    const anonymousPage = await anonymousContext.newPage();
    try {
      const publicPaths = [
        `/subjects/${showcase.workId}`,
        ...(identities.collectionId ? [`/collections/${identities.collectionId}`] : []),
        ...(showcase.offerId ? [`/offers/${showcase.offerId}`] : []),
      ];
      for (const path of publicPaths) {
        try {
          await openPage(anonymousPage, stack, path, 'anonymous', identities);
        } catch (error) {
          throw new Error(`anonymous ${path}: ${error instanceof VisitFailure ? error.message : 'visit failed'}`);
        }
      }
    } finally {
      await anonymousPage.close();
    }

    const seller = { email: 'developer@rezics.test', password };
    const developer = await walkWebsiteIdentity(stack, seller);
    if (developer.accountId !== env.REZICS_DEV_PERSONA_ACCOUNT) throw new Error('Unexpected seller identity');
    const kernel = createWalkKernel(stack.kernel);
    const member = {
      handle: `walk-${randomBytes(3).toString('hex')}`,
      email: `walk.member.${randomBytes(4).toString('hex')}@rezics.test`,
      password: randomBytes(18).toString('base64url'),
    };
    const otherAccount = {
      handle: `walk-${randomBytes(3).toString('hex')}`,
      email: `walk.other.${randomBytes(4).toString('hex')}@rezics.test`,
      password: randomBytes(18).toString('base64url'),
    };
    const developerContext = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
    const memberContext = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
    const otherContext = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
    const developerPage = await developerContext.newPage();
    const memberPage = await memberContext.newPage();
    const otherPage = await otherContext.newPage();
    let memberId: string;
    let otherId: string;
    try {
      await signInWalkReader(developerPage, stack, seller);
      memberId = await registerWalkReader(memberPage, stack, member);
      otherId = await registerWalkReader(otherPage, stack, otherAccount);
      await signInWalkReader(memberPage, stack, member);
      await signInWalkReader(otherPage, stack, otherAccount);
    } catch {
      throw new Error('Could not establish the seller, Library and buyer browser sessions');
    }
    await Promise.all([developerPage.close(), memberPage.close(), otherPage.close()]);
    const memberIdentity = await walkWebsiteIdentity(stack, member);
    const otherIdentity = await walkWebsiteIdentity(stack, otherAccount);
    if (
      memberId !== memberIdentity.accountId ||
      otherId !== otherIdentity.accountId ||
      new Set([developer.accountId, memberId, otherId]).size !== 3
    )
      throw new Error('Commerce requires three separate accounts');
    const sellerVisit = { identity: developer, context: developerContext };
    const buyerVisit = { identity: otherIdentity, context: otherContext };
    const libraryVisit = { identity: memberIdentity, context: memberContext };
    // The buyer also exercises foreign Library reads. Suspend only after those visits.
    const plan = [...FIRST_PUBLIC_JOURNEYS].sort(
      (a, b) => Number(a.id === 'financial-lifecycle') - Number(b.id === 'financial-lifecycle'),
    );
    for (const spec of plan) {
      const buyer = buyerJourneys.has(spec.id);
      const owner = buyer ? buyerVisit : sellerJourneys.has(spec.id) ? sellerVisit : libraryVisit;
      const lifecycle = spec.id === 'financial-lifecycle';
      const other = lifecycle ? sellerVisit : buyer ? libraryVisit : buyerVisit;
      const review = (pages: readonly string[]) =>
        reviewJourneyPages(spec, pages, identities, stack, {
          owner: owner.context,
          other: other.context,
          anonymous: anonymousContext,
        });
      const living = lifecycle ? await review(spec.pages) : undefined;
      const native = await runJourney(
        { kernel, revision, owner: owner.identity, other: other.identity, identities },
        spec.id,
      );
      const reviewed = living ?? (await review(native.pages));
      const row: JourneyWalkRow = {
        ...native,
        evidence: `.temp/commerce-walk/${spec.id}.json`,
        firstDiffering: native.firstDiffering ?? reviewed.failure,
        result: native.result === 'PASS' && !reviewed.failure ? 'PASS' : 'FAIL',
      };
      rows.push(row);
      await writeFile(
        join(evidenceDir, `${spec.id}.json`),
        `${JSON.stringify({ row: { ...row, steps: publicFields(row.steps) }, pages: reviewed.pages }, null, 2)}\n`,
        { mode: 0o600 },
      );
    }
  } catch (error) {
    const stage = rows.length ? 'interrupted walk' : 'seeded walk setup';
    const failed = failSetup(revision, utc, Math.round((Date.now() - started) / 1000), stage, error);
    rows.push(...failed.filter((failure) => !rows.some((row) => row.journey === failure.journey)));
  } finally {
    await browser?.close();
    await frontends?.stop();
  }

  const ordered = FIRST_PUBLIC_JOURNEYS.map((spec) => rows.find((row) => row.journey === spec.id)!);
  const report = summarizeWalk(revision, ordered);
  await writeFile(
    join(evidenceDir, 'results.json'),
    `${JSON.stringify({ stack, report: publicFields(report) }, null, 2)}\n`,
    {
      mode: 0o600,
    },
  );
  const slowest = report.slowestFailing;
  console.log(
    `first-public walk ${report.passing}/${report.total}` +
      (slowest
        ? `; slowest failing ${slowest.title} ${slowest.elapsedSeconds}s ${slowest.firstDiffering?.command} → ${slowest.firstDiffering?.observed}`
        : ''),
  );
  if (report.passing !== 26) process.exitCode = 1;
}

await main();
