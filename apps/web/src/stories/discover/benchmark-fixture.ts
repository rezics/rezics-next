import { prepareStoryServerRequests, storyAccountId } from '../../../.storybook/react-start';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { compareBenchmarkReports, reportOrigin, type BenchmarkReport } from '@rezics/document/benchmark-reports';
import type { BenchmarkCommand, BenchmarkPage } from '@rezics/document/benchmarks';
import type { BenchmarkRanking, BenchmarkRun } from '@rezics/document/benchmark-tasks';
import { benchmarkUsageFixture } from './benchmark-usage-fixture';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';

const id = (n: number) => '019db901-17dc-7b92-bde8-' + String(n).padStart(12, '0');
export const timetable = id(42);
export const kestrel = id(10);
export const comparison = encodeURIComponent(timetable + '~2,' + id(41) + '~1');
const labels = new Map([
  [id(1), 'Timetable extraction'],
  [id(2), 'Product lookup'],
  [id(3), 'Service disruption notices'],
  [id(15), 'Kestrel 3.1'],
  [kestrel, 'Kestrel 3.2'],
  [id(11), 'Plover Mini'],
  [id(13), 'Plover XL'],
  [id(14), 'Kestrel 3.3'],
  [id(12), 'Meridian Long Context 3.1 · December research preview'],
]);
const prompts = [
  'The 16:18 service from Ashford calls at Birch at 16:34 and reaches Carr at 17:21. When does it leave Ashford?',
  'The night train departs Glen at 23:45 and reaches Ashford at 05:40 the next day. Return the arrival time.',
  'The train from Birch was due at 08:30. It now leaves 15 minutes late. Return its revised departure time.',
];
async function taskFor(input: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const digest = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { input, digest };
}
const header = {
  subjectId: id(1),
  title: 'Timetable extraction',
  category: 'Reading',
  publisher: 'Station Lab',
  owned: false,
  visibility: 'public',
  mode: 'exact',
  outputType: 'text',
  taskCount: prompts.length,
  instruction: 'Return only the requested local time in 24-hour HH:MM format.',
} as const;
const items: BenchmarkPage['items'] = [
  { ...header, id: timetable, version: '2.0', createdAt: '2026-06-03T11:30:00Z' },
  { ...header, id: id(41), version: '1.0', createdAt: '2026-03-03T11:30:00Z' },
  {
    ...header,
    id: id(40),
    subjectId: id(2),
    title: 'Product lookup',
    category: 'Retail',
    version: 'Spring',
    instruction: 'Return only the requested product code.',
    createdAt: '2026-02-12T08:20:00Z',
  },
];

const reported = {
  ...header,
  id: id(39),
  subjectId: id(3),
  title: 'Ticket processing',
  category: 'Operations',
  version: 'May',
  mode: 'reported',
  metric: 'Tickets/hour',
  instruction: 'Report the number of completed tickets per hour for this shift.',
  createdAt: '2026-05-15T09:30:00Z',
} as const;
export const mixedScale = encodeURIComponent(timetable + '~1,' + reported.id + '~1');
type Window = <T>(rows: T[], size: number) => { items: T[]; nextCursor: string | null };

