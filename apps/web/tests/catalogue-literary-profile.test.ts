import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { releaseDigest, type Release } from '@rezics/definitions/contract';
import {
  literaryFields,
  literaryInitialItem,
  validateLiteraryItem,
  createLiteraryWork,
  createLiteraryReleaseReader,
  readLiteraryProfile,
  type LiteraryItem,
} from '../src/features/catalogue/literary-profile';
import { initialTerms } from '../src/features/catalogue/create-subject';
import { allowedCreateAuthority } from '../src/features/catalogue/identity-intake';
import {
  literaryFixture,
  literaryRelease,
  literaryWords,
  literaryWorkId,
  literaryCandidateId,
} from '../src/kernel/fake/catalogue-literary-profile';
import { stageFact, sealFacts, sendFacts, type FactResult } from '../src/features/catalogue/subject-facts';

const terms = (type = 'schema:Book') =>
  initialTerms(type, [
    { language: 'ja', label: '原語の作品名', description: '', aliases: '別名' },
    { language: 'en', label: 'An original literary work', description: 'Original description', aliases: '' },
  ]).item;

test('Book and book-series work editor uses actual released metadata native writes and current reader without fabricated grain or authority', async () => {
  const book = literaryFields(literaryRelease, 'schema:Book', 'en');
  expect(book.scalars).toContain('schema:wordCount');
  expect(book.scalars).toContain('rezics:chapterCount');
  expect(book.scalars).not.toContain('schema:numberOfPages');
  expect(book.scalars).not.toContain('schema:isbn');
  expect(book.scalars).not.toContain('schema:name');
  expect(book.relations).toEqual(expect.arrayContaining(['schema:author', 'wdt:P179', 'wdt:P7937']));
  const series = literaryFields(literaryRelease, 'schema:BookSeries', 'en');
  expect(series.scalars).toContain('wdt:P2635');
  expect(series.scalars).not.toContain('schema:wordCount');
  expect(series.scalars).not.toContain('rezics:chapterCount');
  expect(series.relations).toEqual(expect.arrayContaining(['schema:publisher', 'wdt:P1433']));
  expect(series.relations).not.toContain('schema:author');
  expect(literaryFields(literaryRelease, 'bf:Instance', 'en').scalars).toEqual([]);
  const item = literaryInitialItem(literaryRelease, terms(), [literaryWords], 'en');
  expect(item.errors).toEqual([]);
  expect(item.item.labels).toEqual({ ja: '原語の作品名', en: 'An original literary work' });
  expect(Object.keys(item.item.statements)).toEqual(['schema:wordCount']);
  const fixture = literaryFixture('uncertain');
  const command = { item: item.item, key: crypto.randomUUID() };
  expect(await fixture.transport.submit(command)).toEqual({ ok: false, reason: 'unavailable' });
  expect(fixture.calls.filter((call) => call.path === `/v1/subjects/${literaryWorkId}`)).toHaveLength(0);
  const gate = Promise.withResolvers<void>();
  fixture.holdNextCreatedRead(gate.promise);
  const result = await fixture.transport.submit(command);
  if (!result.ok) throw new Error('Expected a native acknowledgement');
  expect(result.id).toBe(literaryWorkId);
  expect(result.reader).toBeInstanceOf(Promise);
  const writes = fixture.calls.filter((call) => call.path === '/v1/subjects' && call.method === 'POST');
  expect(writes.map((call) => call.key)).toEqual([`"${command.key}"`, `"${command.key}"`]);
  expect(writes[0]!.body).toEqual(command.item);
  expect(fixture.receipts.size).toBe(1);
  gate.resolve();
  expect(await result.reader).toEqual({
    state: 'ready',
    href: `/en/subjects/${literaryWorkId}/an-original-literary-work`,
    identity: { id: literaryWorkId, type: 'schema:Book', label: 'An original literary work' },
  });
  expect(
    fixture.calls.filter((call) => call.method === 'GET' && call.path === `/v1/subjects/${literaryWorkId}`),
  ).toMatchObject([{ authorization: null, session: 'literary-write-session' }]);
  const parts = literaryInitialItem(
    literaryRelease,
    terms('schema:BookSeries'),
    [
      {
        ...literaryWords,
        property: { id: 'wdt:P2635' },
        value: { type: 'value', content: { amount: '+6', unit: 'http://www.wikidata.org/entity/Q1238720' } },
      },
    ],
    'en',
  );
  expect(parts.errors).toEqual([]);
  const pages: LiteraryItem = {
    ...item.item,
    statements: { 'schema:numberOfPages': [{ ...literaryWords, property: { id: 'schema:numberOfPages' } }] },
  };
  expect(validateLiteraryItem(literaryRelease, pages, 'en').length).toBeGreaterThan(0);
  const source = { ...item.item, source: { source: 'openlibrary' } };
  expect(validateLiteraryItem(literaryRelease, source, 'en').length).toBeGreaterThan(0);
  const closed = literaryFixture('reader-unavailable');
  const createdWithoutReader = await closed.transport.submit(command);
  if (!createdWithoutReader.ok) throw new Error('Expected a native acknowledgement despite the reader outage');
  expect(createdWithoutReader.id).toBe(literaryWorkId);
  expect(await createdWithoutReader.reader).toEqual({ state: 'unavailable' });
  const denied = literaryFixture('denied');
  expect(await denied.transport.submit(command)).toEqual({ ok: false, reason: 'denied' });
  const invalid = await createLiteraryWork(
    fixture.client,
    new Request('https://site.invalid/api'),
    {},
    { ...command, item: pages },
    'en',
  );
  expect(invalid.ok).toBe(false);
});

