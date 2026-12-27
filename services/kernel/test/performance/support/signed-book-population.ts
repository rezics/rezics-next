import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import type { Subject } from '../../../../../specs/semantic-driver.ts';
import { RATE_LIMIT_V1 } from '../../../src/access/write-rate-budgets.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import { readBookReadiness } from '../../../src/search/book-readiness.ts';
import { assertCompleteSearch, exactSearchWindow } from '../../../src/search/complete-search.ts';
import { readIdentityIndexIncarnation } from '../../../src/search/identity-epoch-participant-physical.ts';
import { discoveryIndexName, discoveryIndexUuid } from '../../../src/search/indices.ts';
import type { OpenSearch } from '../../../src/search/opensearch.ts';
import type { SemanticOutcomeDriver } from '../../semantic/outcome-driver.ts';

type Account = Awaited<ReturnType<SemanticOutcomeDriver['fixtures']['person']>>;
type Input<Writer> = {
  writers: readonly Writer[];
  count: number;
  keyPrefix: string;
  keywordId?: string;
};

// Capture actual storage, including the narrow route indexes that can hold a whole small population on one leaf.
const owners = [
  'core.receipt',
  'core.record_history_source_set',
  'core.record_history_source_set_copy',
  'editorial.write_basis',
  'access.resource_initialization',
  'access.resource_role_grant',
  'semantic.subject',
  'semantic.revision',
  'semantic.identity_epoch_mapping',
  'semantic.identity_epoch_group',
  'semantic.identity_epoch_original',
  'semantic.identity_epoch_dirty',
  'semantic.record_source_set',
  'semantic.record_source_set_member',
  'semantic.fact',
  'semantic.term_head',
  'semantic.erasure_source_commit',
  'semantic.erasure_locator',
  'semantic.erasure_source_record',
  'semantic.subject_page_publication',
];

async function inventory(pool: Pool) {
  const counts = owners.map((name) => `SELECT '${name}'::regclass AS owner,count(*)::float8 AS rows FROM ${name}`);
  return (
    await pool.query<{ owner: string; rows: number; heapBlocks: number; indexes: Record<string, number> }>(
      `WITH population AS (${counts.join(' UNION ALL ')})
     SELECT p.owner::text, p.rows, pg_relation_size(p.owner)/current_setting('block_size')::float8 AS "heapBlocks",
       (SELECT jsonb_object_agg(i.indexrelid::regclass::text,pg_relation_size(i.indexrelid)/current_setting('block_size')::int)
        FROM pg_index i WHERE i.indrelid=p.owner AND i.indisvalid) AS indexes
     FROM population p ORDER BY p.owner::text`,
    )
  ).rows;
}

const label = (ordinal: number) => 'Alpine field notes ' + (ordinal + 1);

