import type { KernelClient } from '@rezics/client';
import type { PublicFigure, RatingQuestion, Ratings } from '../../features/pages/subject-ratings';
import type { FakeRoute } from '../fake-modules';
import realmRecording from '../recorded/realm.json';
import subjectSourceStatisticsRecording from '../recorded/subject-source-statistics.json';

type SubjectRoutes = ReturnType<KernelClient['subjects']>;
export type AggregateResponse = NonNullable<Awaited<ReturnType<SubjectRoutes['ratings']['get']>>['data']>;
export type SourceStatisticsResponse = NonNullable<
  Awaited<ReturnType<SubjectRoutes['source-statistics']['get']>>['data']
>;
type VoteResponse = NonNullable<Awaited<ReturnType<ReturnType<SubjectRoutes['ratings']>['vote']['get']>>['data']>;

export const GLOBAL = '00000000-0000-8000-8000-000000000000';
export const QUESTION = '00000000-0000-7000-8000-000000000001';
export const IMPORTED_VN_SUBJECT_ID = '01a1773a-f700-7074-b1ee-5e05671d3be3';

export const standardRatingQuestion: RatingQuestion = {
  id: QUESTION,
  revision: 1,
  label: 'How much did you like this work?',
  grain: 'work',
  scale: { min: 0, max: 20, displayStep: 1 },
};
export const reviewQuestions = [
  standardRatingQuestion,
  {
    ...standardRatingQuestion,
    id: '0193b700-0000-7000-8000-000000000071',
    label: 'How well did the pacing work for you?',
  },
  {
    ...standardRatingQuestion,
    id: '0193b700-0000-7000-8000-000000000072',
    label: '挿絵は物語の世界をどのくらい豊かにしましたか？',
  },
  {
    ...standardRatingQuestion,
    id: '0193b700-0000-7000-8000-000000000073',
    label: 'Dans quelle mesure la traduction restitue-t-elle le rythme et la voix de chaque personnage ?',
  },
  {
    ...standardRatingQuestion,
    id: '0193b700-0000-7000-8000-000000000074',
    meaning: 'How much did you enjoy the writing style?',
    scale: { min: 1, max: 5, displayStep: 1 },
  },
] as const;
const emptyPublicFigure: PublicFigure = {
  questionId: QUESTION,
  populationId: GLOBAL,
  scale: standardRatingQuestion.scale,
  count: 0,
  state: 'insufficient_data',
  mean: null,
  score: null,
};
const readyPublicFigure: PublicFigure = {
  ...emptyPublicFigure,
  count: 1203,
  state: 'ready',
  mean: 8.4,
  score: 8.3,
};

export const ratingPopulationRealms = [
  { id: '01a1a000-0000-7000-8000-000000000002', name: 'The Quiet Novel Club' },
  { id: '01a1a000-0000-7000-8000-000000000051', name: 'Night Shift Translators' },
  { id: '01a1a000-0000-7000-8000-000000000052', name: 'Hearth and Skillet' },
  { id: '01a1a000-0000-7000-8000-000000000053', name: 'Weekend Readers' },
  { id: '01a1a000-0000-7000-8000-000000000054', name: 'Small Press Discussion' },
  { id: '01a1a000-0000-7000-8000-000000000055', name: 'Small Press Discussion' },
];

const histogram = (entries: [number, number][]) => {
  const values = Array.from({ length: 21 }, () => 0);
  for (const [unit, count] of entries) values[unit] = count;
  return values;
};

const globalScore = {
  population: GLOBAL,
  count: 1203,
  freshness: { asOf: null, updating: false },
  mean: 16.8,
  histogram: histogram([
    [14, 50],
    [15, 100],
    [16, 150],
    [17, 700],
    [18, 160],
    [19, 30],
    [20, 13],
  ]),
} satisfies AggregateResponse['figures'][number];

const bookScoreHistogram = histogram([
  [0, 1],
  [2, 4],
  [4, 7],
  [6, 19],
  [8, 21],
  [10, 47],
  [12, 63],
  [14, 84],
  [15, 70],
  [16, 18],
  [17, 158],
  [18, 50],
  [19, 88],
  [20, 292],
]);
const bookScoreCount = bookScoreHistogram.reduce((sum, count) => sum + count, 0);
const bookScoreMean = bookScoreHistogram.reduce((sum, count, units) => sum + count * units, 0) / bookScoreCount;
const bookScore = {
  ...globalScore,
  count: bookScoreCount,
  mean: bookScoreMean,
  histogram: bookScoreHistogram,
} satisfies AggregateResponse['figures'][number];

