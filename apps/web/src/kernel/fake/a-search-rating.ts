import { GLOBAL, PUBLIC_RATING_SCALE, QUESTION, type PublicFigure } from '../../features/pages/subject-ratings';
import type { DiscoveryPage } from '../../search/discovery';
import type { KernelRecording } from '../fake.ts';
import type { FakeRoute } from '../fake-modules.ts';
import { chosenLabels, isRecord, languageList } from './languages.ts';

const ids = [
  '00000000-0000-4000-8000-000000000761',
  '00000000-0000-4000-8000-000000000762',
  '00000000-0000-4000-8000-000000000763',
] as const;
const questionId = '00000000-0000-7000-8000-000000000001';
const globalPopulationId = '00000000-0000-8000-8000-000000000000';

function rating(subjectId: string, score: number) {
  return {
    questionId,
    populationId: globalPopulationId,
    subjectId,
    count: 27,
    mean: score,
    score,
    priorEpoch: null,
    revision: 'story-global-score-v1',
    asOf: '2026-10-27T00:00:00Z',
  };
}

const stories = {
  status: 200,
  subjects: [
    {
      id: ids[0],
      type: 'schema:Book',
      labels: { en: 'Kokoro', 'zh-Hans': '心' },
      descriptions: { en: 'A classic novel by Natsume Soseki.', 'zh-Hans': '夏目漱石的经典小说。' },
      publicRating: rating(ids[0], 8.6),
      figure: {
        questionId: QUESTION,
        populationId: GLOBAL,
        scale: { ...PUBLIC_RATING_SCALE, displayStep: 1 },
        count: 27,
        state: 'ready',
        mean: 8.6,
        score: 8.5,
      } satisfies PublicFigure,
      storyOverlay: true,
    },
    {
      id: ids[1],
      type: 'schema:Book',
      labels: { en: 'The Little Prince', 'zh-Hans': '小王子' },
      descriptions: {
        en: 'A pilot meets a young visitor from another world.',
        'zh-Hans': '飞行员遇见来自另一个世界的小小访客。',
      },
      publicRating: rating(ids[1], 8.1),
      figure: {
        questionId: QUESTION,
        populationId: GLOBAL,
        scale: { ...PUBLIC_RATING_SCALE, displayStep: 1 },
        count: 27,
        state: 'ready',
        mean: 8.1,
        score: 8.0,
      } satisfies PublicFigure,
    },
    {
      id: ids[2],
      type: 'schema:Book',
      labels: { en: 'An Unscored Story', 'zh-Hans': '尚无评分的故事' },
      descriptions: { en: 'No public score has been published.', 'zh-Hans': '尚未发布公开评分。' },
    },
  ],
  next: null,
  as_of: '2026-10-27T00:00:00Z',
} as const satisfies KernelRecording;

function discoveryStory(languages: readonly string[]): DiscoveryPage {
  return {
    hits: stories.subjects.map((book) => {
      const labels = chosenLabels(book.labels, languages, 'en');
      const language = Object.keys(labels)[0]!;
      return {
        key: { owner: 'semantic', kind: book.type, route: 0, id: book.id },
        matchEvidence: { state: 'unavailable' },
        summary: {
          kind: 'subject',
          value: {
            id: book.id,
            type: book.type,
            types: [book.type, 'schema:CreativeWork'],
            label: { value: labels[language]!, language },
            creativeWork: true,
            cover: null,
          },
        },
        labels,
        descriptions: chosenLabels(book.descriptions, languages, 'en'),
        ...('figure' in book ? { figure: book.figure } : {}),
      };
    }),
    kinds: { values: [{ id: 'schema:Book', labels: { en: 'Book', 'zh-Hans': '图书' }, icon: 'book' }], next: null },
    next: null,
    as_of: '2026-10-27T00:00:00Z',
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const body: unknown = await request
        .clone()
        .json()
        .catch(() => undefined);
      if (!isRecord(body) || body.sort !== 'rating') return;
      if (body.representation !== 'discovery-v1') return structuredClone(stories);
      if (body.text === 'Kokoro' && body.ratingPopulation === undefined && body.cursor === undefined)
        return { status: 200, ...discoveryStory(languageList(body.languages)) };
    },
  },
];
