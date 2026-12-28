import type { ZonePageResponse } from '../../zones/appearance.ts';
import subject from '../recorded/subject.json';
import subjectPage from '../recorded/subject-page.json';
import { slug } from '@rezics/definitions/slug';

/** Contract-shaped story data, not a recording or evidence of native Zone authorization. */
export const staticZoneHomeFake = {
  profile: subjectPage.profile,
  template: { scope: 'route', key: '' },
  document: {
    root: { props: {} },
    content: [
      {
        type: 'Text',
        props: {
          id: 'zone-copy',
          text: {
            en: 'What did the fox teach the little prince about friendship?',
            'zh-Hant': '狐狸讓小王子明白了什麼是友情？',
            'zh-Hans': '狐狸让小王子明白了什么是友情？',
            ja: 'キツネは友情について王子さまに何を教えたでしょうか。',
            ko: '여우는 어린 왕자에게 우정에 대해 무엇을 가르쳤나요?',
            de: 'Was hat der Fuchs dem kleinen Prinzen über Freundschaft beigebracht?',
            fr: 'Que dit le renard au petit prince sur l’amitié ?',
            es: '¿Qué le enseñó el zorro al principito sobre la amistad?',
          },
        },
      },
      {
        type: 'TypeList',
        props: {
          id: 'books',
          title: {
            en: 'Books',
            'zh-Hant': '書籍',
            'zh-Hans': '书籍',
            ja: '本',
            ko: '책',
            de: 'Bücher',
            fr: 'Livres',
            es: 'Libros',
          },
          types: ['schema:Book'],
          sort: 'name',
          limit: 12,
        },
      },
      {
        type: 'LinkGrid',
        props: {
          id: 'featured-subject',
          links: [
            {
              href: `/subjects/${subject.subject.id}/${slug(subject.subject.labels.en)}`,
              label: Object.fromEntries(
                Object.entries(subject.subject.labels).map(([locale, value]) => [locale, value + ' · REZICS']),
              ),
            },
          ],
        },
      },
    ],
  },
  reads: {
    r0: {
      status: 200,
      body: {
        subjects: [
          {
            id: subject.subject.id,
            type: 'schema:Book',
            labels: subject.subject.labels,
            summary: null,
          },
        ],
        next: 'opaque-native-cursor',
      },
    },
  },
  zone: {
    id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e11',
    revision: '1',
    labels: {
      en: 'Field Notes',
      'zh-Hant': '田野筆記',
      'zh-Hans': '田野札记',
      ja: 'フィールドノート',
      ko: '현장 노트',
      de: 'Feldnotizen',
      fr: 'Notes de terrain',
      es: 'Notas de campo',
    },
    primaryLanguage: 'en',
    visibility: 'public',
    appearance: { density: 'compact', radius: 'sm', surface: 'cards', cover: 'square', headingScale: 'lg' },
    navigation: [{ route: '' }, { route: 'guide' }],
  },
} satisfies ZonePageResponse;

export const staticZoneGuideFake = {
  ...staticZoneHomeFake,
  template: { scope: 'route', key: 'guide' },
  document: {
    root: { props: { appearance: { density: 'comfortable', radius: 'md', surface: 'cards' } } },
    content: [
      {
        type: 'Heading',
        props: {
          id: 'guide-title',
          level: 1,
          text: {
            en: 'Guide',
            'zh-Hant': '指南',
            'zh-Hans': '指南',
            ja: 'ガイド',
            ko: '안내',
            de: 'Leitfaden',
            fr: 'Guide',
            es: 'Guía',
          },
        },
      },
      {
        type: 'Text',
        props: {
          id: 'guide-copy',
          text: {
            en: 'Choose a passage about the fox. Then reread it with the rose in mind. What changes?',
            'zh-Hant': '挑一段寫狐狸的文字，再想著那朵玫瑰重讀一遍。你有什麼新發現？',
            'zh-Hans': '挑一段写狐狸的文字，再想着那朵玫瑰重读一遍。你有什么新发现？',
            ja: 'キツネが出てくる場面を選び、バラのことを考えながらもう一度読んでみましょう。何か変わりましたか。',
            ko: '여우가 나오는 장면을 골라 장미를 생각하며 다시 읽어 보세요. 무엇이 달라졌나요?',
            de: 'Wähle eine Stelle über den Fuchs. Lies sie noch einmal und denk dabei an die Rose. Was ändert sich?',
            fr: 'Choisissez un passage sur le renard. Relisez-le en pensant à la rose. Qu’est-ce qui change ?',
            es: 'Elige un pasaje sobre el zorro. Vuelve a leerlo pensando en la rosa. ¿Qué cambia?',
          },
        },
      },
    ],
  },
} satisfies ZonePageResponse;

