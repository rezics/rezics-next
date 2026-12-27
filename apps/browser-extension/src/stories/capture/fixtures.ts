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
    originalTitle: undefined,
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
