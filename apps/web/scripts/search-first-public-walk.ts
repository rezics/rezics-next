/**
 * Search first-public journey walk. Runs inside `dev-stack.ts walk`.
 * Records secret-free native and page observations for the six inventory rows.
 * Authenticated Search/publication is attempted only when a real bearer is issued.
 */
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { chromium, type Browser, type Page } from 'playwright';
import en from '../messages/en.json';
import { filterApplicationCopy } from '../src/search/filter-application-copy.ts';
import { startSeededFrontends } from '../../../services/auth/scripts/dev-stack.ts';
import { currentCollections, readWalkSeed } from './walk-showcase.ts';
import { walkWebsiteIdentity } from './walk-website.ts';
import {
  censusSummary,
  completeStep,
  finishJourney,
  redactWalkLog,
  type JourneyName,
  type JourneyProgress,
} from './search-first-public-walk-report';

const root = resolve(import.meta.dir, '../../..');
const round = new Date().toISOString().replace(/[:.]/g, '-');
const evidenceDir = join(root, '.temp/search-walk', round);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const mixedQuery = 'Steins;Gate';
// Bangumi 26 belongs to the Book Girl family pinned in the development showcase.
const bookQuery = '文学少女';
const originalName = 'シュタインズ・ゲート';
const aliasName = 'CLANNAD';
const invalidQuery = '"unclosed';
const visualNovelType = 'wd:Q689445';
const bookType = 'schema:Book';

type Json = Record<string, unknown>;
type Stack = { web: string; issuer: string; native: string; kernel: string };
type NativeCall = {
  method: string;
  path: string;
  correlation?: string | null;
  status?: number;
  code?: string;
  retryAfter?: string | null;
  keys?: string[];
  hitCount?: number;
  next?: boolean;
  subjectId?: string;
  digest?: string;
  reader: 'anonymous' | 'developer';
  cursor?: boolean;
  representation?: string;
};
type PageCall = {
  url: string;
  viewport: { width: number; height: number };
  locale: string;
  status?: number;
  redirect?: number;
  title?: string;
  hydrated?: boolean;
  resultLinks?: number;
  visible?: string;
};
type JourneyRecord = JourneyProgress & {
  persona: string;
  operands: Json;
  native: NativeCall[];
  pages: PageCall[];
};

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
    native: loopback('REZICS_LOCAL_STACK_NATIVE_ORIGIN'),
    kernel: loopback('REZICS_LOCAL_STACK_KERNEL_ORIGIN'),
  };
}

