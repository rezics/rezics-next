import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import mapping from '../../../indices/discovery.json';
import {
  BookRankWindowError,
  createBookRankReceiver,
  type BookRankGrant,
} from '../../../../../src/search/book-rank-receiver.ts';
import { COMPLETE_BOOK_KEYWORDS, pruneBookKeywordCandidates } from '../../../../../src/search/book-keyword-pruning.ts';
import { DISCOVERY_ROW_SOURCE_FIELDS } from '../../../../../src/search/discovery-documents.ts';
import { createOpenSearch } from '../../../../../src/search/opensearch.ts';

const { OPENSEARCH_URL, REZICS_BOOK_RANK_REQUEST_KEY, REZICS_BOOK_RANK_RECEIPT_KEY } = process.env;
assert.ok(
  OPENSEARCH_URL && REZICS_BOOK_RANK_REQUEST_KEY && REZICS_BOOK_RANK_RECEIPT_KEY,
  'The native fixture needs a disposable OpenSearch with the rank receiver enabled',
);
const search = createOpenSearch(OPENSEARCH_URL);
const receiver = createBookRankReceiver(search, {
  request: Buffer.from(REZICS_BOOK_RANK_REQUEST_KEY, 'hex'),
  receipt: Buffer.from(REZICS_BOOK_RANK_RECEIPT_KEY, 'hex'),
});
// Set this to 0 when running the same control against the previous plugin image.
const candidate = process.env.TITLE_DIRECTED_CANDIDATE !== '0';
const keyword = '018f0000-0000-7000-8000-000000000001';
const wrong = '018f0000-0000-7000-8000-000000000002';
const property = 'schema:keywords';
const exact = (value: string) => `${property}=${value}`;
const context = () => ({ deadline: Date.now() + 10_000 });
let epoch = 0;

type Fixture = {
  disableValues?: true;
  differentOptions?: true;
  emptyValues?: true;
  oversizedValues?: true;
  titleCount?: number;
  lowWords?: true;
  unmarked?: 'all' | 'some';
  ordered?: true;
};
async function fixture(name: string, options: Fixture, run: (grant: BookRankGrant) => Promise<unknown>) {
  const index = `title-directed-${name}-${randomUUID().slice(0, 6)}-discovery-g1`;
  const definition = structuredClone(mapping);
  Object.assign(definition.settings, { 'index.search.concurrent_segment_search.mode': 'none', refresh_interval: '-1' });
  if (options.disableValues)
    Object.assign(definition.mappings.properties.relation_facet_overflow, { doc_values: false });
  if (options.differentOptions) Object.assign(definition.mappings.properties.statements, { index_options: 'freqs' });
  assert.equal((await search.request('PUT', `/${index}`, definition)).status, 200);
  let grant: BookRankGrant | undefined;
  try {
    const titleCount = options.titleCount ?? 33;
    const bodies = Array.from({ length: titleCount + 300 }, (_, i) => {
      const titles = i < titleCount;
      const value = i === 0 || (options.ordered && i < 3) ? keyword : wrong;
      const legacyOrWithheld = i > 0 && (options.unmarked === 'all' || (options.unmarked === 'some' && i <= 2));
      const title = !titles ? 'a different title' : options.ordered && i === 0 ? 'same same same title' : 'same title';
      const words = options.lowWords && i > 0 ? 50_000 : 100_000;
      const statements =
        !i || !options.emptyValues
          ? [
              'schema:wordCount=100000',
              ...(options.unmarked === 'some' && i === 2 ? [] : [exact(value)]),
              ...(options.oversizedValues && i > 0
                ? Array.from({ length: 520 }, (_, j) => `schema:alternateName=Some alternate ${j}`)
                : []),
            ]
          : undefined;
      return [
        { index: { _index: index, _id: `copy-${i}` } },
        {
          id: `copy-${i}`,
          identity: `copy-${i}`,
          document_format: 1,
          owner: 'semantic',
          kind: 'schema:Book',
          type: 'schema:Book',
          route: 0,
          partition: 0,
          source_position: '9007199254740997',
          security_revision: 7,
          names: [title],
          statements,
          relation_facet_overflow: [property, ...(legacyOrWithheld ? [] : [COMPLETE_BOOK_KEYWORDS])],
          facts: [{ property: 'schema:wordCount', unit: '1', amount: words, qualifiers: [] }],
        },
      ];
    }).flat();
    assert.equal((await search.bulk<{ errors: boolean }>(bodies)).errors, false);
    await search.request('POST', `/${index}/_refresh`);
    const { body } = await search.request<Record<string, { settings: { index: { uuid: string } } }>>(
      'GET',
      `/${index}/_settings`,
    );
    const indexUuid = body[index]!.settings.index.uuid;
    const opened = await receiver.capture({ index, indexUuid }, context());
    assert.ok(opened, 'expected a signed capture of the live reader');
    grant = {
      id: randomUUID(),
      epoch: ++epoch,
      index,
      index_uuid: indexUuid,
      allocation: randomUUID(),
      boot: opened.boot,
      cut: opened.reader,
      reader: opened.reader,
      slots: 32,
      active: 1,
      expires: Date.now() + 60_000,
    };
    assert.equal((await receiver.activate(grant, context()))?.mode, 'active');
    await run(grant);
  } finally {
    if (grant !== undefined) {
      const fence = randomUUID();
      const until = Date.now() + 5_000;
      let drained = false;
      while (Date.now() < until) {
        if ((await receiver.fence(grant, fence, context()))?.mode === 'drained') {
          drained = true;
          break;
        }
        await Bun.sleep(25);
      }
      assert.ok(drained, 'must drain this fixture grant before removing its physical copy');
    }
    await search.request('DELETE', `/${index}`);
  }
}