const importedStatistics = [
  {
    source: 'vndb',
    sourceRecordId: 'v4',
    scale: { min: 1, max: 10 },
    mean: 8.4,
    count: 267,
    asOf: '2026-10-20',
    licence: 'ODbL-1.0',
    attribution: 'VNDB',
  },
] satisfies SourceStatisticsResponse;
/** Synthetic scores on independent source scales, admitted through the installed response type. */
export const independentSourceStatistics = [
  ...importedStatistics,
  {
    source: 'bangumi',
    sourceRecordId: '1851',
    scale: { min: 1, max: 10 },
    mean: 7.26,
    count: 492,
    asOf: '2026-10-23',
    licence: 'CC-BY-SA-3.0',
    attribution: 'Bangumi contributors',
  },
] satisfies SourceStatisticsResponse;

const emptyStatistics = subjectSourceStatisticsRecording as SourceStatisticsResponse;

const emptyGlobal = {
  population: GLOBAL,
  count: 0,
  freshness: { asOf: null, updating: false },
} satisfies AggregateResponse['figures'][number];

const ownVote = { audience: 'private', units: 17, revision: 1, at: '2026-10-28T00:00:00.000Z' } satisfies VoteResponse;

export type RatingsFixtureName =
  | 'book-showcase-ratings'
  | 'subject-ratings-rich'
  | 'subject-ratings-figure-unavailable'
  | 'subject-ratings-statistics-failed'
  | 'subject-ratings-sparse'
  | 'subject-ratings-empty'
  | 'subject-ratings-global'
  | 'subject-ratings-realms'
  | 'subject-ratings-below-threshold'
  | 'subject-ratings-imported'
  | 'subject-ratings-own-forbidden';

export type RatingsFixture = {
  aggregate: AggregateResponse;
  statistics: SourceStatisticsResponse;
  voteStatus: number;
  vote?: VoteResponse;
  preview: Ratings;
  statisticsStatus?: number;
  figureStatus?: number;
  sparse?: boolean;
};

function aggregate(figures: AggregateResponse['figures']): AggregateResponse {
  return { question: QUESTION, subject: '00000000-0000-4000-8000-000000000001', figures };
}

const baseRatingsFixtures: Record<
  Exclude<
    RatingsFixtureName,
    | 'subject-ratings-statistics-failed'
    | 'subject-ratings-sparse'
    | 'subject-ratings-rich'
    | 'subject-ratings-figure-unavailable'
  >,
  RatingsFixture
> = {
  'subject-ratings-empty': {
    aggregate: aggregate([emptyGlobal]),
    statistics: emptyStatistics,
    voteStatus: 404,
    preview: {
      question: standardRatingQuestion,
      figure: emptyPublicFigure,
      figures: [emptyGlobal],
      statistics: emptyStatistics,
      realms: [],
      own: null,
    },
  },
  'subject-ratings-global': {
    aggregate: aggregate([globalScore]),
    statistics: emptyStatistics,
    voteStatus: 404,
    preview: {
      question: standardRatingQuestion,
      figure: readyPublicFigure,
      figures: [globalScore],
      statistics: [],
      realms: [],
      own: null,
    },
  },
  'book-showcase-ratings': {
    aggregate: aggregate([bookScore]),
    statistics: emptyStatistics,
    voteStatus: 404,
    preview: {
      question: standardRatingQuestion,
      figure: { ...readyPublicFigure, count: bookScoreCount, mean: bookScoreMean / 2, score: bookScoreMean / 2 },
      figures: [bookScore],
      statistics: emptyStatistics,
      realms: [],
      own: null,
    },
  },
  'subject-ratings-realms': {
    aggregate: aggregate([
      globalScore,
      {
        population: ratingPopulationRealms[0]!.id,
        count: 36,
        freshness: { asOf: null, updating: false },
        mean: 17.61,
        histogram: histogram([
          [17, 14],
          [18, 22],
        ]),
      },
      {
        population: ratingPopulationRealms[1]!.id,
        count: 82,
        freshness: { asOf: null, updating: false },
        mean: 16.4,
        histogram: histogram([
          [16, 49],
          [17, 33],
        ]),
      },
      { population: ratingPopulationRealms[2]!.id, count: 0, freshness: { asOf: null, updating: false } },
    ]),
    statistics: emptyStatistics,
    voteStatus: 200,
    vote: ownVote,
    preview: {
      question: standardRatingQuestion,
      figure: readyPublicFigure,
      figures: [
        globalScore,
        {
          population: ratingPopulationRealms[0]!.id,
          count: 36,
          mean: 17.61,
          histogram: histogram([
            [17, 14],
            [18, 22],
          ]),
        },
        {
          population: ratingPopulationRealms[1]!.id,
          count: 82,
          mean: 16.4,
          histogram: histogram([
            [16, 49],
            [17, 33],
          ]),
        },
        { population: ratingPopulationRealms[2]!.id, count: 0 },
      ],
      statistics: [],
      realms: ratingPopulationRealms,
      own: ownVote.units,
    },
  },
  'subject-ratings-below-threshold': {
    aggregate: aggregate([{ population: GLOBAL, count: 3, freshness: { asOf: null, updating: false }, remaining: 2 }]),
    statistics: emptyStatistics,
    voteStatus: 404,
    preview: {
      question: standardRatingQuestion,
      figure: { ...emptyPublicFigure, count: 3 },
      figures: [{ population: GLOBAL, count: 3, remaining: 2 }],
      statistics: [],
      realms: [],
      own: null,
    },
  },
  'subject-ratings-imported': {
    aggregate: aggregate([emptyGlobal]),
    statistics: importedStatistics,
    voteStatus: 404,
    preview: {
      question: standardRatingQuestion,
      figure: emptyPublicFigure,
      figures: [emptyGlobal],
      statistics: importedStatistics,
      realms: [],
      own: null,
    },
  },
  'subject-ratings-own-forbidden': {
    aggregate: aggregate([emptyGlobal]),
    statistics: emptyStatistics,
    voteStatus: 403,
    preview: {
      question: standardRatingQuestion,
      figure: emptyPublicFigure,
      figures: [emptyGlobal],
      statistics: [],
      realms: [],
      own: null,
    },
  },
};

