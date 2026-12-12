import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { createHash } from 'node:crypto';
import { captureBookJourneyFixture } from './book-journey-fixture.mjs';
import {
  bookJourneyCreateStatements,
  bookJourneyEvidenceText,
  bookJourneySearchBody,
  isBookPublicationRestart,
  matchesBookJourneyPage,
  validateBookJourneyFixture,
} from './book-journey.js';

const tag = '10000000-0000-0000-0000-000000000001';
const first = '20000000-0000-0000-0000-000000000001';
const second = '20000000-0000-0000-0000-000000000002';
const bookCase = {
  tag,
  minimumWordCount: 100_000,
  text: 'The open book',
  first: [first],
  second: [second],
  detailSha256: 'a'.repeat(64),
  evidenceSha256: { [first]: 'b'.repeat(64), [second]: 'c'.repeat(64) },
};
const fixture = { cases: [bookCase] };

test('Book journey fixture freezes two exact ranked pages and the complete Detail', () => {
  assert.equal(validateBookJourneyFixture(fixture), fixture);
  assert.throws(
    () => validateBookJourneyFixture({ ...fixture, cases: [{ ...bookCase, second: [first] }] }),
    /distinct expected Book IDs/,
  );
  assert.throws(() => validateBookJourneyFixture({ cases: [{ ...bookCase, tag: [tag] }] }), /require a tag/);
  assert.throws(
    () => validateBookJourneyFixture({ ...fixture, cases: [{ ...bookCase, detailSha256: '' }] }),
    /full Detail digest/,
  );
  assert.throws(
    () => validateBookJourneyFixture({ cases: [{ ...bookCase, evidenceSha256: { [first]: 'b'.repeat(64) } }] }),
    /match-evidence digest/,
  );
  const detail = { id: first, detailSha256: 'e'.repeat(64) };
  assert.deepEqual(validateBookJourneyFixture({ ...fixture, details: [detail] }).details, [detail]);
  assert.throws(() => validateBookJourneyFixture({ ...fixture, details: [detail, detail] }), /distinct Book IDs/);
  assert.throws(
    () => validateBookJourneyFixture({ ...fixture, details: [{ ...detail, detailSha256: 'empty' }] }),
    /full body digests/,
  );
});

