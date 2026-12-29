import { platformRegistry, walkStructuralContent, type ZoneStarter } from '@rezics/composition';
import anime from '../../../../../../packages/definitions/presentation/anime/zone.json';
import asset from '@rezics/definitions/presentation/asset/zone.json';
import book from '../../../../../../packages/definitions/presentation/book/zone.json';
import character from '../../../../../../packages/definitions/presentation/character/zone.json';
import game from '../../../../../../packages/definitions/presentation/game/zone.json';
import manga from '../../../../../../packages/definitions/presentation/manga/zone.json';
import recipe from '../../../../../../packages/definitions/presentation/recipe/zone.json';
import series from '../../../../../../packages/definitions/presentation/series/zone.json';
import visualNovel from '../../../../../../packages/definitions/presentation/visual-novel/zone.json';

// Build input only. No release observer, instance registry, generated translations or source rewrites.
const definitions: Readonly<Record<string, ZoneStarter>> = {
  simple: {
    labels: {
      en: 'Simple page',
      ja: 'シンプルなページ',
      ko: '기본 페이지',
      de: 'Einfache Seite',
      es: 'Página sencilla',
      fr: 'Page simple',
      'zh-Hans': '简单页面',
      'zh-Hant': '簡單頁面',
    },
    pages: [{ id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document: { root: { props: {} }, content: [] } }],
    scope: [],
  },
  guide: {
    labels: {
      en: 'Two-page guide',
      ja: '2ページのガイド',
      ko: '두 페이지 안내서',
      de: 'Zweiseitiger Leitfaden',
      es: 'Guía de dos páginas',
      fr: 'Guide en deux pages',
      'zh-Hans': '双页指南',
      'zh-Hant': '雙頁指南',
    },
    pages: [
      {
        id: '33c92746-96b2-4c73-b2a2-69b57bcb3b1d',
        route: '',
        document: {
          root: { props: {} },
          content: [
            {
              type: 'Section',
              props: {
                id: 'next',
                title: {
                  en: 'Next step',
                  ja: '次のステップ',
                  ko: '다음 단계',
                  de: 'Nächster Schritt',
                  es: 'Siguiente paso',
                  fr: 'Étape suivante',
                  'zh-Hans': '下一步',
                  'zh-Hant': '下一步',
                },
                moreRoute: 'guide',
                children: [],
              },
            },
          ],
        },
      },
      { id: '49671e3a-545f-42e1-aa7b-bf0ed66170aa', route: 'guide', document: { root: { props: {} }, content: [] } },
    ],
    scope: [],
  },
  anime,
  asset,
  book,
  character,
  game,
  manga,
  recipe,
  series,
  'visual-novel': visualNovel,
};
export const starterChoices = Object.entries(definitions).map(([id, starter]) => ({
  id,
  labels: { ...starter.labels },
  pages: starter.pages.map(({ route, document }) => ({
    route,
    listTitle: [...walkStructuralContent(platformRegistry, document.content)].find(
      (node) => node.type === 'TypeList' || node.type === 'Members',
    )?.props.title,
  })),
}));

export function copyStarter(id: string): ZoneStarter | undefined {
  return Object.hasOwn(definitions, id) ? structuredClone(definitions[id]) : undefined;
}
