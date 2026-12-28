import type { CompositionNode, ZoneConfiguration } from '@rezics/composition';
import { copy, type Copy } from './rainfall-station';

const name = copy('Night Mail · Fan encyclopedia', '夜行郵便ファン事典', '夜行郵局・專題百科');
const intro = copy(
  'An illustrated guide to messengers, ghosts and doorways between worlds in fiction, manga and games.',
  '小説・マンガ・ゲームを横断して、配達人や幽霊、異界への入り口をたどるファン事典。',
  '從小說、漫畫到遊戲，一起考察信使、幽靈和異界入口。',
);
const works = copy('Works by theme', 'テーマ別の作品', '主題作品索引');
const people = copy('Characters by role', '役割別のキャラクター', '角色屬性索引');
const glossary = copy('Trope glossary', 'モチーフ用語集', '設定與術語');
const couriers = copy('Messengers', '配達人', '信使');
const crossings = copy('Doorways between worlds', '異界への入り口', '異界入口');
const guides = copy('Ghost guides', '幽霊の道案内', '幽靈嚮導');
const station = copy('Why a station?', 'なぜ駅なのか', '為什麼是車站？');
const workTypes = ['schema:Book', 'schema:ComicSeries', 'schema:VideoGame'];
const heading = (text: Copy): CompositionNode => ({ type: 'Heading', props: { id: 'title', level: 1, text } });
const paragraph = (id: string, text: Copy): CompositionNode => ({ type: 'Text', props: { id, text } });
const links = (id: string, entries: { label: Copy; href: string }[]): CompositionNode => ({
  type: 'LinkGrid',
  props: { id, links: entries },
});

function list(id: string, title: Copy, types: string[], terms: string[], limit = 12): CompositionNode {
  const property = types.includes('skos:Concept') ? 'skos:inScheme' : 'schema:keywords';
  return {
    type: 'TypeList',
    props: {
      id,
      title,
      types,
      sort: 'name',
      limit,
      paged: true,
      filter: { statement: { property, in: terms } },
    },
  };
}

function page(id: string, route: string, content: CompositionNode[]) {
  return {
    id,
    route,
    document: {
      root: {
        props: {
          appearance: {
            density: 'compact',
            surface: 'flat',
            cover: 'portrait',
            headingScale: 'md',
          },
        },
      },
      content,
    },
  };
}

type TopicReferences = {
  zoneId: string;
  schemeId: string;
  crossingId: string;
  courierId: string;
  ghostId: string;
  novelZoneId?: string;
  storeZoneId?: string;
};

