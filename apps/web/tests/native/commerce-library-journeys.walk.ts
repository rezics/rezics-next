#!/usr/bin/env bun
/**
 * Seeded first-public Commerce and Library walk. Run under `dev-stack.ts walk`.
 * Evidence records native commands and served pages for each journey.
 * Evidence stays under `.temp/commerce-walk/`.
 *
 * Kernel /v1/definitions/active must return a digest, identity-epoch topology
 * remaining must be zero, then an importer fence and a subject write must
 * succeed, before seed. Leftover seed journals are retired first. A 404 or
 * sign-in mismatch is a page failure except anonymous private pages, which
 * must leave the member shell.
 */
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
  type WalkAccount,
  type WalkIdentities,
} from '../../../../services/kernel/test/commerce/support/goal-journey-walk.ts';

const root = resolve(import.meta.dir, '../../../..');
const evidenceDir = join(root, '.temp/commerce-walk');
const COMMERCE_JOURNEYS = new Set([
  'offer-management',
  'purchase',
  'owned-use',
  'payment-repair',
  'creator-money',
  'financial-lifecycle',
]);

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

function expandPath(path: string, identities: WalkIdentities): string | undefined {
  if (path.includes(':id')) {
    const id = path.startsWith('/offers/')
      ? identities.offerId
      : path.startsWith('/orders/')
        ? identities.orderId
        : path.startsWith('/collections/')
          ? (identities.ownedCollectionId ?? identities.collectionId)
          : path.startsWith('/library/progress/')
            ? identities.sessionId
            : path.startsWith('/logs/')
              ? identities.publishedLogId
              : path.startsWith('/creator/statements/')
                ? undefined
                : identities.workId;
    if (!id) return undefined;
    return path.replace(':id', id);
  }
  return path;
}

