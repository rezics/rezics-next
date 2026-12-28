import { catalogueExamples, catalogueSummary } from './catalogue-showcase';

const source = 'https://north-quay.example/music/harbour-sessions';
const {
  id,
  snak,
  fact,
  item,
  date,
  synopsis,
  routes: catalogueRoutes,
} = catalogueExamples('0193ee00', 'North Quay Records', source);
const duration = (seconds: number) =>
  fact('schema:duration', { amount: `+${seconds}`, unit: 'http://www.wikidata.org/entity/Q11574' });
const position = (n: number) => snak('schema:position', String(n));
const contributors = () => [
  fact('schema:contributor', id(10), [position(1), snak('wdt:P3831', id(14))]),
  fact('schema:contributor', id(11), [position(2), snak('wdt:P3831', id(15))]),
];
const tags = () => [fact('schema:genre', id(16)), fact('schema:keywords', id(17)), fact('schema:keywords', id(18))];
const abstract = synopsis(
  81,
  'On a spring evening, Mina Kato wheeled an upright piano into the old ferry terminal. The Harbour Ensemble joined her at dusk. The ten pieces follow the tide from the first boats leaving the quay to the ferries coming home.\n\nA pair of microphones picked up the hall as well as the musicians. Listen for the ropes knocking against the masts in the space between the last two chords of Low Water.',
);
const composition = item(
  70,
  'schema:MusicComposition',
  'Low Water',
  [fact('schema:musicBy', id(10)), date('2021-03-24')],
  'Mina Kato wrote this piece for solo piano before arranging it for the Harbour Ensemble.',
);
const tide = item(72, 'schema:MusicComposition', 'Tide tables', [fact('schema:musicBy', id(10))]);
const early = item(71, 'schema:MusicRecording', 'Low Water · Piano solo', [
  fact('schema:recordingOf', composition.id),
  fact('schema:byArtist', id(10)),
  date('2021-03-24'),
  duration(215),
]);
const album = item(1, 'schema:MusicAlbum', 'Harbour Sessions', [
  ...contributors(),
  fact('schema:byArtist', id(10)),
  fact('schema:byArtist', id(11)),
  ...Array.from({ length: 10 }, (_, index) => fact('schema:track', id(30 + index), [position(index + 1)])),
  date('2024-05-17'),
  fact('schema:inLanguage', 'ja'),
  ...tags(),
  abstract,
]);
const songbook = item(73, 'schema:MusicAlbum', 'Songs from the harbour', [
  fact('schema:track', composition.id, [position(1)]),
  fact('schema:track', tide.id, [position(2)]),
]);
const sparse = item(2, 'schema:MusicAlbum', 'A Quiet Crossing');
const recordings = [
  ['Low Water', 259],
  ['Slipway', 200],
  ['One Light on the Quay', 321],
  ['Last Ferry', 188],
  ['Between the Buoys', 246],
  ['Crosswind', 203],
  ['Little Harbour', 224],
  ['Changing Tides', 308],
  ['The Sound of Ropes', 252],
  ['Lanterns at Dawn', 283],
].map(([title, seconds], index) =>
  item(
    30 + index,
    'schema:MusicRecording',
    String(title),
    [
      duration(Number(seconds)),
      date('2024-05-17'),
      fact('schema:byArtist', id(10)),
      fact('schema:byArtist', id(11)),
      fact('schema:musicBy', id(10)),
      ...(index === 0 ? [fact('schema:recordingOf', composition.id)] : []),
      fact('schema:inLanguage', 'ja'),
      ...tags(),
    ],
    index === 0 ? 'The opening take from Harbour Sessions, recorded live at the old ferry terminal.' : '',
  ),
);
// Low Water has one performer credited twice in the booklet and one without a citation.
const recording = recordings[0]!.statements;
const booklet = (page: string) => ({
  hash: 'booklet-' + page,
  parts: [
    snak('schema:name', { language: 'en', text: 'Harbour Sessions · liner notes' }),
    snak('schema:url', 'https://north-quay.example/music/harbour-sessions/booklet'),
    snak('schema:pagination', page),
  ],
});
recording['schema:byArtist']![0]!.references = [booklet('2'), booklet('9')];
recording['schema:byArtist']![1]!.references = [];
recording['schema:recordingOf']![0]!.references.push(booklet('3'));
recording['schema:genre']![0]!.references = [
  { hash: 'festival', parts: [snak('schema:url', 'https://harbour-festival.example/2024/programme')] },
];

