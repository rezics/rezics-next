import { afterAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createHash, generateKeyPairSync, verify } from 'node:crypto';
import { chromium, type Browser } from '../packages/ui/node_modules/playwright/index.js';
import {
  browserScopeAdmissionFailure,
  classifySection,
  formatLine,
  hasItems,
  nativeKind,
  memberReadScopes,
  nativeProblemEvidence,
  pageKind,
  parseArgs,
  parseChromiumProcessInfo,
  parseManifest,
  pointer,
  pageDataBrowserLaunchOptions,
  publicOrigin,
  redact,
  resolveSeedIdentity,
  runPageDataCheck,
  signInRequestBody,
  signInBrowser,
  type Manifest,
  type NativeObservation,
  type PageObservation,
  type SectionResult,
  unifiedCgroupPath,
} from './page-data-check.ts';

const native = (status: number, body: unknown, authorized = false): NativeObservation => ({
  status,
  body,
  authorized,
});
const page = (partial: Partial<PageObservation>): PageObservation => ({
  present: true,
  itemCount: 0,
  text: '',
  dataState: null,
  busy: false,
  homeMounted: null,
  homeState: null,
  homeBusy: null,
  ...partial,
});

const browserPage = (options: {
  navigate?: (url: string, navigation: { timeout?: number; waitUntil?: string }) => void | Promise<void>;
  close?: () => void;
}) => {
  let url = 'about:blank';
  const listeners = new Map<string, (value: unknown) => void>();
  const frame = { url: () => url };
  return {
    mainFrame: () => frame,
    on: (event: string, listener: (value: unknown) => void) => listeners.set(event, listener),
    off: (event: string) => listeners.delete(event),
    goto: async (nextUrl: string, navigation: { timeout?: number; waitUntil?: string }) => {
      await options.navigate?.(nextUrl, navigation);
      url = nextUrl;
      listeners.get('framenavigated')?.(frame);
      return { status: () => 200 };
    },
    waitForFunction: async () => {},
    evaluate: async (_callback: unknown, argumentsValue?: unknown) => {
      if (argumentsValue === undefined) return { url, timeOrigin: 1 };
      const current = new URL(url);
      return {
        present: true,
        itemCount: 1,
        text: 'Fixture reader',
        dataState: 'ready',
        busy: false,
        homeMounted: null,
        homeState: null,
        homeBusy: null,
        documentIdentity: { url: `${current.origin}${current.pathname}`, timeOrigin: 1 },
        documentHref: url,
      };
    },
    close: async () => options.close?.(),
  };
};