async function openPage(
  page: Page,
  stack: Stack,
  path: string,
): Promise<{ url: string; status: number | null; main: boolean; title: string; heading: string }> {
  const href = `${stack.web}${localize(path)}`;
  const response = await page.goto(href, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page
    .locator('main')
    .waitFor({ state: 'visible', timeout: 120_000 })
    .catch(() => undefined);
  const heading = (
    (await page
      .locator('main h1, main h2')
      .first()
      .textContent()
      .catch(() => '')) ?? ''
  ).trim();
  return {
    url: page.url(),
    status: response?.status() ?? null,
    main: (await page.locator('main').count()) > 0,
    title: await page.title(),
    heading,
  };
}

function pageMismatch(
  opened: { url: string; status: number | null; main: boolean; title: string; heading: string },
  path: string,
  viewer: Viewer,
  stack: Stack,
): string | undefined {
  const url = new URL(opened.url);
  const expected = localize(path).split('?')[0]!;
  const missing = /not found|404/i.test(`${opened.title} ${opened.heading}`);
  if (viewer === 'anonymous' && privatePath(path)) {
    const signedOut =
      url.origin === stack.issuer ||
      url.pathname.includes('/auth/sign-in') ||
      opened.status === 401 ||
      opened.status === 403;
    if (signedOut) return undefined;
    return `anonymous reached ${opened.status} ${opened.url}`;
  }
  if (opened.status === 404 || (opened.status !== null && opened.status >= 400))
    return `HTTP ${opened.status} ${opened.url}`;
  if (url.origin !== stack.web) return `left web origin: ${opened.url}`;
  if (url.origin === stack.issuer || url.pathname.includes('/auth/sign-in')) return `sign-in redirect ${opened.url}`;
  if (!url.pathname.startsWith(expected)) return `path ${url.pathname} not ${expected}`;
  if (!opened.main) return 'main landmark missing';
  if (missing) return `missing page ${opened.title || opened.heading}`;
  return undefined;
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
  native: Pick<JourneyWalkRow, 'pages'>,
  identities: WalkIdentities,
  stack: Stack,
  viewers: Record<Viewer, BrowserContext>,
  phone: BrowserContext,
): Promise<{
  pages: { path: string; viewer: Viewer; observed: unknown }[];
  failure?: JourneyWalkRow['firstDiffering'];
}> {
  const pages: { path: string; viewer: Viewer; observed: unknown }[] = [];
  const templates = native.pages.length ? native.pages : spec.pages;
  const roles: Viewer[] = spec.personas.includes('anonymous')
    ? ['owner', 'anonymous']
    : spec.personas.includes('other')
      ? ['owner', 'other']
      : ['owner'];
  for (const viewer of roles) {
    const page = await viewers[viewer].newPage();
    try {
      for (const template of templates) {
        const path = expandPath(template, identities);
        if (!path) continue;
        const opened = await openPage(page, stack, path);
        pages.push({ path, viewer, observed: opened });
        const mismatch = pageMismatch(opened, path, viewer, stack);
        if (mismatch) {
          return {
            pages,
            failure: {
              command: `GET ${localize(path)} as ${viewer}`,
              expected: 'intended served page',
              observed: mismatch,
            },
          };
        }
      }
    } catch (error) {
      return {
        pages,
        failure: {
          command: `served page as ${viewer}`,
          expected: 'page opens',
          observed: error instanceof Error ? error.message : String(error),
        },
      };
    } finally {
      await page.close();
    }
  }
  if (spec.id === 'everything-and-filters' || spec.id === 'offer-management') {
    const phonePage = await phone.newPage();
    try {
      const path = expandPath(templates[0] ?? spec.pages[0]!, identities);
      if (path) {
        const opened = await openPage(phonePage, stack, path);
        pages.push({ path: `${path}#phone-390`, viewer: 'owner', observed: opened });
        const mismatch = pageMismatch(opened, path, 'owner', stack);
        if (mismatch) {
          return {
            pages,
            failure: {
              command: `GET ${localize(path)} phone-390`,
              expected: 'intended served page',
              observed: mismatch,
            },
          };
        }
      }
    } finally {
      await phonePage.close();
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

  let rows: JourneyWalkRow[] = [];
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
    const keys = JSON.parse(await readFile(join(root, '.temp/local-stack/keys.json'), 'utf8')) as { password: string };
    browser = await chromium.launch({ headless: true, env: { ...process.env, TMPDIR: '/tmp/rw' } });
    const anonymousContext = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
    const identities: WalkIdentities = {
      workId: showcase.workId,
      ...(showcase.collections[0] ? { collectionId: showcase.collections[0].id } : {}),
      ...(showcase.offerId ? { offerId: showcase.offerId } : {}),
    };

    // Public/anonymous pages run before any website sign-in.
    const anonymousPage = await anonymousContext.newPage();
    try {
      const publicPaths = [
        `/subjects/${showcase.workId}`,
        ...(showcase.collectionId ? [`/collections/${showcase.collectionId}`] : []),
        ...(showcase.offerId ? [`/offers/${showcase.offerId}`] : []),
      ];
      for (const path of publicPaths) {
        const opened = await openPage(anonymousPage, stack, path);
        const mismatch = pageMismatch(opened, path, 'anonymous', stack);
        if (mismatch) throw new Error(`anonymous ${path}: ${mismatch}`);
      }
    } finally {
      await anonymousPage.close();
    }

    const developer = await walkWebsiteIdentity(stack, { email: 'developer@rezics.test', password: keys.password });
    const kernel = createWalkKernel(stack.kernel);
    const owner: WalkAccount = {
      ...developer,
      handle: 'developer',
    };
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
    const phoneContext = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 } });
    const developerPage = await developerContext.newPage();
    const memberPage = await memberContext.newPage();
    const otherPage = await otherContext.newPage();
    await signInWalkReader(developerPage, stack, { email: 'developer@rezics.test', password: keys.password });
    const memberId = await registerWalkReader(memberPage, stack, member);
    const otherId = await registerWalkReader(otherPage, stack, otherAccount);
    await signInWalkReader(memberPage, stack, member);
    await signInWalkReader(otherPage, stack, otherAccount);
    await developerPage.close();
    const memberIdentity = await walkWebsiteIdentity(stack, member);
    const otherIdentity = await walkWebsiteIdentity(stack, otherAccount);
    if (
      memberId !== memberIdentity.accountId ||
      otherId !== otherIdentity.accountId ||
      new Set([developer.accountId, memberId, otherId]).size !== 3
    )
      throw new Error('Commerce requires three separate accounts');
    const ctx = {
      kernel,
      revision,
      owner,
      other: { ...otherIdentity, handle: otherAccount.handle },
      identities,
    };
    const memberCtx = {
      ...ctx,
      owner: { ...memberIdentity, handle: member.handle },
    };
    const viewers: Record<Viewer, BrowserContext> = {
      owner: memberContext,
      other: otherContext,
      anonymous: anonymousContext,
    };

    for (const spec of FIRST_PUBLIC_JOURNEYS) {
      const native = await runJourney(COMMERCE_JOURNEYS.has(spec.id) ? ctx : memberCtx, spec.id);
      const pageViewers: Record<Viewer, BrowserContext> = {
        ...viewers,
        owner: COMMERCE_JOURNEYS.has(spec.id) ? developerContext : memberContext,
      };
      const reviewed = await reviewJourneyPages(spec, native, identities, stack, pageViewers, phoneContext);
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
    if (rows.length === 0)
      rows = failSetup(revision, utc, Math.round((Date.now() - started) / 1000), 'seeded walk setup', error);
  } finally {
    await browser?.close();
    await frontends?.stop();
  }

  const report = summarizeWalk(revision, rows);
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
