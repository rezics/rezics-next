import { afterAll, beforeAll, expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { createPool, withBoundedReadConnection } from '../../src/database/pool.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { checkHits } from '../../src/search/disclosure/check.ts';
import { createCurrentTextMatcher, CURRENT_TEXT_LIMITS } from '../../src/search/disclosure/current-text.ts';
import { analyzeInstalledMany, requireDevelopmentAnalyzer } from '../../src/search/engine-analysis.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import {
  createSubjectIndex,
  readSubjectIndexUuid,
  subjectAlias,
  subjectGenerations,
  subjectIndexName,
} from '../../src/search/indices.ts';
import { subjectPartition } from '../../src/search/source.ts';
import { terminalProfileQuery } from '../../src/search/terminal-postings.ts';
import { parseText } from '../../src/search/text.ts';
import type { HttpResponse, Subject } from '../../../../specs/semantic-driver.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import { captureForegroundEngineRequests } from './support/composed-page-cost.ts';
import { readPublicationJobs } from './support/outcome-worker.ts';
import {
  createReleasedDiscoveryFixture,
  discoveryKey,
  type CreatedSubject,
  type ReleasedDiscoveryFixture,
} from '../support/released-discovery.ts';

let fixture: ReleasedDiscoveryFixture;
let pool: Pool;
const search = createOpenSearch(process.env.OPENSEARCH_URL!);
const cap = CURRENT_TEXT_LIMITS.scanBytes;
const label = 'capanchor';
const late = 'zebralate quartzsignal';
const languages = ['de', 'en', 'es', 'fr', 'it'];

// Every alias is legal native text (under 250 characters, at most 32 per language).
// Multibyte filler makes the boundary a UTF-8 byte boundary rather than a character count.
function terms(field: 'alias' | 'description') {
  const aliases: Record<string, string[]> = {};
  for (let index = 0; index < 129; index++)
    (aliases[languages[Math.floor(index / 32)]!] ??= []).push(`${String(index).padStart(3, '0')}${'界'.repeat(82)}x`);
  const used =
    2 +
    Buffer.byteLength(label) +
    Object.entries(aliases).reduce(
      (sum, [language, values]) =>
        sum + values.reduce((bytes, value) => bytes + Buffer.byteLength(language + value), 0),
      0,
    );
  const tail = late + ' ' + 'x'.repeat(cap - used - 3 - late.length);
  if (field === 'alias') aliases.zh = [tail];
  return { labels: { en: label }, aliases, descriptions: field === 'description' ? { en: tail } : {}, tail };
}

beforeAll(async () => {
  fixture = await createReleasedDiscoveryFixture({
    version: 1,
    search: 'native',
    kernelPool(url) {
      const database = createPool(url);
      // The fixture then creates the instrumented publisher pool. Trace the initial serving pool.
      pool ??= database;
      return database;
    },
  });
  await fixture.setup.openFeatures(['search', 'search_advanced']);
  await requireDevelopmentAnalyzer(search);
}, 120_000);
afterAll(async () => {
  if (fixture) await fixture.close();
}, 180_000);

function status(response: HttpResponse, expected: number) {
  expect(response.status, JSON.stringify(response.body)).toBe(expected);
  return response;
}
async function ready(
  body: unknown,
  expectedIds?: readonly string[],
  deadline = Date.now() + (expectedIds ? 240_000 : 60_000),
): Promise<HttpResponse> {
  for (;;) {
    const response = await fixture.request('anonymous', 'POST', '/v1/subjects:search', body);
    if (response.status === 200) {
      const subjects = response.body.subjects as { id: string }[];
      if (
        !expectedIds ||
        (subjects.length === expectedIds.length && subjects.every(({ id }, i) => id === expectedIds[i]))
      )
        return response;
    } else {
      status(response, 503);
      assert(typeof response.body.code === 'string');
      expect(['index_not_ready', 'semantic_not_ready']).toContain(response.body.code);
      expect(response.body).not.toHaveProperty('subjects');
    }
    if (Date.now() >= deadline) throw new Error(`Current Search never became ready: ${JSON.stringify(response.body)}`);
    await Bun.sleep(100);
  }
}

