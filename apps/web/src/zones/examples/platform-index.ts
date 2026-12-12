import { zonePrimaryLanguage, type CompositionNode, type ZoneConfiguration } from '@rezics/composition';

const store = { en: 'Game store index', ja: '配信ゲーム一覧', 'zh-Hant': '遊戲商店目錄' };
const byName = { en: 'Games A–Z', ja: 'タイトル順', 'zh-Hant': '依遊戲名稱排序' };
const byCollections = { en: 'Most collected', ja: 'コレクション数順', 'zh-Hant': '依收藏數排序' };
const recent = { en: 'Released since 2025', ja: '2025年以降に発売', 'zh-Hant': '2025 年起發售' };
const allYears = { en: 'All release years', ja: 'すべての発売年', 'zh-Hant': '所有發售年份' };

function option(id: string, title: typeof byName, moreRoute: string): CompositionNode {
  return { type: 'Section', props: { id, title, moreRoute, children: [] } };
}

/** The saved scope admits games. Each list intersects it with the selected store's Subject. */
export function platformIndexZoneConfiguration({
  platformSubjectId,
  zoneId,
  labels = store,
}: {
  platformSubjectId: string;
  zoneId?: string;
  labels?: ZoneConfiguration['labels'];
}): ZoneConfiguration {
  const primaryLanguage = zonePrimaryLanguage({ labels });
  if (!primaryLanguage) throw new TypeError('A store index needs a name');
  const base = zoneId ? '/zones/' + encodeURIComponent(zoneId) : undefined;
  const distributed = { statement: { property: 'rezics:distributedOn', in: [platformSubjectId] } };
  const published = { statement: { property: 'schema:datePublished', range: { gte: 2025 } } };
  function page(route: string, sort: 'name' | 'collections', since2025: boolean) {
    const ranked = sort === 'collections';
    const sortRoute = ranked ? (since2025 ? 'recent' : 'games') : since2025 ? 'recent/popular' : 'popular';
    const yearRoute = since2025 ? (ranked ? 'popular' : 'games') : ranked ? 'recent/popular' : 'recent';
    const content: CompositionNode[] = [
      { type: 'Heading', props: { id: 'title', level: 1, text: since2025 ? recent : labels } },
      base
        ? {
            type: 'LinkGrid',
            props: {
              id: 'browse',
              links: [
                { label: ranked ? byName : byCollections, href: base + '/' + sortRoute },
                { label: since2025 ? allYears : recent, href: base + '/' + yearRoute },
              ],
            },
          }
        : {
            type: 'Columns',
            props: {
              id: 'browse',
              split: 'even',
              start: [option('order', ranked ? byName : byCollections, sortRoute)],
              end: [option('year', since2025 ? allYears : recent, yearRoute)],
            },
          },
      {
        type: 'TypeList',
        props: {
          id: 'games',
          title: ranked ? byCollections : byName,
          types: ['schema:VideoGame'],
          filter: since2025 ? { and: [distributed, published] } : distributed,
          sort,
          limit: route ? 24 : 6,
          paged: true,
        },
      },
    ];
    if (!route) content.push(option('catalogue', allYears, 'games'));
    return {
      route,
      document: {
        root: { props: { appearance: { cover: 'portrait', density: 'compact', headingScale: 'lg' } } },
        content,
      },
    };
  }
  return structuredClone<ZoneConfiguration>({
    labels,
    primaryLanguage,
    scope: ['game/all'],
    pages: [
      page('', 'name', false),
      page('games', 'name', false),
      page('popular', 'collections', false),
      page('recent', 'name', true),
      page('recent/popular', 'collections', true),
    ],
  });
}
