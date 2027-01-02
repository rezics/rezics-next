// Read-only arrival-rate acceptance against a populated catalogue and its ordinary workers.
import { SharedArray } from 'k6/data';
import execution from 'k6/execution';
import http from 'k6/http';
import { Counter, Rate, Trend } from 'k6/metrics';
import { arrivalCounts, arrivalTiming, offeredByOperation, timeoutResponse } from './arrival-budget.js';
import { hasCurrentSubjectEvidence, homeReadOutcome, matchesPublicSearchOrder } from './search-evidence.js';

const origin = __ENV.KERNEL_URL?.replace(/\/$/, '');
if (!origin || !__ENV.PUBLIC_READ_FIXTURE) throw new Error('Set KERNEL_URL and PUBLIC_READ_FIXTURE');
const subjects = new SharedArray('public subjects', () => {
  const { subjects } = JSON.parse(open(__ENV.PUBLIC_READ_FIXTURE));
  if (!Array.isArray(subjects) || !subjects.length || subjects.some((s) => !s.id || !s.kind || !s.text))
    throw new Error('Each public fixture subject requires its id, kind and searchable text');
  if (new Set(subjects.map((s) => s.id)).size !== subjects.length) throw new Error('Duplicate public fixture subject');
  return subjects;
});
// Frozen independently of the two measured requests. Compare complete mixed-owner identities.
const order = new SharedArray('public pagination order', () => {
  if (!__ENV.PUBLIC_READ_ORDER) throw new Error('Set PUBLIC_READ_ORDER to the six expected public keys');
  const keys = JSON.parse(open(__ENV.PUBLIC_READ_ORDER));
  if (!Array.isArray(keys) || keys.length !== 6 ||
    keys.some((key) => !Array.isArray(key) || key.length !== 3 || key.some((v) => typeof v !== 'string' || !v)) ||
    new Set(keys.map((key) => JSON.stringify(key))).size !== 6)
    throw new Error('Expected six distinct [owner, kind, id] keys in public ID order');
  return keys;
});
const minimumKindRows = new Map();
for (const { kind } of subjects) minimumKindRows.set(kind, Math.min(6, (minimumKindRows.get(kind) ?? 0) + 1));