test('the page-data browser uses its owned scope and process-local portal isolation', () => {
  const options = pageDataBrowserLaunchOptions({ DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus' });
  expect(options).toMatchObject({
    headless: true,
    args: ['--disable-dev-shm-usage'],
    env: { DBUS_SESSION_BUS_ADDRESS: 'unix:path=/dev/null' },
  });
  const expected = '/user.slice/user-1000.slice/rezics-page-data-check.scope';
  expect(unifiedCgroupPath(`0::${expected}\n`)).toBe(expected);
  const processes = parseChromiumProcessInfo({
    processInfo: [
      { type: 'renderer', id: 42 },
      { type: 'browser', id: 43 },
    ],
  });
  expect(
    browserScopeAdmissionFailure(expected, processes, (pid) =>
      pid === 43 ? '/user.slice/app.slice/chromium.scope' : expected,
    ),
  ).toContain('Chromium browser PID 43');
  expect(browserScopeAdmissionFailure(expected, processes, () => expected)).toBeUndefined();
  expect(parseChromiumProcessInfo({ processInfo: [{ type: 'browser', id: '43' }] })).toBeUndefined();
});

test('a browser outside its page-data scope leaves native and SQL evidence incomplete without navigation', async () => {
  let navigations = 0;
  let pageCloses = 0;
  let contextCloses = 0;
  let browserCloses = 0;
  const output: string[] = [];
  const browser = {
    newContext: async () => ({
      newPage: async () =>
        browserPage({ navigate: () => void (navigations += 1), close: () => void (pageCloses += 1) }),
      close: async () => void (contextCloses += 1),
    }),
    close: async () => void (browserCloses += 1),
  } as unknown as Browser;
  const result = await runPageDataCheck({
    baseUrl: 'http://web.test',
    kernel: 'http://kernel.test',
    browser,
    browserScopeAdmission: async () => 'Chromium browser PID 43 cgroup=/user.slice/app.slice/chromium.scope',
    manifest: {
      version: 1,
      context: '',
      question: '',
      pages: [
        {
          id: 'scope-check',
          path: '/',
          personas: ['anonymous'],
          sections: [
            {
              id: 'reader',
              name: 'Reader',
              selector: 'main',
              native: { method: 'GET', path: '/items', items: '/items' },
              sql: { text: 'SELECT 1 AS n', params: [] },
            },
          ],
        },
      ],
    },
    fetch: (async () => Response.json({ items: ['native'] })) as typeof fetch,
    queryCount: async () => 1,
    stdout: { write: (line) => output.push(line) },
    stderr: { write() {} },
  });
  expect(result.incomplete).toBe(true);
  expect(result.results[0]?.evidence).toMatchObject({ nativeProbe: 'run', browserProbe: 'unrun', sqlProbe: 'run' });
  expect([navigations, pageCloses, contextCloses, browserCloses]).toEqual([0, 1, 1, 1]);
  expect(result.diagnostics.join('\n')).toContain('Browser scope admission failed');
  expect(output.at(-1)).toContain('"incomplete":true');
});

test('a section that hides a successful native response is WEB', () => {
  expect(
    classifySection(
      native(200, { relations: [{ id: '1' }] }),
      page({ text: 'No visible entries on this page.', dataState: 'empty' }),
      '/relations',
      null,
    ),
  ).toBe('WEB');
});

test('native request errors are API and explicit readiness is UNAVAILABLE', () => {
  expect(classifySection(native(400, { code: 'invalid_request' }), page({ text: 'Invalid' }), '/relations', null)).toBe(
    'API',
  );
  expect(classifySection(native(503, { code: 'server_error' }), page({ text: 'Unavailable' }), '/hits', null)).toBe(
    'API',
  );
  expect(classifySection(native(503, { code: 'index_not_ready' }), page({ text: 'Unavailable' }), '/hits', null)).toBe(
    'UNAVAILABLE',
  );
  expect(nativeKind(native(200, { admitted: ['collections'] }), '/admitted', 'personal_library')).toBe(
    'unavailable',
  );
  expect(nativeKind(native(200, { admitted: ['personal_library'] }), '/admitted', 'personal_library')).toBe('data');
  expect(classifySection(native(401, { code: 'expired' }, true), page({ text: 'Sign in' }), '/feedItems', null)).toBe(
    'API',
  );
});

test('Search projects results and shortcuts from one public response per browser visit', async () => {
  const manifest = parseManifest(
    JSON.parse(readFileSync(new URL('./page-data-sections.json', import.meta.url), 'utf8')),
  );
  const search = manifest.pages.find(({ id }) => id === 'search')!;
  const requests: Request[] = [];
  const run = await runPageDataCheck({
    baseUrl: 'http://web.test',
    kernel: 'http://kernel.test',
    manifest: { ...manifest, pages: [search] },
    memberToken: 'independent-token',
    memberStorageState: 'fixture-state',
    browser: {
      newContext: async () => ({ newPage: async () => browserPage({}), close: async () => {} }),
    } as unknown as Browser,
    fetch: (async (request: Request) => {
      requests.push(request);
      return Response.json({ hits: [{}, {}], kinds: { values: [{}] } });
    }) as typeof fetch,
    stdout: { write() {} },
    stderr: { write() {} },
  });
  expect(requests.map((request) => request.headers.get('authorization'))).toEqual([null, null]);
  expect(run.results.map((row) => [row.persona, row.section, row.evidence.nativeItems, row.class])).toEqual([
    ['anonymous', 'results', 2, 'DATA'],
    ['anonymous', 'kinds', 1, 'DATA'],
    ['member', 'results', 2, 'DATA'],
    ['member', 'kinds', 1, 'DATA'],
  ]);
});

test('non-success output retains only bounded problem codes and validation pointers', () => {
  const evidence = nativeProblemEvidence(503, {
    code: 'internal_error',
    detail: 'private response detail',
    request_id: 'secret-request-id',
    errors: [
      { pointer: '/filter/and/0/kind/in/0', code: 'unsupported', message: 'Bearer secret-token password=hunter2' },
    ],
  });
  expect(evidence).toEqual({ code: 'internal_error', pointer: '/filter/and/0/kind/in/0' });
  const line = formatLine({
    page: 'collections',
    persona: 'anonymous',
    section: 'discovery',
    class: 'UNAVAILABLE',
    evidence: { nativeStatus: 503, nativeProblem: evidence },
  } as SectionResult);
  expect(line).toContain('nativeProblem=');
  expect(line).not.toMatch(/private response detail|secret-request-id|secret-token|hunter2/);
  expect(nativeProblemEvidence(0, { code: 'internal_error' })).toBeUndefined();
  expect(nativeProblemEvidence(503, { code: 'Bearer secret-token' })).toBeUndefined();
  expect(nativeProblemEvidence(503, { errors: [{ pointer: '/Authorization: Bearer secret-token' }] })).toBeUndefined();
});

test('a zero-count relation is SEED', () => {
  expect(
    classifySection(
      native(200, { relations: [] }),
      page({ text: 'No visible entries on this page.', dataState: 'empty' }),
      '/relations',
      0,
    ),
  ).toBe('SEED');
});

test('native data the page renders is DATA; stated empty, unauthorized and unavailable are not defects', () => {
  expect(
    classifySection(
      native(200, { relations: [{ id: '1' }] }),
      page({ itemCount: 2, text: 'Steins;Gate' }),
      '/relations',
      1,
    ),
  ).toBe('DATA');
  expect(
    classifySection(
      native(200, { threads: [] }),
      page({ text: 'No reviews yet', dataState: 'empty' }),
      '/threads',
      null,
    ),
  ).toBe('EMPTY');
  expect(
    classifySection(native(401, { code: 'unauthorized' }), page({ text: 'Sign in' }), '/libraryEntries', null),
  ).toBe('UNAUTHORIZED');
  expect(
    classifySection(
      native(200, { feedItems: [], sources: { discovery: 'preparing' } }),
      page({ text: 'Public Collection discovery is being prepared.' }),
      '/feedItems',
      null,
    ),
  ).toBe('UNAVAILABLE');
});

test('authenticated 403 is API; candidate presence alone does not make an empty reading API', () => {
  expect(
    classifySection(native(403, { code: 'forbidden' }, true), page({ text: 'Forbidden' }), '/feedItems', null),
  ).toBe('API');
  expect(
    classifySection(
      native(200, { subject: { statements: {} } }),
      page({ text: 'No supplied work synopsis' }),
      '/subject/statements/schema:abstract',
      1,
    ),
  ).toBe('EMPTY');
  expect(
    classifySection(
      native(200, { subject: { statements: {} } }),
      page({ itemCount: 1, text: 'Synopsis text' }),
      '/subject/statements/schema:abstract',
      0,
      true,
    ),
  ).toBe('API');
  expect(
    classifySection(
      native(200, { relations: [] }),
      page({ itemCount: 1, text: 'Loading', dataState: 'loading', busy: true }),
      '/relations',
      0,
      true,
    ),
  ).toBe('UNAVAILABLE');
});

test('Auth sign-in uses the existing login client profile', () => {
  expect(signInRequestBody('reader@example.test', 'secret')).toEqual({
    email: 'reader@example.test',
    password: 'secret',
    client_id: 'login',
    scope: [],
  });
  expect(pageKind(page({ itemCount: 1, dataState: 'loading', text: 'Loading', busy: true }))).toBe('loading');
});

test('pointer, items, origin and redaction validate only outside input', () => {
  expect(pointer({ relations: [{ id: 'a' }] }, '/relations')).toEqual([{ id: 'a' }]);
  expect(hasItems({ labels: { en: 'VN' } })).toBe(true);
  expect(hasItems({ statements: { 'schema:abstract': [] } })).toBe(false);
  expect(nativeKind(native(200, { relations: [] }), '/relations')).toBe('empty');
  const discovery = native(200, { kinds: { values: [] } });
  expect(nativeKind(discovery, '/kinds/values')).toBe('empty');
  expect(classifySection(discovery, page({}), '/kindPage/values', 0)).toBe('API');
  expect(nativeKind(native(200, { subject: {} }), '/subject/statements/schema:abstract')).toBe('error');
  expect(() => publicOrigin('not-a-url', 'base URL')).toThrow('absolute URL');
  expect(() => publicOrigin('http://user:secret@127.0.0.1:3000', 'base URL')).toThrow('credentials');
  expect(redact('Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaaa.bbbb password=hunter2')).not.toMatch(
    /Bearer |hunter2/i,
  );
});

test('CLI requires the web and kernel origins', () => {
  expect(() => parseArgs([])).toThrow('--base-url');
  const origins = ['--base-url', 'http://127.0.0.1:3000', '--kernel', 'http://127.0.0.1:4100'];
  const args = parseArgs(origins);
  expect(args.seedArtifactPath).toBeUndefined();
  const artifact = '.temp/cross-media-seed/result.json';
  expect(parseArgs([...origins, '--seed-artifact', artifact]).seedArtifactPath).toBe(artifact);
  expect(args.baseUrl).toBe('http://127.0.0.1:3000');
  expect(args.kernel).toBe('http://127.0.0.1:4100');
});

test('seeded pages bind exact source identities for Web, native and SQL, and leave missing or ambiguous probes unrun', async () => {
  const reference = { provider: 'bangumi' as const, sourceKey: '84148', nativeType: 'schema:Book' };
  const subjectId = '00000000-0000-4000-8000-000000000123';
  const record = {
    source: reference.provider,
    externalId: reference.sourceKey,
    subject: { subject: { id: subjectId, type: reference.nativeType } },
  };
  const artifact = { readings: [record] };
  expect(resolveSeedIdentity(reference, artifact)).toEqual({
    status: 'resolved',
    subjectId,
    collection: 'readings',
  });
  expect(resolveSeedIdentity(reference, { readings: [] })).toMatchObject({
    status: 'unrun',
    reason: 'source-key-missing',
  });
  expect(
    resolveSeedIdentity(reference, {
      readings: [
        record,
        {
          ...record,
          subject: { subject: { id: '00000000-0000-4000-8000-000000000124', type: reference.nativeType } },
        },
      ],
    }),
  ).toMatchObject({
    status: 'unrun',
    reason: 'ambiguous',
  });
  expect(
    resolveSeedIdentity(reference, {
      readings: [{ ...record, subject: { subject: { id: 'bad-id', type: reference.nativeType } } }],
    }),
  ).toMatchObject({
    status: 'unrun',
    reason: 'identity-invalid',
  });

  const tagReference = {
    provider: 'vndb' as const,
    sourceKey: 'g105',
    nativeType: 'skos:Concept',
    namespace: 'vndb.tag.cont',
  };
  expect(
    resolveSeedIdentity(tagReference, {
      publicTags: {
        currentBindings: {
          concepts: [
            { taxonomy: 'vndb.tag.cont', code: 'g105', id: subjectId, type: 'skos:Concept' },
            { taxonomy: 'other-taxonomy', code: 'g105', id: 'bad-id', type: 'skos:Concept' },
          ],
        },
      },
    }),
  ).toEqual({ status: 'resolved', subjectId, collection: 'publicTags.currentBindings.concepts' });

  const manifest: Manifest = {
    version: 1,
    context: '',
    question: '',
    pages: [
      {
        id: 'book',
        path: '/en/subjects/{subject}#connections',
        personas: ['anonymous'],
        seedIdentity: reference,
        sections: [
          {
            id: 'reader',
            name: 'Book reader',
            selector: '[data-book-reader]',
            native: {
              method: 'POST',
              path: '/v1/subjects/{subject}/read',
              body: { target: { subject: '{subject}' } },
              items: '/relations',
            },
            sql: { text: 'SELECT subject_id FROM semantic.candidate WHERE subject_id = $1::uuid', params: ['subject'] },
          },
        ],
      },
    ],
  };
  const book = manifest.pages[0]!;
  const reader = book.sections[0]!;
  const credits = {
    id: 'author',
    name: 'Book author',
    subjectView: 'credits?node=credit-schema-author',
    selector: '[data-node="credit-schema-author"]',
    native: reader.native,
  };
  const visits: string[] = [];
  const nativeRequests: { path: string; subject: string }[] = [];
  const sqlValues: string[][] = [];
  const output: string[] = [];
  const browser = {
    newContext: async () => ({
      newPage: async () =>
        browserPage({
          navigate: async (url) => {
            visits.push(url.slice(new URL(url).origin.length));
          },
        }),
      close: async () => {},
    }),
  } as unknown as Browser;
  const options = {
    baseUrl: 'http://web.test',
    kernel: 'http://kernel.test',
    manifest: { ...manifest, pages: [{ ...book, sections: [reader, credits] }] },
    seedArtifact: artifact,
    browser,
    fetch: (async (request: Request) => {
      const body = (await request.json()) as { target: { subject: string } };
      nativeRequests.push({ path: new URL(request.url).pathname, subject: body.target.subject });
      return Response.json({ relations: [{ id: 'relation-1' }] });
    }) as typeof fetch,
    queryCount: async (_text: string, values: readonly string[]) => {
      sqlValues.push([...values]);
      return 1;
    },
    stdout: { write: (chunk: string) => output.push(chunk) },
    stderr: { write() {} },
  };
  const checked = await runPageDataCheck(options);
  expect(visits).toEqual([
    `/en/subjects/${subjectId}#connections`,
    `/en/subjects/${subjectId}/credits?node=credit-schema-author`,
  ]);
  expect(nativeRequests).toEqual(visits.map(() => ({ path: `/v1/subjects/${subjectId}/read`, subject: subjectId })));
  expect(sqlValues).toEqual([[subjectId]]);
  expect(checked.results[0]?.evidence).toMatchObject({
    nativeProbe: 'run',
    browserProbe: 'run',
    sqlProbe: 'run',
  });

  const before = { visits: visits.length, native: nativeRequests.length, sql: sqlValues.length };
  const unresolved = await runPageDataCheck({
    ...options,
    seedArtifact: { readings: [] },
    stdout: { write: (chunk: string) => output.push(chunk) },
  });
  const unrun = unresolved.results[0]!;
  expect(unresolved.incomplete).toBe(true);
  expect(unrun.class).toBe('UNAVAILABLE');
  expect(unrun.evidence).toMatchObject({
    nativeProbe: 'unrun',
    browserProbe: 'unrun',
    sqlProbe: 'unrun',
    unrun: {
      provider: 'bangumi',
      sourceKey: '84148',
      nativeType: 'schema:Book',
      artifact: '../page-data-stack/.temp/cross-media-seed/result.json',
      reason: 'source-key-missing',
      probes: { web: 'unrun', native: 'unrun', sql: 'unrun' },
    },
  });
  expect({ visits: visits.length, native: nativeRequests.length, sql: sqlValues.length }).toEqual(before);
  expect(output.join('')).toContain('unrun=');
  expect(unresolved.diagnostics.join('\n')).toContain('sourceKey=84148');
});

const fixtureManifest = (paths: Record<string, string>, kernelPath: string): Manifest =>
  parseManifest({
    version: 1,
    context: '00000000-0000-8000-8000-000000000000',
    question: '00000000-0000-7000-8000-000000000001',
    pages: [
      {
        id: 'web-hide',
        path: paths.web,
        sections: [
          {
            id: 'hidden',
            name: 'Hidden native data',
            selector: "[data-slot='type-list']",
            native: { method: 'GET', path: `${kernelPath}/data`, items: '/relations' },
          },
        ],
      },
      {
        id: 'api-400',
        path: paths.empty,
        sections: [
          {
            id: 'bad-request',
            name: 'Native 400',
            selector: "[data-slot='type-list']",
            native: { method: 'GET', path: `${kernelPath}/invalid`, items: '/relations' },
          },
        ],
      },
      {
        id: 'api-503',
        path: paths.empty,
        sections: [
          {
            id: 'down',
            name: 'Native 503',
            selector: "[data-slot='type-list']",
            native: { method: 'GET', path: `${kernelPath}/server-error`, items: '/hits' },
          },
        ],
      },
      {
        id: 'native-ready',
        path: paths.empty,
        sections: [
          {
            id: 'index',
            name: 'Index readiness',
            selector: "[data-slot='type-list']",
            native: { method: 'GET', path: `${kernelPath}/unavailable`, items: '/hits' },
          },
        ],
      },
      {
        id: 'seed-gap',
        path: paths.empty,
        sections: [
          {
            id: 'relations',
            name: 'Zero-count relation',
            selector: "[data-slot='type-list']",
            property: 'schema:character',
            native: { method: 'GET', path: `${kernelPath}/empty`, items: '/relations' },
            sql: {
              text: 'SELECT count(*)::int AS n FROM semantic.candidate WHERE subject_id = $1::uuid AND property = $2',
              params: ['subject', 'property'],
            },
          },
        ],
      },
      {
        id: 'reader-states',
        path: paths.readers,
        personas: ['anonymous'],
        sections: [
          {
            id: 'aria-label',
            name: 'ARIA label',
            selector: '[data-case="aria-label"]',
            heading: 'ARIA label region',
            itemSelector: 'li[data-item]',
            native: { method: 'GET', path: `${kernelPath}/data`, items: '/relations' },
          },
          {
            id: 'aria-labelledby',
            name: 'ARIA labelled by',
            selector: '[data-case="aria-labelledby"]',
            heading: 'Labelled region',
            itemSelector: 'li[data-item]',
            native: { method: 'GET', path: `${kernelPath}/data`, items: '/relations' },
          },
          {
            id: 'empty-title-fallback',
            name: 'Empty title fallback',
            selector: '[data-case="empty-title"]',
            heading: 'Heading fallback',
            itemSelector: 'li[data-item]',
            native: { method: 'GET', path: `${kernelPath}/data`, items: '/relations' },
          },
          {
            id: 'root-item',
            name: 'Root and child items',
            selector: '[data-case="root-item"]',
            heading: 'Root reader',
            itemSelector: '[data-item]',
            native: { method: 'GET', path: `${kernelPath}/data`, items: '/relations' },
          },
          {
            id: 'following-action',
            name: 'Following feed action',
            selector: '[data-case="action-feed"]',
            heading: 'Following feed',
            itemSelector: 'li[data-item]',
            native: {
              method: 'GET',
              path: `${kernelPath}/data`,
              items: '/relations',
              action: { role: 'button', name: 'Following' },
            },
          },
        ],
      },
      {
        id: 'reader-readiness',
        path: paths.readiness,
        personas: ['anonymous'],
        sections: [
          {
            id: 'settled',
            name: 'Settled reader',
            selector: '[data-case="settled"]',
            itemSelector: 'li[data-item]',
            native: { method: 'GET', path: `${kernelPath}/data`, items: '/relations' },
          },
          {
            id: 'pending',
            name: 'Independently pending reader',
            selector: '[data-case="pending"]',
            native: { method: 'GET', path: `${kernelPath}/data`, items: '/relations' },
          },
        ],
      },
      {
        id: 'slow-navigation',
        path: paths.slow,
        personas: ['anonymous'],
        sections: [
          {
            id: 'bounded-reader',
            name: 'Timed out navigation',
            selector: "[data-slot='type-list']",
            itemSelector: "[data-slot='cover-card']",
            native: { method: 'GET', path: `${kernelPath}/data`, items: '/relations' },
          },
        ],
      },
      {
        id: 'after-timeout',
        path: paths.empty,
        personas: ['anonymous'],
        sections: [
          {
            id: 'continues',
            name: 'Coverage continues',
            selector: "[data-slot='type-list']",
            itemSelector: "[data-slot='cover-card']",
            native: { method: 'GET', path: `${kernelPath}/empty`, items: '/relations' },
          },
        ],
      },
    ],
  });

const pages = {
  web: `<!doctype html><html><body>
    <section data-slot="type-list" data-state="empty">
      <h2>Related works</h2>
      <p>No visible entries on this page.</p>
    </section>
  </body></html>`,
  empty: `<!doctype html><html><body>
    <section data-slot="type-list" data-state="empty">
      <h2>Related works</h2>
      <p>No visible entries on this page.</p>
    </section>
  </body></html>`,
  readers: `<!doctype html><html><body>
    <span id="labelled-title">Labelled region</span><span id="empty-title"></span>
    <section data-case="aria-label" aria-label="ARIA label region">
      <h2>Static heading only</h2><ul><li data-item>reader row</li></ul>
      <p role="status">Loading reader</p>
    </section>
    <section data-case="aria-labelledby" aria-labelledby="labelled-title" aria-label="Wrong name">
      <h2>Another static heading</h2><ul><li data-item>reader row</li></ul>
    </section>
    <section data-case="empty-title" aria-labelledby="empty-title" aria-label="">
      <h2>Heading fallback</h2><ul><li data-item>reader row</li></ul>
    </section>
    <section data-case="root-item" data-item>
      <h2>Root reader</h2><span data-item>nested row</span>
    </section>
    <button type="button">Following</button>
    <section data-case="action-feed" aria-label="Following feed" data-state="empty">
      <h2>Home</h2><p>No visible entries</p>
    </section>
    <script>setTimeout(() => document.querySelector('[data-case="aria-label"] [role="status"]').textContent = '', 80)</script>
    <script>document.querySelector('button').addEventListener('click', () => {
      const section = document.querySelector('[data-case="action-feed"]');
      section.dataset.state = 'ready';
      section.innerHTML = '<h2>Following feed</h2><ul><li data-item>following row</li></ul>';
    })</script>
  </body></html>`,
  readiness: `<!doctype html><html><body>
    <p role="status">Preparing unrelated page content</p>
    <img src="/irrelevant.png" alt="">
    <section data-case="settled" data-state="ready"><h2>Settled reader</h2><ul><li data-item>visible row</li></ul></section>
    <section data-case="pending" aria-busy="true"><h2>Pending reader</h2><p role="status">Loading reader</p></section>
  </body></html>`,
};

let browserLaunch: Promise<Browser> | undefined;
function pageDataBrowser() {
  return (browserLaunch ??= chromium.launch({ headless: true, args: ['--disable-dev-shm-usage'] }));
}
afterAll(async () => (await browserLaunch)?.close());

test('fixture pages exercise classification, reader readiness and coverage after navigation timeout', async () => {
  const browser = await pageDataBrowser();
  let irrelevantResourceStarted = false;
  let irrelevantResourceFinished = false;
  const irrelevantResource = Promise.withResolvers<void>();
  const irrelevantResourceSettled = Promise.withResolvers<void>();
  const web = Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === '/en/web') return new Response(pages.web, { headers: { 'content-type': 'text/html' } });
      if (path === '/en/empty') return new Response(pages.empty, { headers: { 'content-type': 'text/html' } });
      if (path === '/en/readers') return new Response(pages.readers, { headers: { 'content-type': 'text/html' } });
      if (path === '/en/readiness') return new Response(pages.readiness, { headers: { 'content-type': 'text/html' } });
      if (path === '/irrelevant.png') {
        irrelevantResourceStarted = true;
        await irrelevantResource.promise;
        irrelevantResourceFinished = true;
        irrelevantResourceSettled.resolve();
        return new Response(new Uint8Array(), { headers: { 'content-type': 'image/png' } });
      }
      if (path === '/en/slow') {
        await new Promise((resolve) => setTimeout(resolve, 800));
        return new Response(pages.empty, { headers: { 'content-type': 'text/html' } });
      }
      return new Response('missing', { status: 404 });
    },
  });
  const kernel = Bun.serve({
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (request.headers.get('authorization')?.includes('secret-member-token')) {
        /* member authorization is accepted and never written to the result */
      }
      if (path === '/v1/data') return Response.json({ relations: [{ id: 'work-1' }] });
      if (path === '/v1/invalid') return Response.json({ code: 'invalid_request' }, { status: 400 });
      if (path === '/v1/unavailable') return Response.json({ code: 'index_not_ready' }, { status: 503 });
      if (path === '/v1/server-error') return Response.json({ code: 'internal_error' }, { status: 503 });
      if (path === '/v1/empty') return Response.json({ relations: [] });
      return new Response('no', { status: 404 });
    },
  });
  const lines: string[] = [];
  try {
    const result = await runPageDataCheck({
      baseUrl: `http://127.0.0.1:${web.port}`,
      kernel: `http://127.0.0.1:${kernel.port}`,
      manifest: fixtureManifest(
        {
          web: '/en/web',
          empty: '/en/empty',
          readers: '/en/readers',
          readiness: '/en/readiness',
          slow: '/en/slow',
        },
        '/v1',
      ),
      memberToken: 'secret-member-token',
      browser,
      pageTimeoutMs: 250,
      readerTimeoutMs: 300,
      requestTimeoutMs: 1000,
      queryCount: async () => 0,
      stdout: {
        write(chunk) {
          lines.push(chunk);
        },
      },
    });
    const printed = lines.join('');
    expect(printed).not.toContain('secret-member-token');
    const diagnosticText = result.diagnostics.join('\n');
    expect(printed).toContain(
      formatLine({
        page: 'web-hide',
        persona: 'anonymous',
        section: 'hidden',
        name: '',
        class: 'WEB',
        evidence: {
          nativeStatus: 200,
          nativeItems: 1,
          pageItems: 0,
          reader: 'empty',
          seedCount: null,
          seedExpected: false,
          nativeProbe: 'run',
          browserProbe: 'run',
          sqlProbe: 'not-declared',
        },
      }),
    );
    expect(printed).toContain('api-400 anonymous bad-request API');
    expect(printed).toContain('api-503 anonymous down API');
    expect(printed).toContain('native-ready anonymous index UNAVAILABLE');
    expect(printed).toContain('seed-gap anonymous relations SEED');
    expect(printed).toContain('web-hide member hidden UNAVAILABLE');
    expect(printed).toContain('reader-states anonymous aria-label DATA');
    expect(printed).toContain('reader-states anonymous aria-labelledby DATA');
    expect(printed).toContain('reader-states anonymous empty-title-fallback DATA');
    expect(printed).toContain('reader-states anonymous root-item DATA');
    expect(printed).toContain('reader-states anonymous following-action DATA');
    expect(
      result.results.find((entry) => entry.page === 'reader-readiness' && entry.section === 'settled'),
    ).toMatchObject({
      class: 'DATA',
      evidence: { browserProbe: 'run', reader: 'data', pageItems: 1 },
    });
    expect(
      result.results.find((entry) => entry.page === 'reader-readiness' && entry.section === 'pending'),
    ).toMatchObject({
      class: 'UNAVAILABLE',
      evidence: { browserProbe: 'run', reader: 'loading' },
    });
    expect([irrelevantResourceStarted, irrelevantResourceFinished]).toEqual([true, false]);
    expect(printed).toContain('slow-navigation anonymous bounded-reader UNAVAILABLE');
    expect(printed).toContain('after-timeout anonymous continues EMPTY');
    expect(diagnosticText).toContain(
      'Page navigation timed out before document response for slow-navigation anonymous',
    );
    expect(
      result.results.find((entry) => entry.page === 'reader-states' && entry.section === 'root-item')?.evidence
        .pageItems,
    ).toBe(2);
    expect(result.incomplete).toBe(true);
    expect(result.defects).toBeGreaterThan(0);
    expect(result.results.every((entry) => printed.includes(formatLine(entry)))).toBe(true);
  } finally {
    irrelevantResource.resolve();
    if (irrelevantResourceStarted) await irrelevantResourceSettled.promise;
    await Promise.all([web.stop(true), kernel.stop(true)]);
  }
}, 60_000);