// Compare opaque addresses in the browser, but keep their continuation tokens out of evidence.
function evidenceText(text: string): string {
  return text.replace(/([?&]cursor=)[^&\s"'#]+/gu, '$1[redacted]');
}

function failureText(error: unknown) {
  return evidenceText(error instanceof Error ? error.message : String(error)).slice(0, 500);
}

function problemCode(value: Json | undefined): string | undefined {
  return typeof value?.code === 'string' ? value.code : undefined;
}

async function seedWalk(): Promise<void> {
  const env = { ...process.env, ...parseEnv(await readFile(join(root, '.temp/local-stack/seed.env'), 'utf8')) };
  const handle = Bun.file(join(evidenceDir, 'seed.log')).writer();
  const proc = spawn('bun', ['scripts/datasets/cross-media-seed.ts', '--dev'], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // Lines can span child output chunks. Redact only after a whole line is available.
  const retain = (stream: NodeJS.ReadableStream) => {
    let pending = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk: string) => {
      pending += chunk;
      const end = pending.lastIndexOf('\n');
      if (end < 0) return;
      handle.write(redactWalkLog(pending.slice(0, end + 1)));
      pending = pending.slice(end + 1);
    });
    stream.on('end', () => handle.write(redactWalkLog(pending)));
  };
  retain(proc.stdout);
  retain(proc.stderr);
  const code = await new Promise<number | null>((done, reject) => {
    proc.once('error', reject);
    proc.once('close', done);
  }).finally(() => handle.end());
  if (code !== 0) throw new Error(`seed exited ${code}; see ${join(evidenceDir, 'seed.log')}`);
}

async function kernel(
  record: JourneyRecord,
  method: string,
  path: string,
  options: { bearer?: string; body?: unknown; query?: URLSearchParams } = {},
): Promise<{ status: number; headers: Headers; value: Json }> {
  const url = new URL(path, stack.kernel);
  if (options.query) url.search = options.query.toString();
  const response = await fetch(url, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(60_000),
    headers: {
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
      ...(options.bearer ? { authorization: `Bearer ${options.bearer}` } : {}),
      'accept-language': 'en',
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const value = ((await response.json().catch(() => undefined)) ?? {}) as Json;
  const subjects = path.startsWith('/v1/subjects:') ? subjectIds(value) : [];
  const body = options.body as Json | undefined;
  const code = problemCode(value);
  record.native.push({
    method,
    path: url.pathname + url.search,
    reader: options.bearer ? 'developer' : 'anonymous',
    status: response.status,
    correlation: response.headers.get('x-request-id') ?? response.headers.get('x-correlation-id'),
    ...(code === undefined ? {} : { code }),
    retryAfter: response.headers.get('retry-after'),
    keys: Object.keys(value).slice(0, 16),
    ...(Array.isArray(value.hits)
      ? { hitCount: value.hits.length }
      : Array.isArray(value.subjects)
        ? { hitCount: value.subjects.length }
        : {}),
    ...(path === '/v1/subjects:search'
      ? {
          cursor: typeof body?.cursor === 'string',
          next: typeof value.next === 'string',
          representation: body?.representation === 'discovery-v1' ? 'discovery-v1' : 'subjects',
        }
      : {}),
    ...(subjects[0] ? { subjectId: subjects[0] } : {}),
    ...(typeof value.digest === 'string' ? { digest: value.digest } : {}),
  });
  return { status: response.status, headers: response.headers, value };
}

type Hit = { key: { owner: string; kind: string; id: string }; summary: { kind: string; value: { id: string } } };

function subjectIds(value: Json, kind?: string): string[] {
  if (Array.isArray(value.hits))
    return (value.hits as Hit[]).flatMap(({ key, summary }) =>
      key.owner === 'semantic' &&
      (!kind || key.kind === kind) &&
      summary.kind === 'subject' &&
      key.id === summary.value.id &&
      uuid.test(key.id)
        ? [key.id]
        : [],
    );
  return Array.isArray(value.subjects)
    ? value.subjects.flatMap(({ id, type }) =>
        (!kind || type === kind) && typeof id === 'string' && uuid.test(id) ? [id] : [],
      )
    : [];
}

function cursorRefused(status: number, value: Json): boolean {
  return (
    status === 400 &&
    value.code === 'invalid_request' &&
    Array.isArray(value.errors) &&
    value.errors.some(({ pointer }) => pointer === '/cursor') &&
    !('subjects' in value || 'hits' in value)
  );
}

// Only an opening read can wait for the seed's index. A continuation refusal belongs to the reader.
async function search(record: JourneyRecord, body: Json, label: string, token?: string) {
  const deadline = Date.now() + 180_000;
  for (;;) {
    const { status, value, headers } = await kernel(record, 'POST', '/v1/subjects:search', {
      body,
      ...(token ? { bearer: token } : {}),
    });
    if (status === 200) {
      const rows = body.representation === 'discovery-v1' ? value.hits : value.subjects;
      if (!Array.isArray(rows) || (value.next !== null && (typeof value.next !== 'string' || !value.next)))
        fail(record, `${label} did not return a Search window`);
      return value;
    }
    if (
      body.cursor !== undefined ||
      status !== 503 ||
      !['index_not_ready', 'semantic_not_ready'].includes(problemCode(value) ?? '') ||
      Date.now() >= deadline
    )
      fail(record, `${label} HTTP ${status} ${problemCode(value) ?? ''}`);
    const delay = Number(headers.get('retry-after') ?? '2');
    if (!Number.isFinite(delay) || delay > 15) fail(record, `${label} deferred by the service`);
    await Bun.sleep(Math.max(1, delay) * 1000);
  }
}

async function writeEvidence(body: Json): Promise<void> {
  await writeFile(join(evidenceDir, 'evidence.json'), `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600 });
}

async function journey(
  name: JourneyName,
  persona: string,
  operands: Json,
  run: (record: JourneyRecord) => Promise<void>,
): Promise<JourneyRecord> {
  const started = Date.now();
  const record: JourneyRecord = {
    name,
    startedAt: new Date(started).toISOString(),
    elapsedSeconds: 0,
    persona,
    operands,
    native: [],
    pages: [],
    result: 'FAIL',
    completedSteps: [],
    unreachedSteps: [],
  };
  try {
    await run(record);
  } catch (error) {
    record.result = 'FAIL';
    record.firstFailure ??= failureText(error);
  }
  finishJourney(record);
  await writeEvidence({ ...evidenceBase(), journeys: [...journeys, record] });
  console.log(`${record.name}: ${record.result}; ${record.elapsedSeconds}s; ${record.firstFailure ?? 'complete'}`);
  return record;
}

function fail(record: JourneyRecord, step: string): never {
  record.result = 'FAIL';
  record.firstFailure ??= step;
  throw new Error(step);
}

const desktop = { width: 1280, height: 900 };
const phone = { width: 390, height: 844 };
type Viewport = typeof desktop;
const composer = '[data-header-search] [data-search-composer] input[name="q"]';
const overlay = '[data-header-search][role="dialog"] [data-search-overlay-results]';
const settled = `${overlay} [data-search-overlay-settled]`;
const results = `${settled} [data-search-results]:not([aria-busy="true"])`;
const primary = 'a[data-slot="list-row-link"][href*="/subjects/"]';

async function visit(
  record: JourneyRecord,
  locale: string,
  viewport: Viewport,
  run: (page: Page) => Promise<void>,
) {
  if (!browser) fail(record, 'browser did not start');
  const context = await browser.newContext({ locale, viewport, hasTouch: viewport === phone });
  try {
    const page = await context.newPage();
    await run(page);
  } finally {
    await context.close();
  }
}

function observe(record: JourneyRecord, page: Page, locale: string, visible: string): PageCall {
  const url = new URL(page.url());
  if (url.origin !== stack.web) fail(record, 'navigation left the Website');
  const observed = { url: evidenceText(url.href), viewport: page.viewportSize()!, locale, visible };
  record.pages.push(observed);
  return observed;
}

async function openPage(record: JourneyRecord, page: Page, locale: string, path = '') {
  const url = `${stack.web}/${locale}${path}`;
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  const call = observe(record, page, locale, 'document');
  if (!response) fail(record, 'missing Website document');
  call.status = response.status();
  if (path.startsWith('/search?')) {
    const source = await response.request().redirectedFrom()?.response();
    if (source) call.redirect = source.status();
    const expected = `${stack.web}/${locale}#search${new URL(url).search}`;
    if (call.redirect !== 307 || source?.url() !== url || page.url() !== expected)
      fail(record, 'Search did not redirect the complete localized request to the Home panel');
  }
  if (call.status !== 200) fail(record, `Website document HTTP ${call.status}`);
  await page.locator(`html[data-hydrated][lang="${locale}"]`).waitFor({ state: 'attached', timeout: 180_000 });
  call.hydrated = true;
  call.title = await page.title();
}

async function draft(record: JourneyRecord, page: Page, text: string) {
  const address = page.url();
  const field = page.locator(composer);
  await page.keyboard.press('Control+k');
  await field.and(page.locator(':focus')).waitFor();
  await field.fill(text);
  if (page.url() !== address || (await field.inputValue()) !== text)
    fail(record, 'the draft changed its host or lost the entered text');
  return field;
}

async function windowAt(
  record: JourneyRecord,
  page: Page,
  locale: string,
  query: URLSearchParams,
  label: string,
  refusal?: string,
) {
  const target = `${stack.web}/${locale}#search?${query}`;
  await page.waitForURL((url) => url.href === target);
  const call = observe(record, page, locale, label);
  const region = page.locator(results);
  const links = region.locator(primary);
  // History changes can reach the address bar while the previous window is still visible.
  if (refusal) {
    await region.locator(`[data-search-recovery="${refusal}"]`).waitFor();
    call.visible = refusal;
    if (await region.locator('a[data-slot="list-row-link"]').count())
      fail(record, `${label} disclosed results on refusal`);
  } else {
    await links.first().waitFor();
    call.resultLinks = await links.count();
  }
  if ((await page.locator(composer).inputValue()) !== query.get('q')) fail(record, `${label} lost its query`);
  return region;
}

async function openSubject(record: JourneyRecord, page: Page, locale: string, subjectId: string) {
  await page.waitForURL(
    (url) => url.origin === stack.web && url.pathname.startsWith(`/${locale}/subjects/${subjectId}/`),
  );
  await page.locator('[data-slot="subject-header"]').getByRole('heading', { level: 1 }).waitFor();
  observe(record, page, locale, 'subject');
}

async function checkVisibility(record: JourneyRecord, owner: { accountId: string; bearer: string }) {
  const id = collections[0]?.id;
  if (!id || !uuid.test(id)) fail(record, 'no current seed Collection was available for the visibility change');
  const path = `/v1/collections/${id}`;
  const { bearer } = owner;
  const before = await kernel(record, 'GET', path, { bearer });
  const current = before.value.collection as Json | undefined;
  if (
    before.status !== 200 ||
    current?.id !== id ||
    current.curatorAccountId !== owner.accountId ||
    current.visibility !== 'public' ||
    typeof current.title !== 'string' ||
    typeof current.revision !== 'number'
  )
    fail(record, 'the developer was not the confirmed owner of a public seed Collection');
  const body = { representation: 'discovery-v1', text: current.title, languages: ['en'], limit: 10 };
  const listed = (data: Json) =>
    (data.hits as Hit[]).some(({ key }) => key.owner === 'library' && key.kind === 'collection' && key.id === id);
  if (!listed(await search(record, body, 'Collection discovery before withdrawal')))
    fail(record, 'the public Collection was not present before withdrawal');
  const setVisibility = async (revision: number, visibility: 'public' | 'unlisted') => {
    const { status, value } = await kernel(record, 'PATCH', path, { bearer, body: { revision, visibility } });
    const changed = value.collection as Json | undefined;
    if (
      status !== 200 ||
      changed?.id !== id ||
      changed.visibility !== visibility ||
      typeof changed.revision !== 'number' ||
      changed.revision <= revision
    )
      fail(record, `Collection change to ${visibility} was not acknowledged, HTTP ${status}`);
    return changed.revision;
  };
  const changed = await setVisibility(current.revision, 'unlisted');
  try {
    const after = await search(record, body, 'Collection discovery after withdrawal');
    if (listed(after) || after.next !== null) fail(record, 'Search did not establish withdrawal from public discovery');
  } finally {
    await setVisibility(changed, 'public');
  }
  completeStep(record, 'current-visibility');
}

const sourceRevision = (await Bun.$`git rev-parse HEAD`.cwd(root).text()).trim();
const observedAt = new Date().toISOString();

await mkdir(evidenceDir, { recursive: true, mode: 0o700 });
const stack = stackOrigins();
const setup: Json[] = [];
const journeys: JourneyRecord[] = [];
let workId: string | undefined;
let collections: ReturnType<typeof currentCollections> = [];
let bearerIssued = false;
let developer: Awaited<ReturnType<typeof walkWebsiteIdentity>> | undefined;
let frontends: { stop(): Promise<void> } | undefined;
let browser: Browser | undefined;

const evidenceBase = () => ({
  sourceRevision,
  observedAt,
  stack,
  issuer: stack.issuer,
  jwksUrl: `${stack.issuer}/.well-known/jwks.json`,
  slot: process.env.REZICS_WALK_STACK_SLOT,
  setup,
  journeys,
  showcase: { workId, collections: collections.length },
  bearerIssued,
});

async function setupStep(step: string, run: () => Promise<Json | void>): Promise<void> {
  const started = Date.now();
  const record: Json = {
    step,
    startedAt: new Date(started).toISOString(),
    result: 'running',
  };
  setup.push(record);
  // A killed frontend cannot run finally. Keep completed setup and the active phase before starting it.
  await writeEvidence(evidenceBase());
  try {
    Object.assign(record, await run(), { result: 'complete' });
  } catch (error) {
    record.result = 'failed';
    record.error = failureText(error);
  } finally {
    record.endedAt = new Date().toISOString();
    record.elapsedSeconds = Number(((Date.now() - started) / 1000).toFixed(3));
    await writeEvidence(evidenceBase());
  }
}

try {
  // The walk host provisions this persona. Only the independent Website grant verifies it here.
  setup.push({ step: 'persona', source: 'dev-stack host' });
  await setupStep('seed', async () => {
    await seedWalk();
    const { developmentShowcase } = await readWalkSeed();
    if (developmentShowcase?.community.state === 'published') {
      const id = developmentShowcase.community.source.subjectId;
      if (uuid.test(id)) workId = id;
    }
    collections = developmentShowcase ? currentCollections(developmentShowcase) : [];
    return { workId, collections: collections.length };
  });

  await setupStep('frontends', async () => {
    frontends = await startSeededFrontends();
  });

  await setupStep('developer-bearer', async () => {
    const keysPath = join(root, '.temp/local-stack/keys.json');
    const password = await readFile(keysPath, 'utf8')
      .then((json) => (JSON.parse(json) as { password?: string }).password)
      .catch(() => undefined);
    if (!password) throw new Error('missing local developer password');
    const identity = await walkWebsiteIdentity(stack, { email: 'developer@rezics.test', password });
    if (!identity.bearer || !identity.accountId) throw new Error('missing Website grant');
    developer = identity;
    bearerIssued = true;
    return { issued: true, accountId: identity.accountId };
  });

  await setupStep('browser', async () => {
    const browserTemp = join(evidenceDir, 'browser');
    await mkdir(browserTemp, { recursive: true, mode: 0o700 });
    browser = await chromium.launch({ headless: true, env: { ...process.env, TMPDIR: browserTemp } });
  });

  journeys.push(
    await journey('Mixed Search', 'anonymous', { text: mixedQuery, viewports: [desktop, phone] }, async (record) => {
      const body = { representation: 'discovery-v1', text: mixedQuery, languages: ['en'], limit: 10 };
      const admitted = subjectIds(await search(record, body, 'mixed discovery'));
      if (!admitted.length) fail(record, 'mixed discovery returned no permitted Subject');
      await visit(record, 'en', desktop, async (page) => {
        await openPage(record, page, 'en');
        const field = await draft(record, page, mixedQuery);
        const query = new URLSearchParams({ syntax: 'advanced', q: mixedQuery });
        await field.press('Enter');
        const region = await windowAt(record, page, 'en', query, 'submitted');
        completeStep(record, 'submit');

        const links = region.locator(primary);
        const href = (await links.first().getAttribute('href'))!;
        const id = new URL(href, stack.web).pathname.split('/')[3];
        if (!id || !admitted.includes(id)) fail(record, 'result did not identify a native public Subject');
        await links.first().press('Enter');
        await openSubject(record, page, 'en', id);
        completeStep(record, 'open-result');
        await page.goBack();
        const returned = await windowAt(record, page, 'en', query, 'returned-query');
        await returned.locator(`a[href^="/en/subjects/${id}/"]:focus`).waitFor();
        completeStep(record, 'return-query');
      });
      await visit(record, 'en', phone, async (page) => {
        const query = new URLSearchParams({ q: mixedQuery });
        await openPage(record, page, 'en', `/search?${query}`);
        await windowAt(record, page, 'en', query, 'phone-results');
        completeStep(record, 'phone-results');
      });
      if (!developer) fail(record, 'developer Website grant unavailable');
      const granted = { ...body, limit: 1 };
      const first = await search(record, granted, 'developer discovery', developer.bearer);
      if (typeof first.next === 'string' && first.next) {
        const next = await search(
          record,
          { ...granted, cursor: first.next },
          'developer continuation',
          developer.bearer,
        );
        const prior = (first.hits as Hit[])[0]?.key;
        const current = (next.hits as Hit[])[0]?.key;
        if (!prior || !current || (prior.owner === current.owner && prior.id === current.id) || next.next === first.next)
          fail(record, 'mixed continuation did not advance');
        completeStep(record, 'continue');
      }
      await checkVisibility(record, developer);
    }),
  );

  journeys.push(
    await journey(
      'Refine and continue',
      'anonymous',
      { text: bookQuery, type: bookType, languages: ['en', 'ja'] },
      async (record) => {
        const selection = { text: bookQuery, filter: { type: { in: [bookType] } }, languages: ['en', 'ja'] };
        const body = { ...selection, limit: 1 };
        const first = await search(record, body, 'typed search');
        const [firstId] = subjectIds(first, bookType);
        if (!firstId) fail(record, 'typed search returned no permitted Book');
        completeStep(record, 'typed-search');
        const facets = await kernel(record, 'POST', '/v1/subjects:facets', {
          body: { ...selection, facets: [{ property: 'type', size: 8 }] },
        });
        type Facet = { property: string; values: { value: string; labels: Record<string, string> }[] };
        const choices = facets.value.facets as Facet[] | undefined;
        const book = choices
          ?.find(({ property }) => property === 'type')
          ?.values.find(({ value }) => value === bookType);
        const label = book?.labels.en;
        if (facets.status !== 200 || !label)
          fail(record, `Book facet unavailable, HTTP ${facets.status} ${problemCode(facets.value) ?? ''}`);
        completeStep(record, 'facets');
        if (typeof first.next === 'string' && first.next) {
          const continued = await search(record, { ...body, cursor: first.next }, 'typed continuation');
          const [nextId] = subjectIds(continued, bookType);
          if (!nextId || nextId === firstId || continued.next === first.next)
            fail(record, 'typed continuation did not advance');
          completeStep(record, 'continue');
          const restarted = await search(record, body, 'typed restart');
          if (subjectIds(restarted)[0] !== firstId) fail(record, 'typed restart did not return the first Book');
          completeStep(record, 'restart');
        }
        await visit(record, 'en', desktop, async (page) => {
          const queryFor = (fields: Record<string, string>) => {
            const query = new URLSearchParams(fields);
            for (const language of selection.languages) query.append('language', language);
            query.set('q', bookQuery);
            return query;
          };
          const initial = queryFor({});
          await openPage(record, page, 'en', `/search?${initial}`);
          await windowAt(record, page, 'en', initial, 'before-filter');
          const panel = page.locator('[data-header-search][role="dialog"]');
          await panel.getByRole('search').getByRole('button', { name: en.search_filters }).click();
          const filters = panel.getByRole('region', { name: en.search_filters, exact: true });
          await filters.getByRole('combobox', { name: en.search_subject_type, exact: true }).click();
          await page.getByRole('option', { name: label, exact: true }).click();
          await filters.getByRole('button', { name: filterApplicationCopy('en').apply, exact: true }).click();
          const query = queryFor({ type: bookType });
          const typed = await windowAt(record, page, 'en', query, 'typed-results');
          await typed.locator(`a[href^="/en/subjects/${firstId}/"]`).first().waitFor();
          completeStep(record, 'mounted-facets');

          // A link carries its own opaque cursor. A native token from a different reader or limit cannot replace it.
          const windows = panel.locator('[data-search-windows]:not([aria-busy="true"])');
          const next = windows.locator('[data-window-action="next"]');
          const current = new URLSearchParams(query);
          if (await next.count()) {
            const href = (await next.getAttribute('href'))!;
            const cursor = new URLSearchParams(new URL(href, stack.web).hash.slice('#search?'.length)).get('cursor');
            if (!cursor) fail(record, 'More omitted the Search cursor');
            current.set('cursor', cursor);
            if (href !== `/en#search?${current}`) fail(record, 'More changed the executed request');
            await next.press('Enter');
            await windowAt(record, page, 'en', current, 'continued');
            const reset = windows.locator('[data-window-action="first"]');
            if ((await reset.getAttribute('href')) !== `/en#search?${query}`)
              fail(record, 'First window lost the executed operands');
          }

          const retained = await page.locator(results).locator(primary).first().getAttribute('href');
          if (!retained) fail(record, 'the Book window had no destination');
          const order = panel.getByRole('combobox', { name: en.search_sort_label, exact: true });
          await order.selectOption('rating');
          if (page.url() !== `${stack.web}/en#search?${current}`) fail(record, 'sort selection committed before Apply');
          await panel.getByRole('button', { name: en.search_sort_submit_button, exact: true }).click();
          const rated = queryFor({ type: bookType, sort: 'rating' });
          await windowAt(record, page, 'en', rated, 'rating-order');
          await order.locator('option[value="rating"]:checked').waitFor({ state: 'attached' });
          await page.goBack();
          const restored = await windowAt(record, page, 'en', current, 'restored-filter-window');
          await order.locator('option[value=""]:checked').waitFor({ state: 'attached' });
          if ((await restored.locator(primary).first().getAttribute('href')) !== retained)
            fail(record, 'Back did not restore the Book window');
        });

        if (!developer) fail(record, 'developer Website grant unavailable');
        const granted = await search(record, body, 'developer typed search', developer.bearer);
        if (typeof granted.next === 'string' && granted.next) {
          const other = await kernel(record, 'POST', '/v1/subjects:search', {
            body: { ...body, cursor: granted.next },
          });
          if (!cursorRefused(other.status, other.value))
            fail(record, `developer cursor did not receive an anonymous cursor refusal, HTTP ${other.status}`);
          const restarted = await search(record, body, 'developer restart', developer.bearer);
          const [expected] = subjectIds(granted, bookType);
          if (!expected || subjectIds(restarted)[0] !== expected)
            fail(record, 'the issuing reader could not restart its Book query');
          completeStep(record, 'reader-retirement');
        }
      },
    ),
  );

  journeys.push(
    await journey(
      'Multilingual names',
      'anonymous',
      { original: originalName, alias: aliasName, type: visualNovelType, locales: ['en', 'zh-Hant', 'ja'] },
      async (record) => {
        const original = { representation: 'discovery-v1', text: originalName, languages: ['ja', 'en'], limit: 10 };
        const names = subjectIds(await search(record, original, 'original name'), visualNovelType);
        if (!names.length) fail(record, 'original name returned no permitted Subject');
        completeStep(record, 'original-name');
        const alias = await search(record, { ...original, text: aliasName, languages: ['en', 'ja'] }, 'alias');
        const [aliasId] = subjectIds(alias, visualNovelType);
        if (!aliasId) fail(record, 'alias returned no permitted visual novel');
        completeStep(record, 'alias');

        const prefix = new URLSearchParams({ q: originalName, limit: '8' });
        const query = new URLSearchParams();
        for (const language of original.languages) {
          prefix.append('languages', language);
          query.append('language', language);
        }
        query.set('q', originalName);
        const suggested = await kernel(record, 'GET', '/v1/subjects:suggest', { query: prefix });
        const id = subjectIds(suggested.value, visualNovelType).find(
          (candidate) => names.includes(candidate) && (!workId || candidate === workId),
        );
        if (suggested.status !== 200 || !id) fail(record, 'no current suggestion matched original-name discovery');

        await visit(record, 'ja', desktop, async (page) => {
          const english = new URLSearchParams([
            ['language', 'en'],
            ['language', 'ja'],
            ['q', aliasName],
          ]);
          await openPage(record, page, 'en', `/search?${english}`);
          const englishResults = await windowAt(record, page, 'en', english, 'alias');
          await englishResults.locator(`a[href^="/en/subjects/${aliasId}/"]`).first().waitFor();

          // Editing the committed query is what starts suggestions. The committed window stays in place.
          await openPage(record, page, 'ja', `/search?${query}`);
          await windowAt(record, page, 'ja', query, 'original-name');
          const field = page.locator(composer);
          await field.fill(aliasName);
          const aliasQuery = new URLSearchParams(query);
          aliasQuery.set('q', aliasName);
          await field.press('Enter');
          const aliasResults = await windowAt(record, page, 'ja', aliasQuery, 'alias');
          await aliasResults.locator(`a[href^="/ja/subjects/${aliasId}/"]`).first().waitFor();
          await field.fill(originalName);
          const suggestion = page.locator(`[data-header-search] [role="option"] a[href^="/ja/subjects/${id}/"]`);
          await suggestion.waitFor();
          if (page.url() !== `${stack.web}/ja#search?${aliasQuery}`)
            fail(record, 'a prefix replaced the committed query');
          observe(record, page, 'ja', 'suggestion');
          completeStep(record, 'suggestion');
          await suggestion.click();
          await openSubject(record, page, 'ja', id);
          completeStep(record, 'open-subject');
          const translated = new URL(page.url()).pathname.slice('/ja'.length);
          await openPage(record, page, 'zh-Hant', translated);
          await openSubject(record, page, 'zh-Hant', id);
          await openPage(record, page, 'zh-Hant', `/search?${query}`);
          const translatedResults = await windowAt(record, page, 'zh-Hant', query, 'locale-change');
          await translatedResults.locator(`a[href^="/zh-Hant/subjects/${id}/"]`).first().waitFor();
          completeStep(record, 'locale-query-language-order');
        });
      },
    ),
  );

  journeys.push(
    await journey('Search recovery', 'anonymous', { invalid: invalidQuery }, async (record) => {
      // Native strings are literal. An incomplete structured phrase and an unclosed advanced draft are separate errors.
      const body = { representation: 'discovery-v1', languages: ['en'], limit: 10 };
      const invalid = await kernel(record, 'POST', '/v1/subjects:search', {
        body: { ...body, text: { kind: 'phrase' } },
      });
      if (
        invalid.status !== 400 ||
        invalid.value.code !== 'invalid_request' ||
        !Array.isArray(invalid.value.errors) ||
        !invalid.value.errors.some(({ pointer }) => pointer === '/text')
      )
        fail(record, `invalid text was not refused, HTTP ${invalid.status}`);
      completeStep(record, 'invalid-input');
      const corrected = { ...body, text: { kind: 'term', value: mixedQuery } };
      const ready = await search(record, corrected, 'corrected search');
      const [correctedId] = subjectIds(ready);
      if (!correctedId) fail(record, 'corrected search returned no permitted Subject');
      completeStep(record, 'corrected-native');

      const stale = await kernel(record, 'POST', '/v1/subjects:search', {
        body: { ...corrected, cursor: 'not-a-cursor' },
      });
      if (!cursorRefused(stale.status, stale.value)) fail(record, 'malformed continuation was not refused');
      await visit(record, 'en', desktop, async (page) => {
        const query = new URLSearchParams({ syntax: 'advanced', q: invalidQuery });
        await openPage(record, page, 'en', `/search?${query}`);
        const issue = page.locator(`${overlay} [data-search-input-key="q"]`);
        await issue.getByRole('button', {
          name: en.search_input_editor_label.replace('{field}', en.search_input_field_query),
          exact: true,
        }).click();
        const field = page.locator(composer);
        await field.and(page.locator(':focus')).waitFor();
        if ((await field.inputValue()) !== invalidQuery) fail(record, 'correction lost the authored text');
        await field.fill(mixedQuery);
        await field.press('Enter');
        query.set('q', mixedQuery);
        await windowAt(record, page, 'en', query, 'corrected');
        completeStep(record, 'mounted-correction');

        // A malformed cursor proves refusal and deliberate restart, never a lost generation.
        const broken = new URLSearchParams(query);
        broken.set('cursor', 'not-a-cursor');
        await openPage(record, page, 'en', `/search?${broken}`);
        const refused = await windowAt(record, page, 'en', broken, 'cursor-refusal', 'invalid-cursor');
        const restart = refused.getByRole('link', { name: en.discovery_restart_action, exact: true });
        if ((await restart.getAttribute('href')) !== `/en#search?${query}`)
          fail(record, 'restart changed the executed query');
        await restart.press('Enter');
        const restarted = await windowAt(record, page, 'en', query, 'restarted');
        await restarted.locator(`a[href^="/en/subjects/${correctedId}/"]`).first().waitFor();
        completeStep(record, 'useful-restart');
      });
    }),
  );

  journeys.push(
    await journey(
      'Configured reading',
      'anonymous',
      { home: '/en', subject: workId, locales: ['en', 'zh-Hant'] },
      async (record) => {
        const active = await kernel(record, 'GET', '/v1/presentation/active');
        if (active.status !== 200 || typeof active.value.digest !== 'string')
          fail(record, `active profile HTTP ${active.status} ${problemCode(active.value) ?? ''}`);
        completeStep(record, 'selected-profile');
        const id = workId;
        if (id) {
          const pageRead = await kernel(record, 'POST', '/v1/pages:read', {
            body: { target: { subject: id }, languages: ['en'] },
          });
          if (![200, 202, 503].includes(pageRead.status))
            fail(record, `subject page read HTTP ${pageRead.status} ${problemCode(pageRead.value) ?? ''}`);
        }
        await visit(record, 'en', desktop, async (page) => {
          // A Home feed is not evidence of an authored TypeList or a static Zone.
          await openPage(record, page, 'en');
          await page.locator('[data-home-feed-mounted="true"]').waitFor();
          if (id) {
            await openPage(record, page, 'en', `/subjects/${id}/work`);
            await openSubject(record, page, 'en', id);
          }
          await openPage(record, page, 'zh-Hant');
          await page.locator('[data-home-feed-mounted="true"]').waitFor();
        });
      },
    ),
  );

  journeys.push(
    await journey(
      'Published composition',
      'anonymous',
      { selectedPublic: true, workingDraft: 'blocked' },
      async (record) => {
        const active = await kernel(record, 'GET', '/v1/presentation/active');
        const digest = active.value.digest;
        if (active.status !== 200 || typeof digest !== 'string') fail(record, 'selected public profile unavailable');
        const path = `/v1/presentation/profiles/${encodeURIComponent(digest)}`;
        const profile = await kernel(record, 'GET', path);
        if (profile.status !== 200 || profile.value.digest !== digest || !profile.value.profile)
          fail(record, `immutable public profile HTTP ${profile.status}`);
        const lost = await kernel(record, 'GET', `${path}not`);
        if (lost.status !== 404) fail(record, `unknown profile HTTP ${lost.status}`);
        const recovered = await kernel(record, 'GET', path);
        if (recovered.status !== 200 || recovered.value.digest !== digest)
          fail(record, `recovered publication HTTP ${recovered.status}`);
        const refused = await kernel(record, 'POST', '/v1/presentation/profiles', {
          body: { profile: profile.value.profile },
        });
        if (refused.status !== 401 || refused.value.code !== 'authentication_required')
          fail(record, `anonymous publication did not require sign-in, HTTP ${refused.status}`);
        await visit(record, 'en', desktop, async (page) => {
          await openPage(record, page, 'en');
        });
        if (!developer) fail(record, 'developer Website grant unavailable');
        const working = await kernel(record, 'POST', '/v1/presentation/profiles', {
          bearer: developer.bearer,
          body: { profile: profile.value.profile },
        });
        const publicAgain = await kernel(record, 'GET', path);
        if (publicAgain.status !== 200 || publicAgain.value.digest !== digest)
          fail(record, `selected public profile after publication attempt HTTP ${publicAgain.status}`);
        if (![200, 201].includes(working.status) || working.value.digest !== digest)
          fail(record, `editor publication HTTP ${working.status} ${problemCode(working.value) ?? ''}`);
        // Replaying the selected immutable profile cannot establish a new publication or a later working draft.
      },
    ),
  );
} finally {
  const stopped = await Promise.allSettled([browser?.close(), frontends?.stop()]);
  await writeEvidence({ ...evidenceBase(), endedAt: new Date().toISOString(), summary: censusSummary(journeys) });
  const failures = stopped.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (failures.length)
    throw new AggregateError(
      failures.map((result) => result.reason),
      'Search walk cleanup failed',
    );
}
const summary = censusSummary(journeys);
const passing = summary.passing;
const slowest = summary.slowestFailure;
console.log(
  `search walk complete: ${passing}/${summary.total} passing; slowest ${slowest?.name ?? 'none'} ` +
    `${slowest?.elapsedSeconds ?? 0}s; evidence ${join(evidenceDir, 'evidence.json')}`,
);
