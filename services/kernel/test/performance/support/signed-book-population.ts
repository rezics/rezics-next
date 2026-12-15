import type { Pool } from 'pg';
import type { Subject } from '../../../../../specs/semantic-driver.ts';
import { RATE_LIMIT_V1 } from '../../../src/access/write-rate-budgets.ts';
import { routeOf } from '../../../src/route/route.ts';
import { readBookReadiness } from '../../../src/search/book-readiness.ts';
import { assertCompleteSearch, exactSearchWindow } from '../../../src/search/complete-search.ts';
import { discoveryIndexName } from '../../../src/search/indices.ts';
import type { OpenSearch } from '../../../src/search/opensearch.ts';
import type { SemanticOutcomeDriver } from '../../semantic/outcome-driver.ts';

type Account = Awaited<ReturnType<SemanticOutcomeDriver['fixtures']['person']>>;
type Input<Writer> = { writers: readonly Writer[]; count: number; keyPrefix: string; keywordId?: string };

// Capture actual storage, including the narrow route indexes that can hold a whole small population on one leaf.
const owners = [
  'core.receipt',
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
  { writers, count, keyPrefix, keywordId }: Input<Writer>,
) {
  if (!writers.length || !keyPrefix || !Number.isSafeInteger(count) || count < 1)
    throw new RangeError('Signed population requires writers, a key prefix and a positive count');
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
  for (let i = 0; i < count; i++) {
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
    ids.push(book.id);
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
  const before = await current();
  const index = discoveryIndexName(prefix, before.generation);
  for (let i = 0; i < ids.length; i += 128) {
    const batch = ids.slice(i, i + 128);
    const expected = new Map(batch.map((id, j) => [id, label(i + j)]));
    const { body } = await search.request<{
      hits: { total: unknown; hits: { _source: { id: string; names: string[] } }[] };
    }>('POST', '/' + index + '/_search', {
      size: batch.length,
      track_total_hits: true,
      _source: ['id', 'names'],
      query: {
        bool: {
          filter: [{ term: { owner: 'semantic' } }, { term: { kind: 'schema:Book' } }, { terms: { id: batch } }],
        },
      },
    });
    assertCompleteSearch(body);
    if (!exactSearchWindow(body.hits.total, batch.length)) throw new Error('Incomplete indexed Book population');
    for (const { _source: source } of body.hits.hits) {
      const title = expected.get(source.id);
      if (!title || !source.names.includes(title)) throw new Error('Unexpected indexed Book');
      expected.delete(source.id);
    }
    if (expected.size) throw new Error('Signed Book is missing from the current Discovery index');
  }
  const after = await current();
  if (
    after.generation !== before.generation ||
    after.releaseHead !== before.releaseHead ||
    after.releaseDigest !== before.releaseDigest
  )
    throw new Error('Book generation changed during signed population verification');
  return { generation: after.generation, confirmed: ids.length };
}