test('bounded native-page observation recovers redirects and context replacement with independent evidence', async () => {
  const browser = await pageDataBrowser();
  const irrelevantResource = Promise.withResolvers<void>();
  let irrelevantResourceStarted = false;
  let irrelevantResourceFinished = false;
  let releaseLateRedirect: (() => void) | undefined;
  const pendingServerFunctions = Promise.withResolvers<void>();
  const serverFunctionSettlements: Promise<void>[] = [];
  let lateRedirectStartedAt = 0;
  let lateTargetStarted = false;
  let lateRecoveryElapsed = 0;
  let finishLateRedirect: () => void = () => {};
  const lateRedirectFinished = new Promise<void>((resolve) => {
    finishLateRedirect = resolve;
  });
  let closeLostTarget = false;
  const web = Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === '/_serverFn/ready') return Response.json({ result: 'ready' });
      if (path === '/_serverFn/fail') return Response.json({ result: 'failed' }, { status: 503 });
      if (path === '/_serverFn/pending') {
        const pending = pendingServerFunctions.promise.then(() => Response.json({ result: 'late' }));
        serverFunctionSettlements.push(pending.then(() => undefined));
        return await pending;
      }
      if (path === '/en/redirect') return Response.redirect(new URL('/en/redirect-ready', request.url), 301);
      if (path === '/en/redirect-ready') {
        await new Promise((resolve) => setTimeout(resolve, 230));
        return new Response(
          '<section data-case="redirect" data-state="ready"><h2>Redirect reader</h2><ul><li data-item>current row</li></ul></section><img src="/irrelevant.png">',
          { headers: { 'content-type': 'text/html' } },
        );
      }
      if (path === '/en/context')
        return new Response(
          '<section data-case="context" data-state="loading">Loading reader</section><script>setTimeout(() => location.replace("/en/context-ready"), 35)</script>',
          { headers: { 'content-type': 'text/html' } },
        );
      if (path === '/en/context-ready')
        return new Response(
          '<section data-case="context" data-state="ready"><h2>Replaced reader</h2><ul><li data-item>current context row</li></ul></section>',
          { headers: { 'content-type': 'text/html' } },
        );
      if (path === '/en/readiness') {
        return new Response(
          '<main data-home-feed-mounted="true" data-home-feed-state="loading" aria-busy="true"><p role="status">Preparing unrelated page content</p><img src="/irrelevant.png"><section data-case="ready" data-state="ready"><h2>Ready reader</h2><ul><li data-item>ready row</li></ul></section><section data-case="pending" data-state="loading">Loading this reader</section><button type="button">Open Following</button></main><script>fetch("/_serverFn/ready", { headers: { "x-tsr-serverFn": "true" } }); fetch("/_serverFn/fail", { headers: { "x-tsr-serverFn": "true" } }); fetch("/_serverFn/pending", { headers: { "x-tsr-serverFn": "true" } });</script>',
          { headers: { 'content-type': 'text/html' } },
        );
      }
      if (path === '/en/selector-missing')
        return new Response(
          '<main data-home-feed-mounted="true" data-home-feed-state="ready" aria-busy="false"><p>Mounted Home reader without the selected target.</p></main>',
          { headers: { 'content-type': 'text/html' } },
        );
      if (path === '/en/native-unsettled')
        return new Response(
          '<main data-home-feed-mounted="true" data-home-feed-state="loading" aria-busy="true"><section data-case="pending" data-state="loading">Loading this reader</section></main>',
          { headers: { 'content-type': 'text/html' } },
        );
      if (path === '/en/home-mount-unobserved')
        return new Response(
          '<main data-home-feed-mounted="false" data-home-feed-state="loading" aria-busy="true"><p>Home mount effect has not notified.</p></main>',
          { headers: { 'content-type': 'text/html' } },
        );
      if (path === '/en/empty')
        return new Response(
          '<section data-case="empty" data-state="empty"><h2>Empty reader</h2><p>No visible entries on this page.</p></section>',
          { headers: { 'content-type': 'text/html' } },
        );
      if (path === '/en/redirect-late') return Response.redirect(new URL('/en/redirect-late-ready', request.url), 301);
      if (path === '/en/redirect-late-ready') {
        lateTargetStarted = true;
        lateRedirectStartedAt = Date.now();
        await new Promise<void>((resolve) => {
          releaseLateRedirect = resolve;
        });
        finishLateRedirect();
        return new Response(
          '<section data-case="late" data-state="ready"><h2>Late reader</h2><ul><li data-item>late row</li></ul></section>',
          { headers: { 'content-type': 'text/html' } },
        );
      }
      if (path === '/en/target-loss') {
        if (lateRedirectStartedAt) lateRecoveryElapsed = Date.now() - lateRedirectStartedAt;
        return new Response('<section data-case="lost" data-state="loading">Waiting for a reader target</section>', {
          headers: { 'content-type': 'text/html' },
        });
      }
      if (path === '/irrelevant.png') {
        irrelevantResourceStarted = true;
        await irrelevantResource.promise;
        irrelevantResourceFinished = true;
        return new Response(new Uint8Array(), { headers: { 'content-type': 'image/png' } });
      }
      return new Response('missing', { status: 404 });
    },
  });
  const kernel = Bun.serve({
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === '/v1/empty') return Response.json({ relations: [] });
      return Response.json({ relations: [{ id: 'native-row' }] });
    },
  });
  const fixtureBrowser = {
    newContext: async (...args: Parameters<Browser['newContext']>) => {
      const context = await browser.newContext(...args);
      context.on('page', (page) => {
        page.on('framenavigated', (frame) => {
          if (frame !== page.mainFrame() || new URL(frame.url()).pathname !== '/en/target-loss') return;
          closeLostTarget = true;
          setTimeout(() => void page.close(), 45);
        });
      });
      return context;
    },
  } as unknown as Browser;
  const sqlCalls: string[] = [];
  const sqlSection = (query: string) => ({ text: query, params: [] as const });
  const section = (
    id: string,
    selector: string,
    nativePath = '/v1/data',
    sql?: string,
    action?: { role: 'button'; name: string },
  ) => ({
    id,
    name: id,
    selector,
    itemSelector: 'li[data-item]',
    native: { method: 'GET' as const, path: nativePath, items: '/relations', ...(action ? { action } : {}) },
    ...(sql === undefined ? {} : { sql: sqlSection(sql) }),
  });
  const anonymousPage = (id: string, path: string, sections: ReturnType<typeof section>[]) => ({
    id,
    path,
    personas: ['anonymous'] as const,
    sections,
  });
  const manifest = parseManifest({
    version: 1,
    context: 'context',
    question: 'question',
    pages: [
      anonymousPage('redirect', '/en/redirect', [
        section('ready', '[data-case="redirect"]', '/v1/data', 'SELECT 5 AS n'),
      ]),
      anonymousPage('context-replacement', '/en/context', [
        section('ready', '[data-case="context"]', '/v1/data', 'SELECT 5 AS n'),
      ]),
      anonymousPage('independent-readers', '/en/readiness', [
        section('ready', '[data-case="ready"]'),
        section('pending-a', '[data-case="pending"]'),
      ]),
      anonymousPage('selector-missing', '/en/selector-missing', [
        section('selector-missing', '[data-case="selector-missing"]'),
      ]),
      anonymousPage('native-unsettled', '/en/native-unsettled', [
        section('native-unsettled', '[data-case="pending"]', '/v1/offline'),
      ]),
      anonymousPage('home-mount-unobserved', '/en/home-mount-unobserved', [
        section('home-mount-unobserved', '[data-case="home-mount-unobserved"]'),
      ]),
      anonymousPage('following-action-unstarted', '/en/readiness', [
        section('ready', '[data-case="ready"]'),
        section('pending-a', '[data-case="pending"]'),
        section('following', '[data-case="following"]', '/v1/data', undefined, {
          role: 'button',
          name: 'Open Following',
        }),
      ]),
      anonymousPage('genuine-empty', '/en/empty', [
        section('empty', '[data-case="empty"]', '/v1/empty', 'SELECT 0 AS n'),
      ]),
      anonymousPage('redirect-deadline', '/en/redirect-late', [
        section('late', '[data-case="late"]', '/v1/data', 'SELECT 5 AS n'),
      ]),
      anonymousPage('target-loss', '/en/target-loss', [
        section('lost', '[data-case="lost"]', '/v1/data', 'SELECT 5 AS n'),
      ]),
    ],
  });
  const output: string[] = [];
  const pageTimeoutMs = 200;
  const readerTimeoutMs = 300;
  const startedAt = Date.now();
  try {
    const result = await runPageDataCheck({
      baseUrl: web.url.href,
      kernel: kernel.url.href,
      manifest,
      browser: fixtureBrowser,
      pageTimeoutMs,
      readerTimeoutMs,
      requestTimeoutMs: 500,
      fetch: (async (request: Request) =>
        new URL(request.url).pathname === '/v1/offline'
          ? Promise.reject(new Error('fixture native transport failure'))
          : fetch(request)) as typeof fetch,
      queryCount: async (text) => {
        sqlCalls.push(text);
        return text === 'SELECT 0 AS n' ? 0 : 5;
      },
      stdout: { write: (chunk) => output.push(chunk) },
      stderr: { write: (chunk) => output.push(chunk) },
    });
    const byKey = new Map(result.results.map((row) => [`${row.page}.${row.section}`, row]));
    const redirected = byKey.get('redirect.ready')!;
    expect(redirected).toMatchObject({
      class: 'DATA',
      evidence: {
        nativeProbe: 'run',
        nativeStatus: 200,
        nativeItems: 1,
        browserProbe: 'run',
        reader: 'data',
        pageItems: 1,
        sqlProbe: 'run',
        seedCount: 5,
        readerDocument: { url: new URL('/en/redirect-ready', web.url).origin + '/en/redirect-ready' },
      },
    });
    expect(redirected.evidence.readerDocument?.timeOrigin).toBeGreaterThan(0);
    expect(byKey.get('context-replacement.ready')).toMatchObject({
      class: 'DATA',
      evidence: {
        browserProbe: 'run',
        reader: 'data',
        pageItems: 1,
        readerDocument: { url: new URL('/en/context-ready', web.url).origin + '/en/context-ready' },
      },
    });
    expect(byKey.get('independent-readers.ready')).toMatchObject({
      class: 'DATA',
      evidence: { browserProbe: 'run', reader: 'data', pageItems: 1 },
    });
    expect(byKey.get('independent-readers.pending-a')).toMatchObject({
      class: 'UNAVAILABLE',
      evidence: {
        browserProbe: 'run',
        reader: 'loading',
        nativeProbe: 'run',
        homeMounted: true,
        homeState: 'loading',
        homeBusy: true,
        browserServerFunctions: { started: 3, responses: 2, settled: 2, failed: 1, pending: 1, truncated: false },
      },
    });
    expect(byKey.get('selector-missing.selector-missing')).toMatchObject({
      class: 'UNAVAILABLE',
      evidence: { browserProbe: 'run', reader: 'missing', homeMounted: true, homeState: 'ready', homeBusy: false },
    });
    expect(byKey.get('native-unsettled.native-unsettled')).toMatchObject({
      class: 'UNAVAILABLE',
      evidence: { nativeProbe: 'run', nativeStatus: 0, browserProbe: 'run', reader: 'loading', homeMounted: true },
    });
    expect(byKey.get('home-mount-unobserved.home-mount-unobserved')).toMatchObject({
      class: 'UNAVAILABLE',
      evidence: { reader: 'missing', homeMounted: false, homeState: 'loading', homeBusy: true },
    });
    expect(byKey.get('following-action-unstarted.following')).toMatchObject({
      class: 'UNAVAILABLE',
      evidence: {
        nativeProbe: 'run',
        nativeStatus: 200,
        browserProbe: 'unrun',
        action: 'not-started',
        homeMounted: null,
        homeState: null,
        homeBusy: null,
      },
    });
    expect(byKey.get('genuine-empty.empty')).toMatchObject({
      class: 'SEED',
      evidence: {
        browserProbe: 'run',
        reader: 'empty',
        pageItems: 0,
        nativeProbe: 'run',
        sqlProbe: 'run',
        seedCount: 0,
      },
    });
    expect(byKey.get('redirect-deadline.late')).toMatchObject({
      class: 'UNAVAILABLE',
      evidence: {
        browserProbe: 'unrun',
        reader: 'missing',
        nativeProbe: 'run',
        nativeItems: 1,
        sqlProbe: 'run',
        seedCount: 5,
      },
    });
    expect(byKey.get('target-loss.lost')).toMatchObject({
      class: 'UNAVAILABLE',
      evidence: {
        browserProbe: 'unrun',
        reader: 'missing',
        nativeProbe: 'run',
        nativeStatus: 200,
        sqlProbe: 'run',
        seedCount: 5,
      },
    });
    expect(result.diagnostics.some((line) => line.includes('reason=redirect-not-settled'))).toBe(true);
    expect(result.diagnostics.some((line) => line.includes('reason=target-lost'))).toBe(true);
    expect(result.diagnostics).toContain(
      'Reader readiness timed out for independent-readers anonymous pending-a: reason=reader-remained-loading; independentNative=settled:200 browserServerFn=started:3,responses:2,settled:2,failed:1,pending:1 action=not-required homeMountNotification=received homeState=loading homeBusy=true; reader=present state=loading busy=true',
    );
    expect(result.diagnostics).toContain(
      'Reader readiness timed out for selector-missing anonymous selector-missing: reason=reader-selector-not-found; independentNative=settled:200 browserServerFn=started:0,responses:0,settled:0,failed:0,pending:0 action=not-required homeMountNotification=received homeState=ready homeBusy=false; reader=missing state=none busy=true',
    );
    expect(result.diagnostics).toContain(
      'Reader readiness timed out for native-unsettled anonymous native-unsettled: reason=reader-remained-loading; independentNative=unsettled browserServerFn=started:0,responses:0,settled:0,failed:0,pending:0 action=not-required homeMountNotification=received homeState=loading homeBusy=true; reader=present state=loading busy=true',
    );
    expect(result.diagnostics).toContain(
      'Reader readiness timed out for home-mount-unobserved anonymous home-mount-unobserved: reason=home-mount-notification-unobserved; independentNative=settled:200 browserServerFn=started:0,responses:0,settled:0,failed:0,pending:0 action=not-required homeMountNotification=not-received homeState=loading homeBusy=true; reader=missing state=none busy=true',
    );
    expect(result.diagnostics).toContain(
      'Browser action not started for following-action-unstarted anonymous following: reason=Reader readiness deadline elapsed before section action; independentNative=settled:200 browserServerFn=started:3,responses:2,settled:2,failed:1,pending:1 action=not-started homeMountNotification=unobserved homeState=none homeBusy=unobserved; reader=unobserved state=unobserved busy=unobserved',
    );
    expect(sqlCalls).toHaveLength(5);
    expect([irrelevantResourceStarted, irrelevantResourceFinished, closeLostTarget]).toEqual([true, false, true]);
    expect(lateTargetStarted).toBe(true);
    expect(lateRecoveryElapsed).toBeLessThanOrEqual(pageTimeoutMs + readerTimeoutMs + 250);
    expect(Date.now() - startedAt).toBeLessThan(2300);
    expect(output.join('')).not.toContain('irrelevant.png');
    expect(result.incomplete).toBe(true);
  } finally {
    irrelevantResource.resolve();
    releaseLateRedirect?.();
    pendingServerFunctions.resolve();
    await Promise.all(serverFunctionSettlements);
    if (lateTargetStarted) await lateRedirectFinished;
    await Promise.all([web.stop(true), kernel.stop(true)]);
  }
}, 60_000);

