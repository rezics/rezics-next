import { clip, type ClipTemplate, type PageReading } from '@rezics/web-clipper';
import type { Candidate, DiscussionPage } from '../../capture/lookup';
import type { SavedClip } from '../../capture/saved';

export const wiki = {
  url: 'https://en.wikipedia.org/wiki/Tides',
  site: 'Wikipedia',
  title: 'Tides',
  author: 'Wikipedia contributors',
  published: '2026-04-20',
  intro:
    'Tides are the rise and fall of sea levels caused by the gravitational pull of the Moon and the Sun. Many coasts experience two high waters and two low waters in a day.',
  heading: 'Local variation',
  passage: 'Two ports on the same coast can reach high water several hours apart.',
  detail: 'The shape of a bay and the depth of its channels influence the speed at which the tidal wave travels.',
  closing:
    'Tide tables give predicted times and heights for individual stations. Mariners also check the reference level used for a chart before comparing it with a table.',
};
export type Source = typeof wiki;

export const gardens: Source = {
  url: 'https://guide.example.org/walks',
  site: 'Weekend walks',
  title: 'Two gardens by the river',
  author: 'Lina Reed',
  published: '2026-05-15',
  intro: 'East Garden now stays open later. Gates lock at eight. Use the orchard exit for the last tram.',
  heading: 'West Garden',
  passage: 'Gates lock at six.',
  detail: 'Leave by the station exit to catch the ferry.',
  closing: 'The footbridge between the gardens is open all summer.',
};

export const steam: Source = {
  url: 'https://store.steampowered.com/app/9316512/Tides/',
  site: 'Steam',
  title: 'Tides',
  author: 'Breakwater Studio',
  published: '2025-11-07',
  intro:
    'Rebuild a lighthouse and guide the last fishing fleet through a shifting archipelago. Every low tide uncovers a new route home.',
  heading: 'About this game',
  passage: 'At dusk, the harbor radio falls silent.',
  detail:
    'Chart the islands by day, then signal the boats through the shoals at night. Keep a log of the currents and the names you hear over the radio.',
  closing:
    'A single-player exploration game with hand-drawn charts, coastal field recordings and four seasons of changing weather.',
};

export const template: ClipTemplate = {
  version: 1,
  name: 'Coastal geography',
  host: 'en.wikipedia.org',
  title: '#firstHeading',
  author: '.byline',
  body: '#mw-content-text',
};

const geography: Candidate = {
  id: '019ab702-a446-7000-8000-d0c14ec93c63',
  label: 'Tides',
  details: 'Coastal geography · en:Tides',
};

export const subjects: Candidate[] = [
  { id: '019ab702-a446-7000-8000-d0c14ec93c61', label: 'Tides', details: 'Game · 2025 · Breakwater Studio · 9316512' },
  { id: '019ab702-a446-7000-8000-d0c14ec93c62', label: 'Tides — Soundtrack', details: 'Album · 2025 · Ana Lin' },
  { id: '019ab702-a446-7000-8000-d0c14ec93c64', label: 'Tides · Console edition', details: 'Game · 2026 · Salt Pier' },
  geography,
];

export const realms: Candidate[] = [
  { id: '019ab702-a446-7000-8000-d0c14ec95c62', label: 'Coastal field notes', details: 'coast' },
  { id: '019ab702-a446-7000-8000-d0c14ec95c63', label: 'Tide tables', details: '' },
  { id: '019ab702-a446-7000-8000-d0c14ec95c64', label: 'Tide tables', details: '' },
];

export function reading(source: Source): PageReading {
  const { title, site, author, published } = source;
  return { kind: 'reading', title, site, author, published, mode: 'citation', quote: null, parts: [], metadata: [] };
}

export const eastGarden: SavedClip = {
  ...clip(
    {
      ...reading({ ...gardens, title: 'Riverside walks', published: '2026-05-10' }),
      mode: 'selection',
      quote: { exact: gardens.passage, prefix: 'East Garden', suffix: 'Use the orchard exit for the last tram.' },
    },
    gardens.url,
    '2026-05-12T14:30:00Z',
  ),
  id: 'east-garden',
  originalTitle: 'Riverside walks',
  revision: 1,
  subjectId: '',
  note: '',
  tags: '',
};

export const annotated: SavedClip = {
  ...clip(
    {
      ...reading(wiki),
      mode: 'selection',
      quote: { exact: wiki.passage, prefix: wiki.heading, suffix: wiki.detail.slice(0, 64) },
    },
    wiki.url,
    '2026-05-12T14:30:00Z',
  ),
  id: 'tide-tables',
  originalTitle: 'Tides and coastal variation',
  revision: 2,
  note: 'Compare the two harbor clocks with the first chapter of Tides. Which station did the artist use?',
  tags: 'Field notes, navigation',
  subjectId: geography.id,
  subjectHint: geography.label + ' · ' + geography.details,
};

