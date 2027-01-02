import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { createHash } from 'node:crypto';
import { bundledDigest } from '@rezics/definitions/bundled';
import { PAGE_GLOBAL_CONTEXT, profileDigest, resolveView } from '../../packages/composition/src/index.ts';
import platform from '../../packages/composition/profiles/platform.json' with { type: 'json' };
import classics from '../../fixtures/literature/classics.json' with { type: 'json' };
import { characterOverviews } from './character-journey.mjs';
import { captureBookJourneyFixture } from './book-journey-fixture.mjs';
import { capacitySteps, prepareCapacityReference } from './native-capacity.mjs';
import {
  bookJourneyCreateStatements,
  bookJourneyEvidenceText,
  bookJourneySearchBody,
  isBookPublicationRestart,
  matchesBookJourneyPage,
  matchesBookJourneyStatements,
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

test('a refused arrival cannot hide another creation that remains open across interval boundaries', () => {
  const log = (status, start, finish) =>
    JSON.stringify({
      msg:
        'Mixed Scheduled Outcome ' +
        JSON.stringify({
          steps: [
            {
              step: 'create',
              status,
              correct: status === 201,
              startedAtMs: start,
              finishedAtMs: finish,
            },
          ],
        }),
    });
  const report = capacitySteps([log(503, 1110, 1110), log(201, 1090, 1300)].join('\n'), 1000);
  assert.deepEqual(report['create/503//false'].intervals100ms, { 1: { started: 1, finished: 1, busyMs: 0 } });
  assert.deepEqual(report['create/201//true'], {
    count: 1,
    totalMs: 210,
    worstMs: 210,
    intervals100ms: {
      0: { started: 1, finished: 0, busyMs: 10 },
      1: { started: 0, finished: 0, busyMs: 100 },
      2: { started: 0, finished: 0, busyMs: 100 },
      3: { started: 0, finished: 1, busyMs: 0 },
    },
  });
});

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
  assert.equal(matchesBookJourneyStatements(statements, bookCase), true);
  assert.equal(matchesBookJourneyStatements(undefined, bookCase), false);
  assert.equal(matchesBookJourneyStatements(statements, { ...bookCase, tag: second }), false);
  assert.equal(matchesBookJourneyStatements(statements, { ...bookCase, minimumWordCount: 100001 }), false);
  statements['schema:wordCount'][0].value.content.unit = 'page';
  assert.equal(matchesBookJourneyStatements(statements, bookCase), false);
  const repeated = bookJourneyCreateStatements(bookCase);
  repeated['schema:keywords'].push(repeated['schema:keywords'][0]);
  assert.equal(matchesBookJourneyStatements(repeated, bookCase), false);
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

test('cold reference expiry is charged and only a full new oracle can start the offer', async () => {
  const attempts = [];
  const cursors = [];
  const replies = [
    Response.json({ bookDisclosureChecked: true, hits: [hit(first)], next: 'cold' }),
    new Response(null, { status: 503 }),
    Response.json({ bookDisclosureChecked: true, hits: [hit(first)], next: 'fresh' }),
    Response.json({ bookDisclosureChecked: true, hits: [hit(second)], next: null }),
    Response.json({
      subject: { id: second, type: 'schema:Book', labels: { en: 'A readable book' } },
      summary: null,
      related: {},
    }),
  ];
  const reference = await prepareCapacityReference(
    'http://reference.test',
    expected,
    (key, rows) => attempts.push([key, rows.map(({ status }) => status)]),
    async (_, options) => {
      if (options.body) cursors.push(JSON.parse(options.body).cursor);
      return replies.shift();
    },
  );
  assert.deepEqual(cursors, [undefined, 'cold', undefined, 'fresh']);
  assert.deepEqual(attempts, [
    ['reference', [503]],
    ['reference', [503, 200]],
  ]);
  assert(!reference.includes('cold'));
  for (const [status, limit] of [
    [503, 2],
    [500, 1],
  ]) {
    let calls = 0;
    await assert.rejects(
      () =>
        prepareCapacityReference(
          'http://reference.test',
          expected,
          () => {},
          async () => {
            if (++calls > limit) throw new Error('extra attempt');
            return new Response(null, { status });
          },
        ),
      /returned HTTP/,
    );
    assert.equal(calls, limit);
  }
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

test('product refusals distinguish changed pages without copying arbitrary problem fields', async () => {
  const { productHttpFailure } = await import('./product-failure.mjs');
  const problem = (code, detail) => Buffer.from(JSON.stringify({ code, detail, instance: 'private' }));
  const changed = problem('dependency_unavailable', 'The reading page changed during hydration');
  assert.equal(productHttpFailure(503, changed), 'HTTP 503 changed reading page');
  assert.equal(
    productHttpFailure(503, problem('dependency_unavailable', 'private')),
    'HTTP 503 dependency_unavailable',
  );
  assert.equal(productHttpFailure(503, problem('private', 'private')), 'HTTP 503');
  assert.equal(productHttpFailure(503, Buffer.from('private')), 'HTTP 503');
  assert.equal(productHttpFailure(409, changed), 'HTTP 409');
  // The independent guest publication probe reads text, the scheduled client reads bytes.
  assert.equal(productHttpFailure(503, problem('index_not_ready', 'private').toString()), 'HTTP 503 index_not_ready');
});

test('a forum visit grades its own private opening vote across out-of-order and lost replies', async () => {
  const { openingVoteWindows, scoreProductBlock } = await import('./product-journeys.mjs');
  const votes = openingVoteWindows();
  votes.read(0)(null);
  assert.throws(() => votes.read(0)('upvote'), /thread private choice/);
  const before = votes.read(0);
  const first = votes.dispatch(0);
  const during = votes.read(0);
  const second = votes.dispatch(1);
  second();
  votes.read(1)('upvote');
  // A response carrying the other viewer's still-empty private slot must fail
  // both the complete visit and the 150 ms milestone, even if it was fast.
  let error;
  try {
    votes.read(1)(null);
  } catch (failure) {
    error = failure.message;
  }
  assert.equal(error, 'thread private choice');
  const row = { name: 'forum', dueMs: 0, dispatchedMs: 1, completedMs: 20, budgetMs: 5000, error };
  const result = scoreProductBlock([row], [{}]);
  for (const group of [result.complete, result.milestones]) {
    assert.equal(group.forum.failed, 1);
    assert.equal(group.forum.timely, 0);
  }
  const unaffected = votes.read(2);
  first();
  assert.throws(() => unaffected('upvote'), /thread private choice/);
  before('upvote');
  during(null);
  assert.throws(() => votes.read(0)(null), /thread private choice/);
  votes.dispatch(2); // A lost acknowledgement leaves both outcomes possible.
  votes.read(2)(null);
  votes.read(2)('upvote');
  assert.throws(() => votes.read(2)(undefined), /thread private choice/);
  votes.read(10)('upvote'); // No initial choice supplied for an extra reader.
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

test('a continuation only demonstrates stability after the intervening Book is publicly discoverable', async () => {
  const { readAcrossPublication } = await import('./product-journeys.mjs');
  const calls = [];
  const run = async (result, fail) => {
    calls.length = 0;
    const visit = await readAcrossPublication(
      async () => {
        calls.push('first');
        if (fail === 'first') throw new Error('private cursor');
        return async (selected) => {
          calls.push('next');
          if (fail === 'next') throw new Error('private cursor');
          selected();
          calls.push('detail');
          if (fail === 'detail') throw new Error('private detail');
        };
      },
      async () => {
        calls.push('block and audit');
        return {
          receipt: 'verified',
          publishers: { discovery: { state: 'confirmed' } },
          publicReads: { discovery: { result } },
        };
      },
    );
    assert.ok(!JSON.stringify(visit).includes('private'));
    return visit.searchWindow;
  };
  assert.equal((await run('visible')).complete, true);
  assert.deepEqual(calls, ['first', 'block and audit', 'next', 'detail']);
  assert.equal((await run('missing')).complete, false);
  assert.equal((await run('visible', 'first')).publishedBetweenPages, false);
  assert.deepEqual(calls, ['first', 'block and audit']);
  assert.equal((await run('visible', 'next')).complete, false);
  assert.deepEqual(calls, ['first', 'block and audit', 'next']);
  const failed = await run('visible', 'detail');
  assert.equal(failed.complete, false);
  assert.ok(failed.secondMs >= 0 && failed.detailError);
});

test('one Character Overview fails on a hidden discussion 503, stale local selection or lost credit evidence', () => {
  const source = classics.works.find(({ key }) => key === 'dream-of-the-red-chamber').source;
  const realm = (title) => ({ realmId: crypto.randomUUID(), contextId: crypto.randomUUID(), title });
  const wiki = {
    id: first,
    workId: second,
    statementId: crypto.randomUUID(),
    candidate: crypto.randomUUID(),
    creditId: crypto.randomUUID(),
    inherited: realm('Inheriting'),
    pinned: realm('Pinned'),
  };
  assert.throws(() => characterOverviews({ ...wiki, candidate: wiki.statementId }), /distinct selected facts/);
  const visits = characterOverviews(wiki);
  assert.deepEqual(
    visits.map(({ name }) => name),
    ['global', 'inherited', 'pinned'],
  );
  const type = 'wd:Q95074';
  const { scope, key, document } = resolveView(platform, { type }, 'overview');
  const fact = (id, property, content) => ({
    id,
    property: { id: property },
    value: { type: 'value', content },
    references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: source } }] }],
  });
  const ok = (body) => ({ status: 200, body });
  const links = (...items) => ok({ links: items, next: null, freshness: { caught_up: true } });
  for (const visit of visits) {
    const selected = wiki[visit.name];
    const pinned = visit.name === 'pinned';
    const context = selected?.contextId ?? PAGE_GLOBAL_CONTEXT;
    const placeId = selected?.realmId ?? PAGE_GLOBAL_CONTEXT;
    assert.deepEqual(visit.body.target, { subject: first, ...(selected && { realm: placeId }) });
    assert.deepEqual(visit.body.languages, ['zh-Hant', 'zh', 'zh-Hans']);
    assert.equal(visit.body.overviewAddress?.slug, selected ? undefined : '賈寶玉');
    const alias = fact(pinned ? wiki.statementId : wiki.candidate, 'schema:alternateName', {
      language: 'en',
      text: pinned ? 'Baoyu' : 'Jia Baoyu',
    });
    const labels = { 'zh-Hant': '賈寶玉' };
    const credit = {
      subject: second,
      type: 'schema:Book',
      label: '紅樓夢',
      property: 'schema:character',
      statement: wiki.creditId,
      assertion: fact(wiki.creditId, 'schema:character', first),
    };
    const place = selected ? { id: placeId, kind: 'realm', title: selected.title } : { id: placeId, kind: 'global' };
    const page = {
      subject: first,
      profile: profileDigest(platform),
      template: { scope, key },
      document,
      ...(selected ? { context: { id: context, population: place } } : { overviewAddress: { id: first, labels } }),
      viewer: { state: 'anonymous', context, actions: { statementPropose: 'denied' } },
      actions: { status: 'ready', viewerActions: [] },
      catalogue: { state: 'released', type, digest: bundledDigest, definitions: { types: { [type]: {} } } },
      unavailable: [],
      reads: {
        r0: ok({
          account: null,
          related: {},
          subject: { id: first, type, labels, context, statements: { 'schema:alternateName': [alias] } },
        }),
        r1: links(credit),
        r2: links(),
        r3: links(),
        r4: links(),
        r5: links(),
        r6: ok({
          threads: [],
          next: null,
          context: { subject: { id: first }, place, kind: 'discussion' },
          entry: {
            state: 'current',
            request: { subjectId: first, placeId, kind: 'discussion' },
            actions: { createThread: 'sign-in' },
          },
        }),
        r7: selected
          ? { status: 503, body: { code: 'dependency_unavailable' } }
          : { status: 403, body: { code: 'platform_closed' } },
      },
    };
    assert.equal(visit.observe(page).valid, true);
    const broken = (reads) => visit.observe({ ...page, reads: { ...page.reads, ...reads } });
    const failure = broken({ r6: { status: 503, body: { code: 'dependency_unavailable' } } });
    assert.equal(failure.valid, false);
    assert.deepEqual(failure.children.threads, { status: 503, valid: false });
    assert.equal(failure.children.lists.valid, true);
    assert.equal(broken({ r7: { status: 503, body: { code: 'timeout' } } }).valid, false);
    assert.equal(broken({ r3: undefined }).valid, false);
    assert.equal(broken({ r1: links(), r2: links(credit) }).valid, false);
    const fallback = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } };
    assert.equal(visit.observe({ ...page, context: fallback }).valid, false);
    assert.equal(visit.observe({ ...page, actions: { status: 'unavailable' } }).valid, false);
    alias.id = pinned ? wiki.candidate : wiki.statementId;
    assert.equal(visit.observe(page).valid, false);
    alias.id = pinned ? wiki.statementId : wiki.candidate;
    credit.assertion.references = [];
    assert.equal(visit.observe(page).valid, false);
    assert.equal(JSON.stringify(failure).includes(first), false);
  }
});

test('a delayed Search and four absent product lanes stay in the required block', async () => {
  const { scoreProductBlock } = await import('./product-journeys.mjs');
  const { productArrivals } = await import('./arrival-budget.js');
  const stopped = new Set(['forum', 'chapter', 'vote', 'reply']);
  const rows = productArrivals().filter(({ name }) => !stopped.has(name)).map(({ name }, i) => ({
    name, dueMs: i, dispatchedMs: i + (name === 'search' ? 5001 : 0), completedMs: i + (name === 'search' ? 5002 : 1),
    budgetMs: 5000, ...(name === 'create' && { error: 'timeout' }),
  }));
  const result = scoreProductBlock(rows, rows.map(() => ({ first: 1 })));
  assert.equal(result.ordered, false);
  assert.deepEqual(new Set(result.incomplete), new Set([...stopped, 'search', 'create']));
  assert.equal(result.complete.search.dispatchDelayMs.p95, 5001);
  assert.equal(result.complete.search.arrivalMs.p95, 5002);
  assert.equal(result.complete.search.correctServiceMs.p95, 1);
  assert.equal(result.complete.create.timedOut, 1);
});