const keywordUnion = {
  bool: {
    should: [{ terms: { statements: [exact(keyword)] } }, { term: { relation_facet_overflow: property } }],
    minimum_should_match: 1,
  },
};
const wordCount = {
  bool: {
    should: [
      {
        nested: {
          path: 'facts',
          score_mode: 'none',
          query: {
            bool: {
              filter: [
                { term: { 'facts.property': 'schema:wordCount' } },
                { term: { 'facts.unit': '1' } },
                { range: { 'facts.amount': { gte: 100_000 } } },
              ],
            },
          },
        },
      },
      { term: { relation_facet_overflow: 'schema:wordCount' } },
    ],
    minimum_should_match: 1,
  },
};
const stock = { bool: { must: [{ term: { search_text: 'same' } }], filter: [keywordUnion] } };
const stockWord = { bool: { must: [{ term: { search_text: 'same' } }], filter: [keywordUnion, wordCount] } };
const scoped = pruneBookKeywordCandidates(stock, keyword);
const scopedWord = pruneBookKeywordCandidates(stockWord, keyword);
const optional = { bool: { must: [stock], should: [(scoped.bool as { filter: unknown[] }).filter[0]] } };

const sort = [{ _score: 'desc' }, { id: 'asc' }];
type Hit = { _id: string; _score: number; _source: Record<string, unknown>; sort: [number, string] };
type Ranking = { hits: { total: { value: number; relation: string }; hits: Hit[] } };
const scoreKeys = (body: Ranking) => body.hits.hits.map(({ _id, _score, sort }) => ({ _id, _score, sort }));

async function native({ boot, id, epoch, index, index_uuid, reader }: BookRankGrant, query: object, limit: number) {
  const size = limit + 1;
  const permit = {
    boot,
    id,
    epoch,
    index,
    attempt: randomUUID(),
    expires: Date.now() + 9_000,
    payload: JSON.stringify({
      query: { rezics_rank_guard: { limit, index_uuid, reader, rank: query } },
      size,
      track_total_hits: size,
      terminate_after: size,
      sort,
    }),
  };
  const response = await receiver.rank(permit, context());
  const digest = createHash('sha256').update(permit.payload).digest('hex');
  assert.equal(
    response.requestDigest,
    createHash('sha256')
      .update(JSON.stringify({ ...permit, digest }))
      .digest('hex'),
  );
  return response.body as Ranking;
}