export const saved: SavedClip[] = [
  annotated,
  {
    ...annotated,
    id: 'ferry-times',
    originalTitle: wiki.title,
    url: 'https://survey.example/tides?reader=harbor-club#/field-trip',
    site: 'Coast survey',
    author: 'Mina Park',
    captured: '2026-05-11T08:15:00Z',
    note: 'Compare our return ferry with the afternoon tide.',
    tags: 'Ferry times',
    subjectId: '',
    subjectHint: undefined,
  },
  {
    ...clip(reading(steam), steam.url, '2026-05-10T11:00:00Z'),
    id: 'tides-pc',
    title: 'Tides on Steam',
    originalTitle: 'Tides on Steam',
    revision: 1,
    note: 'Revisit the November edition. The soundtrack is sold separately.',
    tags: 'Games, wish list',
    subjectId: '',
  },
  {
    ...clip(
      {
        ...reading(wiki),
        title: 'Listening to the breakwater',
        author: 'Nora Hai',
        site: 'Sound journal',
        mode: 'article',
        parts: [
          { tag: 'text', text: 'The hydrophone caught the echo of each wave in the hollow stones.' },
          { tag: 'p', text: '' },
          { tag: 'text', text: 'At low water the gaps filled with the ticking of limpets.' },
        ],
      },
      'https://sound.example/field-notes/breakwater',
      '2026-04-27T10:30:00Z',
    ),
    id: 'hydrophones',
    originalTitle: 'Listening to the breakwater',
    revision: 1,
    note: 'Ask Nora about the microphones for the Tides sound walk.',
    tags: 'Audio, interviews',
    subjectId: '',
  },
];

export const discussions: [DiscussionPage, DiscussionPage] = [
  {
    entries: [
      {
        id: '019ab702-a446-7000-8000-d0c14ec93c70',
        title: 'Reading a harbor clock',
        summary: '“' + wiki.passage + '” · ' + wiki.url + ' · Is this why the two ferries leave at different times?',
      },
      {
        id: '019ab702-a446-7000-8000-d0c14ec93c71',
        title: 'A field guide to tide tables',
        summary: 'Which coastal stations publish historical predictions alongside observations?',
      },
    ],
    next: 'earlier',
  },
  {
    entries: [
      {
        id: '019ab702-a446-7000-8000-d0c14ec93c72',
        title: 'Tides and the moon',
        summary: 'Our reading group is collecting diagrams of spring and neap tides for a schools workshop.',
      },
    ],
    next: null,
  },
];

// A set of daily field observations pushes the reference passage onto the next page of a filtered search.
export const fieldJournal: SavedClip[] = [
  ...Array.from({ length: 21 }, (_, day) => ({
    ...clip(
      { ...reading(wiki), title: 'North pier tide log', site: 'Coast survey', author: 'Mina Park', published: '' },
      'https://survey.example/north-pier/' + (day + 1),
      new Date(Date.UTC(2026, 5, day + 1, 8)).toISOString(),
    ),
    id: 'north-pier-' + day,
    originalTitle: 'North pier tide log',
    revision: 1,
    tags: 'Field notes',
    note: '',
    subjectId: '',
  })),
  ...saved,
];

export const sets = [
  { name: 'Harbor clocks', key: 'harbor clocks', revision: '1', ids: ['tide-tables', 'ferry-times'] },
  { name: 'Coastal sound walk', key: 'coastal sound walk', revision: '2', ids: ['hydrophones', 'tides-pc'] },
];

export const interrupted = [
  { name: 'Pier survey', key: 'pier survey', revision: '3', ids: ['tide-tables', 'missing', 'ferry-times'] },
];

const soundWalk = [
  'We lowered a microphone into the gap between the last two stones. From the wall we heard only the wind, but below the surface the tide had begun to turn. Each wave brought the clink of a loose shell against the cable.',
  'The first recording was almost unusable. A ferry had turned to face the current, and the propellers made the whole pier vibrate. We walked west, clipping the wire to the handrail to keep it off the rocks.',
  'By noon a quieter sound had appeared. Two short knocks, a pause, then a longer scrape. We marked the time and tried to find the same rhythm among the boats tied along the quay.',
  'At the mouth of the harbor, a line of buoys rose and fell almost in unison. The nearest one had lost most of its paint. We listened for another minute before moving the microphone.',
  'The tide left a pale line on the stone. In the space just below it, the shells began to move. Their small collisions sounded like rain on a window.',
  'Back at the studio, we set the recording beside the notes from our first walk. The interval between waves had changed, yet the two knocks were still there. We could hear them even through the ferry noise.',
  'A fisherman finally recognized the sound. He pointed to a loose plate on the old landing steps. Every time the swell lifted the pontoon, the plate tapped twice against the edge of the pier.',
  'The next recording begins on the steps. Listen for the first few seconds before the water reaches the plate. There is a quiet chorus of clicks, each one a shell turning in the tide.',
];