// A refusal before analysis is a failing witness, even if it has the expected HTTP status.
async function analyzedRefusal(index: string, request: () => Promise<HttpResponse>) {
  const gate = fixture.search!.barrier({ phase: 'request', method: 'POST', path: `/${index}/_analyze` });
  const response = request();
  try {
    await Promise.race([
      gate.reached,
      response.then(() => {
        throw new Error('Request returned before current analysis');
      }),
    ]);
  } finally {
    gate.release();
  }
  const result = status(await response, 503);
  expect(result.body.code).toBe('index_not_ready');
  for (const key of ['subjects', 'facets', 'kinds', 'next', 'total', 'count'])
    expect(result.body).not.toHaveProperty(key);
}

test('mounted Catalogue reuses current public Book text without another Analyze request', async () => {
  const sharedLabel = 'cataloguewarmtext';
  async function createBook() {
    const made = await fixture.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:Book', labels: { en: sharedLabel } },
      discoveryKey(),
    );
    return status(made, 201).body.subject as Subject;
  }
  const firstBook = await createBook();
  const secondBook = await createBook();
  const ids = [firstBook.id, secondBook.id].sort();
  const query = { text: sharedLabel, filter: { type: { in: ['schema:Book'] } }, sort: 'id', limit: 10 };
  const first = await ready(query, ids);
  const rows = first.body.subjects as { id: string; type: string; labels: Record<string, string> }[];
  expect(rows.map(({ id, type, labels }) => ({ id, type, labels }))).toEqual(
    ids.map((id) => ({ id, type: 'schema:Book', labels: { en: sharedLabel } })),
  );
  expect(first.body.next).toBeNull();

  const { active } = await subjectGenerations(search, fixture.search!.indexPrefix);
  assert(active !== null);
  const index = subjectIndexName(fixture.search!.indexPrefix, active);
  const repeatGate = fixture.search!.barrier({ phase: 'request', method: 'POST', path: `/${index}/_analyze` });
  const repeat = fixture.request('anonymous', 'POST', '/v1/subjects:search', query);
  try {
    const warm = await Promise.race([
      repeat,
      repeatGate.reached.then(() => {
        throw new Error('Repeated Catalogue Search reanalyzed verified text');
      }),
    ]);
    expect(status(warm, 200).body.subjects).toEqual(rows);
    expect(warm.body.next).toBeNull();
  } finally {
    repeatGate.release();
    await repeat;
  }
}, 300_000);

