import { fromPlainText } from '@rezics/document';

export const atlasAuthorBiography = fromPlainText(
  [
    'Nao Mizuno writes fiction about people whose jobs keep a town running after dark. She grew up above a stationery shop on a tidal river, where the owner kept a ledger for things returned to the wrong address.',
    'Before writing The Atlas of Borrowed Days, Mizuno spent several winters recording ferry announcements and collecting readers’ descriptions of familiar walks. She used the notes to give each district of the novel its own rhythm and to distinguish the work of its mapmakers, translators, and boat crews.',
    'Her recent work follows small exchanges between strangers. She also runs an occasional workshop in which participants bring a handwritten route rather than an outline and trade maps with someone who has never visited their neighbourhood.',
  ].join('\n'),
);

export const atlasAuthorBookCount = 68;
export const atlasAuthorFollowerCount = 275;

export const atlasRelatedBooks = [
  { ordinal: 6801, title: 'A City Drawn in Rain', mean: 8.44, count: 6174 },
  {
    ordinal: 6802,
    title: 'The Copper Orchard',
    description: 'A smith plants a tree of bells.',
    mean: 7.68,
    count: 18026,
  },
  {
    ordinal: 6803,
    title: 'The Lantern Index',
    description: 'A single lamp is missing from the list.',
    mean: 8.36,
    count: 6529,
  },
  {
    ordinal: 6804,
    title: 'The Quiet Archive: Stories',
    description: 'Seven stories from a library of sounds.',
    mean: 8.16,
    count: 17104,
  },
  {
    ordinal: 6805,
    title: 'Salt in the Margins',
    description: 'A drowned diary dries out in the sun.',
    mean: 8.28,
    count: 3148,
  },
  { ordinal: 6806, title: 'Harbour for a Winter Sun', mean: 7.94, count: 2481 },
  {
    ordinal: 6807,
    title: 'Letter from an Empty Pier',
    description: 'A ferry ticket arrives thirty years late.',
    mean: 8.62,
    count: 2018,
  },
  {
    ordinal: 6808,
    title: 'The Market after the Flood',
    description: 'The stallholders trade in memories.',
    mean: 8.02,
    count: 830,
  },
  { ordinal: 6809, title: 'Paper Keys', description: 'A folded page opens a locked door.', mean: 8.18, count: 1097 },
  { ordinal: 6810, title: 'An Ordinary Lighthouse', mean: 8.78, count: 4400 },
  { ordinal: 6811, title: 'Mornings in the Glass District', mean: 7.92, count: 970 },
  { ordinal: 6812, title: 'The Tide Observer’s Dictionary', mean: 8.52, count: 1302 },
] as const;