async function fixture(
  query: URLSearchParams,
  extended: boolean,
  limits: boolean,
  select: Window,
  added?: BenchmarkRun,
): Promise<BenchmarkPage | undefined> {
  const version = query.get('id');
  const subject = query.get('subjectId');
  const page: BenchmarkPage = { items: [], providers: [], nextCursor: null };
  const directory = limits ? [...items, reported] : items;
  if (version === reported.id && limits)
    return {
      ...page,
      detail: {
        ...reported,
        tasks: await Promise.all(['Morning shift', 'Afternoon shift', 'Night shift'].map(taskFor)),
        runs: [],
        rankings: [],
        jobs: [],
        battles: [],
      },
    };
  if (!version) return { ...page, items: directory.filter((item) => !subject || item.subjectId === subject) };
  const item = items.find((v) => v.id === version);
  if (!item) return;
  const product = item.subjectId === id(2);
  const tasks = await Promise.all(
    prompts.map((text, index) =>
      taskFor(
        product
          ? 'Sea salt is S42, black tea T10 and pepper P77. Give the code for ' + ['salt', 'tea', 'pepper'][index] + '.'
          : text,
      ),
    ),
  );
  const answers = product ? ['S42', 'T10', 'P77'] : ['16:18', '05:40', '08:45'];
  const runs: BenchmarkRun[] = [];
  const rankings: BenchmarkRanking[] = [];
  const add = (
    provider: string,
    releaseId: string,
    origin: BenchmarkRanking['origin'],
    temperature: number,
    count: number,
    missed: number,
    costUsd?: number,
  ) => {
    const model = { provider, releaseId, origin, settings: { temperature, maxTokens: 64 } };
    const durationMs = costUsd === undefined ? null : 250 + temperature * 500;
    const covered = Math.min(count, tasks.length);
    rankings.push({
      ...model,
      samples: count,
      tasks: covered,
      score: 1 - (missed < covered ? 1 / covered : 0),
      costUsd: costUsd ?? null,
      durationMs,
      tokensPerSecond: durationMs ? 3000 / durationMs : null,
    });
    for (let i = 0; i < count; i++) {
      const task = i % tasks.length;
      runs.push({
        ...model,
        id: id(1000 * (items.indexOf(item) + 1) - runs.length),
        createdAt: new Date(Date.UTC(2026, 5, 10, 17, 55 - runs.length)).toISOString(),
        owned: false,
        task,
        score: task === missed ? 0 : 1,
        output: task === missed ? (product ? 'S24' : ['16:34', '23:45', '08:30'][task]!) : answers[task]!,
        ...(origin === 'external' ? { source: 'https://example.org/model-report' } : {}),
        ...(costUsd === undefined || durationMs === null ? {} : { durationMs, costUsd, outputTokens: 3 }),
      });
    }
  };
  add('Station Lab', kestrel, 'declared', 0, 1, 3);
  add('Cloud Nine', kestrel, 'platform', 0.8, 3, 1, 0.0025);
  add('Cloud Nine', kestrel, 'platform', 0, 12, version === timetable ? 3 : 0, 0.001);
  add('Harbour', id(11), 'external', 0, 3, 2);
  if (extended) {
    const providers = ['Platform East', 'Harbour', 'Northstar', 'Cloud West', 'Relay', 'Station Lab'];
    providers.forEach((provider, index) => {
      for (let i = 1; i <= 12; i++) {
        const missed = (i + index + (version === timetable ? 1 : 0)) % 4;
        add(provider, index % 2 ? id(11) : kestrel, 'platform', i / 10, 3, missed, (7 - index + (i % 3)) / 1000);
      }
    });
  }
  const release = query.get('releaseId');
  if (added && version === timetable) runs.unshift(added);
  const available = select(
    runs.filter((r) => !release || r.releaseId === release),
    16,
  );
  return {
    ...page,
    detail: { ...item, tasks, rankings, runs: available.items, battles: [], jobs: [] },
    nextCursor: available.nextCursor,
  };
}