async function check(
  grant: BookRankGrant,
  name: string,
  query: object,
  expected: readonly string[] | null,
  limit = 32,
) {
  if (expected === null) {
    await assert.rejects(() => native(grant, query, limit), { name: BookRankWindowError.name });
    console.log(`${name}: signed pre-score refusal`);
    return;
  }
  const ranked = await native(grant, query, limit);
  const { body: plain } = await search.request<Ranking>(
    'POST',
    `/${grant.index}/_search`,
    { query, size: limit + 1, sort, track_total_hits: true },
    { query: { search_type: 'dfs_query_then_fetch' } },
  );
  assert.deepEqual(ranked.hits.total, { value: expected.length, relation: 'eq' });
  assert.deepEqual(ranked.hits.hits.map(({ _id }) => _id).sort(), [...expected].sort());
  assert.deepEqual(scoreKeys(ranked), scoreKeys(plain));
  if (candidate)
    assert.deepEqual(
      ranked.hits.hits.map(({ _source }) => _source),
      plain.hits.hits.map(({ _source }) =>
        Object.fromEntries(Object.entries(_source).filter(([field]) => DISCOVERY_ROW_SOURCE_FIELDS.includes(field))),
      ),
    );
  console.log(`${name}: ${expected.length} signed hit(s) with the original scores and order`);
  return ranked;
}

await fixture('complete', {}, async (grant) => {
  const { body } = await search.request<{ hits: { hits: { fields: Record<string, string[]> }[] } }>(
    'POST',
    `/${grant.index}/_search`,
    { query: { ids: { values: ['copy-0'] } }, docvalue_fields: ['statements', 'relation_facet_overflow'] },
  );
  assert.ok(body.hits.hits[0]?.fields.statements?.includes(exact(keyword)));
  assert.ok(body.hits.hits[0]?.fields.relation_facet_overflow?.includes(COMPLETE_BOOK_KEYWORDS));
  console.log('strict native mapping exposes both exact keyword doc-values fields');
  await check(grant, '33 titles, 333 certificates, stock union', stock, null);
  await check(grant, '33 titles, 333 certificates, one true match', scoped, candidate ? ['copy-0'] : null, 1);
  await check(grant, '33 titles and an unselective word count', scopedWord, candidate ? ['copy-0'] : null, 1);
  await check(grant, 'changed exact keyword', pruneBookKeywordCandidates(stock, wrong), null);
  await check(grant, 'optional completeness clause', optional, null);
});
await fixture('no-values', { disableValues: true }, (grant) => check(grant, 'missing marker doc values', scoped, null));
await fixture('different-posting-shape', { differentOptions: true }, (grant) =>
  check(grant, 'mismatched term index options', scoped, null),
);
await fixture('empty-values', { emptyValues: true }, (grant) =>
  check(grant, 'missing per-document statements', scoped, null),
);
await fixture('ordinal-ceiling', { oversizedValues: true }, (grant) =>
  check(grant, 'ordinal work exhaustion', scoped, null),
);
await fixture('title-ceiling', { titleCount: 257 }, (grant) => check(grant, '257 title postings', scoped, null));
await fixture('unmarked', { unmarked: 'all' }, (grant) =>
  check(grant, 'legacy and hidden copies retain possible hits', scoped, null),
);
await fixture('independent-word-count', { lowWords: true }, (grant) =>
  check(grant, 'independent word count path', stockWord, ['copy-0']),
);

await fixture('ordered', { ordered: true }, async (grant) => {
  const hits = await check(
    grant,
    'ranked and tied exact matches',
    scoped,
    candidate ? ['copy-0', 'copy-1', 'copy-2'] : null,
    3,
  );
  if (!hits) return;
  const results = scoreKeys(hits);
  const tie = results.filter(({ _id }) => _id === 'copy-1' || _id === 'copy-2');
  assert.deepEqual(
    tie.map(({ _id }) => _id),
    ['copy-1', 'copy-2'],
  );
  assert.equal(tie[0]!._score, tie[1]!._score);
  assert.notEqual(results.find(({ _id }) => _id === 'copy-0')!._score, tie[0]!._score);
});
await fixture('unknowns-retained', { unmarked: 'some' }, (grant) =>
  check(
    grant,
    'legacy and withheld copies stay eligible',
    scoped,
    candidate ? ['copy-0', 'copy-1', 'copy-2'] : null,
    3,
  ),
);
