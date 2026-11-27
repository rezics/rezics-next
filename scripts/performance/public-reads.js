// Read-only arrival-rate acceptance against a populated catalogue and its ordinary workers.
import { SharedArray } from 'k6/data';
import execution from 'k6/execution';
import http from 'k6/http';
import { Counter, Rate, Trend } from 'k6/metrics';
import { hasCurrentSubjectEvidence } from './search-evidence.js';

const origin = __ENV.KERNEL_URL?.replace(/\/$/, '');
if (!origin || !__ENV.PUBLIC_READ_FIXTURE) throw new Error('Set KERNEL_URL and PUBLIC_READ_FIXTURE');
const subjects = new SharedArray('public subjects', () => {
  const { subjects } = JSON.parse(open(__ENV.PUBLIC_READ_FIXTURE));
  if (!Array.isArray(subjects) || !subjects.length || subjects.some((s) => !s.id || !s.kind || !s.text))
    throw new Error('Each public fixture subject requires its id, kind and searchable text');
  if (new Set(subjects.map((s) => s.id)).size !== subjects.length) throw new Error('Duplicate public fixture subject');
  return subjects;
});
const minimumKindRows = new Map();
for (const { kind } of subjects) minimumKindRows.set(kind, Math.min(6, (minimumKindRows.get(kind) ?? 0) + 1));

function positive(name, fallback) {
  const value = Number(__ENV[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Invalid ${name}`);
  return value;
}

const journeys = ['home', 'subject', 'page', 'kind', 'text', 'pagination'];
const failures = new Counter('public_read_failures');
const valid = new Rate('public_read_valid');
const latency = new Trend('public_journey_ms', true);
const vus = positive('PUBLIC_READ_VUS', 32);
const budget = positive('PUBLIC_READ_P95_MS', 100);

export const options = {
  scenarios: {
    catalogue: {
      executor: 'constant-arrival-rate',
      rate: positive('PUBLIC_READ_RATE', 12),
      timeUnit: '1s',
      duration: `${positive('PUBLIC_READ_SECONDS', 60)}s`,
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
  if (response.status !== 200) throw new Error(`http_${response.status}`);
  return response.json();
}

function run(journey, subject, languages) {
  const get = (path, body) => read(path, body, languages, journey);
  const search = (query) => get('/v1/subjects:search', { representation: 'discovery-v1', languages, ...query });
  if (journey === 'home') {
    const page = get('/v1/feedItems?stream=home&limit=20');
    const ids = page.feedItems?.map((item) => item.id);
    return page.sources?.discovery === 'ready' && ids?.length === 20 && ids.every(Boolean) && new Set(ids).size === 20;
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
  const keys = [...first.hits, ...second.hits].map((hit) => hit.key);
  // The native mixed index orders by ID and then kind. Different owners can use the same raw ID.
  return keys.every(({ id, kind }, i) => {
    if (!id || !kind) return false;
    const prior = keys[i - 1];
    return !prior || prior.id < id || (prior.id === id && prior.kind < kind);
  });
}

export default function () {
  const iteration = execution.scenario.iterationInTest;
  const journey = journeys[iteration % journeys.length];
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
    latency.add(Date.now() - start, { journey, result: accurate ? 'valid' : 'failed' });
  }
}