test('member browser sign-in uses visible controls before document lifecycle and verifies the returned session', async () => {
  const browser = await pageDataBrowser();
  let release!: () => void;
  const pending = new Promise<Response>((resolve) => {
    release = () => resolve(new Response(''));
  });
  const evidence: string[] = [];
  let failure: 'callback' | 'session' | undefined;
  const web = Bun.serve({
    port: 0,
    fetch(request): Response {
      const path = new URL(request.url).pathname;
      if (path === '/auth/sign-in') return Response.redirect(`${issuer.url}login?state=private-state`);
      if (path === '/member-entry.js' || path === '/_serverFn/fixture-state') return new Response('', { status: 503 });
      if (path === '/auth/callback' && failure === 'callback') return new Response('Refused', { status: 400 });
      if (path === '/auth/callback')
        return new Response(null, {
          status: 303,
          headers: {
            location: '/',
            'set-cookie': '__Host-rezics_session=fixture; Path=/; Secure; HttpOnly; SameSite=Lax',
          },
        });
      return new Response(
        failure !== 'session' && request.headers.get('cookie')?.includes('__Host-rezics_session=fixture')
          ? '<button id="account-menu-button">Account</button>'
          : `<a href="/auth/sign-in">Sign in</a>
             <script src="/member-entry.js?token=private-module"></script>
             <script>fetch('/_serverFn/fixture-state?state=private-function')</script>`,
        { headers: { 'content-type': 'text/html' } },
      );
    },
  });
  const issuer = Bun.serve({
    port: 0,
    fetch(request): Response | Promise<Response> {
      if (new URL(request.url).pathname === '/pending.js') return pending;
      if (request.method === 'POST') return Response.redirect(`${web.url}auth/callback?code=private-code`);
      return new Response(
        `<form method="post"><label>Email<input name="email"></label>
      <label>Password<input name="password" type="password"></label><button>Sign in</button></form>
      ${failure ? '' : '<script defer src="/pending.js"></script>'}`,
        { headers: { 'content-type': 'text/html' } },
      );
    },
  });
  const credentials = { origin: issuer.url.origin, email: 'member@example.test', password: 'private-password' };
  try {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      let issuerLoaded = false;
      page.on('domcontentloaded', () => {
        if (new URL(page.url()).origin === issuer.url.origin) issuerLoaded = true;
      });
      await signInBrowser(page, web.url, credentials, 1_000, (line) => evidence.push(line));
      expect(issuerLoaded).toBe(false);
      expect(evidence.join('\n')).toContain('phase=callback document=303');
      expect(evidence.at(-1)).toBe('Member browser sign-in phase=session verified');
      expect(evidence.join('\n')).not.toMatch(/private-state|private-code|private-password/);
    } finally {
      await context.close();
    }
    // A returned Web origin and a session cookie cannot turn a refused callback or signed-out reader green.
    for (failure of ['callback', 'session'] as const) {
      const fresh = await browser.newContext();
      try {
        const failedEvidence: string[] = [];
        const error = await signInBrowser(await fresh.newPage(), web.url, credentials, 1_000, (line) =>
          failedEvidence.push(line),
        ).catch((error: Error) => {
          if (!error.message.includes(`failed phase=${failure};`)) throw error;
          return error;
        });
        expect(error).toBeInstanceOf(Error);
        if (failure === 'session') {
          const observation = failedEvidence.join('\n');
          expect(observation).toContain('observation step=control hydrated=no');
          expect(observation).toContain('script=1 started/1 failed/0 pending');
          expect(observation).toContain('server-function=1 started/1 failed/0 pending');
          expect(observation).not.toMatch(
            /private-state|private-code|private-module|private-function|private-password/,
          );
        }
      } finally {
        await fresh.close();
      }
    }
  } finally {
    release();
    await Promise.all([web.stop(true), issuer.stop(true)]);
  }
}, 15_000);