const study: BenchmarkReport = {
  id: id(93),
  subjectId: id(1),
  visibility: 'public',
  publisher: 'Station Lab',
  owned: false,
  createdAt: '2026-06-10T09:30:00Z',
  origin: 'external',
  method: 'Spring 2026',
  metric: 'Accuracy',
  unit: '%',
  lowerIsBetter: false,
  conditions: 'Test split · zero-shot · no tools',
  results: [
    { releaseId: kestrel, score: 84.5, samples: 400 },
    { releaseId: id(11), score: 79.25, samples: 400 },
    { releaseId: id(13), score: 88, samples: 400 },
    { releaseId: id(14), score: 0, samples: 400 },
  ],
};
const linkedStudy = { ...study, source: 'https://example.org/rail-study#page=7' };
const original = { ...linkedStudy, citation: 'Reading railway timetables · Table 4' };
const replication: BenchmarkReport = {
  ...original,
  id: id(92),
  publisher: 'Harbour',
  citation: 'Independent evaluation · Table 2',
  source: 'https://example.org/timetable-evaluation',
  createdAt: '2026-06-09T08:05:00Z',
  results: [
    { releaseId: kestrel, score: 86, samples: 400 },
    { releaseId: id(12), score: 89.25 },
  ],
};
const translationReports: BenchmarkReport[] = [original, replication].map((report, index) => ({
  ...report,
  subjectId: id(4),
  method: 'Spring 2026',
  metric: 'Translation error rate',
  lowerIsBetter: true,
  conditions: 'English → French · Test split · zero-shot · no tools',
  source: 'https://example.org/translation/' + report.id + '#page=7',
  citation: index ? 'Station names · Table 2' : 'Station names · Table 4',
  results: [
    { releaseId: kestrel, score: index ? 7 : 8, samples: 400 },
    { releaseId: id(14), score: index ? 9 : 6, samples: 400 },
    { releaseId: id(12), score: 7 },
  ],
}));
const lab = 'International Centre for Railway Timetable Evaluation';
const samePublisherReports: BenchmarkReport[] = [
  { ...original, publisher: lab, citation: 'Spring study · Table 4' },
  {
    ...replication,
    publisher: lab,
    citation: 'Spring study · Table 5',
    results: [
      { releaseId: kestrel, score: 84.55, samples: 401 },
      { releaseId: id(11), score: 79.2, samples: 398 },
      { releaseId: id(12), score: 89.25 },
    ],
  },
];
const copy: BenchmarkReport = {
  ...study,
  id: id(91),
  publisher: 'Reading Group',
  citation: 'https://example.org/rail-study#table4',
  results: [
    original.results[0]!,
    { releaseId: id(11), score: 74, samples: 400 },
    { releaseId: id(13), score: 88, samples: 200 },
    { releaseId: id(14), score: 0 },
  ],
};
const declaration: BenchmarkReport = {
  id: id(90),
  subjectId: id(1),
  visibility: 'public',
  publisher: 'Tern',
  owned: false,
  createdAt: '2026-06-02T11:30:00Z',
  origin: 'declared',
  method: 'Spring 2026',
  metric: 'Accuracy',
  unit: 'ratio',
  lowerIsBetter: false,
  results: [{ releaseId: kestrel, score: 0.85 }],
};
const publishers = ['Harbour', 'Station Lab', 'Reading Group'];
const contributors = new Map(Array.from({ length: 9 }, (_, i) => [id(89 - i), i % publishers.length] as const));
const reports = [
  original,
  replication,
  copy,
  declaration,
  ...Array.from(contributors, ([reportId, publisher], i): BenchmarkReport => ({
    ...declaration,
    id: reportId,
    publisher: publishers[publisher]!,
    subjectId: i === 8 ? id(1) : id(2),
    conditions: i === 8 ? original.conditions! : i < 2 ? 'Zero-shot · test split' : i + 1 + '-shot · test split',
    results: [{ releaseId: id(10 + (i % 3)), score: (72 + i) / 100 }],
  })),
  // Page two has the same publisher, metric and unit as the first study, but a different method and inputs.
  {
    ...study,
    id: id(80),
    subjectId: id(3),
    createdAt: '2026-06-01T09:00:00Z',
    method: 'Winter 2025',
    conditions: 'Held-out notices · two examples · no tools',
    citation: 'Reading railway timetables · Table 5',
    source: 'https://example.org/rail-study#page=8',
    results: [
      { releaseId: id(15), score: 74, samples: 200 },
      { releaseId: kestrel, score: 84.5, samples: 200 },
    ],
  },
];
export const reportComparison = (variant: 'comparable' | 'conflict' | 'unknown') =>
  '/benchmarks?view=reports&id=' +
  original.id +
  '&against=' +
  (variant === 'comparable' ? replication : variant === 'conflict' ? copy : declaration).id;
export const translationComparison = reportComparison('comparable') + '&releaseA=' + kestrel + '&releaseB=' + id(14);
export const releaseComparison = '/benchmarks?view=reports&id=' + id(89) + '&against=' + id(88);
export const versionForm = '/benchmarks?publish=1&subjectId=' + original.subjectId;
export const reportForm =
  '/benchmarks?view=reports&publish=1&subjectId=' + original.subjectId + '&releaseId=' + kestrel;