const tideglassLabels = {
  en: 'Tideglass Atlas',
  'zh-Hant': '潮璃地圖集',
  'zh-Hans': '潮璃地图集',
  ja: '潮ガラスの地図帳',
  ko: '물결 유리 지도책',
  de: 'Tideglas-Atlas',
  fr: 'Atlas de verre marin',
  es: 'Atlas de cristal de marea',
};

/** Fictional configured pages with no planned source reads; these are not a launch roster. */
export const configuredStaticZoneHomeFake = {
  profile: 'sha256:configured-static-zone',
  template: { scope: 'route', key: '' },
  document: {
    root: { props: {} },
    content: [
      {
        type: 'Heading',
        props: { id: 'tideglass-title', level: 1, text: tideglassLabels },
      },
      {
        type: 'Text',
        props: {
          id: 'tideglass-intro',
          text: {
            en: 'A pocket atlas of imagined islands, their weather, and the paths between them.',
            'zh-Hant': '一本袖珍地圖集，描繪想像中的島嶼、天氣，以及島嶼之間的路徑。',
            'zh-Hans': '一本袖珍地图集，描绘想象中的岛屿、天气，以及岛屿之间的路径。',
            ja: '想像上の島々や天気、島々を結ぶ道を記した小さな地図帳です。',
            ko: '상상 속의 섬과 날씨, 섬 사이의 길을 담은 작은 지도책입니다.',
            de: 'Ein Taschenatlas mit erdachten Inseln, ihrem Wetter und den Wegen dazwischen.',
            fr: 'Un atlas de poche des îles imaginaires, de leur météo et des chemins qui les relient.',
            es: 'Un atlas de bolsillo de islas imaginarias, su clima y los caminos que las conectan.',
          },
        },
      },
    ],
  },
  reads: {},
  zone: {
    id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1b',
    revision: '1',
    labels: tideglassLabels,
    primaryLanguage: 'en',
    visibility: 'public',
    headerMode: 'auto-hide',
    appearance: { density: 'comfortable', radius: 'md', surface: 'cards', cover: 'square', headingScale: 'md' },
    navigation: [{ route: '' }, { route: 'guide' }],
  },
} satisfies ZonePageResponse;

const atlasGuideSections = [
  {
    id: 'shoreline',
    title: 'Find a landing',
    text: 'Shore marks show whether a crew can land at high water, low water, or throughout the tide. Start with the landing described in the island entry and trace the shore from that point. The first crossing after each landing also lists the direction from which it can be approached.',
  },
  {
    id: 'route-marks',
    title: 'Read the route marks',
    text: 'A solid line marks a trail that the atlas crew walked with a local guide. A broken line marks a known trail with an interrupted stretch. Dots mark a route still being surveyed. The island entry identifies the last point reached on any route that ends in dots.',
  },
  {
    id: 'ridge-lines',
    title: 'Follow a contour inland',
    text: 'A contour follows a constant height above the spring high-water mark. Closely spaced lines indicate a steep climb. Where several routes join at the same saddle, read the path names from shore to ridge and compare their approach directions before choosing the next leg.',
  },
  {
    id: 'weather',
    title: 'Check weather marks',
    text: 'The small pennants show the wind observed during the survey. An open pennant marks a reading from the shore and a filled pennant marks a reading on the water. The date alongside each pennant tells you which report to consult for the weather on that crossing.',
  },
  {
    id: 'crossings',
    title: 'Compare crossing windows',
    text: 'Crossing notes give the tide stage at departure and the last reported landing time. Read both ends of a route before using a single note as a guide. A sheltered departure can still lead to an exposed landing where the same wind makes the approach difficult.',
  },
  {
    id: 'survey-history',
    title: 'Identify the survey edition',
    text: 'The edition appears below the island name. Marginal dates record the individual visits used to redraw the route. When comparing editions, check the date for each shore mark and read the field note that explains what changed. Paths that were measured on separate visits may have different dates on the same sheet.',
  },
];