test('mounted terminal Catalogue reuses the opening alias and release and rejects an alias change before FINAL', async () => {
  const deadline = Date.now() + 240_000;
  const title = 'catalogueopeningwitness';
  const created = status(
    await fixture.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:Book', labels: { en: title } },
      discoveryKey(),
    ),
    201,
  ).body.subject as Subject;
  const query = { text: title, sort: 'relevance', limit: 1, languages: ['en'] };
  const read = () => fixture.request('anonymous', 'POST', '/v1/subjects:search', query);
  const prefix = fixture.search!.indexPrefix;
  // Wait for the ordinary worker's sealed publication and this exact indexed Subject before trying the terminal query.
  async function publishedSubject() {
    let last: unknown;
    while (Date.now() < deadline) {
      const jobs = await withBoundedReadConnection(pool, deadline, (client) => readPublicationJobs(client, prefix));
      const subjects = jobs.filter(({ family }) => family === 'subjects');
      last = subjects.map(({ generation, phase, home, source_sealed }) => ({ generation, phase, home, source_sealed }));
      const job = subjects.find(
        (entry) =>
          entry.phase === 'active' &&
          entry.meaning_digest === fixture.release.digest &&
          entry.fenced_pass &&
          !entry.fenced &&
          entry.source_sealed &&
          entry.source_ack_after === 4096,
      );
      if (job) {
        const { active, generations } = await subjectGenerations(search, prefix);
        if (
          active !== null &&
          job.generation === String(active) &&
          job.physical_target === subjectIndexName(prefix, active)
        ) {
          const index = job.physical_target;
          const [uuid, count] = await Promise.all([
            readSubjectIndexUuid(search, prefix, active),
            search.request<{ count: number; _shards: { failed: number } }>('POST', `/${index}/_count`, {
              query: { ids: { values: [created.id] } },
            }),
          ]);
          last = { active, uuid, expectedUuid: job.native_incarnation, count: count.body.count };
          if (
            uuid === job.native_incarnation &&
            count.status === 200 &&
            count.body._shards.failed === 0 &&
            count.body.count === 1
          )
            return { index, generations };
        } else last = { active, publishedGeneration: job.generation, target: job.physical_target };
      }
      await Bun.sleep(Math.min(250, Math.max(0, deadline - Date.now())));
    }
    throw new Error(`Terminal Catalogue publication did not settle: ${JSON.stringify(last)}`);
  }
  const { index, generations } = await publishedSubject();
  expect((await search.request('POST', `/${index}/_flush`)).status).toBe(200);
  const first = await ready(query, [created.id], deadline);
  expect(first.body.next).toBeNull();

  const resolve = `GET /_resolve/index/${prefix}subjects*`;
  const trace = observeSql(pool);
  let mappingStart: number | undefined;
  let terminalStart: number | undefined;
  const warm = await captureForegroundEngineRequests(read, ({ path }) => {
    if (path === `/${index}`) mappingStart ??= trace.records.length;
    if (path === `/${index}/_stats/docs,refresh`) terminalStart ??= trace.records.length;
  }).finally(() => trace.close());
  expect(status(warm.value, 200).body.subjects).toEqual(first.body.subjects);
  expect(warm.value.body.next).toBeNull();
  assert(mappingStart !== undefined && terminalStart !== undefined && terminalStart <= mappingStart);
  const sql = trace.records.map(({ statement }) => statement);
  const releaseRead = (statement: string) =>
    statement.includes('SELECT digest, head\nFROM semantic.definition_activation');
  // Other stages read Definitions for their own decisions. The terminal opening reuses this request's body.
  expect(sql.slice(0, terminalStart).some(releaseRead)).toBe(true);
  expect(sql.slice(terminalStart, mappingStart).some(releaseRead)).toBe(false);
  expect(sql.slice(mappingStart).some(releaseRead)).toBe(true);
  expect(sql.filter((statement) => statement.startsWith('/* semantic.terminal-population */'))).toHaveLength(2);
  expect(warm.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
    resolve,
    `GET /${index}/_stats/docs,refresh`,
    `GET /${index}`,
    `POST /${index}/_mtermvectors`,
    `POST /${index}/_search`,
    `GET /${index}/_stats/docs,refresh`,
    resolve,
    `GET /${index}/_settings`,
  ]);
  expect(warm.requests.filter(({ profile }) => profile)).toEqual([
    { method: 'POST', path: `/${index}/_search`, profile: true },
  ]);

  const replacement = Math.max(...generations) + 1;
  const alternate = subjectIndexName(prefix, replacement);
  const alias = subjectAlias(prefix);
  await createSubjectIndex(search, prefix, replacement);
  const switchAlias = (from: string, to: string) =>
    search.request('POST', '/_aliases', {
      actions: [{ remove: { index: from, alias } }, { add: { index: to, alias } }],
    });
  const params = new URLSearchParams({
    allow_partial_search_results: String(terminalProfileQuery.allow_partial_search_results),
    filter_path: terminalProfileQuery.filter_path,
  });
  let switched = false;
  const gate = fixture.search!.barrier({ phase: 'response', method: 'POST', path: `/${index}/_search?${params}` });
  const response = captureForegroundEngineRequests(read);
  try {
    await Promise.race([
      gate.reached,
      response.then(() => {
        throw new Error('Catalogue did not reach the terminal rank');
      }),
    ]);
    switched = (await switchAlias(index, alternate)).status === 200;
    expect(switched).toBe(true);
    gate.release();
    const stale = await response;
    expect(status(stale.value, 409).body.code).toBe('search_restart_required');
    expect(stale.value.body).not.toHaveProperty('subjects');
    expect(stale.requests.at(-1)).toEqual({ method: 'GET', path: `/_resolve/index/${prefix}subjects*` });
  } finally {
    gate.release();
    await response.catch(() => {});
    try {
      if (switched) expect((await switchAlias(alternate, index)).status).toBe(200);
    } finally {
      await search.request('DELETE', `/${alternate}`);
    }
  }
}, 300_000);