function reportPage(query: URLSearchParams, select: Window, all: BenchmarkReport[]): BenchmarkPage | undefined {
  const base = { items: [], providers: [], nextCursor: null };
  const requested = query.get('id');
  if (requested) {
    const first = all.find((r) => r.id === requested);
    const second = all.find((r) => r.id === query.get('against'));
    if (!first || (query.has('against') && !second)) return;
    if (second)
      return {
        ...base,
        reports: [first, second],
        comparison: compareBenchmarkReports(first, second, {
          sameContributor: contributors.has(first.id) && contributors.get(first.id) === contributors.get(second.id),
        }),
      };
    return { ...base, reports: [first] };
  }
  const available = all.filter(
    (r) =>
      (!query.has('subjectId') || r.subjectId === query.get('subjectId')) &&
      (!query.has('releaseId') || r.results.some((o) => o.releaseId === query.get('releaseId'))),
  );
  const { items, nextCursor } = select(available, 12);
  return { ...base, reports: items, nextCursor };
}

export function prepareBenchmarks(
  scenario?:
    | 'retry'
    | 'extended'
    | 'submission'
    | 'usage'
    | 'limits'
    | 'reports'
    | 'decision'
    | 'sheets'
    | 'updatedSheets'
    | 'translation'
    | 'sameReleaseNames'
    | 'samePublisher'
    | 'repeatedEvidence'
    | 'reportRetry'
    | 'versionRetry'
    | 'withdrawals'
    | 'blindWithdrawal'
    | 'staleEvidence'
    | 'expiredReports'
    | 'sparseReports',
) {
  // The two names coincide, but only one of these releases appears in both reports.
  const sheets = scenario === 'sheets' || scenario === 'updatedSheets';
  const names = new Map(labels);
  if (scenario === 'translation' || scenario === 'decision' || sheets) names.set(id(4), 'Station name translation');
  if (sheets) names.set(id(13), names.get(id(14))!);
  if (scenario === 'sameReleaseNames') names.set(id(14), names.get(kestrel)!);
  let retry = scenario === 'retry';
  let expire = scenario === 'expiredReports';
  const positions = new Map<string, { scope: string; start: number; sparse: boolean; seen?: boolean }>();
  const canReport = scenario === 'reports' || scenario === 'reportRetry' || scenario === 'expiredReports';
  const review = scenario === 'withdrawals' || scenario === 'blindWithdrawal' || scenario === 'versionRetry';
  const release =
    scenario === 'submission' || scenario === 'usage' || canReport || review ? prepareStoryServerRequests() : undefined;
  // The shared-paper case has no free-text locator on either side. The directory keeps its table citations.
  const overrides =
    scenario === 'translation'
      ? translationReports
      : scenario === 'samePublisher'
        ? samePublisherReports
        : scenario === 'repeatedEvidence'
          ? [linkedStudy]
          : [];
  const availableReports = reports.map((report) => overrides.find((row) => row.id === report.id) ?? report);
  if (scenario === 'decision' || sheets) {
    // A second requirement and an incomplete table lie beyond the first directory window.
    availableReports.push(...translationReports.map((report, index) => ({ ...report, id: id(79 - index) })), {
      ...original,
      id: id(77),
      metric: 'Latency',
      unit: 'ms',
      lowerIsBetter: true,
      conditions: 'CPU · single request · median',
      citation: 'Reading railway timetables · Table 6',
      results: [{ releaseId: kestrel, score: 175, samples: 100 }],
    });
  }
  if (scenario === 'updatedSheets') {
    // One candidate changed, the second translation test used tools and latency disappeared.
    const accuracy = availableReports.findIndex((r) => r.id === id(93));
    availableReports[accuracy] = {
      ...original,
      results: original.results.map((r) => (r.releaseId === id(13) ? { ...r, score: 79.5 } : r)),
    };
    const translation = availableReports.findIndex((r) => r.id === id(78));
    availableReports[translation] = {
      ...availableReports[translation]!,
      conditions: 'English → French · Test split · dictionary permitted',
    };
    availableReports.splice(
      availableReports.findIndex((r) => r.id === id(77)),
      1,
    );
  }
  let withheld = canReport;
  let saved: BenchmarkReport | undefined;
  let receipt: string | undefined;
  let added: BenchmarkRun | undefined;
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    // The shared account fixture owns decision sheet sync, including writes from the report page.
    if (
      url.origin === storyKernelOrigin &&
      /^\/v1\/accounts\/[^/]+\/application-data\/sync\/benchmarks$/.test(url.pathname)
    )
      return previous(input, init);
    if ((review || scenario === 'usage') && url.origin === storyKernelOrigin && request.method !== 'GET') {
      // Nothing leaves the story. An interrupted publication has no confirmed receipt.
      return Response.json({}, { status: 503 });
    }
    if (canReport && url.origin === storyKernelOrigin && request.method !== 'GET') {
      if (request.method !== 'POST' || !url.pathname.endsWith('/benchmarks')) return Response.json({}, { status: 405 });
      const command = (await request.json()) as BenchmarkCommand;
      if (command.kind === 'withdrawReport' && command.id === id(95) && withheld) {
        withheld = false;
        return Response.json({ id: command.id });
      }
      if (command.kind === 'withdrawReport' && command.id === saved?.id) {
        saved = undefined;
        receipt = undefined;
        return Response.json({ id: command.id });
      }
      if (command.kind !== 'report') return Response.json({}, { status: 400 });
      const attempt = JSON.stringify([request.headers.get('idempotency-key'), command]);
      if (saved) return receipt === attempt ? Response.json({ id: saved.id }) : Response.json({}, { status: 409 });
      const { kind, ...evidence } = command;
      saved = {
        ...evidence,
        id: id(94),
        publisher: 'Reader',
        createdAt: '2026-06-12T18:00:00Z',
        origin: reportOrigin(command),
        owned: true,
      };
      receipt = attempt;
      if (scenario === 'reportRetry') return Response.json({}, { status: 503 });
      return Response.json({ id: saved.id });
    }
    if (url.origin === window.location.origin && url.pathname === '/api/search/suggestions') {
      const term = url.searchParams.get('q')?.toLowerCase();
      const subjects = [...names]
        .filter(([, label]) => term && label.toLowerCase().includes(term))
        .map(([key, label]) => ({
          id: key,
          type: key < kestrel ? 'rezics:Benchmark' : 'rezics:AIModelRelease',
          labels: { en: label },
          summary: null,
        }));
      return Response.json({
        subjects,
        types: { 'rezics:AIModelRelease': { en: 'Model release' }, 'rezics:Benchmark': { en: 'Benchmark' } },
      });
    }
    if (scenario === 'submission' && url.origin === storyKernelOrigin && request.method !== 'GET') {
      if (request.method !== 'POST' || !url.pathname.endsWith('/benchmarks')) return Response.json({}, { status: 405 });
      const command = (await request.json()) as BenchmarkCommand;
      if (
        command.kind !== 'submit' ||
        command.id !== timetable ||
        command.task !== 2 ||
        command.answer.releaseId !== kestrel ||
        added
      )
        return Response.json({}, { status: 400 });
      added = {
        ...command.answer,
        id: id(101),
        owned: true,
        createdAt: '2026-06-12T18:05:00Z',
        origin: command.answer.source ? 'external' : 'declared',
        task: command.task,
        score: command.answer.output === '08:45' ? 1 : 0,
      };
      return Response.json({ id: timetable });
    }
    if (url.origin === storyKernelOrigin && request.method === 'GET') {
      if (url.pathname === `/v1/accounts/${storyAccountId()}/benchmarks/usage`) {
        if (!request.headers.has('authorization')) return Response.json({}, { status: 403 });
        return Response.json(
          scenario === 'usage' ? benchmarkUsageFixture(url.searchParams.get('before')) : { days: [] },
        );
      }
      if (url.pathname === '/v1/benchmarks') {
        const filters = new URLSearchParams(url.searchParams);
        const cursor = filters.get('cursor');
        filters.delete('cursor');
        filters.sort();
        const scope = filters.toString();
        const position = cursor ? positions.get(cursor) : undefined;
        if (cursor && position?.scope !== scope) return Response.json({ code: 'invalid_cursor' }, { status: 400 });
        // A source change invalidates every position, including the current page's Next.
        if (cursor && (expire || (scenario === 'staleEvidence' && position?.seen))) {
          expire = false;
          positions.clear();
          return Response.json({ code: 'stale_cursor' }, { status: 409 });
        }
        if (position) position.seen = true;
        const select: Window = (rows, size) => {
          const start = position?.start ?? 0;
          const end = position?.sparse ? start : start + size;
          const nextCursor = rows.length > end ? 'story_' + crypto.randomUUID() : null;
          if (nextCursor)
            positions.set(nextCursor, { scope, start: end, sparse: !position && scenario === 'sparseReports' });
          return { items: rows.slice(start, end), nextCursor };
        };
        if (url.searchParams.get('view') === 'reports') {
          if (url.searchParams.get('mine') === '1') {
            if (!request.headers.has('authorization')) return Response.json({}, { status: 403 });
            const receipts = [
              ...(withheld ? [{ id: id(95), createdAt: '2026-06-13T18:00:00Z', available: false }] : []),
              ...(saved ? [{ id: saved.id, createdAt: saved.createdAt, available: true }] : []),
            ];
            return Response.json({ items: [], reports: [], providers: [], receipts, nextCursor: null });
          }
          const page = reportPage(url.searchParams, select, saved ? [saved, ...availableReports] : availableReports);
          return page ? Response.json(page) : Response.json({}, { status: 404 });
        }
        if (retry && url.searchParams.get('cursor')) {
          retry = false;
          return Response.json({}, { status: 503 });
        }
        const page = await fixture(url.searchParams, scenario === 'extended', scenario === 'limits', select, added);
        if (page?.detail?.id === timetable && scenario === 'usage') {
          page.providers = [{ releaseId: kestrel, provider: 'Cloud Nine', outputType: 'text' }];
        }
        if (page?.detail?.id === timetable && scenario === 'withdrawals') {
          page.detail.owned = true;
          for (const run of page.detail.runs) run.owned = run.provider === 'Cloud Nine';
          page.detail.jobs = [id(201), id(202)].map((id) => ({ id, task: 2, state: 'failed' }));
        }
        if (page?.detail?.id === timetable && scenario === 'blindWithdrawal') {
          page.detail = {
            ...page.detail,
            mode: 'arena',
            runs: [],
            rankings: [],
            battles: [
              { id: id(203), task: 2, createdAt: '2026-06-10T01:20:00Z', owned: true, left: '08:45', right: '08:30' },
            ],
          };
        }
        if (added && page?.detail?.id === timetable) {
          const detail = page.detail;
          detail.rankings.push({
            releaseId: kestrel,
            provider: added.provider,
            origin: added.origin,
            ...(added.settings ? { settings: added.settings } : {}),
            tasks: 1,
            samples: 1,
            score: added.score!,
            costUsd: null,
            durationMs: null,
            tokensPerSecond: null,
          });
        }
        return page ? Response.json(page) : Response.json({}, { status: 404 });
      }
      if (url.pathname === '/v1/subjects/previews') {
        const previews = (url.searchParams.get('ids') ?? '').split(',').flatMap((key) => {
          const value = names.get(key);
          if (!value) return [];
          const benchmark = key < kestrel;
          const summary = {
            id: key,
            label: { value, locale: 'en' },
            types: [benchmark ? 'rezics:Benchmark' : 'rezics:AIModelRelease'],
            cover: null,
          };
          return [{ original: key, summary, artwork: [], typeLabel: benchmark ? 'Benchmark' : 'Model release' }];
        });
        return Response.json({ previews });
      }
      const subject = /^\/v1\/subjects\/([^/]+)$/.exec(url.pathname)?.[1];
      const label = subject && names.get(subject);
      if (label)
        return Response.json({
          subject: { id: subject, context: PAGE_GLOBAL_CONTEXT, labels: { en: label } },
          summary: null,
        });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    release?.();
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
  };
}