const editions = ['Compact disc', 'Digital download', 'Vinyl'].map((format, index) =>
  item(
    3 + index,
    'schema:MusicRelease',
    `Harbour Sessions · ${format}`,
    [
      fact('schema:releaseOf', album.id),
      fact('schema:catalogNumber', `NQ-024-${index + 1}`),
      date(index === 2 ? '2024-08-02' : '2024-05-17'),
      duration(2484),
      fact('wdt:P437', id(20 + index)),
      fact('schema:recordLabel', id(12)),
      ...contributors(),
      fact('schema:byArtist', id(10)),
      ...recordings.map((recording, i) => fact('schema:track', recording.id, [position(i + 1)])),
    ],
    'The full evening set, issued by North Quay Records.',
  ),
);
const reissue = item(
  50,
  'schema:MusicAlbum',
  'Soundings',
  [...contributors(), date('2016-10-14'), ...tags()],
  'The Harbour Ensemble recorded this set in one night. North Quay Records later issued it again on vinyl.',
);
const reprise = item(
  55,
  'schema:MusicRecording',
  'Harbour at low tide',
  [fact('schema:byArtist', id(11)), duration(216), fact('wdt:P361', reissue.id)],
  'The 2024 vinyl reissue repeats the opening recording at the end of the set.',
);
const bridge = item(56, 'schema:MusicRecording', 'Kilometre zero', [
  fact('schema:byArtist', id(11)),
  duration(432),
  fact('wdt:P361', reissue.id),
]);
const pressings = ['HQ-12', 'NQ-12-CD', 'NQ-12-LP'].map((number, i) =>
  item(51 + i, 'schema:MusicRelease', 'Soundings', [
    fact('schema:releaseOf', reissue.id),
    fact('schema:catalogNumber', number),
    date(i === 0 ? '2016-10-14' : '2024-05-17'),
    fact('wdt:P437', id(i === 1 ? 20 : 22)),
    fact('schema:recordLabel', id(12)),
    ...contributors(),
    fact('schema:track', reprise.id, [position(1), snak('wdt:P642', id(57))]),
    fact('schema:track', bridge.id, [position(2)]),
    ...(i === 2 ? [fact('schema:track', reprise.id, [position(3), snak('wdt:P642', id(58))])] : []),
  ]),
);
const venue = item(
  6,
  'schema:MusicVenue',
  'Ferry Terminal Hall',
  [fact('schema:containedInPlace', id(8))],
  'A former waiting room on the North Quay, now a 180-seat concert hall overlooking the harbour.',
);
const event = item(
  7,
  'schema:MusicEvent',
  'An Evening at North Quay',
  [
    date('2024-04-20', 'schema:startDate'),
    fact('schema:location', venue.id),
    fact('schema:performer', id(10), [position(1), snak('wdt:P1303', id(9))]),
    fact('schema:performer', id(11), [position(2)]),
  ],
  'An acoustic set between the last two ferry crossings. The programme includes ten new pieces.',
);
const courtyard = item(
  59,
  'schema:MusicVenue',
  'Boathouse Courtyard',
  [fact('schema:containedInPlace', id(8))],
  'An outdoor stage facing the old slipway on the north bank.',
);
const festival = item(
  60,
  'schema:MusicEvent',
  'North Quay Summer Sessions',
  [
    date('2024-07-20', 'schema:startDate'),
    fact('schema:location', venue.id),
    fact('schema:location', courtyard.id),
    fact('schema:location', id(61), [snak('rezics:spoilerLevel', { amount: '+2', unit: '1' })]),
    fact('schema:performer', id(11)),
  ],
  'The outdoor set starts at noon. The ensemble moves indoors after sunset.',
);
const area = item(8, 'schema:AdministrativeArea', 'North Quay', [], 'The harbour district on the east bank.');
const instrument = item(
  9,
  'wd:Q34379',
  'Piano',
  [],
  'A keyboard instrument with strings struck by felt-covered hammers.',
);
const preludes = Array.from({ length: 24 }, (_, index) =>
  item(100 + index, 'schema:MusicRecording', `Prelude No. ${index + 1}`),
);
const recital = item(74, 'schema:MusicAlbum', 'Twenty-four preludes', [
  ...preludes.map((piece, index) => fact('schema:track', piece.id, [position(index + 1)])),
]);
const retrospective = item(76, 'schema:MusicRelease', 'North Quay retrospective', [
  fact('schema:catalogNumber', 'NQ-025-DL'),
  date('2025-05-17'),
  fact('wdt:P437', id(21)),
  fact('schema:recordLabel', id(12)),
  fact('schema:track', recordings[0]!.id, [position(1), snak('wdt:P642', id(57))]),
  ...preludes.slice(0, 19).map((piece, i) => fact('schema:track', piece.id, [position(i + 2)])),
  fact('schema:track', recordings[0]!.id, [position(21), snak('wdt:P642', id(58))]),
]);
// The same scene has a composition credit in one cut and an identified take in another.
const cue = (
  n: number,
  target: string,
  time: string,
  scene: string,
  cut: string,
  credit: string,
  work = 'The last crossing',
) => {
  const placement = fact('rezics:usesMusic', target, [
    position(n),
    snak('wdt:P642', id(200 + n)),
    ...(time ? [snak('rezics:timecode', time)] : []),
    snak('rezics:chapterLocator', scene),
    snak('rezics:musicUse', n === 13 ? 'ending' : 'background'),
    snak('rezics:versionConstraint', cut),
    ...(credit ? [snak('wdt:P1932', credit)] : []),
  ]);
  placement.references = credit
    ? [
        {
          hash: 'cue-' + n,
          parts: [
            snak('schema:name', { language: 'en', text: work + ' · ' + cut + ' cue sheet' }),
            snak('schema:pagination', String(n)),
          ],
        },
      ]
    : [];
  return placement;
};
const crossing = item(75, 'schema:Episode', 'The last crossing', [
  cue(1, composition.id, '04:12', 'Leaving the quay', 'Broadcast cut', ''),
  cue(2, recordings[0]!.id, '04:12', 'Leaving the quay', 'Festival cut', 'Mina Kato & the Harbour Ensemble'),
  cue(3, early.id, '09:30', 'The empty terminal', 'Broadcast cut', 'Mina Kato'),
  ...recordings
    .slice(1)
    .map((track, index) =>
      cue(
        index + 4,
        track.id,
        String(12 + index * 3) + ':00',
        'Crossing the bay',
        'Festival cut',
        'The Harbour Ensemble',
      ),
    ),
  cue(13, recordings[0]!.id, '42:18', 'End credits', 'Festival cut', 'Mina Kato & the Harbour Ensemble'),
]);
// A second recording shares the title and artist. Only the live take belongs on the original's page.
const alternate = item(
  77,
  'schema:MusicRecording',
  'Low Water',
  [fact('schema:recordingOf', composition.id), fact('schema:byArtist', id(10)), duration(238)],
  'A separate studio performance.',
);
const films = [
  ['A light on shore', '08:05', 'Arrival'],
  ['Open water', '', 'Ferry terminal'],
  ['The quiet island', '17:23', 'At the lighthouse'],
  ['The outbound train', '06:42', 'Platform three'],
  ['Salt marsh', '21:32', 'The causeway'],
  ['The night watch', '34:10', 'First light'],
  ['The harbour master', '03:05', 'Making rounds'],
  ['Lost tickets', '19:18', 'The ticket booth'],
  ['Sea glass', '24:15', 'On the beach'],
  ['The longer way', '37:11', 'The detour'],
  ['Across the strait', '11:07', 'Boarding'],
].map(([title, time, scene], index) =>
  item(400 + index, 'schema:Movie', title!, [
    ...(index === 0 ? [cue(1, alternate.id, time!, scene!, 'Broadcast cut', 'Mina Kato', title)] : []),
    cue(
      index === 0 ? 2 : 1,
      recordings[0]!.id,
      time!,
      scene!,
      'Theatrical cut',
      index === 1 ? '' : 'Mina Kato & the Harbour Ensemble',
      title,
    ),
  ]),
);
let review: { firstPages: number; narrowAt: number; persistent: boolean } | undefined;
export function narrowSceneReview() {
  return scenePages(false);
}
export function relocateSceneReview() {
  return scenePages(true);
}
export function narrowSceneDownload() {
  return scenePages(true, 3);
}
function scenePages(persistent: boolean, narrowAt = 2) {
  const current = { firstPages: 0, narrowAt, persistent };
  review = current;
  return () => {
    if (review === current) review = undefined;
  };
}