export const configuredStaticZoneGuideFake = {
  ...configuredStaticZoneHomeFake,
  template: { scope: 'route', key: 'guide' },
  document: {
    root: { props: {} },
    content: [
      {
        type: 'Heading',
        props: {
          id: 'tideglass-guide-title',
          level: 1,
          text: {
            en: 'Reading the atlas',
            'zh-Hant': '閱讀地圖集',
            'zh-Hans': '阅读地图集',
            ja: '地図帳の読み方',
            ko: '지도책 읽기',
            de: 'Den Atlas lesen',
            fr: "Lire l'atlas",
            es: 'Cómo leer el atlas',
          },
        },
      },
      {
        type: 'Text',
        props: {
          id: 'tideglass-guide-copy',
          text: {
            en: 'Read each island from shore inward; dotted routes mark crossings we have only sketched.',
            'zh-Hant': '從海岸向內閱讀每座島；虛線路徑代表仍在草圖中的航線。',
            'zh-Hans': '从海岸向内阅读每座岛；虚线路径代表仍在草图中的航线。',
            ja: '島は海岸から内陸へ読み進めます。点線はまだ構想中の航路です。',
            ko: '각 섬은 해안에서 안쪽으로 읽습니다. 점선은 아직 구상 중인 항로입니다.',
            de: 'Lies jede Insel von der Küste nach innen; gestrichelte Routen sind erst skizziert.',
            fr: 'Parcourez chaque île depuis la côte; les pointillés indiquent des traversées encore esquissées.',
            es: 'Lee cada isla desde la costa; las rutas punteadas son cruces aún esbozados.',
          },
        },
      },
      ...atlasGuideSections.flatMap(({ id, title, text }) => [
        { type: 'Heading', props: { id, level: 2, text: title } },
        { type: 'Text', props: { id: `${id}-notes`, text } },
      ]),
    ],
  },
} satisfies ZonePageResponse;

const quietCabinetLabels = {
  en: 'Quiet Cabinet',
  'zh-Hant': '靜謐收藏室',
  'zh-Hans': '静谧收藏室',
  ja: '静かな書架',
  ko: '고요한 서가',
  de: 'Stilles Kabinett',
  fr: 'Cabinet tranquille',
  es: 'Gabinete sereno',
};

/** A valid routed document with no blocks and no source reads. */
export const configuredStaticEmptyFake = {
  profile: 'sha256:configured-static-empty',
  template: { scope: 'route', key: '' },
  document: { root: { props: {} }, content: [] },
  reads: {},
  zone: {
    id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1c',
    revision: '1',
    labels: quietCabinetLabels,
    primaryLanguage: 'en',
    visibility: 'public',
    appearance: { density: 'comfortable', radius: 'md', surface: 'cards' },
    navigation: [{ route: '' }],
  },
} satisfies ZonePageResponse;

/** Private counterpart used to verify that an anonymous route keeps the missing response. */
export const configuredStaticZonePrivateFake = {
  ...configuredStaticZoneHomeFake,
  zone: {
    ...configuredStaticZoneHomeFake.zone,
    id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1d',
    visibility: 'private',
  },
} satisfies ZonePageResponse;

const bookSummary = {
  id: subject.subject.id,
  type: 'schema:Book',
  types: ['schema:Book', 'schema:CreativeWork', 'schema:Thing'],
  label: { value: subject.subject.labels.en, language: 'en' },
  creativeWork: true,
  cover: null,
};

const typeListTitles = {
  en: 'Books',
  'zh-Hant': '書籍',
  'zh-Hans': '书籍',
  ja: '本',
  ko: '책',
  de: 'Bücher',
  fr: 'Livres',
  es: 'Libros',
};