function positive(name, fallback) {
  const value = Number(__ENV[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Invalid ${name}`);
  return value;
}

const journeys = ['home', 'subject', 'page', 'kind', 'text', 'pagination'];
const rate = positive('PUBLIC_READ_RATE', 12);
const seconds = positive('PUBLIC_READ_SECONDS', 60);
const plan = offeredByOperation(journeys, rate * seconds);
if (Object.values(plan).includes(0)) throw new Error('Schedule at least one visit for every required public journey');
const lanes = Object.fromEntries(journeys.map((name) => [name, {
  issued: new Counter(`public_${name}_issued`),
  timedOut: new Counter(`public_${name}_timed_out`),
  queue: new Trend(`public_${name}_queue`, true),
  service: new Trend(`public_${name}_service`, true),
}]));
const failures = new Counter('public_read_failures');
const valid = new Rate('public_read_valid');
const latency = new Trend('public_journey_ms', true);
const vus = positive('PUBLIC_READ_VUS', 32);
const budget = positive('PUBLIC_READ_P95_MS', 100);

export const options = {
  scenarios: {
    catalogue: {
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration: `${seconds}s`,
      preAllocatedVUs: vus,
      maxVUs: vus,
    },
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    dropped_iterations: ['count==0'],
    'public_read_failures{reason:wrong_result}': ['count==0'],
    'public_read_failures{reason:http_503}': ['count==0'],
    'public_read_failures{detail:text_id_missing}': ['count==0'],
    'public_read_failures{detail:text_evidence_unconfirmed}': ['count==0'],
    ...Object.fromEntries(
      journeys.flatMap((journey) => [
        [`public_${journey}_issued`, [`count==${plan[journey]}`]],
        [`public_read_valid{journey:${journey}}`, ['rate==1']],
        [`http_req_duration{journey:${journey}}`, [`p(95)<${budget}`]],
        [
          `public_journey_ms{journey:${journey},result:valid}`,
          [`p(95)<${budget * (journey === 'pagination' ? 2 : 1)}`],
        ],
      ]),
    ),
  },
};

function read(path, body, languages, journey) {
  const response = http.request(body ? 'POST' : 'GET', origin + path, body ? JSON.stringify(body) : null, {
    headers: { 'Accept-Language': languages.join(','), 'Content-Type': 'application/json' },
    tags: { journey, name: journey },
    timeout: '8s',
  });
  if (timeoutResponse(response)) lanes[journey].timedOut.add(1);
  if (response.status !== 200) throw new Error(`http_${response.status}`);
  return response.json();
}

function run(journey, subject, languages) {
  const get = (path, body) => read(path, body, languages, journey);
  const search = (query) => get('/v1/subjects:search', { representation: 'discovery-v1', languages, ...query });
  if (journey === 'home') {
    const page = get('/v1/feedItems?stream=home&limit=20');
    return homeReadOutcome(page);
  }
  if (journey === 'subject') return get(`/v1/subjects/${subject.id}`).subject?.id === subject.id;
  if (journey === 'page') {
    const page = get('/v1/pages:read', { target: { subject: subject.id }, languages });
    return page.subject === subject.id && !!page.document;
  }
  if (journey === 'kind') {
    const { hits } = search({ filter: { kind: { in: [subject.kind] } }, limit: 6 });
    return (
      Array.isArray(hits) &&
      hits.length >= minimumKindRows.get(subject.kind) &&
      hits.length <= 6 &&
      hits.every((hit) => hit.key.kind === subject.kind && hit.key.id) &&
      new Set(hits.map((hit) => hit.key.id)).size === hits.length
    );
  }
  if (journey === 'text') {
    const { hits } = search({ text: subject.text, limit: 20 });
    const hit = hits?.find((hit) => hit.key.id === subject.id && hit.key.kind === subject.kind);
    if (!hit) return 'text_id_missing';
    return hasCurrentSubjectEvidence(hit, subject.id) || 'text_evidence_unconfirmed';
  }
  const query = { sort: 'id', limit: 3 };
  const first = search(query);
  if (first.hits?.length !== 3 || !first.next) return false;
  const second = search({ ...query, cursor: first.next });
  if (second.hits?.length !== 3) return false;
  return matchesPublicSearchOrder([...first.hits, ...second.hits], Array.from(order));
}

export default function () {
  const iteration = execution.scenario.iterationInTest;
  if (iteration >= rate * seconds) return;
  const journey = journeys[iteration % journeys.length];
  lanes[journey].issued.add(1);
  const round = Math.floor(iteration / journeys.length);
  const subject = subjects[round % subjects.length];
  const languages = Math.floor(round / subjects.length) % 2 ? ['zh-Hant', 'en'] : ['en'];
  const start = Date.now();
  let accurate = false;
  try {
    const outcome = run(journey, subject, languages);
    accurate = outcome === true;
    if (!accurate)
      failures.add(1, { journey, reason: 'wrong_result', detail: typeof outcome === 'string' ? outcome : 'invalid' });
  } catch (error) {
    const reason = /^http_\d+$/.test(error.message) ? error.message : 'invalid_response';
    failures.add(1, { journey, reason });
  } finally {
    valid.add(accurate, { journey });
    const timing = arrivalTiming(execution.scenario.startTime, rate, iteration, start, Date.now());
    lanes[journey].queue.add(timing.dispatchDelayMs);
    lanes[journey].service.add(timing.serviceMs);
    latency.add(timing.arrivalMs, { journey, result: accurate ? 'valid' : 'failed' });
  }
}

export function handleSummary({ metrics }) {
  const values = (name) => metrics[name]?.values ?? {};
  const dropped = values('dropped_iterations').count ?? 0;
  const routes = Object.fromEntries(journeys.map((name) => {
    const result = values(`public_read_valid{journey:${name}}`);
    const counts = arrivalCounts(plan[name], values(`public_${name}_issued`).count ?? 0,
      result.passes ?? 0, result.fails ?? 0, values(`public_${name}_timed_out`).count ?? 0, seconds);
    const arrivalMs = values(`public_journey_ms{journey:${name},result:valid}`);
    const requestMs = values(`http_req_duration{journey:${name}}`);
    const met = !dropped && counts.allCorrect && requestMs['p(95)'] < budget &&
      arrivalMs['p(95)'] < budget * (name === 'pagination' ? 2 : 1);
    return [name, { ...counts, met, arrivalMs, requestMs, dispatchDelayMs: values(`public_${name}_queue`),
      serviceMs: values(`public_${name}_service`) }];
  }));
  const incomplete = journeys.filter((name) => !routes[name].met);
  const json = JSON.stringify({ rate, seconds, budget, dropped, arrivalClock: dropped ? 'unresolved-dropped-slots' : 'scheduled',
    routes, incomplete, passed: !incomplete.length,
    failures: {
      wrongResult: values('public_read_failures{reason:wrong_result}').count ?? 0,
      unavailable: values('public_read_failures{reason:http_503}').count ?? 0,
      missingTextId: values('public_read_failures{detail:text_id_missing}').count ?? 0,
      unconfirmedText: values('public_read_failures{detail:text_evidence_unconfirmed}').count ?? 0,
    },
  }, null, 2) + '\n';
  return { stdout: json, ...(__ENV.PUBLIC_READ_REPORT ? { [__ENV.PUBLIC_READ_REPORT]: json } : {}) };
}