let interruption: { interrupted: boolean } | undefined;
export function interruptSceneContinuation() {
  const current = { interrupted: false };
  interruption = current;
  return () => {
    if (interruption === current) interruption = undefined;
  };
}

export const musicSubjects = {
  unplaced: preludes[0]!,
  crossing,
  recital,
  album,
  reissue,
  sparse,
  songbook,
  edition: editions[0]!,
  recording: recordings[0]!,
  composition,
  early,
  venue,
  event,
  festival,
  area,
  instrument,
};
const items = [
  crossing,
  alternate,
  ...films,
  recital,
  ...preludes,
  composition,
  tide,
  early,
  album,
  reissue,
  ...pressings,
  courtyard,
  item(61, 'schema:MusicVenue', 'The hidden stage'),

  reprise,
  bridge,
  item(57, 'skos:Concept', 'Opening'),
  item(58, 'skos:Concept', 'Reprise'),
  sparse,
  songbook,
  ...editions,
  retrospective,
  ...recordings,
  venue,
  event,
  festival,
  area,
  instrument,
  item(10, 'schema:Person', 'Mina Kato'),
  item(11, 'schema:Organization', 'The Harbour Ensemble'),
  item(12, 'schema:Organization', 'North Quay Records'),
  ...['Piano and vocals', 'Strings', 'Chamber jazz', 'Live session', 'Piano'].map((label, i) =>
    item(14 + i, 'skos:Concept', label),
  ),
  ...['Compact disc', 'Digital download', 'Vinyl'].map((label, i) => item(20 + i, 'skos:Concept', label)),
];