test('Literary create load reads released definitions independently of parent subject.create eligibility', async () => {
  const fixture = literaryFixture();
  const read = await fixture.transport.load();
  expect(read.ok).toBe(true);
  expect(fixture.calls.every((call) => call.method === 'GET' && call.path.startsWith('/v1/definitions/'))).toBe(true);
  expect(await fixture.transport.eligibility()).toEqual(allowedCreateAuthority);
  expect(fixture.calls.every((call) => call.path.startsWith('/v1/definitions/'))).toBe(true);
});

test('Literary create reuses an exact body while each request still observes current Definitions', async () => {
  const request = new Request('https://site.invalid/api', { method: 'POST' });
  const work = literaryFixture().publicRead();
  const item = literaryInitialItem(literaryRelease, terms(), [literaryWords], 'en').item;
  const command = { item, key: crypto.randomUUID() };
  const original = { digest: releaseDigest(literaryRelease), release: literaryRelease };
  const withdrawn: Release = structuredClone(literaryRelease);
  withdrawn.properties['schema:wordCount']!.labels = {};
  const successor = { digest: releaseDigest(withdrawn), release: withdrawn };
  let active = original;
  let head = 1;
  let activeStatus = 200;
  let sendWrongDigest = false;
  const calls: { origin: string; path: string; method: string; authorization: string | null }[] = [];
  const connect = (origin: string) =>
    createKernelClient(origin, {
      fetch: (async (input, init) => {
        const request = input instanceof Request ? input : new Request(String(input), init);
        const url = new URL(request.url);
        const path = decodeURIComponent(url.pathname);
        calls.push({
          origin: url.origin,
          path,
          method: request.method,
          authorization: request.headers.get('authorization'),
        });
        if (path === '/v1/definitions/active')
          return Response.json({ digest: active.digest, head }, { status: activeStatus });
        if (path === `/v1/definitions/releases/${active.digest}`)
          return Response.json(sendWrongDigest ? original : active);
        if (path === '/v1/subjects' && request.method === 'POST') {
          expect(request.headers.get('idempotency-key')).toBe(`"${command.key}"`);
          expect(await request.json()).toEqual(item);
          return Response.json(work, { status: 201, headers: { 'rezics-session-token': 'literary-write' } });
        }
        if (path === `/v1/subjects/${literaryWorkId}`) {
          expect(request.headers.get('rezics-session-token')).toBe('literary-write');
          return Response.json(work);
        }
        throw new Error(`Unexpected route ${path}`);
      }) as typeof fetch,
    });
  let origin = 'https://kernel-a.invalid';
  const readRelease = createLiteraryReleaseReader(() => origin);
  const submit = (draft = command, reader?: typeof readRelease) =>
    createLiteraryWork(connect(origin), request, {}, draft, 'en', 'Bearer contributor', reader);
  const definitionsCalls = () => calls.filter((call) => call.path.startsWith('/v1/definitions/'));
  const writes = () => calls.filter((call) => call.method === 'POST');

  expect(await readLiteraryProfile(connect(origin))).toMatchObject({ ok: true });
  const control = await submit();
  if (!control.ok) throw new Error('Expected a control acknowledgement');
  const controlReader = await control.reader;
  expect(definitionsCalls().map((call) => call.path)).toEqual([
    '/v1/definitions/active',
    `/v1/definitions/releases/${original.digest}`,
    '/v1/definitions/active',
    `/v1/definitions/releases/${original.digest}`,
  ]);
  calls.length = 0;

  expect(await readLiteraryProfile(connect(origin), undefined, undefined, readRelease)).toMatchObject({ ok: true });
  const result = await submit(command, readRelease);
  if (!result.ok) throw new Error('Expected an acknowledgement with release reuse');
  expect(result.id).toBe(control.id);
  expect(await result.reader).toEqual(controlReader);
  expect(definitionsCalls().map((call) => call.path)).toEqual([
    '/v1/definitions/active',
    `/v1/definitions/releases/${original.digest}`,
    '/v1/definitions/active',
  ]);
  expect(writes().map((call) => call.authorization)).toEqual(['Bearer contributor']);
  expect(calls.filter((call) => call.method === 'GET').every((call) => call.authorization === null)).toBe(true);

  calls.length = 0;
  activeStatus = 404;
  expect(await submit(command, readRelease)).toEqual({ ok: false, reason: 'unavailable' });
  expect(calls.map((call) => call.path)).toEqual(['/v1/definitions/active']);
  activeStatus = 200;

  calls.length = 0;
  active = successor;
  head++;
  sendWrongDigest = true;
  expect(await submit(command, readRelease)).toEqual({ ok: false, reason: 'unavailable' });
  sendWrongDigest = false;
  const retired = await submit(command, readRelease);
  expect(retired).toMatchObject({
    ok: false,
    reason: 'invalid',
    errors: [{ pointer: '/statements/schema:wordCount', code: 'unsupported' }],
    refreshDefinitions: true,
  });
  expect(definitionsCalls().map((call) => call.path)).toEqual([
    '/v1/definitions/active',
    `/v1/definitions/releases/${successor.digest}`,
    '/v1/definitions/active',
    `/v1/definitions/releases/${successor.digest}`,
  ]);
  expect(writes()).toHaveLength(0);

  calls.length = 0;
  origin = 'https://kernel-b.invalid';
  expect(await submit(command, readRelease)).toEqual(retired);
  expect(definitionsCalls()).toEqual([
    { origin, path: '/v1/definitions/active', method: 'GET', authorization: null },
    { origin, path: `/v1/definitions/releases/${successor.digest}`, method: 'GET', authorization: null },
  ]);
});

