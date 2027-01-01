// Run on an isolated native stack with the ordinary Auth issuer.
import { sleep } from 'k6';
import { sha256 } from 'k6/crypto';
import { SharedArray } from 'k6/data';
import execution from 'k6/execution';
import http from 'k6/http';
import { Counter, Gauge, Rate, Trend } from 'k6/metrics';
import { checkPublicTypeLabels, hasCurrentSubjectEvidence, matchesPublicSearchPage } from './search-evidence.js';
import { arrivalBudget, arrivalCounts, arrivalTiming, offeredByOperation } from './arrival-budget.js';
import {
  bookJourneyCreateStatements,
  bookJourneyEvidenceText,
  bookJourneySearchBody,
  isBookPublicationRestart,
  matchesBookJourneyPage,
  matchesBookJourneyStatements,
  validateBookJourneyFixture,
} from './book-journey.js';

function positiveInteger(name, fallback) {
  const value = Number(__ENV[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Invalid ${name}`);
  return value;
}

const origin = __ENV.KERNEL_URL?.replace(/\/$/, '');
if (!origin || !__ENV.MIXED_FIXTURE) throw new Error('Set KERNEL_URL and an absolute MIXED_FIXTURE path');
const accounts = new SharedArray('actors', () => {
  const rows = JSON.parse(open(__ENV.MIXED_FIXTURE)).accounts;
  if (!Array.isArray(rows) || !rows.length || rows.some((x) => !x.id || !x.bearer))
    throw new Error('Fixture requires accounts with native id and bearer');
  if (new Set(rows.map((x) => x.id)).size !== rows.length) throw new Error('Duplicate fixture account');
  return rows;
});
const rawCorpus = __ENV.MIXED_PUBLIC_READ_FIXTURE;
const rankFixture = __ENV.MIXED_PUBLIC_RANK_FIXTURE;
const rankBoundary = __ENV.MIXED_PUBLIC_RANK_BOUNDARY;
if (rankBoundary !== undefined && (rankBoundary !== 'exhausted' || !rankFixture))
  throw new Error('MIXED_PUBLIC_RANK_BOUNDARY=exhausted requires a public rank fixture');
const detailFixture = __ENV.MIXED_PUBLIC_DETAIL_FIXTURE;
const typeLabelFixture = __ENV.MIXED_PUBLIC_TYPE_LABEL_FIXTURE;
const bookJourneyFixture = __ENV.MIXED_BOOK_JOURNEY_FIXTURE;
const scheduleTrace = __ENV.MIXED_SCHEDULE_TRACE === '1';
const bookJourney = bookJourneyFixture
  ? new SharedArray('ordinary Book journeys', () => {
      const text = open(bookJourneyFixture);
      const fixture = validateBookJourneyFixture(JSON.parse(text));
      const digest = sha256(text, 'hex');
      if (digest !== __ENV.MIXED_BOOK_JOURNEY_SHA256) throw new Error('Book journey fixture digest does not match');
      return [{ ...fixture, sha256: digest }];
    })[0]
  : undefined;
const bookDetails =
  bookJourney?.details ?? bookJourney?.cases.map(({ second, detailSha256 }) => ({ id: second[0], detailSha256 }));
if (typeLabelFixture && !rawCorpus)
  throw new Error('MIXED_PUBLIC_TYPE_LABEL_FIXTURE requires the public Discovery workload');
const typeLabels = typeLabelFixture
  ? new SharedArray('public type labels', () => {
      const text = open(typeLabelFixture);
      const reference = JSON.parse(text);
      if (!/^sha256:[0-9a-f]{64}$/.test(reference.release)) throw new Error('Invalid Definitions identity');
      for (const languages of ['en', 'zh-Hant,en']) {
        const types = reference.byLanguage?.[languages];
        if (!types || typeof types !== 'object' || Array.isArray(types) || !Object.keys(types).length)
          throw new Error('Missing public type label dictionary for ' + languages);
        for (const labels of Object.values(types))
          if (
            !labels ||
            typeof labels !== 'object' ||
            Array.isArray(labels) ||
            Object.keys(labels).length > 1 ||
            Object.values(labels).some((label) => typeof label !== 'string')
          )
            throw new Error('Malformed type label');
      }
      return [{ ...reference, sha256: sha256(text, 'hex') }];
    })[0]
  : undefined;
if (rankFixture && !rawCorpus) throw new Error('MIXED_PUBLIC_RANK_FIXTURE requires the original public catalogue');
if (detailFixture && !rawCorpus) throw new Error('MIXED_PUBLIC_DETAIL_FIXTURE requires the original public catalogue');
const subjects = new SharedArray('subjects', () => {
  const rows = JSON.parse(open(rawCorpus || __ENV.MIXED_FIXTURE)).subjects ?? [];
  if (rawCorpus && (!Array.isArray(rows) || !rows.length || rows.some((x) => !x.kind)))
    throw new Error('The public catalogue fixture requires subjects with their original kind');
  if (Array.isArray(rows) && new Set(rows.map((row) => row.id)).size !== rows.length)
    throw new Error('Duplicate fixture subject');
  if (!Array.isArray(rows) || rows.some((x) => !x.id || !x.text))
    throw new Error('Each fixture subject requires its id and searchable text');
  const ranks = rankFixture ? JSON.parse(open(rankFixture)) : null;
  const details = detailFixture ? JSON.parse(open(detailFixture)) : null;
  return rows.map((row) => {
    if (rankFixture) {
      const order = ranks[row.id];
      if (
        !Array.isArray(order) ||
        order.length > 20 ||
        order.some((key) => !Array.isArray(key) || key.length !== 3 || key.some((v) => typeof v !== 'string' || !v)) ||
        !order.some(([owner, kind, id]) => owner === 'semantic' && kind === row.kind && id === row.id) ||
        new Set(order.map((key) => JSON.stringify(key))).size !== order.length
      )
        throw new Error(`Invalid expected public Search order for ${row.id}`);
    }
    const detailSha256 = details?.[row.id];
    if (detailFixture && (typeof detailSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(detailSha256)))
      throw new Error(`Missing full public Detail digest for ${row.id}`);
    return {
      ...row,
      ...(rankFixture && { expectedOrder: ranks[row.id] }),
      ...(detailFixture && { detailSha256 }),
    };
  });
});
const rate = positiveInteger('MIXED_RATE', 1000);
const seconds = positiveInteger('MIXED_SECONDS', 60);
const vus = positiveInteger('MIXED_VUS', 100);
const target = __ENV.MIXED_MIN_RPS ? positiveInteger('MIXED_MIN_RPS') : undefined;
const p95Budget = __ENV.MIXED_P95_MS ? positiveInteger('MIXED_P95_MS') : undefined;
const timeout = positiveInteger('MIXED_TIMEOUT_MS', 5000);
const probeLimit = positiveInteger('MIXED_FRESHNESS_MS', 30000);
const setupLimit = positiveInteger('MIXED_READY_MS', probeLimit);
const replayFallback = __ENV.MIXED_REPLAY_FALLBACK ?? 'per-actor';
if (!['per-actor', 'shared'].includes(replayFallback)) throw new Error('Invalid MIXED_REPLAY_FALLBACK');
const seedBatchSize = 4;
const ackCapture = __ENV.MIXED_ACK_CAPTURE_ID;
if (ackCapture !== undefined && !/^[a-zA-Z0-9_-]{1,64}$/.test(ackCapture))
  throw new Error('MIXED_ACK_CAPTURE_ID must contain 1 to 64 letters, digits, underscores or hyphens');

// One dispatch per slot. Count the occurrence of each operation in this cycle once, outside the measured loop.
const capacitySlots =
  'subject subject subject search subject subject create subject subject search subject subject subject subject search subject create subject subject subject';
const profiles = {
  extended:
    'subject inbox subject search create inbox subject search subject inbox subject search replay subject inbox create search subject inbox subject',
  capacity: capacitySlots,
  'book-journey': capacitySlots,
  'book-reads': capacitySlots
    .split(' ')
    .filter((op) => op !== 'create')
    .join(' '),
  'book-detail': Array(20).fill('subject').join(' '),
  'book-ranking': Array(20).fill('search').join(' '),
  'search-only': Array(20).fill('search').join(' '),
  'create-only': Array(20).fill('create').join(' '),
};
const profile = __ENV.MIXED_PROFILE ?? 'extended';
if (!Object.hasOwn(profiles, profile)) throw new Error('Invalid MIXED_PROFILE');
const searchOnly = profile === 'search-only';
const createOnly = profile === 'create-only';
const bookReads = ['book-reads', 'book-detail', 'book-ranking'].includes(profile);
const checksRank = !createOnly && profile !== 'book-detail';
const measureVisibility = !searchOnly && !createOnly && !bookReads;
const capacityProfile = profile === 'capacity' || profile === 'book-journey';
if (!createOnly && (profile === 'book-journey' || bookReads) !== Boolean(bookJourney))
  throw new Error('The book-journey profile requires MIXED_BOOK_JOURNEY_FIXTURE and its SHA-256');
if (bookJourney && (rawCorpus || rankFixture || detailFixture || typeLabelFixture))
  throw new Error('The Book journey fixture owns its Search and Detail references');
if (profile === 'capacity' && !rawCorpus) throw new Error('Capacity acceptance requires MIXED_PUBLIC_READ_FIXTURE');
if (profile === 'capacity' && target && (!rankFixture || !detailFixture))
  throw new Error('Scored capacity acceptance requires frozen Search orders and full public Detail digests');
if (searchOnly && (!rawCorpus || rankBoundary !== 'exhausted'))
  throw new Error('Search-only measurement requires the public catalogue and an independently exhausted rank fixture');
const deterministicRunId = __ENV.MIXED_RUN_ID;
if (deterministicRunId !== undefined && !/^[0-9a-f]{16}$/.test(deterministicRunId))
  throw new Error('MIXED_RUN_ID must be exactly 16 lowercase hexadecimal characters');
const mix = profiles[profile].split(' ');
const mixCounts = {};
const slots = mix.map((name) => {
  const offset = mixCounts[name] ?? 0;
  mixCounts[name] = offset + 1;
  return { name, offset };
});
const operations = Object.fromEntries(
  Object.keys(mixCounts).map((name) => [
    name,
    {
      issued: new Counter(`mixed_${name}_issued`),
      timedOut: new Counter(`mixed_${name}_timed_out`),
      dispatchDelay: new Trend(`mixed_${name}_dispatch_delay_ms`, true),
      service: new Trend(`mixed_${name}_service_ms`, true),
      valid: new Rate(`mixed_${name}_valid`),
      latency: new Trend(`mixed_${name}_ms`, true),
      successfulLatency: new Trend(`mixed_${name}_successful_ms`, true),
      completedInWindow: new Counter(`mixed_${name}_success_in_window`),
      withinBudget: p95Budget ? new Rate(`mixed_${name}_within_budget`) : undefined,
    },
  ]),
);
const checkedTypeLabels = typeLabels ? new Counter('mixed_public_type_labels_checked') : null;
const wrongTypeLabels = typeLabels ? new Counter('mixed_public_type_label_pages_rejected') : null;
const started = new Counter('mixed_started');
const windowStart = new Gauge('mixed_window_start_ms');
const settled = new Counter('mixed_settled');
const seedReplays = new Counter('mixed_seed_replays');
const previousCreateReplays = new Counter('mixed_previous_create_replays');
const visible = new Counter('index_visible_samples');
const completedInWindow = new Counter('mixed_success_in_window');
const valid = new Rate('mixed_valid');
const latency = new Trend('mixed_ms', true);
const setupVisibility = new Rate('mixed_setup_visible');
const bookSteps = bookJourney
  ? Object.fromEntries(
      ['first', 'second', 'detail'].map((step) => [
        step,
        {
          valid: new Rate(`book_journey_${step}_valid`),
          latency: new Trend(`book_journey_${step}_ms`, true),
          arrival: new Trend(`book_journey_${step}_arrival_ms`, true),
          issued: new Counter(`book_journey_${step}_issued`),
          timedOut: new Counter(`book_journey_${step}_timed_out`),
        },
      ]),
    )
  : undefined;
const bookFirstPageBudgetMs = 200;
const bookFirstPageWithinBudget = bookJourney ? new Counter('book_journey_first_exact_within_budget') : undefined;
const bookReceiptReplay = bookJourney ? new Rate('book_journey_create_replay_exact') : undefined;
const replayFailures = bookJourney
  ? Object.fromEntries(
      ['overloaded', 'unavailable', 'transport', 'different_acknowledgement', 'other'].map((outcome) => [
        outcome,
        new Counter(`book_journey_create_replay_${outcome}`),
      ]),
    )
  : undefined;
const probeOk = new Rate('index_probe_visible');
const probeCreates = new Rate('index_probe_created');
const probeMs = new Trend('index_probe_ms', true);
const probeSearches = new Counter('index_probe_searches');
const probeOutcomes = Object.fromEntries(
  ['visible', 'missing', 'unavailable', 'restart_required', 'rate_limited', 'transport', 'other'].map((name) => [
    name,
    new Counter(`index_probe_search_${name}`),
  ]),
);
const visibilityFamilies = measureVisibility ? (capacityProfile ? ['subject', 'discovery'] : ['subject']) : [];
const familyMetrics = Object.fromEntries(
  visibilityFamilies.map((family) => [
    family,
    {
      observed: new Rate(`index_${family}_visible`),
      latency: new Trend(`index_${family}_visible_ms`, true),
    },
  ]),
);
const errors = Object.fromEntries(
  ['transport', '401', '403', '404', '409', '422', '429', '500', '503', 'other_status', 'wrong_result'].map((name) => [
    name,
    new Counter(`mixed_error_${name}`),
  ]),
);

const unavailableCodes = ['index_not_ready', 'overloaded', 'semantic_not_ready', 'partition_unavailable', 'other'];
const unavailable = Object.fromEntries(
  Object.keys(operations).map((name) => [
    name,
    Object.fromEntries(unavailableCodes.map((code) => [code, new Counter(`mixed_${name}_503_${code}`)])),
  ]),
);

export const options = {
  scenarios: {
    mixed: {
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration: `${seconds}s`,
      preAllocatedVUs: vus,
      gracefulStop: `${timeout * (bookJourney ? 3 : 1) + 1000}ms`,
      exec: 'mixed',
    },
    ...(measureVisibility && {
      index_visibility: {
        executor: 'constant-vus',
        vus: 1,
        duration: `${seconds}s`,
        gracefulStop: `${probeLimit + timeout * (bookJourney ? 2 : 1) + 7000}ms`,
        exec: 'indexVisibility',
      },
    }),
  },
  setupTimeout: `${setupLimit + (1 + Math.ceil(accounts.length / seedBatchSize)) * timeout + 15000}ms`,
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  systemTags: ['status', 'method', 'name', 'scenario', 'expected_response', 'error_code'],
  thresholds: {
    mixed_valid: ['rate==1'],
    ...Object.fromEntries(Object.entries(offeredByOperation(mix, rate * seconds)).map(([name, count]) => [
      `mixed_${name}_issued`, [`count==${count}`, 'count>0'],
    ])),
    ...Object.fromEntries(Object.keys(operations).map((name) => [`mixed_${name}_valid`, ['rate==1']])),
    dropped_iterations: ['count==0'],
    mixed_settled: [`count>=${rate * seconds}`],
    ...(measureVisibility && {
      mixed_setup_visible: ['rate==1'],
      index_probe_visible: ['rate==1'],
      index_visible_samples: ['count>0'],
    }),
    ...(target ? { mixed_success_in_window: [`count>=${target * seconds}`] } : {}),
    ...(target && capacityProfile
      ? Object.fromEntries(
          Object.entries(mixCounts).map(([name, count]) => [
            `mixed_${name}_success_in_window`,
            [`count>=${Math.ceil((target * seconds * count) / mix.length)}`],
          ]),
        )
      : {}),
    ...(bookJourney && measureVisibility && { book_journey_create_replay_exact: ['rate==1'] }),
    ...(p95Budget
      ? Object.fromEntries(
          Object.keys(operations).flatMap((name) => [
            [`mixed_${name}_successful_ms`, [`p(95)<${p95Budget}`]],
            [`mixed_${name}_within_budget`, ['rate>=0.95']],
          ]),
        )
      : {}),
  },
};

function requestArgs(name, path, method, account, body, key, limit = timeout) {
  const headers = {};
  // The isolated listener uses this marker only for attribution. Scored runs
  // send the original requests, and no application code consumes the marker.
  if (__ENV.MIXED_DIAGNOSTIC_STEPS === '1' && path === '/v1/subjects:search')
    headers['X-Diagnostic-Step'] =
      name === 'book.search.first' ? 'first' : name === 'book.search.second' ? 'next' : 'probe';
  if (name === 'subject.read' && (detailFixture || bookJourney)) headers['Accept-Language'] = 'zh-Hant,en';
  if (account) headers.Authorization = `Bearer ${account.bearer}`;
  if (body) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = JSON.stringify(key);
  return [
    method,
    origin + path,
    body ? JSON.stringify(body) : null,
    {
      headers,
      tags: { name },
      redirects: 0,
      timeout: `${limit}ms`,
    },
  ];
}

function request(...args) {
  return http.request(...requestArgs(...args));
}

function value(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}

function createArgs(account, key, bookCase) {
  return requestArgs(
    'subject.create',
    '/v1/subjects',
    'POST',
    account,
    {
      type: 'schema:Book',
      labels: { en: key },
      ...(bookCase && { statements: bookJourneyCreateStatements(bookCase) }),
    },
    key,
  );
}

function created(response, key, bookCase, acknowledgedAt = Date.now()) {
  const item = value(response)?.subject;
  const id =
    response.status === 201 &&
    item?.type === 'schema:Book' &&
    item.labels?.en === key &&
    item.revision === 1 &&
    (!bookCase || matchesBookJourneyStatements(item.statements, bookCase)) &&
    typeof item.id === 'string' &&
    response.headers.Location === `/v1/subjects/${item.id}`
      ? item.id
      : null;
  return { response, id, acknowledgedAt };
}

function create(account, key, bookCase) {
  return created(http.request(...createArgs(account, key, bookCase)), key, bookCase);
}

function prepareReplayReceipts() {
  const receipts = [];
  for (let first = 0; first < accounts.length; first += seedBatchSize) {
    const seeds = Array.from({ length: Math.min(seedBatchSize, accounts.length - first) }, (_, offset) => {
      const account = first + offset;
      const key = `qreplay${sha256(accounts[account].id, 'hex').slice(0, 32)}`;
      return { account, key };
    });
    const replies = http.batch(seeds.map(({ account, key }) => createArgs(accounts[account], key)));
    for (const [i, { account, key }] of seeds.entries()) {
      const { response, id } = created(replies[i], key);
      if (!id) throw new Error(`Setup replay receipt for actor ${account} failed (HTTP ${response.status})`);
      receipts.push({ account, key, id });
    }
  }
  return receipts;
}

function searchBody(subject, languages) {
  if (languages) return { representation: 'discovery-v1', text: subject.text, languages, limit: 20 };
  return { text: subject.text, filter: { type: { in: ['schema:Book'] } }, languages: ['en'], limit: 10 };
}

function containsSubject(response, subject, discovery, expectedOrder, requireEvidence, labelLanguages) {
  if (response.status !== 200) return false;
  const page = value(response);
  if (discovery) {
    const hits = page?.hits;
    if (typeLabels && labelLanguages) {
      const check = checkPublicTypeLabels(hits, labelLanguages, typeLabels.byLanguage);
      checkedTypeLabels.add(check.checked);
      wrongTypeLabels.add(check.valid ? 0 : 1);
      if (!check.valid) return false;
    }
    return (
      Array.isArray(hits) &&
      (!expectedOrder || matchesPublicSearchPage(page, expectedOrder, rankBoundary === 'exhausted')) &&
      hits.some(
        (hit) =>
          hit?.key?.owner === 'semantic' &&
          hit.key.id === subject.id &&
          hit.key.kind === subject.kind &&
          hasCurrentSubjectEvidence(hit, subject.id),
      )
    );
  }
  return (
    Number.isFinite(Date.parse(page?.as_of)) &&
    Array.isArray(page?.subjects) &&
    page.subjects.some(
      (hit) => hit?.id === subject.id && (!requireEvidence || hasCurrentSubjectEvidence(hit, subject.id)),
    )
  );
}

function search(account, subject, limit = timeout, languages) {
  const response = request(
    'subject.search',
    '/v1/subjects:search',
    'POST',
    account,
    searchBody(subject, languages),
    undefined,
    limit,
  );
  return {
    response,
    found: containsSubject(
      response,
      subject,
      Boolean(languages),
      rankFixture ? subject.expectedOrder : undefined,
      false,
      languages,
    ),
  };
}

function traceStep(step, response, startedAtMs, finishedAtMs, correct, body) {
  const status = response.status;
  const problem = status >= 400 ? (body ?? value(response)) : null;
  const id = problem?.request_id;
  const code = problem?.code;
  return {
    step,
    status,
    startedAtMs,
    finishedAtMs,
    correct,
    ...(typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) && { requestId: id }),
    ...(typeof code === 'string' && /^[a-z0-9_]{1,80}$/.test(code) && { code }),
  };
}

function timeoutResponse(response) {
  return response.error_code === 1050 || [408, 504].includes(response.status) ||
    (response.status === 503 && value(response)?.code === 'deadline_exceeded');
}

function readBookJourney(row, steps, ordinal) {
  const dispatched = Date.now();
  function observe(step, end, response) {
    const timing = arrivalTiming(execution.scenario.startTime, rate, ordinal, dispatched, end);
    bookSteps[step].arrival.add(timing.arrivalMs);
    bookSteps[step].timedOut.add(timeoutResponse(response) ? 1 : 0);
  }
  const page = (step, expected, cursor) => {
    bookSteps[step].issued.add(1);
    const start = Date.now();
    const response = request(
      'book.search.' + step,
      '/v1/subjects:search',
      'POST',
      undefined,
      bookJourneySearchBody(row, row.text, row.first.length, cursor),
    );
    const body = value(response);
    const found =
      response.status === 200 &&
      matchesBookJourneyPage(body, expected, step === 'second') &&
      body.hits.every((hit) => sha256(bookJourneyEvidenceText(hit), 'hex') === row.evidenceSha256[hit.key.id]);
    const end = Date.now();
    const elapsed = end - start;
    if (steps) steps.push(traceStep(step, response, start, end, found, body));
    observe(step, end, response);
    bookSteps[step].valid.add(found);
    bookSteps[step].latency.add(elapsed);
    if (step === 'first') {
      const timing = arrivalTiming(execution.scenario.startTime, rate, ordinal, start, end);
      bookFirstPageWithinBudget.add(found && timing.arrivalMs <= bookFirstPageBudgetMs ? 1 : 0);
    }
    return { response, found, body };
  };
  const first = page('first', row.first);
  if (!first.found) return first;
  const second = page('second', row.second, first.body.next);
  if (!second.found) return second;
  const id = second.body.hits[0].key.id;
  bookSteps.detail.issued.add(1);
  const start = Date.now();
  const args = requestArgs('subject.read', `/v1/subjects/${id}`, 'GET');
  const admissionHeader = 'X-Rezics-Book-Detail-Admission';
  const credit = second.response.headers[admissionHeader];
  if (credit) args[3].headers[admissionHeader] = credit;
  const response = http.request(...args);
  const body = value(response);
  const detail = body?.subject;
  const found =
    response.status === 200 &&
    detail?.id === id &&
    detail.type === 'schema:Book' &&
    sha256(response.body, 'hex') === row.detailSha256;
  bookSteps.detail.valid.add(found);
  const end = Date.now();
  bookSteps.detail.latency.add(end - start);
  observe('detail', end, response);
  if (steps) steps.push(traceStep('detail', response, start, end, found, body));
  return { response, found };
}

async function observeFamily(family, account, book, ack, deadline, measured) {
  const discovery = family === 'discovery';
  const namedBook = discovery && book.filterCase;
  const body = namedBook
    ? bookJourneySearchBody(namedBook, book.text, 10)
    : searchBody(book, discovery ? ['en'] : undefined);
  let status;
  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const args = requestArgs(
      'subject.search',
      '/v1/subjects:search',
      'POST',
      namedBook ? undefined : account,
      body,
      undefined,
      Math.min(timeout, remaining),
    );
    const response = await http.asyncRequest(...args);
    const receivedAt = Date.now();
    status = response.status;
    const namedBookPage = namedBook ? value(response) : undefined;
    const restart = namedBook && isBookPublicationRestart(status, namedBookPage);
    const found =
      receivedAt <= deadline &&
      (!namedBook || namedBookPage?.bookDisclosureChecked === true) &&
      containsSubject(response, book, discovery, undefined, capacityProfile);
    if (measured) {
      probeSearches.add(1);
      const outcome = found
        ? 'visible'
        : restart
          ? 'restart_required'
          : ({ 0: 'transport', 200: 'missing', 429: 'rate_limited', 503: 'unavailable' }[status] ?? 'other');
      probeOutcomes[outcome].add(1);
    }
    if (found) return { family, ms: receivedAt - ack, status };
    if (!restart && ![0, 200, 429, 503].includes(status)) break;
    const delay = Math.min(250, deadline - Date.now());
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  }
  return { family, ms: null, status };
}

async function observeIndex(account, book, ack, measured, limit = probeLimit) {
  const observations = await Promise.all(
    visibilityFamilies.map((family) => observeFamily(family, account, book, ack, ack + limit, measured)),
  );
  if (measured)
    for (const { family, ms } of observations) {
      familyMetrics[family].observed.add(ms !== null);
      if (ms !== null) familyMetrics[family].latency.add(ms);
    }
  const ms = observations.every((row) => row.ms !== null) ? Math.max(...observations.map((row) => row.ms)) : null;
  return { ms, observations };
}

export async function setup() {
  const receipts = mixCounts.replay ? prepareReplayReceipts() : [];
  const run = deterministicRunId ?? crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  if (!measureVisibility) return { run, seed: null, receipts };
  const key = `q${run}seed`;
  const filterCase = bookJourney?.cases[0];
  const { id, response, acknowledgedAt } = create(accounts[0], key, filterCase);
  if (!id)
    throw new Error(
      `Setup subject creation failed (HTTP ${response.status}, ${value(response)?.code ?? 'invalid subject'})`,
    );
  const result = await observeIndex(
    accounts[0],
    { id, text: key, kind: 'schema:Book', filterCase },
    acknowledgedAt,
    false,
    setupLimit,
  );
  setupVisibility.add(result.ms !== null);
  if (result.ms === null) {
    const message = `Setup Book visibility failed ${JSON.stringify(result.observations)}`;
    if (capacityProfile || !subjects.length) throw new Error(message);
    console.error(message);
  }
  return { run, seed: { id, key }, receipts };
}

let lastReceipt;
export function mixed({ run, seed, receipts }) {
  const index = execution.scenario.iterationInTest;
  // The executor can start an extra iteration at the duration boundary.
  if (index >= rate * seconds) return;
  if (index === 0) {
    windowStart.add(execution.scenario.startTime);
    console.info(`Mixed request window opened at ${new Date(execution.scenario.startTime).toISOString()}`);
  }
  const { name, offset } = slots[index % slots.length];
  // Rotate each operation independently, including actor/book counts divisible by the length of the mix.
  const occurrence = Math.floor(index / slots.length) * mixCounts[name] + offset;
  const actor = occurrence % accounts.length;
  const account = accounts[actor];
  const bookCase = bookJourney?.cases[occurrence % bookJourney.cases.length];
  const subject = bookCase
    ? bookDetails[occurrence % bookDetails.length]
    : subjects.length
      ? subjects[occurrence % subjects.length]
      : seed && { id: seed.id, text: seed.key };
  started.add(1);
  operations[name].issued.add(1);
  const start = Date.now();
  let response, ok, createAck;
  const steps = scheduleTrace && name === 'search' && bookCase ? [] : undefined;
  if (name === 'subject') {
    response = request('subject.read', `/v1/subjects/${subject.id}`, 'GET');
    ok =
      response.status === 200 &&
      value(response)?.subject?.id === subject.id &&
      (!(detailFixture || bookJourney) || sha256(response.body, 'hex') === subject.detailSha256);
  } else if (name === 'inbox') {
    response = request('notifications.count', `/v1/accounts/${account.id}/notifications/count`, 'GET', account);
    const count = value(response);
    ok =
      response.status === 200 &&
      Number.isInteger(count?.count) &&
      count.count >= 0 &&
      count.count <= 100 &&
      typeof count.capped === 'boolean' &&
      ['current-visible-unread', 'current-visible-lower-bound'].includes(count.basis) &&
      count.witness?.kind === 'current-disclosure' &&
      Number.isFinite(Date.parse(count.witness.at));
  } else if (name === 'search') {
    const languages = rawCorpus ? (occurrence % 2 ? ['en'] : ['zh-Hant', 'en']) : undefined;
    const result = bookCase ? readBookJourney(bookCase, steps, index) : search(account, subject, timeout, languages);
    response = result.response;
    ok = result.found;
  } else if (name === 'create') {
    const key = `q${run}w${index.toString(36)}`;
    const made = create(account, key, bookCase);
    response = made.response;
    ok = made.id !== null;
    if (ok) {
      lastReceipt = { account: actor, id: made.id, key };
      if (ackCapture) createAck = made;
    }
  } else {
    (lastReceipt ? previousCreateReplays : seedReplays).add(1);
    const receipt = lastReceipt ?? receipts[replayFallback === 'shared' ? 0 : actor];
    const replay = create(accounts[receipt.account], receipt.key);
    response = replay.response;
    ok = replay.id === receipt.id;
  }
  const end = Date.now();
  const timing = arrivalTiming(execution.scenario.startTime, rate, index, start, end);
  latency.add(timing.arrivalMs);
  operations[name].dispatchDelay.add(timing.dispatchDelayMs);
  operations[name].service.add(timing.serviceMs);
  operations[name].timedOut.add(timeoutResponse(response) ? 1 : 0);
  operations[name].latency.add(timing.arrivalMs);
  if (ok === true) operations[name].successfulLatency.add(timing.arrivalMs);
  settled.add(1);
  valid.add(ok === true);
  operations[name].valid.add(ok === true);
  const successfulInWindow = ok && end < execution.scenario.startTime + seconds * 1000 ? 1 : 0;
  completedInWindow.add(successfulInWindow);
  operations[name].completedInWindow.add(successfulInWindow);
  if (scheduleTrace) {
    const correct = ok === true;
    console.info(
      'Mixed Scheduled Outcome ' +
        JSON.stringify({
          ordinal: index,
          name,
          correct,
          scoredAtMs: end,
          windowStartMs: execution.scenario.startTime,
          steps: steps ?? [traceStep(name, response, start, end, correct)],
        }),
    );
  }
  if (createAck) {
    console.info(
      'Mixed Create ACK ' +
        JSON.stringify({
          capture: ackCapture,
          run,
          windowStartMs: execution.scenario.startTime,
          ordinal: index,
          actorId: account.id,
          subjectId: createAck.id,
          startedAtMs: start,
          acknowledgedAtMs: createAck.acknowledgedAt,
          scoredAtMs: end,
          responseSha256: sha256(response.body, 'hex'),
        }),
    );
  }
  if (p95Budget) operations[name].withinBudget.add(successfulInWindow === 1 && timing.arrivalMs < p95Budget);
  if (!ok) {
    const status = response.status;
    const reason =
      status === 0
        ? 'transport'
        : status >= 200 && status < 300
          ? 'wrong_result'
          : String(status) in errors
            ? String(status)
            : 'other_status';
    errors[reason].add(1);
    if (status === 503) {
      const code = value(response)?.code;
      unavailable[name][unavailableCodes.includes(code) ? code : 'other'].add(1);
    }
  }
}

export async function indexVisibility({ run }) {
  const i = execution.scenario.iterationInTest;
  const account = accounts[i % accounts.length];
  const key = `q${run}p${i.toString(36)}`;
  const filterCase = bookJourney?.cases[i % bookJourney.cases.length];
  const { id, acknowledgedAt, response } = create(account, key, filterCase);
  probeCreates.add(id !== null);
  const sample = id
    ? (await observeIndex(account, { id, text: key, kind: 'schema:Book', filterCase }, acknowledgedAt, true)).ms
    : null;
  if (bookReceiptReplay && replayFailures && id) {
    const replay = create(account, key, filterCase);
    const exact = replay.id === id && replay.response.body === response.body;
    bookReceiptReplay.add(exact);
    if (!exact) {
      const status = replay.response.status;
      if (status === 201) replayFailures.different_acknowledgement.add(1);
      else if (status === 503) {
        const outcome = value(replay.response)?.code === 'overloaded' ? 'overloaded' : 'unavailable';
        replayFailures[outcome].add(1);
      } else if (status === 0) replayFailures.transport.add(1);
      else replayFailures.other.add(1);
    }
  }
  probeOk.add(sample !== null);
  visible.add(sample === null ? 0 : 1);
  if (sample !== null) probeMs.add(sample);
  sleep(5);
}

export function handleSummary({ metrics }) {
  const values = (metric) => metrics[metric]?.values ?? {};
  const planned = rate * seconds;
  const dispatched = values('mixed_started').count ?? 0;
  const dropped = values('dropped_iterations').count ?? 0;
  // Keep the executor's raw drop counter alongside the fixed plan used to score arrivals.
  const scheduled = dispatched + dropped;
  const offered = offeredByOperation(mix, planned);
  const operation = (name) => {
    const v = values(`mixed_${name}_valid`);
    const inWindow = values(`mixed_${name}_success_in_window`).count ?? 0;
    return {
      arrivals: arrivalCounts(
        offered[name],
        values(`mixed_${name}_issued`).count ?? 0,
        v.passes ?? 0,
        v.fails ?? 0,
        values(`mixed_${name}_timed_out`).count ?? 0,
        seconds,
      ),
      dispatchDelayMs: values(`mixed_${name}_dispatch_delay_ms`),
      serviceMs: values(`mixed_${name}_service_ms`),
      successful: v.passes ?? 0,
      failed: v.fails ?? 0,
      successfulInWindow: inWindow,
      successfulAfterWindow: (v.passes ?? 0) - inWindow,
      successfulRps: inWindow / seconds,
      latencyMs: values(`mixed_${name}_ms`),
      ...(p95Budget && {
        arrivalBudget: arrivalBudget(offered[name], values(`mixed_${name}_within_budget`).passes ?? 0, p95Budget),
      }),
      unavailable: Object.fromEntries(
        unavailableCodes.map((code) => [code, values(`mixed_${name}_503_${code}`).count ?? 0]),
      ),
      successfulLatencyMs: v.passes ? values(`mixed_${name}_successful_ms`) : null,
    };
  };
  const outcomes = values('mixed_valid');
  const successful = outcomes.passes ?? 0;
  const failed = outcomes.fails ?? 0;
  const inWindow = values('mixed_success_in_window').count ?? 0;
  const probes = values('index_probe_visible');
  const bookCases = bookJourney?.cases;
  const fixtureCount = bookCases
    ? new Set([...bookCases.flatMap((row) => [...row.first, ...row.second]), ...bookDetails.map(({ id }) => id)]).size
    : subjects.length || (measureVisibility ? 1 : 0);
  const lanes = Object.fromEntries(Object.keys(operations).map((n) => [n, operation(n)]));
  const report = {
    arrivalClock: dropped ? 'unresolved-dropped-slots' : 'scheduled',
    incompleteOperations: Object.keys(lanes).filter((key) => !lanes[key].arrivals.allCorrect),
    actorAndSubjectSha256: sha256(
      JSON.stringify([
        Array.from(accounts, (actor) => actor.id),
        bookCases
          ? Array.from(bookCases, (row) => [row.second[0], row.text])
          : Array.from(subjects, (subject) => [subject.id, subject.text]),
      ]),
      'hex',
    ),
    profile,
    ...(ackCapture && { createAckCapture: ackCapture }),
    ...(deterministicRunId && { runIncarnation: deterministicRunId }),
    mixPer20Arrivals: mixCounts,
    offeredRps: rate,
    durationSeconds: seconds,
    windowStartMs: dispatched ? (values('mixed_window_start_ms').value ?? null) : null,
    preAllocatedVUs: vus,
    targetRps: target ?? null,
    successfulP95BudgetMs: p95Budget ?? null,
    accounts: accounts.length,
    ...(rawCorpus
      ? {
          publicCorpusSha256: sha256(
            JSON.stringify(Array.from(subjects, ({ id, kind, text }) => [id, kind, text])),
            'hex',
          ),
        }
      : { fixtureBooks: fixtureCount }),
    fixtureSubjects: fixtureCount,
    searchMode: !checksRank
      ? null
      : bookJourney
        ? 'filtered-book-journey'
        : rawCorpus
          ? 'original-title-discovery'
          : 'book',
    detailBodyChecked: !createOnly && Boolean(detailFixture || bookJourney),
    ...(detailFixture && {
      detailAcceptLanguage: 'zh-Hant,en',
      detailReferenceSha256: sha256(
        JSON.stringify(Array.from(subjects, ({ id, detailSha256 }) => [id, detailSha256])),
        'hex',
      ),
    }),
    searchOrderChecked: checksRank && Boolean(rankFixture || bookJourney),
    searchExhaustionChecked: checksRank && (rankBoundary === 'exhausted' || Boolean(bookJourney)),
    ...(createOnly && bookJourney && { createStatementsFixtureSha256: bookJourney.sha256 }),
    ...(bookJourney &&
      !createOnly && {
        bookJourney: {
          fixtureSha256: bookJourney.sha256,
          queryCases: bookCases.length,
          standaloneDetailSubjects: new Set(bookDetails.map(({ id }) => id)).size,
          standaloneDetailReferenceSha256: sha256(JSON.stringify(bookDetails), 'hex'),
          scoredUnit: 'complete-original-action',
          detailAcceptLanguage: 'zh-Hant,en',
          firstPageHttpArrivalBudget: arrivalBudget(
            offered.search ?? 0,
            values('book_journey_first_exact_within_budget').count ?? 0,
            bookFirstPageBudgetMs,
          ),
          searchSteps: Object.fromEntries(
            Object.keys(bookSteps).map((step) => [
              step,
              {
                arrivals: arrivalCounts(
                  offered.search ?? 0,
                  values(`book_journey_${step}_issued`).count ?? 0,
                  values(`book_journey_${step}_valid`).passes ?? 0,
                  values(`book_journey_${step}_valid`).fails ?? 0,
                  values(`book_journey_${step}_timed_out`).count ?? 0,
                  seconds,
                ),
                valid: values(`book_journey_${step}_valid`),
                latencyMs: values(`book_journey_${step}_ms`),
                arrivalMs: values(`book_journey_${step}_arrival_ms`),
              },
            ]),
          ),
          publicationProbeReplay: {
            ...values('book_journey_create_replay_exact'),
            failures: Object.fromEntries(
              Object.keys(replayFailures).map((outcome) => [
                outcome,
                values(`book_journey_create_replay_${outcome}`).count ?? 0,
              ]),
            ),
          },
        },
      }),
    ...(typeLabels && {
      publicTypeLabelCheck: {
        release: typeLabels.release,
        fixtureSha256: typeLabels.sha256,
        matchedCurrentTypeTerms: values('mixed_public_type_labels_checked').count ?? 0,
        rejectedPages: values('mixed_public_type_label_pages_rejected').count ?? 0,
      },
    }),
    ...(rankFixture && {
      searchOrderSha256: sha256(
        JSON.stringify(Array.from(subjects, ({ id, expectedOrder }) => [id, expectedOrder])),
        'hex',
      ),
    }),
    setupVisibility: values('mixed_setup_visible'),
    planned,
    scheduled,
    dispatched,
    droppedByK6: dropped,
    missedArrivals: planned - dispatched,
    failedArrivals: planned - inWindow,
    unfinished: dispatched - successful - failed,
    successful,
    failed,
    successfulInWindow: inWindow,
    successfulAfterWindow: successful - inWindow,
    successfulRps: inWindow / seconds,
    latencyMs: values('mixed_ms'),
    operations: lanes,
    replayFallback,
    setupReceiptReplays: values('mixed_seed_replays').count ?? 0,
    previousCreateReceiptReplays: values('mixed_previous_create_replays').count ?? 0,
    plannedReceiptReplays: (values('mixed_replay_valid').passes ?? 0) + (values('mixed_replay_valid').fails ?? 0),
    clientFailureRetries: 0,
    failures: Object.fromEntries(Object.keys(errors).map((n) => [n, values(`mixed_error_${n}`).count ?? 0])),
    indexVisibility: {
      measured: measureVisibility,
      observed: probes.passes ?? 0,
      failed: probes.fails ?? 0,
      createFailures: values('index_probe_created').fails ?? 0,
      notObservedAfterAck: (values('index_probe_created').passes ?? 0) - (probes.passes ?? 0),
      searches: values('index_probe_searches').count ?? 0,
      searchOutcomes: Object.fromEntries(
        Object.keys(probeOutcomes).map((name) => [name, values(`index_probe_search_${name}`).count ?? 0]),
      ),
      families: Object.fromEntries(
        visibilityFamilies.map((family) => {
          const counts = values(`index_${family}_visible`);
          return [
            family,
            {
              observed: counts.passes ?? 0,
              notObservedAfterAck: counts.fails ?? 0,
              observedLatencyMs: counts.passes ? values(`index_${family}_visible_ms`) : null,
            },
          ];
        }),
      ),
      maxObservationMs: probeLimit,
      pollIntervalMs: 250,
      observedLatencyMs: values('index_probe_ms'),
    },
  };
  const json = JSON.stringify(report, null, 2) + '\n';
  return { stdout: json, ...(__ENV.MIXED_REPORT ? { [__ENV.MIXED_REPORT]: json } : {}) };
}