const richRatingsFixture: RatingsFixture = {
  ...baseRatingsFixtures['subject-ratings-realms'],
  statistics: independentSourceStatistics,
  vote: { ...ownVote, units: 0 },
  preview: {
    ...baseRatingsFixtures['subject-ratings-realms'].preview,
    statistics: independentSourceStatistics,
    own: 0,
  },
};

export const ratingsFixtures: Record<RatingsFixtureName, RatingsFixture> = {
  ...baseRatingsFixtures,
  'subject-ratings-rich': richRatingsFixture,
  'subject-ratings-figure-unavailable': { ...richRatingsFixture, figureStatus: 503 },
  'subject-ratings-statistics-failed': { ...baseRatingsFixtures['subject-ratings-realms'], statisticsStatus: 503 },
  'subject-ratings-sparse': { ...baseRatingsFixtures['subject-ratings-realms'], sparse: true },
};

let selectedName: RatingsFixtureName | undefined;

export function selectRatingsFixture(name?: RatingsFixtureName): void {
  selectedName = name;
}

function selectedFixture(request: Request): RatingsFixture {
  const name =
    selectedName ??
    (globalThis as typeof globalThis & { __rezicsStoryContext?: { ratingsFixture?: string } }).__rezicsStoryContext
      ?.ratingsFixture;
  if (!name || !Object.hasOwn(ratingsFixtures, name)) return ratingsFixtures['subject-ratings-empty'];

  const subjectId = new URL(request.url).pathname.split('/')[3];
  if (name === 'subject-ratings-imported' && subjectId !== IMPORTED_VN_SUBJECT_ID)
    return ratingsFixtures['subject-ratings-empty'];

  return ratingsFixtures[name as RatingsFixtureName];
}

function aggregateRoute(request: Request, path: string, fixture: RatingsFixture) {
  const subject = path.split('/')[3]!;
  const requested = requestUrl(request).searchParams.getAll('population');
  return {
    status: 200,
    question: requestUrl(request).searchParams.get('question') ?? fixture.aggregate.question,
    subject,
    figures: requested.map(
      (population) =>
        fixture.aggregate.figures.find((figure) => figure.population === population) ?? {
          population,
          count: 0,
          freshness: { asOf: null, updating: false },
        },
    ),
  } satisfies AggregateResponse & { status: number };
}

const requestUrl = (request: Request) => new URL(request.url);