test('Book journey uses the same title, tag and word-count filter through the continuation', () => {
  const body = bookJourneySearchBody(bookCase, bookCase.text, 1);
  assert.equal(body.representation, 'discovery-v1');
  assert.equal(body.text, bookCase.text);
  assert.equal(body.limit, 1);
  assert.deepEqual(body.filter, {
    and: [
      { type: { in: ['schema:Book'] } },
      { statement: { property: 'schema:keywords', in: [tag] } },
      { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
    ],
  });
  assert.deepEqual(bookJourneySearchBody(bookCase, bookCase.text, 1, 'opaque-cursor'), {
    ...body,
    cursor: 'opaque-cursor',
  });
  const statements = bookJourneyCreateStatements(bookCase);
  assert.equal(statements['schema:keywords'][0].value.content, tag);
  assert.deepEqual(statements['schema:wordCount'][0].value.content, { amount: '+100000', unit: '1' });
});

function hit(id) {
  return {
    key: { owner: 'semantic', kind: 'schema:Book', id },
    matchEvidence: {
      state: 'current',
      source: { id, revision: 1 },
      query: 'e'.repeat(64),
      reasons: [{ field: 'title', language: 'en', text: bookCase.text, spans: [{ start: 4, end: 8 }] }],
    },
  };
}

test('Book journey rejects generic pages, reopened cursors, stale evidence and swapped rank', () => {
  const firstPage = { bookDisclosureChecked: true, hits: [hit(first)], next: 'opaque' };
  const lastPage = { bookDisclosureChecked: true, hits: [hit(second)], next: null };
  assert(matchesBookJourneyPage(firstPage, [first], false));
  assert(matchesBookJourneyPage(lastPage, [second], true));
  assert(!matchesBookJourneyPage({ hits: firstPage.hits, next: 'opaque' }, [first], false));
  assert(!matchesBookJourneyPage({ ...lastPage, next: 'more' }, [second], true));
  assert(!matchesBookJourneyPage({ ...firstPage, next: null }, [first], false));
  assert(!matchesBookJourneyPage({ ...lastPage, hits: [hit(first)] }, [second], true));
  assert(!matchesBookJourneyPage({ ...lastPage, hits: [{ ...hit(second), matchEvidence: null }] }, [second], true));
  assert(!matchesBookJourneyPage({ ...lastPage, hits: [hit(second), hit(first)] }, [first, second], true));
  assert.equal(bookJourneyEvidenceText(firstPage.hits[0]), '[["title","en","The open book",[[4,8]]]]');
});

test('Book publication can retry only an opaque rank restart', () => {
  const problem = { code: 'search_restart_required' };
  assert(isBookPublicationRestart(409, problem));
  assert(!isBookPublicationRestart(200, problem));
  assert(!isBookPublicationRestart(409, { code: 'conflict' }));
  assert(!isBookPublicationRestart(409, { ...problem, hits: [] }));
  assert(!isBookPublicationRestart(409, { ...problem, next: null }));
  assert(!isBookPublicationRestart(409, { ...problem, cursor: 'partial' }));
  assert(!isBookPublicationRestart(409, null));
});

const expected = {
  cases: [
    {
      tag,
      minimumWordCount: 100_000,
      text: bookCase.text,
      first: [first],
      second: [second],
      detailEnglishTitle: 'A readable book',
    },
  ],
};

test('reference capture follows the exact cursor and freezes the independent Detail roster', async () => {
  const requests = [];
  const responseBytes = JSON.stringify(
    { subject: { id: second, type: 'schema:Book', labels: { en: 'A readable book' } }, summary: null, related: {} },
    null,
    2,
  );
  const otherBytes = JSON.stringify({
    subject: { id: first, type: 'schema:Book', labels: { en: 'Another readable book' } },
    summary: null,
    related: {},
  });
  const replies = [
    Response.json({ bookDisclosureChecked: true, hits: [hit(first)], next: 'exact-next' }),
    Response.json({ bookDisclosureChecked: true, hits: [hit(second)], next: null }),
    new Response(responseBytes),
    new Response(otherBytes),
  ];
  const frozen = await captureBookJourneyFixture(
    'http://reference.test',
    { ...expected, detailIds: [first, second] },
    async (url, options) => {
      requests.push({ path: url.pathname, ...options });
      return replies.shift();
    },
  );
  assert.deepEqual(
    requests.map(({ path }) => path),
    ['/v1/subjects:search', '/v1/subjects:search', '/v1/subjects/' + second, '/v1/subjects/' + first],
  );
  assert.deepEqual(JSON.parse(requests[1].body), { ...JSON.parse(requests[0].body), cursor: 'exact-next' });
  assert.deepEqual(requests[2].headers, { 'Accept-Language': 'zh-Hant,en' });
  assert.equal(frozen.cases[0].detailSha256, createHash('sha256').update(responseBytes).digest('hex'));
  assert.deepEqual(frozen.details, [
    { id: first, detailSha256: createHash('sha256').update(otherBytes).digest('hex') },
    { id: second, detailSha256: frozen.cases[0].detailSha256 },
  ]);
  const evidence = createHash('sha256')
    .update(bookJourneyEvidenceText(hit(first)))
    .digest('hex');
  assert.deepEqual(frozen.cases[0].evidenceSha256, { [first]: evidence, [second]: evidence });
  assert(!JSON.stringify(frozen).includes('exact-next'));
});

test('reference capture cannot bless a different order or a partial Detail representation', async () => {
  let sent = 0;
  await assert.rejects(
    () =>
      captureBookJourneyFixture('http://reference.test', expected, async () => {
        sent++;
        return Response.json({ bookDisclosureChecked: true, hits: [hit(second)], next: 'another' });
      }),
    /differs from its expected first page/,
  );
  assert.equal(sent, 1);
  const replies = [
    Response.json({ bookDisclosureChecked: true, hits: [hit(first)], next: 'exact-next' }),
    Response.json({ bookDisclosureChecked: true, hits: [hit(second)], next: null }),
    Response.json({ subject: { id: second, type: 'schema:Book', labels: { en: 'A readable book' } } }),
  ];
  await assert.rejects(
    () => captureBookJourneyFixture('http://reference.test', expected, async () => replies.shift()),
    /failed the readable representation check/,
  );
  replies.push(
    Response.json({ bookDisclosureChecked: true, hits: [hit(first)], next: 'exact-next' }),
    Response.json({ bookDisclosureChecked: true, hits: [hit(second)], next: null }),
    Response.json({
      subject: { id: second, type: 'schema:Book', labels: { en: 'Stable but incorrect title' } },
      summary: null,
      related: {},
    }),
  );
  await assert.rejects(
    () => captureBookJourneyFixture('http://reference.test', expected, async () => replies.shift()),
    /failed the expected English title check/,
  );
});

test('a fast first page cannot hide a failed second page or a lost arrival in the product mix', async () => {
  const { scoreProductBlock } = await import('./product-journeys.mjs');
  const search = { name: 'search', dueMs: 10, dispatchedMs: 25, completedMs: 500, budgetMs: 5000 };
  const result = scoreProductBlock(
    [{ ...search, error: 'HTTP 409' }, search, { ...search, dispatchedMs: null, completedMs: null }],
    [{ first: 235 }, { first: 236, second: 305 }, {}],
  );
  assert.equal(result.milestones.search.timely, 1);
  assert.equal(result.milestones.search.late, 1);
  assert.equal(result.complete.search.failed, 1);
  assert.equal(result.complete.search.timely, 1);
  for (const group of [result.milestones, result.complete]) {
    assert.equal(group.search.unissued, 1);
    assert.equal(group.search.arrivalMs.p95, null);
  }
});