test.each([true, false])(
  'member browser setup failure retains independent evidence (native token=%s)',
  async (hasToken) => {
    const requests: (string | null)[] = [];
    const output: string[] = [];
    let pagesClosed = 0;
    let contextsClosed = 0;
    let sqlReads = 0;
    const browser = {
      newContext: async () => ({
        newPage: async () =>
          browserPage({
            navigate: async (url, navigation) => {
              expect(navigation.timeout).toBe(50);
              if (url.endsWith('/auth/sign-in')) throw new Error('navigation timed out password=hidden');
            },
            close: () => {
              pagesClosed++;
            },
          }),
        close: async () => {
          contextsClosed++;
        },
      }),
    } as unknown as Browser;
    const result = await runPageDataCheck({
      baseUrl: 'http://web.test',
      kernel: 'http://kernel.test',
      browser,
      pageTimeoutMs: 50,
      invocation: 'fixture-invocation',
      ...(hasToken ? { memberToken: 'independent-token' } : {}),
      signIn: { origin: 'http://auth.test', email: 'member@test.invalid', password: 'hidden' },
      manifest: {
        version: 1,
        context: '',
        question: '',
        pages: [
          {
            id: 'home',
            path: '/',
            sections: ['feed', 'broken'].map((id) => ({
              id,
              name: id,
              selector: '#feed',
              native: { method: 'GET' as const, path: `/${id}`, items: '/items' },
              sql: { text: 'SELECT 3 AS n', params: [] },
            })),
          },
        ],
      },
      fetch: (async (request: Request) => {
        if (request.url.includes('auth.test')) throw new Error('auth offline');
        requests.push(request.headers.get('authorization'));
        return request.url.endsWith('/broken')
          ? Response.json({ code: 'internal_error' }, { status: 500 })
          : Response.json({ items: ['one'] });
      }) as typeof fetch,
      queryCount: async () => {
        sqlReads++;
        return 3;
      },
      stdout: {
        write: (line) => {
          output.push(line);
        },
      },
      stderr: { write() {} },
    });
    expect(result.results.map((row) => [row.persona, row.section, row.class])).toEqual([
      ['anonymous', 'feed', 'DATA'],
      ['anonymous', 'broken', 'API'],
      ['member', 'feed', 'UNAVAILABLE'],
      ['member', 'broken', hasToken ? 'API' : 'UNAVAILABLE'],
    ]);
    expect(result.results[2]?.evidence).toMatchObject({
      nativeStatus: hasToken ? 200 : 0,
      nativeItems: hasToken ? 1 : 0,
      nativeProbe: hasToken ? 'run' : 'unrun',
      browserProbe: 'unrun',
      seedCount: 3,
    });
    expect(requests).toEqual(
      hasToken ? [null, null, 'Bearer independent-token', 'Bearer independent-token'] : [null, null],
    );
    expect([pagesClosed, contextsClosed, sqlReads]).toEqual([2, 2, 4]);
    expect(result.incomplete).toBe(true);
    expect(output.slice(0, 4)).toEqual(result.results.map((row) => `${formatLine(row)}\n`));
    expect(output.at(-1)).toContain('"sections":4,"defects":' + (hasToken ? 2 : 1) + ',"incomplete":true');
    const diagnostics = result.diagnostics.join('\n');
    expect(diagnostics).toContain('browser setup unavailable');
    expect(diagnostics).toContain('SQL=3');
    expect(diagnostics + output.join('')).not.toMatch(/hidden|independent-token/);
  },
);