test('a cold Literary metadata read can finish while another request for the same body is held', async () => {
  const origin = 'https://kernel.invalid';
  const bundle = { digest: releaseDigest(literaryRelease), release: literaryRelease };
  const firstStarted = Promise.withResolvers<void>();
  const firstMayFinish = Promise.withResolvers<void>();
  let bodyReads = 0;
  const connect = () =>
    createKernelClient(origin, {
      fetch: (async (input) => {
        const request = input instanceof Request ? input : new Request(String(input));
        if (new URL(request.url).pathname === '/v1/definitions/active')
          return Response.json({ digest: bundle.digest, head: 1 });
        if (++bodyReads === 1) {
          firstStarted.resolve();
          await firstMayFinish.promise;
        }
        return Response.json(bundle);
      }) as typeof fetch,
    });
  const readRelease = createLiteraryReleaseReader(() => origin);
  const load = () => readLiteraryProfile(connect(), undefined, undefined, readRelease);
  const first = load();
  try {
    await firstStarted.promise;
    expect(await load()).toMatchObject({ ok: true });
    expect(bodyReads).toBe(2);
    expect(await load()).toMatchObject({ ok: true });
    expect(bodyReads).toBe(2);
  } finally {
    firstMayFinish.resolve();
    await first;
  }
});

test('Literary corrections retain untouched evidence and exact per-field keys while proposals remain separate from current reading', async () => {
  const fixture = literaryFixture('ready', 'en', 'schema:Book', true);
  const read = await fixture.facts.read();
  if (!read.ok) throw new Error('Expected current native reading');
  const baseline = structuredClone(read.public);
  const selected = read.public.subject.statements['schema:wordCount']![0]!;
  const words = stageFact(read, 'schema:wordCount', selected.id)!;
  const language = stageFact(read, 'schema:inLanguage', null)!;
  words.statement.value = { type: 'value', content: { amount: '+13000', unit: '1' } };
  language.statement.value = { type: 'value', content: 'ja' };
  language.statement.references = structuredClone(literaryWords.references);
  const drafts = sealFacts(literaryWorkId, literaryRelease, [words, language]);
  expect(drafts[0]!.statement.references).toEqual(literaryWords.references);
  const results = new Map<string, FactResult>();
  await sendFacts(
    drafts,
    async (command) => {
      if (command.statement.property.id === 'schema:inLanguage') throw new Error('Response lost');
      return fixture.facts.propose(command);
    },
    (property, result) => results.set(property, result),
  );
  expect(results.get('schema:wordCount')).toMatchObject({
    ok: true,
    kind: 'proposed-awaiting-review',
    candidate: literaryCandidateId,
  });
  expect(results.get('schema:inLanguage')).toEqual({ ok: false, reason: 'uncertain' });
  const retained = drafts.map((draft) => ({ ...draft, result: results.get(draft.property) }));
  const replay = sealFacts(literaryWorkId, literaryRelease, retained);
  expect(replay[1]!.command).toEqual(drafts[1]!.command);
  await sendFacts(replay, fixture.facts.propose, (property, result) => results.set(property, result));
  const proposals = fixture.calls.filter((call) => call.path.endsWith('/candidates') && call.method === 'POST');
  expect(proposals).toHaveLength(2);
  expect(proposals[0]!.body).toEqual({ statement: drafts[0]!.statement });
  expect(proposals[1]!.key).toBe(JSON.stringify(drafts[1]!.command!.key));
  expect(fixture.publicRead()).toEqual(baseline);
});
