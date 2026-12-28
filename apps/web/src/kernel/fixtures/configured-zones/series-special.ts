import type { CompositionNode, ZoneConfiguration } from '@rezics/composition';
import { characters, comic, copy, series, volumes, type Copy } from './rainfall-station';

const heading = (id: string, text: Copy, level: 1 | 2 | 3): CompositionNode => ({
  type: 'Heading',
  props: { id, text, level },
});
const paragraph = (id: string, text: Copy): CompositionNode => ({ type: 'Text', props: { id, text } });
const section = (route: string, title: Copy, text: Copy): CompositionNode => ({
  type: 'Section',
  props: { id: route, title, moreRoute: route, children: [paragraph(route + '-lead', text)] },
});

const newVolume = volumes[2]!;
const sample = copy('Read a sample', '試し読み', '線上試閱');
const shelf = copy('All volumes', '既刊一覧', '全系列書目');
const purchase = copy('Buy volume 3', '第3巻を購入', '購買第 3 集');
const sampleTitle = copy('Chapter 1 · Two tickets', '第一章　二枚の切符', '第一章　兩張車票');
function character(index: number, id?: string) {
  const person = characters[index]!;
  const profile = [heading('name-' + index, person.labels, 3), paragraph('profile-' + index, person.descriptions)];
  if (id) {
    profile.push({
      type: 'LinkGrid',
      props: {
        id: 'character-' + index,
        links: [{ label: person.labels, href: '/subjects/' + encodeURIComponent(id) }],
      },
    });
  }
  return profile;
}

const opening = copy(
  'Of the three hundred doors on my route, only one ever knocked back.',
  '配達先の三百軒のうち、ノックを返してくる家は一軒だけだ。',
  '我負責投遞的三百戶人家裡，只有一戶會從裡面敲門回應。',
);

