import type { CompositionDocument, CompositionNode, ZoneConfiguration, ZoneLanguage } from '@rezics/composition';

const copy = (en: string, traditional: string, simplified: string) => ({
  en,
  'zh-Hant': traditional,
  'zh-Hans': simplified,
});

const names = {
  ...copy('Explore', '探索', '探索'),
  de: 'Entdecken',
  es: 'Explorar',
  fr: 'Explorer',
  ja: '見つける',
  ko: '둘러보기',
} satisfies Record<ZoneLanguage, string>;

const works = {
  ...copy('Find your next work', '找下一部作品', '找下一部作品'),
  de: 'Dein nächstes Werk finden',
  es: 'Encuentra tu próxima obra',
  fr: 'Trouvez votre prochaine œuvre',
  ja: '次の作品を探す',
  ko: '다음 작품 찾기',
};
const communities = {
  ...copy('Find a community', '找個同好社群', '找个同好社群'),
  de: 'Eine Community finden',
  es: 'Encuentra una comunidad',
  fr: 'Trouvez une communauté',
  ja: 'コミュニティを探す',
  ko: '커뮤니티 찾기',
};
const reading = copy('Books & web fiction', '書籍與網路小說', '书籍与网络小说');
const comics = copy('Manga & comics', '漫畫', '漫画');
const games = copy('Games', '遊戲', '游戏');
const screen = copy('Animation & screen', '動畫與影視', '动画与影视');
const people = copy('Creators & contributors', '創作者與貢獻者', '创作者与贡献者');
const realms = copy('Browse Realms', '瀏覽 Realm 社群', '浏览 Realm 社群');

type Copy = ReturnType<typeof copy>;
type Link = { href: string; label: Copy };
const heading = (id: string, text: Copy, level: 1 | 2): CompositionNode => ({
  type: 'Heading',
  props: { id, text, level },
});
const text = (id: string, text: Copy): CompositionNode => ({ type: 'Text', props: { id, text } });
const links = (id: string, links: Link[]): CompositionNode => ({ type: 'LinkGrid', props: { id, links } });
const stack = (id: string, children: CompositionNode[]): CompositionNode => ({
  type: 'Stack',
  props: { id, gap: 'sm', children },
});
const section = (id: string, title: Copy, moreRoute: string, children: CompositionNode[]): CompositionNode => ({
  type: 'Section',
  props: { id, title, moreRoute, children },
});
const document = (content: CompositionNode[]): CompositionDocument => ({
  root: { props: { appearance: { density: 'compact' } } },
  content,
});

const readingLink = { label: reading, href: '/books' };
const comicsLink = { label: comics, href: '/catalogue/manga' };
const gamesLink = { label: games, href: '/catalogue/game' };
const screenLink = { label: screen, href: '/catalogue/screen' };
const communityLink = { label: realms, href: '/realms' };

/** One authored Zone configuration. This is not a global route, starter option, or installation. */
export function exploreZoneConfiguration(): ZoneConfiguration {
  return structuredClone<ZoneConfiguration>({
    labels: names,
    primaryLanguage: 'en',
    scope: [],
    pages: [
      {
        id: '9ba29021-f190-4f7f-8e75-1d03ff47234d',
        route: '',
        document: document([
          stack('intro', [
            heading('title', names, 1),
            text(
              'opening',
              copy('Browse works and communities by interest.', '按興趣逛作品、找同好。', '按兴趣逛作品、找同好。'),
            ),
          ]),
          section('works', works, 'works', [links('work-paths', [readingLink, comicsLink, gamesLink, screenLink])]),
          section('communities', communities, 'communities', [
            text(
              'community-intro',
              copy(
                'Read, play and compare notes with other fans.',
                '找人一起讀、一起玩、交換心得。',
                '找人一起读、一起玩、交换心得。',
              ),
            ),
            links('community-paths', [communityLink]),
          ]),
        ]),
      },
      {
        id: '4a5b883c-5a3f-47e6-8ba6-cc3d79131d6a',
        route: 'communities',
        document: document([
          stack('section', [
            heading('title', communities, 1),
            text(
              'description',
              copy(
                'Browse the Realm directory to find discussions and communities around the things you enjoy.',
                '到 Realm 目錄找討論，看看有哪些社群和你有共同興趣。',
                '到 Realm 目录找讨论，看看有哪些社群和你有共同兴趣。',
              ),
            ),
            links('directory', [communityLink]),
          ]),
        ]),
      },
      {
        id: 'a3630598-43d7-47c5-938f-5ff812391f8a',
        route: 'works',
        document: document([
          stack('section', [
            heading('title', works, 1),
            text(
              'description',
              copy(
                'Browse a catalogue by medium, or start with a creator and follow their work.',
                '依媒介瀏覽作品，或從一位創作者開始，沿著他們的作品找下去。',
                '按媒介浏览作品，或从一位创作者开始，沿着他们的作品找下去。',
              ),
            ),
            links('catalogue-paths', [
              readingLink,
              comicsLink,
              gamesLink,
              screenLink,
              { label: people, href: '/catalogue/people' },
            ]),
          ]),
        ]),
      },
    ],
  });
}