/** One community's editorial pages and queries over shared Characters, Works and Concepts. */
export function topicEncyclopediaConfiguration({
  zoneId,
  schemeId,
  crossingId,
  courierId,
  ghostId,
  novelZoneId,
  storeZoneId,
}: TopicReferences): ZoneConfiguration {
  const base = '/zones/' + encodeURIComponent(zoneId);
  const sections = [
    { label: works, href: base + '/works' },
    { label: people, href: base + '/characters' },
    { label: glossary, href: base + '/glossary' },
    { label: station, href: base + '/station' },
  ];
  const index = (route: string) =>
    links('index', [{ label: name, href: base }, ...sections.filter((entry) => entry.href !== base + '/' + route)]);
  const broader = [
    ...(novelZoneId
      ? [
          {
            label: copy('Light novels', 'ライトノベル', '輕小說專區'),
            href: '/zones/' + encodeURIComponent(novelZoneId),
          },
        ]
      : []),
    ...(storeZoneId
      ? [
          {
            label: copy('Game catalogue', 'ゲームカタログ', '遊戲商店目錄'),
            href: '/zones/' + encodeURIComponent(storeZoneId),
          },
        ]
      : []),
  ];
  const roles = ['wd:Q95074'];
  const terms = [courierId, crossingId, ghostId];
  return structuredClone<ZoneConfiguration>({
    labels: name,
    introductions: intro,
    primaryLanguage: 'zh-Hant',
    scope: ['book/all', 'manga/all', 'game/all', 'character/all', 'catalogue/concepts'],
    pages: [
      page('2dd6be6c-bda1-4b6c-b1f0-fb6adc31b3e5', '', [
        heading(name),
        paragraph('intro', intro),
        links('browse', sections),
        {
          type: 'Columns',
          props: {
            id: 'feature',
            split: 'start',
            start: [
              {
                type: 'Section',
                props: {
                  id: 'spotlight',
                  title: station,
                  moreRoute: 'station',
                  children: [
                    paragraph(
                      'lead',
                      copy(
                        'In one story a station opens only when it rains. In another, a train collects the things people leave behind in dreams. What does a ticket let the traveller leave behind?',
                        '雨の日だけ現れる駅と、夢の忘れ物を集める列車。切符を手にした旅人は何を置いていくのだろう。',
                        '一座只在下雨時出現的車站，一班收集夢中失物的列車。拿到車票的旅人，能把什麼留在身後？',
                      ),
                    ),
                  ],
                },
              },
            ],
            end: [list('terms', glossary, ['skos:Concept'], [schemeId], 3)],
          },
        },
        {
          type: 'ListTabs',
          props: {
            id: 'roles',
            title: copy('Meet the cast', '登場人物', '認識角色'),
            active: 'messengers',
            children: [
              list('messengers', couriers, roles, [courierId], 6),
              list('guides', guides, roles, [ghostId], 6),
            ],
          },
        },
        list('works', works, workTypes, terms, 12),
        ...(broader.length ? [links('more', broader)] : []),
      ]),
      page('00e6a191-f4e2-4341-bead-a4cfba2af83a', 'characters', [
        heading(people),
        paragraph(
          'intro',
          copy(
            'A postal apprentice and a kite pilot share a profession. Follow the links in their entries to see where they appear.',
            '郵便配達の見習いと凧の操縦士。同じ仕事の二人がどの作品に登場するのか、項目からたどってみよう。',
            '見習郵差和風箏駕駛有著相同的職業。從角色條目可以追到各自的登場作品。',
          ),
        ),
        list('messengers', couriers, roles, [courierId]),
        list('guides', guides, roles, [ghostId]),
        index('characters'),
      ]),
      page('19150569-72d9-497f-87d0-2c9421504795', 'works', [
        heading(works),
        list('books', copy('Novels', '小説', '小說'), ['schema:Book'], terms),
        list('comics', copy('Manga', 'マンガ', '漫畫'), ['schema:ComicSeries'], terms),
        list('games', copy('Games', 'ゲーム', '遊戲'), ['schema:VideoGame'], terms),
        index('works'),
      ]),
      page('6630781b-fe41-4779-8507-8657cf72853b', 'glossary', [
        heading(glossary),
        paragraph(
          'intro',
          copy(
            'A term connects its definition with the characters and works that use it. Start with a motif, then compare its appearances.',
            '用語の意味を調べてから、同じモチーフを使う作品やキャラクターを読み比べよう。',
            '每個術語都連到採用這個設定的角色與作品。選一個詞條，對照它在不同故事裡的用法。',
          ),
        ),
        list('entries', glossary, ['skos:Concept'], [schemeId]),
        index('glossary'),
      ]),
      page('8247e8c5-008f-47a8-bb38-82bf57fe939f', 'station', [
        heading(station),
        paragraph(
          'rule',
          copy(
            'Most portals in these stories come with a rule. A train station gives that rule a visible form. A ticket names the traveller, a timetable fixes the hour and the last train gives the journey a deadline.',
            '物語の中で異界への入り口には、たいてい決まりがある。駅ならその決まりが目に見える。切符は旅人を示し、時刻表は時間を決め、終電が旅の期限を告げる。',
            '故事裡的異界入口通常有一條規矩。車站讓規矩變得看得見。車票寫明誰能通過，時刻表規定何時出發，末班車則為旅程設下期限。',
          ),
        ),
        paragraph(
          'comparison',
          copy(
            'At Rainfall Station the weather decides who can board. On the Dream Line a passenger gives up a memory for the fare. Both stories ask what it costs to make one more visit.',
            '雨降り駅で乗車を決めるのは天気だ。夢路線では記憶をひとつ運賃にする。もう一度だけ会いに行くために、何を差し出すのだろう。',
            '雨落車站由天氣決定誰能上車，夢境線的乘客則用一段記憶支付車資。為了再見一面，你願意付出多少？',
          ),
        ),
        list('read', crossings, workTypes, [crossingId]),
        list('guides', guides, roles, [ghostId]),
        index('station'),
      ]),
    ].sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0)),
  });
}
