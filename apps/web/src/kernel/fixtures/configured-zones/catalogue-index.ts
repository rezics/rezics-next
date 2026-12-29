import type { CompositionNode, ZoneConfiguration } from '@rezics/composition';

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
  primaryLanguage,
  features = [],
}: {
  source: IndexSource;
  zoneId?: string;
  sinceYear?: number;
  labels: ZoneConfiguration['labels'];
  primaryLanguage: ZoneConfiguration['primaryLanguage'];
  features?: readonly { label: ZoneConfiguration['labels']; zoneId: string }[];
}): ZoneConfiguration {
  if (!labels[primaryLanguage]?.trim()) throw new TypeError('A catalogue index needs a name');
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
  function page(id: string, route: string, sort: 'name' | 'collections', recentOnly: boolean) {
    const ranked = sort === 'collections';
    const sortRoute = ranked ? (recentOnly ? 'recent' : 'titles') : recentOnly ? 'recent/popular' : 'popular';
    const yearRoute = recentOnly ? (ranked ? 'popular' : 'titles') : ranked ? 'recent/popular' : 'recent';
    const list = (node: string, order: 'name' | 'collections'): CompositionNode => ({
      type: 'TypeList',
      props: {
        id: node,
        title: order === 'collections' ? byCollections : byName,
        types: [source.type],
        filter: recentOnly ? { and: [condition, published] } : condition,
        sort: order,
        limit: route ? 24 : 6,
        paged: true,
      },
    });
    const tabs = route === 'titles';
    const order = tabs ? undefined : option('order', ranked ? byName : byCollections, sortRoute);
    const year = recent && option('year', recentOnly ? allYears : recent, yearRoute);
    const content: CompositionNode[] = [
      { type: 'Heading', props: { id: 'title', level: 1, text: recentOnly && recent ? recent : labels } },
    ];
    if (base) {
      content.push({
        type: 'LinkGrid',
        props: {
          id: 'browse',
          links: [
            ...(order ? [{ label: order.props.title, href: base + '/' + sortRoute }] : []),
            ...(year ? [{ label: year.props.title, href: base + '/' + yearRoute }] : []),
            { label: about, href: '/subjects/' + encodeURIComponent(source.subjectId) },
          ],
        },
      });
    } else if (order && year) {
      content.push({ type: 'Columns', props: { id: 'browse', split: 'even', start: [order], end: [year] } });
    } else if (order) content.push(order);
    else if (year) content.push(year);
    content.push(
      tabs
        ? {
            type: 'ListTabs',
            props: {
              id: 'order',
              title: allTitles,
              active: 'titles',
              children: [list('titles', 'name'), list('popular', 'collections')],
            },
          }
        : list('titles', sort),
    );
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
      id,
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
    sidebar: true,
    scope: [source.scope],
    pages: [
      page('91d45451-64a3-4d8f-b0c0-036ff6f9d633', '', 'name', false),
      page('6cdedbdf-8652-46b3-8c26-6ff2bdeaca03', 'titles', 'name', false),
      page('c4faed6e-522a-497e-b596-77b37381c8ca', 'popular', 'collections', false),
      ...(recent
        ? [
            page('a71e3eb7-1c02-4bcd-9035-2215b6191939', 'recent', 'name', true),
            page('d273a2a9-abf2-4d6c-a514-95b81dd12c24', 'recent/popular', 'collections', true),
          ]
        : []),
    ].sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0)),
  });
}
