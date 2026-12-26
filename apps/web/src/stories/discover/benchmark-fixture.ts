import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { BenchmarkCommand, BenchmarkPage, BenchmarkRanking, BenchmarkRun } from '@rezics/document/benchmarks';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';

const id = (n: number) => '019db901-17dc-7b92-bde8-' + String(n).padStart(12, '0');
export const timetable = id(42);
export const kestrel = id(10);
export const comparison = encodeURIComponent(timetable + '~2,' + id(41) + '~1');
const labels = new Map([
  [id(1), 'Timetable extraction'],
  [id(2), 'Product lookup'],
  [kestrel, 'Kestrel 3.2'],
  [id(11), 'Plover Mini'],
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
async function fixture(query: URLSearchParams, extended: boolean, limits: boolean): Promise<BenchmarkPage | undefined> {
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
  const cursor = query.get('cursor');
  const available = runs.filter((r) => (!release || r.releaseId === release) && (!cursor || r.id < cursor));
  return {
    ...page,
    detail: { ...item, tasks, rankings, runs: available.slice(0, 16), battles: [], jobs: [] },
    nextCursor: available.length > 16 ? available[15]!.id : null,
  };
}

export function prepareBenchmarks(scenario?: 'retry' | 'extended' | 'submission' | 'limits') {
  let retry = scenario === 'retry';
  const release = scenario === 'submission' ? prepareStoryServerRequests() : undefined;
  let added: BenchmarkRun | undefined;
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin === window.location.origin && url.pathname === '/api/search/suggestions') {
      const match = url.searchParams.get('q')?.toLowerCase().includes('kestrel');
      return Response.json({
        subjects: match
          ? [{ id: kestrel, type: 'rezics:AIModelRelease', labels: { en: 'Kestrel 3.2' }, summary: null }]
          : [],
        types: { 'rezics:AIModelRelease': { en: 'Model release' } },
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
      if (url.pathname === '/v1/benchmarks') {
        if (retry && url.searchParams.get('cursor')) {
          retry = false;
          return Response.json({}, { status: 503 });
        }
        const page = await fixture(url.searchParams, scenario === 'extended', scenario === 'limits');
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
          if (!url.searchParams.get('cursor')) {
            detail.runs.unshift(added);
            if (detail.runs.length > 16) {
              detail.runs.pop();
              page.nextCursor = detail.runs[15]!.id;
            }
          }
        }
        return page ? Response.json(page) : Response.json({}, { status: 404 });
      }
      const subject = /^\/v1\/subjects\/([^/]+)$/.exec(url.pathname)?.[1];
      const label = subject && labels.get(subject);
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