export const readLater: SavedClip[] = [
  {
    ...saved[3]!,
    markdown: soundWalk.join('\n\n'),
    reading: { added: '2026-07-01T10:00:00.000Z', part: 1 },
  },
  ...saved.slice(0, 2).map((item) => ({ ...item, reading: { added: '2026-06-30T08:00:00.000Z', part: 0 } })),
  ...fieldJournal.slice(0, 21).map((item, day) => ({
    ...item,
    mode: 'selection' as const,
    quote: { exact: 'High water reached the north pier at 08:' + (10 + day) + '.', prefix: '', suffix: '' },
    markdown: '> High water reached the north pier at 08:' + (10 + day) + '.',
    reading: { added: item.captured, part: 0 },
  })),
  saved[2]!,
];

const refrain = 'Two knocks, then silence.';
const fieldNotes = [refrain, ...soundWalk, refrain, 'We unplugged the cable and listened again.', refrain].join('\n\n');
const last = fieldNotes.lastIndexOf(refrain);

export const highlighted: SavedClip[] = [
  {
    ...readLater[0]!,
    url: 'https://sound.example/field-notes/breakwater?take=2#/walk',
    markdown: fieldNotes,
    reading: { added: '2026-07-02T10:00:00.000Z', part: 0 },
    highlights: [
      { start: 0, end: refrain.length, note: 'Morning recording' },
      { start: last, end: last + refrain.length, note: 'Evening recording without the cable' },
    ],
  },
  ...readLater.slice(1).map((item) => ({
    ...item,
    highlights: item.quote ? [{ start: 0, end: item.quote.exact.length, note: '' }] : undefined,
  })),
];

const earlier = fieldNotes.indexOf(refrain, 1);
export const interruptedReading: SavedClip[] = [
  {
    ...readLater[0]!,
    markdown: fieldNotes,
    reading: { added: '2026-07-02T10:00:00.000Z', part: 1, start: last },
    highlights: [{ start: 0, end: refrain.length, note: 'Morning recording' }],
    highlightDraft: { start: earlier, end: earlier + refrain.length, note: 'Did we disconnect the cable before' },
  },
  ...readLater.slice(1),
];

const observation = 'The bell reached the jetty.';
const journalText = [
  'We heard the first ferry approach in the fog. ' + observation,
  ...soundWalk,
  'The nets came in. ' + observation + ' After dusk. ' + observation + ' The last ferry had gone.',
].join('\n\n');
const finalSignal = journalText.lastIndexOf(observation);
const log: SavedClip = {
  ...readLater[0]!,
  title: 'Channel log',
  originalTitle: 'Channel log',
  url: 'https://survey.example/estuary',
  markdown: journalText,
  reading: { added: '2026-07-02T10:00:00Z', part: 0, start: 3 },
  note: 'Speak to the keeper before dawn.',
  highlightDraft: { start: 0, end: 8, note: 'Check the date against the ledger' },
  highlights: [
    { start: finalSignal, end: finalSignal + observation.length, note: 'Keeper recorded the final signal.' },
  ],
};
export const searchCopies: SavedClip[] = [
  ...fieldJournal.slice(0, 21),
  log,
  {
    ...log,
    id: 'second-log',
    markdown: 'We stayed ashore. ' + observation,
    reading: undefined,
    highlights: undefined,
    highlightDraft: undefined,
    note: 'Another route.',
    captured: '2026-04-28T10:30:00Z',
  },
  { ...saved[2]!, title: 'Ship register', originalTitle: 'Ship register', note: 'Keeper signed twice.' },
];
export const searchSets = [
  { name: 'Jetty survey', key: 'jetty survey', revision: '4', ids: [log.id, saved[2]!.id] },
  ...interrupted,
];

const firstSignal = journalText.indexOf(observation);
const nextSignal = journalText.indexOf(observation, firstSignal + observation.length);
export const weeklyHighlights: SavedClip[] = [
  {
    ...log,
    id: 'jetty',
    captured: '2026-08-10T11:27:00Z',
    site: 'Coast survey',
    author: 'Mina Park',
    highlights: [
      { start: firstSignal, end: firstSignal + observation.length, note: 'First ferry.' },
      { start: nextSignal, end: nextSignal + observation.length, note: 'Nets came in.' },
      ...log.highlights!,
    ],
  },
  ...highlighted,
];

export const seminar: SavedClip[] = [
  annotated,
  highlighted[0]!,
  {
    ...highlighted[0]!,
    id: 'july-recording',
    captured: '2026-07-11T04:00:00Z',
    markdown: fieldNotes + '\n\nJuly discussion.',
    reading: { added: '2026-07-25T04:00:00Z', part: 1 },
  },
  saved[2]!,
];

export const courseSets = [
  { name: 'Sound seminar', key: 'sound seminar', revision: '1', ids: seminar.map((item) => item.id) },
  {
    name: 'Spring seminar',
    key: 'spring seminar',
    revision: '2',
    ids: ['hydrophones', 'missing', 'july-recording'],
    place: { id: 'missing', part: 0 },
  },
];
