import type { ZoneStarter } from '@rezics/composition';

const title = {
  en: 'Club',
  'zh-Hant': '俱樂部',
  'zh-Hans': '俱乐部',
  ja: 'クラブ',
  ko: '클럽',
  de: 'Club',
  fr: 'Club',
  es: 'Club',
};

const overview = { en: 'Site overview', 'zh-Hant': '站點概覽', 'zh-Hans': '站点概览' };
const catalogue = { en: 'Catalogue', 'zh-Hant': '目錄', 'zh-Hans': '目录' };
const communities = { en: 'Communities', 'zh-Hant': '社群', 'zh-Hans': '社群' };
const browseCatalogue = { en: 'Search all Rezics', 'zh-Hant': '搜尋全站目錄', 'zh-Hans': '搜索全站目录' };
const browseRealms = { en: 'Browse Realms', 'zh-Hant': '瀏覽 Realm', 'zh-Hans': '浏览 Realm' };

/** One opt-in authored starter. No installed site, reserved route, implicit source, or extra read. */
export const clubStarter: ZoneStarter = {
  labels: title,
  scope: [],
  pages: [
    {
      route: '',
      document: {
        root: { props: {} },
        content: [
          { type: 'Heading', props: { id: 'directory-heading', level: 1, text: title } },
          {
            type: 'Text',
            props: {
              id: 'directory-intro',
              text: {
                en: 'Browse the catalogue or communities. Open Overview for the separate site information page.',
                'zh-Hant': '可瀏覽目錄或社群。站點資訊放在獨立的概覽頁。',
                'zh-Hans': '可浏览目录或社群。站点信息放在独立的概览页。',
              },
            },
          },
          {
            type: 'LinkGrid',
            props: {
              id: 'directory-entries',
              links: [
                { label: browseCatalogue, href: '/search' },
                { label: browseRealms, href: '/realms' },
              ],
            },
          },
        ],
      },
    },
    {
      route: 'overview',
      document: {
        root: { props: {} },
        content: [
          { type: 'Heading', props: { id: 'overview-heading', level: 1, text: overview } },
          {
            type: 'Columns',
            props: {
              id: 'overview-sources',
              split: 'even',
              start: [
                { type: 'Heading', props: { id: 'catalogue-heading', level: 2, text: catalogue } },
                {
                  type: 'LinkGrid',
                  props: { id: 'catalogue-entry', links: [{ label: browseCatalogue, href: '/search' }] },
                },
              ],
              end: [
                { type: 'Heading', props: { id: 'community-heading', level: 2, text: communities } },
                {
                  type: 'LinkGrid',
                  props: { id: 'community-entry', links: [{ label: browseRealms, href: '/realms' }] },
                },
              ],
            },
          },
        ],
      },
    },
  ],
};