/** Native ordered members for a routed Zone TypeList, including an overlapping duplicate id. */
export const composedZoneMembersFake = {
  ...staticZoneHomeFake,
  zone: { ...staticZoneHomeFake.zone, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e13', revision: '4' },
  document: {
    root: { props: { appearance: { cover: 'portrait' } } },
    content: [
      {
        type: 'TypeList',
        props: {
          id: 'books',
          title: typeListTitles,
          types: ['schema:Book'],
          sort: 'name',
          limit: 12,
          paged: true,
        },
      },
    ],
  },
  reads: {
    r0: {
      status: 200,
      body: {
        subjects: [
          {
            id: subject.subject.id,
            type: 'schema:Book',
            labels: subject.subject.labels,
            summary: bookSummary,
          },
          {
            id: subject.subject.id,
            type: 'schema:Book',
            labels: subject.subject.labels,
            summary: bookSummary,
          },
        ],
        next: 'next_members-2',
      },
    },
  },
} satisfies ZonePageResponse;

export const composedZonePrivateMountFake = {
  ...composedZoneMembersFake,
  zone: { ...composedZoneMembersFake.zone, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e14', visibility: 'private' },
} satisfies ZonePageResponse;

/** Empty current window with a later native continuation. */
export const composedZoneSparseFake = {
  ...composedZoneMembersFake,
  zone: { ...composedZoneMembersFake.zone, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e15', revision: '6' },
  reads: {
    r0: {
      status: 200,
      body: { subjects: [], next: 'next_sparse-2' },
    },
  },
} satisfies ZonePageResponse;

/** Exhausted TypeList window: empty members and no continuation. */
export const composedZoneEmptyFake = {
  ...composedZoneMembersFake,
  zone: { ...composedZoneMembersFake.zone, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e16', revision: '7' },
  reads: {
    r0: {
      status: 200,
      body: { subjects: [], next: null },
    },
  },
} satisfies ZonePageResponse;

const collectionId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e18';

/** Native ordered Collection members with an overlapping alias id, projected onto Members. */
export const composedZoneCollectionFake = {
  ...composedZoneMembersFake,
  zone: { ...composedZoneMembersFake.zone, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e17', revision: '8' },
  document: {
    root: { props: {} },
    content: [
      {
        type: 'Members',
        props: {
          id: 'mounted',
          title: typeListTitles,
          source: { kind: 'collection', id: collectionId },
          limit: 12,
          paged: true,
        },
      },
    ],
  },
  reads: {
    r0: {
      status: 200,
      body: {
        members: [
          { kind: 'dynamic', subjectId: subject.subject.id, summary: bookSummary },
          { kind: 'dynamic', subjectId: subject.subject.id, summary: bookSummary },
        ],
        next: 'next_collection-2',
      },
    },
  },
} satisfies ZonePageResponse;

export const staticZoneOwnerFake = {
  ...staticZoneHomeFake,
  zone: { ...staticZoneHomeFake.zone, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e12', visibility: 'private' },
  document: {
    root: { props: {} },
    content: [{ type: 'Text', props: { id: 'private-copy', text: 'PRIVATE-ZONE-STATIC-CONTENT' } }],
  },
} satisfies ZonePageResponse;

const withheldId = '01a17a3b-0884-721b-91ef-d7ffd7bb58e5';

/** Native membership with a withheld summary: the locator stays, facts are not invented. */
export const composedZoneWithheldFake = {
  ...composedZoneMembersFake,
  zone: { ...composedZoneMembersFake.zone, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e19', revision: '9' },
  reads: {
    r0: {
      status: 200,
      body: {
        subjects: [
          {
            id: subject.subject.id,
            type: 'schema:Book',
            labels: subject.subject.labels,
            summary: bookSummary,
          },
          {
            id: withheldId,
            type: 'schema:Book',
            labels: { en: 'Withheld work' },
            summary: null,
          },
        ],
        next: null,
      },
    },
  },
} satisfies ZonePageResponse;

export const composedZoneAlicePrivateFake = {
  ...composedZonePrivateMountFake,
  zone: { ...composedZonePrivateMountFake.zone, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1a', revision: '10' },
} satisfies ZonePageResponse;

export const composedZoneEditorFake = {
  ...composedZoneMembersFake,
  zone: { ...composedZoneMembersFake.zone, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1f', revision: '11' },
} satisfies ZonePageResponse;
