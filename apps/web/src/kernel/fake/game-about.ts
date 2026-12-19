import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromMarkdown } from '@rezics/document';
import type { AboutPlacement } from '../../about-post';
import type { ExactRevision } from '../../threads/exact-revision';
import type { FakeRoute } from '../fake-modules';
import { game, gameId, gameSource } from '../fixtures/game-showcase';
import media from '../fixtures/game-gallery-media.json';
import { authoredReadingPage } from './thread-reading-page';
import { communityThread } from './subject-community';

const articleImage = (index: number) => gameId(2110 + index);
const articles = [
  {
    language: 'zh-Hant',
    title: '在兩次潮汐之間',
    text: (
      image: string,
    ) => `上任的第一晚，伊歐娜在燈室裡找到三樣東西：一把借來的扳手、一張浸過海水的航海圖，還有一本停在上星期四的值班日誌。那天晚上，末班渡輪沒有靠岸。

### 跟著海水走

退潮時，從北碼頭一路伸到對岸的石階才會露出來。沿著石階去拜訪修船匠，或留在港邊，看看漁網下藏了什麼。漲潮後再回到同一個地方，船已經能開進原本走過的小巷。

![伊歐娜沿著海圖尋找渡輪的航線](${image})

### 一盞燈，三種訊號

轉動透鏡，把光投向不同的航標。留意對岸閃回來的訊號，再翻開日誌，對照老燈塔守留下的記號。想先去市場聽一段故事也沒關係。潮水會回來，謎題也會等你。`,
  },
  {
    language: 'zh-Hans',
    title: '在两次潮汐之间',
    text: (
      image: string,
    ) => `上任的第一晚，伊欧娜在灯室里找到三样东西：一把借来的扳手、一张浸过海水的航海图，还有一本停在上星期四的值班日志。那天晚上，末班渡轮没有靠岸。

### 跟着海水走

退潮时，从北码头一直延伸到对岸的石阶才会露出来。沿着石阶去拜访修船匠，或留在港边，看看渔网下藏了什么。涨潮后再回到同一个地方，船已经能开进原本走过的小巷。

![伊欧娜沿着海图寻找渡轮的航线](${image})

### 一盏灯，三种信号

转动透镜，把光投向不同的航标。留意对岸闪回来的信号，再翻开日志，对照老守塔人留下的记号。想先去市场听一段故事也没关系。潮水会回来，谜题也会等你。`,
  },
  {
    language: 'en',
    title: 'Between two tides',
    text: (
      image: string,
    ) => `On her first night on duty, Iona finds three things in the lamp room. A borrowed wrench, a salt-stained chart and a logbook that stops last Thursday. That was the night the last ferry failed to dock.

### Walk the tide line

At low tide, a flight of stone steps reaches all the way across the harbour. Follow it to the boatbuilder’s cottage or stay on the quay to see what washed up under the nets. Come back at high tide and you can row a boat down the alley you walked through this morning.

![Iona follows the ferry route on the harbour chart](${image})

### One lamp, three signals

Turn the lens to catch each of the beacons. Watch for the answering flashes across the bay, then compare their rhythm with the marks in the keeper’s log. If you would rather hear a story at the market first, go ahead. The tide will turn again.`,
  },
].map(({ language, title, text }, index) => {
  const image = articleImage(index);
  const base = communityThread('discussion', false, game);
  const post = {
    ...base.firstPost,
    id: gameId(2120 + index),
    threadId: gameId(2130 + index),
    revisionId: gameId(2140 + index),
    licence: 'CC0-1.0',
    sha256: String(index + 1).repeat(64),
    mediaIds: [image],
    body: fromMarkdown(text(image)),
  } satisfies ExactRevision;
  const thread = { ...base, id: post.threadId, title, firstPost: post, licence: post.licence };
  const placement: AboutPlacement = {
    owner: { kind: 'subject', id: game.id, context: PAGE_GLOBAL_CONTEXT },
    postId: post.id,
    revisionId: post.revisionId,
    language,
  };
  return { placement, thread, post };
});

export function gameAbout(locale: string) {
  return (articles.find(({ placement }) => placement.language === locale) ?? articles[2]!).placement;
}

export const routes: FakeRoute[] = [
  ...articles.flatMap(({ post, thread }): FakeRoute[] => [
    {
      method: 'GET',
      path: `/v1/posts/${post.id}/revisions/${post.revisionId}`,
      story: () => ({ status: 200, post }),
    },
    { method: 'GET', path: `/v1/threads/${thread.id}`, story: () => ({ status: 200, thread }) },
    {
      method: 'GET',
      path: `/v1/threads/${thread.id}/reading-page`,
      story: () => ({ status: 200, __responseBody: authoredReadingPage(thread) }),
    },
  ]),
  {
    method: 'POST',
    path: '/v1/media/presentations',
    story: async ({ request }) => {
      const { ids } = (await request.json()) as { ids?: string[] };
      if (ids?.length !== 1) return;
      const article = articles.find(({ post }) => post.mediaIds[0] === ids[0]);
      if (!article) return;
      return {
        status: 200,
        images: [
          {
            id: article.post.mediaIds[0]!,
            containerId: article.thread.id,
            digest: media[2]!.digest,
            width: 960,
            height: 540,
            variants: [
              { format: 'webp', width: 320, height: 180 },
              { format: 'webp', width: 960, height: 540 },
            ],
            placeholder: null,
            focalPoint: null,
            credit: {
              rightsHolder: 'REZICS Harbour Lights fixture',
              license: 'CC0-1.0',
              obligations: [],
              via: { name: 'Following the harbour chart', url: gameSource },
            },
          },
        ],
      };
    },
  },
];