/** Mount the series Collection when saving. The Zone never owns prices, store URLs or purchase authority. */
export function seriesSpecialZoneConfiguration({
  zoneId,
  latestVolumeSubjectId,
  characterSubjectIds,
}: {
  zoneId?: string;
  latestVolumeSubjectId?: string;
  characterSubjectIds?: readonly string[];
} = {}): ZoneConfiguration {
  const latest: CompositionNode = latestVolumeSubjectId
    ? {
        type: 'BookEditorial',
        props: {
          id: 'new-volume',
          section: 'featured',
          entries: [
            {
              id: 'launch-volume',
              workId: latestVolumeSubjectId,
              note: copy(
                'Open volume 3 for editions and bookshops.',
                '第3巻の書誌情報と購入先を見る。',
                '開啟第 3 集，查看版本與購買通路。',
              ),
            },
          ],
        },
      }
    : {
        type: 'TypeList',
        props: { id: 'series-books', title: shelf, types: ['schema:Book'], sort: 'name', limit: 6 },
      };
  const base = zoneId ? '/zones/' + encodeURIComponent(zoneId) : undefined;
  const links = base
    ? [
        { label: sample, href: base + '/sample' },
        ...(latestVolumeSubjectId
          ? [{ label: purchase, href: base + '/subjects/' + encodeURIComponent(latestVolumeSubjectId) }]
          : []),
        { label: shelf, href: base + '/volumes' },
      ]
    : [];
  return structuredClone<ZoneConfiguration>({
    labels: series.labels,
    introductions: series.descriptions,
    primaryLanguage: 'ja',
    headerMode: 'auto-hide',
    scope: [],
    pages: [
      {
        id: '9ba29021-f190-4f7f-8e75-1d03ff47234d',
        route: '',
        document: {
          root: {
            props: {
              appearance: { cover: 'portrait', surface: 'cards', radius: 'lg', headingScale: 'lg' },
            },
          },
          content: [
            {
              type: 'Columns',
              props: {
                id: 'launch',
                split: 'start',
                start: [
                  paragraph(
                    'imprint',
                    copy('Rainbell Books   /   New release', '雨鈴文庫　新刊', '雨鈴文庫　新書上市'),
                  ),
                  heading('title', series.labels, 1),
                  heading('release', newVolume.labels, 2),
                  paragraph('teaser', newVolume.descriptions),
                  paragraph(
                    'credits',
                    copy(
                      'Story by Nagi Fuyuno · Illustrations by Ao Nami',
                      '著　冬野 凪　／　イラスト　波 あお',
                      '作者　冬野 凪　／　插畫　波 青',
                    ),
                  ),
                  ...(links.length ? [{ type: 'LinkGrid', props: { id: 'shortcuts', links } }] : []),
                ],
                end: [latest],
              },
            },
            {
              type: 'Columns',
              props: {
                id: 'opening',
                split: 'even',
                start: [
                  heading('story', copy('Story', 'あらすじ', '故事簡介'), 2),
                  paragraph('synopsis', series.descriptions),
                ],
                end: [section('sample', sample, opening)],
              },
            },
            {
              type: 'Stack',
              props: {
                id: 'cast',
                gap: 'md',
                children: [
                  heading('characters', copy('Characters', '登場人物', '登場人物'), 2),
                  {
                    type: 'Columns',
                    props: {
                      id: 'profiles',
                      split: 'even',
                      start: character(0, characterSubjectIds?.[0]),
                      end: character(1, characterSubjectIds?.[1]),
                    },
                  },
                ],
              },
            },
            {
              type: 'Columns',
              props: {
                id: 'editions',
                split: 'even',
                start: [section('volumes', shelf, volumes[0]!.descriptions)],
                end: [section('manga', copy('Companion manga', '外伝コミック', '外傳漫畫'), comic.descriptions)],
              },
            },
          ],
        },
      },
      {
        id: 'c2455ce7-18dc-479d-98a0-4403976baf43',
        route: 'manga',
        document: {
          root: { props: {} },
          content: [
            heading('title', comic.labels, 1),
            paragraph('synopsis', comic.descriptions),
            {
              type: 'TypeList',
              props: {
                id: 'comic',
                title: copy('Explore the manga', 'コミックの詳細', '查看漫畫'),
                types: ['schema:ComicSeries'],
                sort: 'name',
                limit: 6,
              },
            },
            section('volumes', shelf, series.descriptions),
          ],
        },
      },
      {
        id: 'ceb60219-79bc-4a9b-98a0-cdb64175b9b7',
        route: 'sample',
        document: {
          root: { props: { appearance: { surface: 'flat', density: 'comfortable', headingScale: 'md' } } },
          content: [
            {
              type: 'Stack',
              props: {
                id: 'chapter',
                gap: 'md',
                children: [
                  paragraph('volume', newVolume.labels),
                  heading('title', sampleTitle, 1),
                  paragraph('first', opening),
                  paragraph(
                    'second',
                    copy(
                      'It belonged to the old ticket office. I tapped twice. The door answered three times, and a pair of tickets slipped through the mail slot like two pale tongues.',
                      '古い切符売り場だ。私が二度叩くと、三度返ってきた。郵便受けの口から、白い舌みたいに切符が二枚のぞいた。',
                      '那是舊售票處。我敲了兩下，門回了三下。兩張車票從投信口探出頭來，像兩條蒼白的舌頭。',
                    ),
                  ),
                  paragraph(
                    'third',
                    copy(
                      '“You said you wanted to see the sea,” Ren called through the wood. “I checked the timetable. Tomorrow there’s a train that goes all the way.”',
                      '「海が見たいって言ったろ」扉の向こうで蓮が言った。「時刻表を調べたんだ。明日なら、海まで行く列車がある」',
                      '「妳不是說想看海嗎？」蓮隔著木門說。「我查過時刻表了。明天有一班車能一路坐到海邊。」',
                    ),
                  ),
                  paragraph(
                    'fourth',
                    copy(
                      'I turned the tickets over. One bore my name in faded ink. On the other, where Ren’s name should have been, the paper was still wet.',
                      '切符を裏返した。一枚にはかすれた字で私の名前。もう一枚、蓮の名前があるはずのところは、まだ濡れていた。',
                      '我把車票翻過來。一張用褪色的墨水寫著我的名字。另一張本該寫著蓮的名字，那裡的紙卻還是濕的。',
                    ),
                  ),
                  paragraph(
                    'last',
                    copy(
                      'Then the mailbag on my shoulder began to knock.',
                      'そのとき、肩にかけた郵便鞄の中から、ノックの音がした。',
                      '就在這時，肩上的郵袋裡傳來了敲門聲。',
                    ),
                  ),
                ],
              },
            },
            latest,
          ],
        },
      },
      {
        id: '6fab76fa-5a73-44b3-b8e1-c2984e9637eb',
        route: 'volumes',
        document: {
          root: { props: {} },
          content: [
            heading('title', shelf, 1),
            {
              type: 'TypeList',
              props: {
                id: 'books',
                title: copy('Select a volume to buy', '購入する巻を選ぶ', '選擇要購買的集數'),
                types: ['schema:Book'],
                sort: 'name',
                limit: 12,
              },
            },
            section('sample', sample, opening),
          ],
        },
      },
    ],
  });
}
