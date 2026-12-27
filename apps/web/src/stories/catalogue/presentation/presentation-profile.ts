import { PROFILE_FORMAT, profileDigest, type CompositionDocument, type PresentationProfile } from '@rezics/composition';

// The opening and editing examples share this local profile and reader.
export const pageDocument = (id: string, level = 2): CompositionDocument => ({
  root: { props: { appearance: { density: 'comfortable' } } },
  content: [
    {
      type: 'Heading',
      props: {
        id,
        level,
        text: {
          en: 'Reading notes',
          'zh-Hans': '阅读笔记',
          'zh-Hant': '閱讀筆記',
          ja: '読書ノート',
          ko: '독서 노트',
          de: 'Lesenotizen',
          es: 'Notas de lectura',
          fr: 'Notes de lecture',
        },
      },
    },
  ],
});
export const profile: PresentationProfile = {
  format: PROFILE_FORMAT,
  generic: {
    views: {
      overview: pageDocument('generic'),
      relations: pageDocument('generic-relations'),
      details: pageDocument('generic-details'),
    },
  },
  bases: [
    { base: 'schema:CreativeWork', views: { overview: pageDocument('work', 1), credits: pageDocument('credits', 3) } },
  ],
  types: [
    {
      type: 'schema:Book',
      views: {
        overview: pageDocument('book'),
        editions: pageDocument('editions', 4),
        details: pageDocument('details'),
      },
    },
  ],
  routes: [{ route: '/', document: pageDocument('home', 1) }],
};
const reader = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10';
export const initial = {
  ok: true as const,
  reader,
  profile,
  digest: profileDigest(profile),
  head: 7,
  advice: { viewer: 'account', publish: 'allowed', activate: 'allowed' } as const,
};
