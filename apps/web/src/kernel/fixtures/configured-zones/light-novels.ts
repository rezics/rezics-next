import type { CompositionNode, PageFilter, ZoneConfiguration } from '@rezics/composition';
import { copy, type Copy } from './rainfall-station';

const title = copy('Light novels', 'ライトノベル', '輕小說專區');
const introduction = copy(
  'New volumes, reader favourites and first encounters with other worlds.',
  '新刊から読者に人気の一冊まで、次に旅する世界を探そう。',
  '從各家新刊、讀者收藏與異界故事中，找到下一本想讀的書。',
);

type LightNovelSelection = {
  formSubjectId: string;
  topicSubjectId: string;
  special?: { zoneId: string; title: Copy };
  encyclopediaZoneId?: string;
};

/** Every shelf starts with a literary form. No publisher, store, title match or manual shelf supplies it. */
export function lightNovelZoneConfiguration({
  formSubjectId,
  topicSubjectId,
  special,
  encyclopediaZoneId,
}: LightNovelSelection): ZoneConfiguration {
  const form = { statement: { property: 'wdt:P7937', in: [formSubjectId] } };
  function shelf(id: string, label: Copy, sort: 'name' | 'collections', extra?: PageFilter): CompositionNode {
    return {
      type: 'TypeList',
      props: {
        id,
        title: label,
        types: ['schema:Book'],
        sort,
        paged: true,
        // The full catalogue crosses a real list boundary, even after selecting two lengths.
        limit: id === 'all' ? 2 : 12,
        filter: extra ? { and: [form, extra] } : form,
      },
    };
  }
  const books = copy('Browse the shelves', '本棚をめぐる', '逛書架');
  const all = copy('All light novels', '全作品', '全部輕小說');
  const recent = copy('2026 releases', '2026年の新刊', '2026 年新刊');
  const popular = copy('Most collected', '人気の本', '收藏排行');
  const worlds = copy('Crossing into another world', '異界への扉', '穿越異界');
  const selection: CompositionNode = {
    type: 'ListTabs',
    props: {
      id: 'shelves',
      title: books,
      active: 'latest',
      children: [
        shelf('latest', recent, 'name', {
          statement: { property: 'schema:datePublished', range: { gte: 2026, lte: 2026 } },
        }),
        shelf('popular', popular, 'collections'),
        shelf('worlds', worlds, 'name', { statement: { property: 'schema:keywords', in: [topicSubjectId] } }),
        shelf('all', all, 'name'),
      ],
    },
  };
  const features: CompositionNode[] = [];
  if (special)
    features.push({
      type: 'Section',
      props: {
        id: 'launch',
        title: copy('Series spotlight', 'シリーズ特集', '系列特寫'),
        children: [
          {
            type: 'Text',
            props: {
              id: 'excerpt',
              text: copy(
                'Start with a free excerpt, meet the cast and explore every volume.',
                '試し読み、登場人物の紹介、既刊案内をまとめて読む。',
                '從第一章試閱開始，認識登場人物，再挑一本帶走。',
              ),
            },
          },
          {
            type: 'LinkGrid',
            props: {
              id: 'special',
              links: [{ label: special.title, href: '/zones/' + encodeURIComponent(special.zoneId) }],
            },
          },
        ],
      },
    });
  if (encyclopediaZoneId)
    features.push({
      type: 'Section',
      props: {
        id: 'guide',
        title: copy('A reader’s guide', '読書案内', '讀者指南'),
        children: [
          {
            type: 'Text',
            props: {
              id: 'question',
              text: copy(
                'Why do so many doors to other worlds hide in railway stations?',
                'なぜ駅には異界への入り口があるのだろう。',
                '為什麼通往異界的入口，常常藏在車站？',
              ),
            },
          },
          {
            type: 'LinkGrid',
            props: {
              id: 'dictionary',
              links: [
                {
                  label: copy('Visit the fan encyclopedia', 'ファン事典を開く', '逛逛專題百科'),
                  href: '/zones/' + encodeURIComponent(encyclopediaZoneId),
                },
              ],
            },
          },
        ],
      },
    });
  return structuredClone<ZoneConfiguration>({
    labels: title,
    introductions: introduction,
    primaryLanguage: 'ja',
    scope: ['book/all'],
    pages: [
      {
        id: '9ba29021-f190-4f7f-8e75-1d03ff47234d',
        route: '',
        document: {
          root: { props: { appearance: { cover: 'portrait', surface: 'flat', headingScale: 'lg' } } },
          content: [
            { type: 'Heading', props: { id: 'title', level: 1, text: title } },
            { type: 'Text', props: { id: 'intro', text: introduction } },
            selection,
            ...(features.length === 2
              ? [
                  {
                    type: 'Columns',
                    props: { id: 'features', split: 'even', start: [features[0]], end: [features[1]] },
                  },
                ]
              : features),
          ],
        },
      },
    ],
  });
}