function ratingsRoutes(): FakeRoute[] {
  const aggregateAnswer: NonNullable<FakeRoute['story']> = ({ request, match }) =>
    match ? aggregateRoute(request, match[0], selectedFixture(request)) : undefined;
  const statisticsAnswer: NonNullable<FakeRoute['story']> = ({ request }) => ({
    status: selectedFixture(request).statisticsStatus ?? 200,
    __responseBody: selectedFixture(request).statisticsStatus
      ? { code: 'overloaded' }
      : selectedFixture(request).statistics,
  });
  const voteAnswer: NonNullable<FakeRoute['story']> = ({ request }) => {
    const fixture = selectedFixture(request);
    if (fixture.voteStatus === 200 && fixture.vote) return { status: 200, ...fixture.vote };
    return { status: fixture.voteStatus, ...(fixture.voteStatus === 404 ? { code: 'not_found' } : {}) };
  };
  return [
    {
      method: 'GET',
      path: /^\/v1\/subjects\/[^/]+\/ratings$/,
      story: aggregateAnswer,
      fixture: aggregateAnswer,
    },
    {
      method: 'GET',
      path: /^\/v1\/subjects\/[^/]+\/source-statistics$/,
      story: statisticsAnswer,
      fixture: statisticsAnswer,
    },
    {
      method: 'GET',
      path: /^\/v1\/subjects\/[^/]+\/ratings\/[^/]+\/vote$/,
      story: voteAnswer,
      fixture: voteAnswer,
    },
  ];
}

const emptyWorkQuestions = () => ({ status: 200, rows: [], next: null });
const populationLabels: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const { ids } = (await request.clone().json()) as { ids: string[] };
  const { realms } = selectedFixture(request).preview;
  return {
    status: 200,
    realms: ids.flatMap((id) => {
      const realm = realms.find((item) => item.id === id);
      if (!realm) return [];
      const recorded = realmRecording.realm.realmId === id ? realmRecording.realm : undefined;
      return [{ id, title: realm.name, address: recorded?.address ?? null, summary: recorded?.summary ?? '' }];
    }),
  };
};

export const routes: FakeRoute[] = [
  ...ratingsRoutes(),
  { method: 'POST', path: '/v1/realms:labels', story: populationLabels, fixture: populationLabels },
  { method: 'GET', path: '/v1/rating-questions/work', story: emptyWorkQuestions, fixture: emptyWorkQuestions },
  {
    method: 'GET',
    path: '/v1/rating-questions',
    story: ({ request }) => {
      if (requestUrl(request).searchParams.has('realm')) return { status: 200, ratingQuestions: [], next: null };
      const fixture = selectedFixture(request);
      if (
        fixture === ratingsFixtures['book-showcase-ratings'] ||
        fixture === ratingsFixtures['subject-ratings-global'] ||
        fixture === ratingsFixtures['subject-ratings-below-threshold']
      )
        return { status: 200, ratingQuestions: [...reviewQuestions], next: null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/[^/]+\/ratings\/populations$/,
    story: ({ request }) => populationPage(request),
    fixture: ({ request }) => populationPage(request),
  },
  {
    method: 'GET',
    path: /^\/v1\/realms\/[^/]+$/,
    story: ({ request }) => populationRealm(request),
    fixture: ({ request }) => populationRealm(request),
  },
  {
    method: 'GET',
    path: /^\/v1\/rating-questions\/[^/]+$/,
    story: ({ request }) => ({
      status: 200,
      ...(reviewQuestions.find((q) => requestUrl(request).pathname.endsWith('/' + q.id)) ?? standardRatingQuestion),
    }),
    fixture: () => ({ status: 200, ...standardRatingQuestion }),
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/[^/]+\/figure$/,
    story: ({ request }) => publicFigureResponse(selectedFixture(request)),
    fixture: ({ request }) => publicFigureResponse(selectedFixture(request)),
  },
];

function publicFigureResponse(fixture: RatingsFixture) {
  return fixture.figureStatus
    ? { status: fixture.figureStatus, code: 'overloaded' }
    : { status: 200, figure: fixture.preview.figure };
}

// Declared native DTO fixtures for connected consumers; no membership, credential freshness or native proof is inferred.
function populationPage(request: Request) {
  const url = new URL(request.url);
  const fixture = selectedFixture(request);
  if (url.searchParams.get('question') !== QUESTION) return { status: 400, code: 'invalid_request' };
  const cursor = url.searchParams.get('cursor');
  const continuation = `recorded.opaque.${url.pathname.split('/')[3]}.next`;
  if (cursor !== null && cursor !== continuation) return { status: 400, code: 'invalid_cursor' };
  return {
    status: 200,
    populations:
      fixture.sparse && cursor === null ? [] : fixture.preview.realms.map(({ id }) => ({ population: id, count: 1 })),
    next: fixture.sparse && cursor === null ? continuation : null,
  };
}
function populationRealm(request: Request) {
  const id = new URL(request.url).pathname.split('/')[3];
  const item = ratingPopulationRealms.find((item) => item.id === id);
  if (!item || !selectedFixture(request).preview.realms.some((realm) => realm.id === item.id)) return;
  return { status: 200, realm: { ...realmRecording.realm, realmId: item.id, title: item.name } };
}
