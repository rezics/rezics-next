import { platformRegistry, walkStructuralContent, type ZoneStarter } from '@rezics/composition';
import anime from '../../../../../../packages/definitions/presentation/anime/zone.json';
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
  anime,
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
    listTitle: [...walkStructuralContent(platformRegistry, document.content)].find((node) => node.type === 'TypeList')
      ?.props.title,
  })),
}));

export function copyStarter(id: string): ZoneStarter | undefined {
  return Object.hasOwn(definitions, id) ? structuredClone(definitions[id]) : undefined;
}