const musicCover = (item: Parameters<typeof catalogueSummary>[0]): Parameters<typeof catalogueSummary>[1] =>
  item === album || editions.includes(item) || recordings.includes(item)
    ? {
        media: id(80),
        width: 640,
        height: 640,
        placeholder: { thumbhash: '', color: '#112e39' },
        variants: [
          { format: 'webp', width: 320 },
          { format: 'webp', width: 640 },
        ],
        focalPoint: null,
        credit: {
          rightsHolder: 'REZICS music showcase',
          license: 'CC0-1.0',
          obligations: [],
          via: { name: 'Original Harbour Sessions cover', url: source },
        },
      }
    : null;
export const musicPlaylists = {
  playlist: [early, recordings[0]!, recordings[3]!, recordings[0]!].map((entry) =>
    catalogueSummary(entry, musicCover(entry)),
  ),
  compositions: [composition, tide].map((entry) => catalogueSummary(entry, null)),
};
export const routes = catalogueRoutes({
  items,
  listing: (subject, query) => {
    // The second use moves outside the saved window for one review or the rest of the visit.
    if (
      review &&
      subject === musicSubjects.recording &&
      query.get('property') === 'rezics:usesMusic' &&
      !query.has('cursor') &&
      (++review.firstPages === review.narrowAt || (review.persistent && review.firstPages > review.narrowAt))
    )
      return { limit: 1 };
    if (
      interruption &&
      !interruption.interrupted &&
      subject === musicSubjects.recording &&
      query.get('property') === 'rezics:usesMusic' &&
      query.has('cursor')
    ) {
      interruption.interrupted = true;
      return { status: 503 };
    }
  },
  conversation: (subject, kind) =>
    subject !== album
      ? undefined
      : kind === 'review'
        ? {
            title: 'A room you can hear',
            body: 'The double bass on Slipway sounds close enough to touch. Then the piano comes in from the far side of the hall. I keep coming back for that moment.',
          }
        : {
            title: 'Which edition includes the notes from the concert?',
            body: 'I saw the handwritten programme at a show and would love a copy of the arrangements.',
          },
  cover: musicCover,
});
routes.push({
  method: 'GET',
  path: '/v1/subjects/' + album.id + '/designation',
  story: () => ({
    status: 200,
    targetRevision: album.revision,
    revision: id(350),
    designation: { purpose: 'album', issuer: { kind: 'global' } },
    canManage: false,
    purposes: ['collection', 'playlist', 'album'],
  }),
});
routes.push({
  method: 'GET',
  path: '/v1/subjects/' + musicSubjects.recording.id + '/source-updates',
  story: () => ({ status: 200, reports: [] }),
});