test('the tracked M1 manifest names the starting pages and seed counts', () => {
  const manifest = parseManifest(JSON.parse(readFileSync('scripts/page-data-sections.json', 'utf8')));
  expect(manifest.pages.map((page) => page.id)).toEqual([
    'home',
    'vn',
    'anime',
    'book',
    'character',
    'person',
    'tag',
    'search',
    'collections',
    'library',
    'following',
  ]);
  expect(manifest.pages.find((page) => page.id === 'library')?.personas).toEqual(['member']);
  expect(
    manifest.pages
      .filter((page) => page.seedIdentity)
      .map(({ id, path, seedIdentity }) => [id, path.split('#', 1)[0], seedIdentity]),
  ).toEqual([
    ['vn', '/en/subjects/{subject}', { provider: 'vndb', sourceKey: 'v2002', nativeType: 'schema:VideoGame' }],
    ['anime', '/en/subjects/{subject}', { provider: 'bangumi', sourceKey: '10380', nativeType: 'schema:TVSeries' }],
    ['book', '/en/subjects/{subject}', { provider: 'bangumi', sourceKey: '84148', nativeType: 'schema:Book' }],
    ['character', '/en/subjects/{subject}', { provider: 'bangumi', sourceKey: 'character:4', nativeType: 'wd:Q95074' }],
    [
      'person',
      '/en/subjects/{subject}',
      { provider: 'bangumi', sourceKey: 'person:1916', nativeType: 'schema:Person' },
    ],
    [
      'tag',
      '/en/subjects/{subject}',
      { provider: 'vndb', sourceKey: 'g105', nativeType: 'skos:Concept', namespace: 'vndb.tag.cont' },
    ],
  ]);
  expect(() =>
    parseManifest({
      version: 1,
      context: '',
      question: '',
      pages: [{ id: 'stale', path: '/', subject: 'static-id', sections: [] }],
    }),
  ).toThrow('must resolve its seeded identity');
  const following = manifest.pages.find((page) => page.id === 'following')!;
  const follow = following.sections[0]!;
  expect(() => parseManifest({ ...manifest, pages: [] })).toThrow('no pages');
  expect(() => parseManifest({ ...manifest, pages: [following, following] })).toThrow('Duplicate manifest page');
  expect(() => parseManifest({ ...manifest, pages: [{ ...following, sections: [follow, follow] }] })).toThrow(
    'Duplicate manifest section',
  );
  expect(() =>
    parseManifest({ ...manifest, pages: [{ ...following, sections: [{ ...follow, personas: ['anonymous'] }] }] }),
  ).toThrow('No matching persona');
  const sections = Object.fromEntries(
    manifest.pages.flatMap((page) => page.sections.map((section) => [`${page.id}.${section.id}`, section])),
  );
  expect(sections['vn.tags']?.native.items).toBe('/subject/statements/schema:genre');
  expect(sections['anime.tags']?.native.items).toBe('/subject/statements/schema:genre');
  const inverse = sections['tag.works']?.sql;
  expect(inverse?.text).toContain('semantic.inbound_link_count');
  expect(inverse?.text).toContain('subject_id = $1::uuid');
  expect(inverse?.params).toEqual(['subject', 'property', 'filter']);
  expect(
    classifySection(
      native(200, { links: [] }),
      page({ text: 'No visible entries on this page.', dataState: 'empty' }),
      '/links',
      0,
      true,
    ),
  ).toBe('SEED');
  expect(sections['collections.discovery']?.sql).toBeUndefined();
});