/** Setup only. Both the installed harness and diagnostic use the ordinary signed write, including Access and rate limits. */
export async function seedSignedBooks<Writer>(
  native: {
    pool: Pool;
    send(writer: Writer, key: string, body: object): Promise<{ status: number; body: { subject?: unknown } }>;
  },
  { writers, count, keyPrefix, keywordId, width = 1 }: Input<Writer> & { width?: number },
) {
  if (!writers.length || !keyPrefix || !Number.isSafeInteger(count) || count < 1)
    throw new RangeError('Signed population requires writers, a key prefix and a positive count');
  if (!Number.isSafeInteger(width) || width < 1 || width > Math.min(writers.length, count, 6))
    throw new RangeError('Signed population requires one distinct writer per active request');
  if (width > 1 && new Set(writers).size !== writers.length)
    throw new RangeError('Concurrent population cannot share writers');
  const { bookJourneyCreateStatements } = (await import(
    new URL('../../../../../scripts/performance/book-journey.js', import.meta.url).href
  )) as { bookJourneyCreateStatements(input: { tag: string; minimumWordCount: number }): object };
  const budget = RATE_LIMIT_V1['new-account'].write;
  const recent = new Map<Writer, number[]>();
  const start = performance.now();
  async function create(ordinal: number, type: string, en: string, statements?: object) {
    const writer = writers[(ordinal + 1) % writers.length]!;
    const sent = recent.get(writer) ?? [];
    if (sent.length === budget.maximum) {
      const remaining = sent.shift()! + budget.seconds * 1000 - performance.now();
      if (remaining > 0) await Bun.sleep(Math.ceil(remaining));
    }
    const response = await native.send(writer, keyPrefix + '-' + (ordinal + 1), { type, labels: { en }, statements });
    sent.push(performance.now());
    recent.set(writer, sent);
    if (response.status !== 201)
      throw new Error('Signed population at ordinal ' + ordinal + ' returned HTTP ' + response.status);
    const subject = response.body.subject as Subject | undefined;
    if (
      !subject ||
      subject.type !== type ||
      subject.labels.en !== en ||
      subject.revision !== 1 ||
      routeOf(subject.id) === null
    )
      throw new Error('Signed population returned a different original');
    return subject;
  }
  const tag = keywordId ?? (await create(-1, 'skos:Concept', 'Alpine journals')).id;
  const words = 100002;
  const statements = bookJourneyCreateStatements({ tag, minimumWordCount: words });
  const ids: string[] = [];
  async function submit(i: number) {
    const book = await create(i, 'schema:Book', label(i), statements);
    const keyword = book.statements['schema:keywords'];
    const quantity = book.statements['schema:wordCount'];
    const value = quantity?.[0]?.value.content;
    if (
      keyword?.length !== 1 ||
      keyword[0]?.value.content !== tag ||
      quantity?.length !== 1 ||
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      value.amount !== '+' + words ||
      value.unit !== '1'
    )
      throw new Error('Signed population lost the keyword or quantity');
    return book.id;
  }
  for (let i = 0; i < count; i += width) {
    const jobs = await Promise.allSettled(
      Array.from({ length: Math.min(width, count - i) }, (_, offset) => submit(i + offset)),
    );
    for (const value of jobs) {
      if (value.status === 'rejected') throw value.reason;
      ids.push(value.value);
    }
    if (width > 1 && ids.length % 500 === 0)
      console.info('Capacity intake receipts', ids.length, Math.round(performance.now() - start));
  }
  if (new Set(ids).size !== count) throw new Error('Signed population reused an original');
  const writes = performance.now();
  await native.pool.query('ANALYZE');
  const analyzed = performance.now();
  return {
    ids,
    keywordId: tag,
    writeMs: Math.round(writes - start),
    analyzeMs: Math.round(analyzed - writes),
    stats: await inventory(native.pool),
  };
}

export function seedSignedBookPopulation(driver: SemanticOutcomeDriver, input: Input<Account>) {
  const { fixtures } = driver;
  return seedSignedBooks(
    {
      pool: fixtures.pool,
      async send(writer, key, body) {
        await fixtures.renewCredential(writer, 10000);
        return fixtures.send(writer, 'POST', '/v1/subjects', body, { 'Idempotency-Key': JSON.stringify(key) });
      },
    },
    input,
  );
}

/** An active catalogue grows through the deployed HTTP listener using the ordinary writer budget. */
export async function seedLiveBookPopulation(
  driver: SemanticOutcomeDriver,
  origin: string,
  input: Input<Account>,
  width: number,
) {
  const { fixtures } = driver;
  const timings: number[] = [];
  const endpoint = new URL('/v1/subjects', origin);
  const result = await seedSignedBooks(
    {
      pool: fixtures.pool,
      async send(writer, key, body) {
        await fixtures.renewCredential(writer, 10_000);
        const started = performance.now();
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + writer.bearer,
            'Content-Type': 'application/json',
            'Idempotency-Key': JSON.stringify(key),
          },
          body: JSON.stringify(body),
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        });
        const data = (await response.json()) as { subject?: { id: string } };
        timings.push(performance.now() - started);
        if (
          response.status === 201 &&
          (!data.subject || response.headers.get('Location') !== '/v1/subjects/' + data.subject.id)
        )
          throw new Error('Missing created original location');
        return { status: response.status, body: data };
      },
    },
    { ...input, width },
  );
  timings.sort((a, b) => a - b);
  return {
    ...result,
    receipts: {
      count: timings.length,
      p95Ms: timings[Math.ceil(0.95 * timings.length) - 1]!,
      maxMs: timings.at(-1)!,
    },
  };
}