test('a settled count correction restores titles, suggestions and All books only on fresh reads', async () => {
  const deadline = Date.now() + 240_000;
  const title = 'cataloguecountwitness';
  const property = 'rezics:chapterCount';
  const count = (amount: number) => ({
    property: { id: property },
    value: { type: 'value', content: { amount: '+' + amount, unit: '1' } },
    references: [],
  });
  const created = status(
    await fixture.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:Book', labels: { en: title }, statements: { [property]: [count(90)] } },
      discoveryKey(),
    ),
    201,
  ).body.subject as Subject;
  const query = { text: title, filter: { type: { in: ['schema:Book'] } }, sort: 'relevance', limit: 20 };
  await ready(query, [created.id], deadline);

  async function correct(expectedCandidate: string, amount: number) {
    const result = await fixture.request(
      'editor',
      'PATCH',
      `/v1/subjects/${created.id}/counts`,
      { property, expectedCandidate, statement: count(amount) },
      discoveryKey(),
    );
    const candidate = status(result, 200).body.candidate;
    assert(typeof candidate === 'string');
    return candidate;
  }
  function finalPopulation(trace: ReturnType<typeof observeSql>) {
    const closing = trace.records
      .filter(({ statement }) => statement.startsWith('/* semantic.terminal-population */'))
      .at(-1);
    assert(closing && closing.parameters.length === 10 && typeof closing.parameters[8] === 'string');
    expect(closing.parameters[6]).toContain(created.id);
    expect(closing.parameters[9]).toContain(created.id);
    return closing;
  }
  async function freshRead() {
    const trace = observeSql(pool);
    await ready(query, [created.id], deadline).finally(() => trace.close());
    return finalPopulation(trace);
  }
  const first = await correct(created.statements[property]![0]!.id, 120);
  const before = await freshRead();
  await correct(first, 121);
  const after = await freshRead();

  // The correction is already settled. A fresh unfiltered prefix must complete
  // on its own terminal ranking, without waiting for another publication.
  const prefixTrace = observeSql(pool);
  const suggested = await fixture
    .request('anonymous', 'GET', '/v1/subjects:suggest?q=cataloguecountwit&limit=1')
    .finally(() => prefixTrace.close());
  expect(status(suggested, 200).body.subjects).toEqual([expect.objectContaining({ id: created.id })]);
  const prefix = finalPopulation(prefixTrace);

  // All books opens a separate, publication-attached PIT. Its all-key check
  // must also accept the current original with a count outside this predicate.
  const catalogueTrace = observeSql(pool);
  const catalogue = await ready(
    { filter: query.filter, descriptions: true, languages: ['en'], sort: 'name', limit: 20 },
    undefined,
    deadline,
  ).finally(() => catalogueTrace.close());
  expect((catalogue.body.subjects as Subject[]).map(({ id }) => id)).toContain(created.id);
  const sealed = catalogueTrace.records
    .filter(({ statement }) => statement.startsWith('/* semantic.privacy-final */'))
    .at(-1);
  assert(sealed && sealed.parameters.length === 8 && typeof sealed.parameters[6] === 'string');

  // Keep the same registration and current physical copy for both readers.
  // A completed second edit may serve a fresh START but cannot renew the first one.
  await withReadTransaction(
    pool,
    async (client) => {
      for (const read of [after, prefix]) {
        const recheck = async (opening: unknown, raw = read.parameters[9]) => {
          const values = [...read.parameters];
          values[8] = opening;
          values[9] = raw;
          return (await client.query(read.statement, values)).rowCount;
        };
        expect(await recheck(read.parameters[8])).toBe(1);
        expect(await recheck(before.parameters[8])).toBe(0);
        expect(await recheck(read.parameters[8], [])).toBe(0);
      }
    },
    deadline,
  );
}, 300_000);

