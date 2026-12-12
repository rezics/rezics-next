import { zonePrimaryLanguage, type CompositionNode, type ZoneConfiguration } from '@rezics/composition';

const byName = { en: 'By title', ja: 'タイトル順', 'zh-Hant': '依名稱排序' };
const byCollections = { en: 'Most collected', ja: 'コレクション数順', 'zh-Hant': '依收藏數排序' };
const allTitles = { en: 'All titles', ja: '全作品', 'zh-Hant': '全部作品' };
const allYears = { en: 'All release years', ja: 'すべての発売年', 'zh-Hant': '所有發售年份' };

function option(id: string, title: typeof byName, moreRoute: string): CompositionNode {
  return { type: 'Section', props: { id, title, moreRoute, children: [] } };
}

export type IndexSource = {
  scope: string;
  type: string;
  property: 'rezics:distributedOn' | 'schema:publisher';
  subjectId: string;
};

/** A store and an imprint share the same pages. The selected relation supplies the catalogue. */
export function catalogueIndexZoneConfiguration({
  source,
  zoneId,
  sinceYear,
  labels,
  features = [],
}: {
  source: IndexSource;
  zoneId?: string;
  sinceYear?: number;
  labels: ZoneConfiguration['labels'];
  features?: readonly { label: ZoneConfiguration['labels']; zoneId: string }[];
}): ZoneConfiguration {
  const primaryLanguage = zonePrimaryLanguage({ labels });
  if (!primaryLanguage) throw new TypeError('A catalogue index needs a name');
  const base = zoneId ? '/zones/' + encodeURIComponent(zoneId) : undefined;
  const condition = { statement: { property: source.property, in: [source.subjectId] } };
  const about =
    source.property === 'schema:publisher'
      ? { en: 'About the publisher', ja: '出版社について', 'zh-Hant': '出版社百科' }
      : { en: 'About the platform', ja: '配信元について', 'zh-Hant': '平台百科' };
  const recent =
    sinceYear === undefined
      ? undefined
      : {
          en: 'Released since ' + sinceYear,
          ja: sinceYear + '年以降に発売',
          'zh-Hant': sinceYear + ' 年起發售',
        };
  const published = { statement: { property: 'schema:datePublished', range: { gte: sinceYear } } };
  function page(route: string, sort: 'name' | 'collections', recentOnly: boolean) {
    const ranked = sort === 'collections';
    const sortRoute = ranked ? (recentOnly ? 'recent' : 'titles') : recentOnly ? 'recent/popular' : 'popular';
    const yearRoute = recentOnly ? (ranked ? 'popular' : 'titles') : ranked ? 'recent/popular' : 'recent';
    const content: CompositionNode[] = [
      { type: 'Heading', props: { id: 'title', level: 1, text: recentOnly && recent ? recent : labels } },
      base
        ? {
            type: 'LinkGrid',
            props: {
              id: 'browse',
              links: [
                { label: ranked ? byName : byCollections, href: base + '/' + sortRoute },
                ...(recent ? [{ label: recentOnly ? allYears : recent, href: base + '/' + yearRoute }] : []),
                { label: about, href: '/subjects/' + encodeURIComponent(source.subjectId) },
              ],
            },
          }
        : !recent
          ? option('order', ranked ? byName : byCollections, sortRoute)
          : {
              type: 'Columns',
              props: {
                id: 'browse',
                split: 'even',
                start: [option('order', ranked ? byName : byCollections, sortRoute)],
                end: [option('year', recentOnly ? allYears : recent, yearRoute)],
              },
            },
      {
        type: 'TypeList',
        props: {
          id: 'titles',
          title: ranked ? byCollections : byName,
          types: [source.type],
          filter: recentOnly ? { and: [condition, published] } : condition,
          sort,
          limit: route ? 24 : 6,
          paged: true,
        },
      },
    ];
    if (!route) {
      content.push(option('catalogue', recent ? allYears : allTitles, 'titles'));
      if (features.length)
        content.push({
          type: 'LinkGrid',
          props: {
            id: 'features',
            links: features.map(({ label, zoneId }) => ({ label, href: '/zones/' + encodeURIComponent(zoneId) })),
          },
        });
    }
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
    scope: [source.scope],
    pages: [
      page('', 'name', false),
      page('titles', 'name', false),
      page('popular', 'collections', false),
      ...(recent ? [page('recent', 'name', true), page('recent/popular', 'collections', true)] : []),
    ],
  });
}