/** Run after the normal worker/readiness barrier and before timing. Never credit an unindexed seed. */
export async function verifySignedBookPublication(
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  ids: readonly string[],
) {
  if (!ids.length || new Set(ids).size !== ids.length) throw new Error('Missing or repeated signed population');
  const current = async () => {
    const state = await readBookReadiness(pool, search, prefix, Date.now() + 5000);
    if (state.status !== 'ready') throw new Error('Book view is not ready to certify the signed population');
    return state;
  };
  const publisher = await import(
    new URL('../../../../../scripts/performance/product-publication.mjs', import.meta.url).href
  );
  const consumers = await import('../../../src/search/consumer-name.ts');
  const placement = async () => {
    const lanes = await publisher.targets(pool, prefix, consumers);
    if (!lanes.subject || !lanes.discovery) throw new Error('Unsettled catalogue generation');
    const discovery = discoveryIndexName(prefix, lanes.discovery.generation);
    const [subjectUuid, discoveryUuid] = await Promise.all([
      readIdentityIndexIncarnation(search, lanes.subject.indexName),
      discoveryIndexUuid(search, discovery),
    ]);
    if (lanes.subject.uuid !== subjectUuid || lanes.discovery.uuid !== discoveryUuid)
      throw new Error('Unexpected catalogue index incarnation');
    return lanes;
  };
  const { wireId } = await import(
    new URL('../../../../../scripts/performance/book-publication-observer.mjs', import.meta.url).href
  );
  const targets = await placement();
  const before = await current();
  const index = discoveryIndexName(prefix, before.generation);
  if (before.generation !== targets.discovery.generation)
    throw new Error('Current Discovery differs from the checked generation');
  for (let i = 0; i < ids.length; i += 128) {
    const batch = ids.slice(i, i + 128);
    for (const lane of ['discovery', 'subject'] as const) {
      const physical = lane === 'subject' ? targets.subject.indexName : index;
      const expected = new Map(batch.map((id, j) => [id, label(i + j)]));
      const { body, status } = await search.request<{
        _shards: { total: number };
        hits: {
          total: unknown;
          hits: {
            _index: string;
            _id: string;
            _version: number;
            _source: {
              id: string;
              names: string[];
              partition: number;
              type?: string;
              owner?: string;
              kind?: string;
              source_position?: string;
            };
          }[];
        };
      }>('POST', '/' + physical + '/_search', {
        size: batch.length,
        track_total_hits: true,
        version: true,
        _source: ['id', 'names', 'partition', 'type', 'owner', 'kind', 'source_position'],
        query:
          lane === 'subject'
            ? { ids: { values: batch } }
            : {
                bool: {
                  filter: [
                    { term: { owner: 'semantic' } },
                    { term: { kind: 'schema:Book' } },
                    { terms: { id: batch } },
                  ],
                },
              },
      });
      assertCompleteSearch(body);
      if (status !== 200 || !body._shards.total || !exactSearchWindow(body.hits.total, batch.length))
        throw new Error('Incomplete indexed Book population');
      for (const { _id, _index, _version, _source: source } of body.hits.hits) {
        const title = expected.get(source.id);
        const route = routeOf(source.id);
        if (
          _index !== physical ||
          _id !== wireId(lane, source.id) ||
          route === null ||
          source.partition !== partitionOf(route) ||
          !Number.isSafeInteger(_version) ||
          _version < 1 ||
          (lane === 'subject'
            ? source.type !== 'schema:Book'
            : source.owner !== 'semantic' ||
              source.kind !== 'schema:Book' ||
              String(source.source_position) !== String(_version)) ||
          !title ||
          !Array.isArray(source.names) ||
          !source.names.includes(title)
        )
          throw new Error('Unexpected indexed Book in ' + lane);
        expected.delete(source.id);
      }
      if (expected.size) throw new Error('Signed Book is missing from ' + lane);
    }
  }
  const after = await current();
  if (
    after.generation !== before.generation ||
    after.releaseHead !== before.releaseHead ||
    after.releaseDigest !== before.releaseDigest
  )
    throw new Error('Book generation changed during signed population verification');
  if (!isDeepStrictEqual(await placement(), targets)) throw new Error('Catalogue changed during checks');
  return {
    registration: targets,
    proof: { generation: after.generation, subjectGeneration: targets.subject.generation, confirmed: ids.length },
  };
}