test('native current text keeps cap-plus-one uncertainty through disclosure, Search continuation and prefix', async () => {
  const records: { subject: CreatedSubject; field: 'alias' | 'description'; input: ReturnType<typeof terms> }[] = [];
  for (const field of ['alias', 'description'] as const) {
    const input = terms(field);
    const created = status(
      await fixture.request(
        'editor',
        'POST',
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: input.labels,
          aliases: input.aliases,
          descriptions: input.descriptions,
        },
        discoveryKey(),
      ),
      201,
    ).body.subject as Subject;
    records.push({ subject: { id: created.id, release: created.release, revision: created.revision }, field, input });
  }
  await fixture.catchUp(records.map(({ subject }) => subject));
  const prefix = fixture.search!.indexPrefix;
  const { active } = await subjectGenerations(search, prefix);
  assert(active !== null);
  const index = subjectIndexName(prefix, active);
  const source = subjectSource(pool);
  const observed: string[] = [];
  const matcher = createCurrentTextMatcher(async (analyzer, texts) => {
    observed.push(...texts);
    return analyzeInstalledMany(search, index, { analyzer, text: texts });
  });
  const current = async (subject: CreatedSubject) => {
    const snapshot = await source.read(subjectPartition(subject.id), [subject.id]);
    assert(snapshot.subjects.length === 1);
    return snapshot.subjects[0]!;
  };
  for (const { subject } of records) {
    const native = await current(subject);
    const bytes = [...native.labels, ...native.aliases, ...native.descriptions].reduce(
      (sum, value) => sum + Buffer.byteLength(value.language + value.value),
      0,
    );
    expect(bytes).toBe(cap);
    expect(await matcher.matchesText(native, parseText('zebralate'))).toBe(true);
    expect(await matcher.matchesText(native, parseText('"zebralate quartzsignal"'))).toBe(true);
    expect(await matcher.matchesText(native, parseText('neverpresent'))).toBe(false);
  }
  expect(await matcher.matchesPrefix(await current(records[0]!.subject), 'zebral')).toBe(true);
  const first = await ready({ text: 'zebralate', sort: 'id', limit: 1 });
  assert(typeof first.body.next === 'string');
  const suggested = status(await fixture.request('anonymous', 'GET', '/v1/subjects:suggest?q=zebral'), 200);
  expect(suggested.body.subjects).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: records[0]!.subject.id })]),
  );

  await fixture.search!.indexing('paused');
  for (const { subject, field, input } of records) {
    status(
      await fixture.request(
        'editor',
        'PATCH',
        `/v1/subjects/${subject.id}/terms`,
        field === 'alias' ? { aliases: { zh: [input.tail + 'x'] } } : { descriptions: { en: input.tail + 'x' } },
        { ...discoveryKey(), 'If-Match': `"${subject.revision}"` },
      ),
      200,
    );
    const native = await current(subject);
    expect(
      [...native.labels, ...native.aliases, ...native.descriptions].reduce(
        (sum, value) => sum + Buffer.byteLength(value.language + value.value),
        0,
      ),
    ).toBe(cap + 1);
    const hit = {
      id: native.id,
      partition: subjectPartition(native.id),
      securityRevision: native.securityRevision,
      matched: [],
    };
    observed.length = 0;
    for (const query of ['zebralate', '"zebralate quartzsignal"', '-zebralate']) {
      const checked = await checkHits(source, [hit], new Map(), {
        currentText: (value) => matcher.matchesText(value, parseText(query)),
      });
      expect(checked.passed).toEqual([]);
      expect(checked.textRejected).toBe(true);
    }
    expect(observed).not.toContain(input.tail + 'x');
    expect(await matcher.matchesText(native, parseText('capanchor | zebralate'))).toBe(true);
    expect(await matcher.matchesText(native, parseText('-capanchor zebralate'))).toBe(false);
    const checkedPrefix = await checkHits(source, [hit], new Map(), {
      currentText: (value) => matcher.matchesPrefix(value, 'zebral'),
    });
    expect(checkedPrefix.passed).toEqual([]);
    expect(checkedPrefix.textRejected === true).toBe(field === 'alias');
  }
  for (const body of [
    { text: 'zebralate' },
    { text: parseText('"zebralate quartzsignal"') },
    { text: parseText('capanchor -neverpresent') },
    { text: 'zebralate', sort: 'id', limit: 1, cursor: first.body.next },
  ])
    await analyzedRefusal(index, () => fixture.request('anonymous', 'POST', '/v1/subjects:search', body));
  await analyzedRefusal(index, () => fixture.request('anonymous', 'GET', '/v1/subjects:suggest?q=zebral'));
}, 180_000);