test.each([
  'website',
  'website-json',
  'website-json-foreign',
  'missing-key',
  'missing-scope',
  'registration',
  'consent',
  'foreign-state',
  'supplied',
  'identity-token',
  'following-only',
])('member native read authority: %s', async (mode) => {
  const manifest = parseManifest(
    JSON.parse(readFileSync(new URL('./page-data-sections.json', import.meta.url), 'utf8')),
  );
  const reads = [
    ...manifest.pages
      .find((entry) => entry.id === 'home')!
      .sections.filter((entry) => ['home-feed', 'following-feed'].includes(entry.id)),
    manifest.pages.find((entry) => entry.id === 'following')!.sections[0]!,
    manifest.pages.find((entry) => entry.id === 'library')!.sections[0]!,
  ];
  expect(reads.map((entry) => memberReadScopes(entry.native))).toEqual([
    ['feed_item:list', 'follow:list', 'library_entry:list', 'progress_session:list'],
    ['feed_item:list', 'follow:list'],
    ['follow:list'],
    ['library_entry:list'],
  ]);
  const scopes = [...new Set(reads.flatMap((entry) => memberReadScopes(entry.native)))].sort();
  const bearer = `eyJhbGciOiJFUzI1NiJ9.${Buffer.from(
    JSON.stringify({
      client_id: 'rezics-website',
      scope:
        mode === 'identity-token' ? '' : mode === 'following-only' ? 'feed_item:list follow:list' : scopes.join(' '),
    }),
  ).toString('base64url')}.signature-secret`;
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const key = { ...privateKey.export({ format: 'jwk' }), kid: 'local-website' };
  let challenge = '';
  let issuerCalls = 0;
  const nativePaths: string[] = [];
  const output: string[] = [];
  const run = await runPageDataCheck({
    baseUrl: 'http://web.test',
    kernel: 'http://kernel.test',
    manifest: {
      version: 1,
      context: '',
      question: '',
      pages: [
        {
          id: 'member-reads',
          path: '/',
          personas: ['member'],
          sections: [
            ...reads,
            {
              id: 'unaffected',
              name: 'unaffected',
              selector: 'main',
              native: { method: 'GET', path: '/unaffected', items: '/items' },
            },
          ],
        },
      ],
    },
    ...(mode === 'supplied' || mode === 'identity-token' ? { memberToken: bearer } : {}),
    signIn: {
      origin: 'http://auth.test',
      email: 'member@test.invalid',
      password: 'password-secret',
      ...(mode === 'missing-key' ? {} : { website: { key, resource: 'https://api.rezics.test' } }),
    },
    browser: {
      newContext: async () => {
        throw new Error('browser unavailable');
      },
    } as unknown as Browser,
    fetch: (async (request: Request) => {
      const url = new URL(request.url);
      if (url.hostname === 'kernel.test') {
        nativePaths.push(url.pathname);
        if (url.pathname === '/unaffected') return Response.json({ items: [] });
        expect(request.headers.get('authorization')).toBe(`Bearer ${bearer}`);
        return url.pathname === '/v1/follows'
          ? Response.json({ code: 'forbidden', token: bearer }, { status: 403 })
          : Response.json({ feedItems: [], libraryEntries: [] });
      }
      issuerCalls++;
      if (url.pathname === '/signin') {
        expect(await request.json()).toEqual(signInRequestBody('member@test.invalid', 'password-secret'));
        return Response.json({}, { headers: { 'set-cookie': 'identity=cookie-secret; HttpOnly' } });
      }
      if (url.pathname === '/authorize') {
        expect(request.redirect).toBe('manual');
        expect(url.searchParams.get('client_id')).toBe('rezics-website');
        expect(url.searchParams.get('scope')).toBe(['openid', 'offline_access', ...scopes].join(' '));
        expect(url.searchParams.get('nonce')).toBeTruthy();
        expect(url.searchParams.get('resource')).toBe('https://api.rezics.test');
        expect(url.searchParams.get('code_challenge_method')).toBe('S256');
        expect(request.headers.get('cookie')).toBe('identity=cookie-secret');
        challenge = url.searchParams.get('code_challenge')!;
        if (mode === 'registration') return Response.json({ error: 'invalid_client' }, { status: 400 });
        const callback = new URL(mode === 'consent' ? 'http://auth.test/consent' : 'http://web.test/auth/callback');
        callback.searchParams.set(
          'state',
          mode === 'foreign-state' || mode === 'website-json-foreign' ? 'foreign' : url.searchParams.get('state')!,
        );
        callback.searchParams.set('code', 'code-secret');
        if (mode.startsWith('website-json')) return Response.json({ redirect: true, url: callback.href });
        return new Response(null, { status: 302, headers: { location: callback.href } });
      }
      expect(url.pathname).toBe('/token');
      if (request.headers.get('content-type') === 'application/json')
        return Response.json({ access_token: 'identity-only-secret' });
      const body = new URLSearchParams(await request.text());
      expect(body.get('grant_type')).toBe('authorization_code');
      expect(body.get('redirect_uri')).toBe('http://web.test/auth/callback');
      expect(body.get('resource')).toBe('https://api.rezics.test');
      expect(createHash('sha256').update(body.get('code_verifier')!).digest('base64url')).toBe(challenge);
      const [header, payload, signature] = body.get('client_assertion')!.split('.');
      expect(JSON.parse(Buffer.from(header!, 'base64url').toString())).toEqual({ alg: 'ES256', kid: key.kid });
      expect(JSON.parse(Buffer.from(payload!, 'base64url').toString())).toMatchObject({
        iss: 'rezics-website',
        sub: 'rezics-website',
        aud: 'http://auth.test',
      });
      expect(
        verify(
          'sha256',
          Buffer.from(`${header}.${payload}`),
          {
            key: publicKey,
            dsaEncoding: 'ieee-p1363',
          },
          Buffer.from(signature!, 'base64url'),
        ),
      ).toBe(true);
      return Response.json({ access_token: mode === 'missing-scope' ? 'identity-only-secret' : bearer });
    }) as typeof fetch,
    stdout: {
      write: (line) => {
        output.push(line);
      },
    },
    stderr: {
      write: (line) => {
        output.push(line);
      },
    },
  });
  const available = mode === 'website' || mode === 'website-json' || mode === 'supplied';
  const partial = mode === 'following-only';
  expect(nativePaths.toSorted()).toEqual(
    (available
      ? ['/v1/feedItems', '/v1/feedItems', '/v1/follows', '/v1/libraryEntries', '/unaffected']
      : partial
        ? ['/v1/feedItems', '/v1/follows', '/unaffected']
        : ['/unaffected']
    ).toSorted(),
  );
  expect(run.results.slice(0, 4).map((row) => row.evidence.nativeProbe)).toEqual(
    partial ? ['unrun', 'run', 'run', 'unrun'] : Array(4).fill(available ? 'run' : 'unrun'),
  );
  expect(run.defects).toBe(available || partial ? 1 : 0);
  expect(run.incomplete).toBe(true);
  if (!available && !partial) {
    expect(run.results.slice(0, 4).every((row) => row.class === 'UNAVAILABLE')).toBe(true);
    expect(run.results[0]!.evidence.unrun).toEqual({
      version: 1,
      reason: 'member-authority-unavailable',
      scopes: memberReadScopes(reads[0]!.native),
      probes: { native: 'unrun' },
    });
  }
  if (mode === 'supplied' || mode === 'identity-token') expect(issuerCalls).toBe(0);
  for (const secret of [bearer, 'cookie-secret', 'code-secret', 'password-secret', key.d!])
    expect(output.join('')).not.toContain(secret);
});
