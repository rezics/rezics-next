import { reviewCreators, reviewId, type ReviewItem } from '../../kernel/fixtures/collection-showcase';

const places = [
  'the Amber Coast',
  'Marrow Vale',
  'the Lower Wards',
  'Bellwater',
  'the Salt Road',
  'Lake Ilex',
  'the Winter Harbour',
  'the Northern Reach',
  'the Green Quarter',
  'Rose Island',
  'the Thistle Country',
] as const;

const shelves = {
  new: {
    topics: ['city', 'society', 'journeys'],
    titles: [
      'The Cartographer',
      'The Lantern Maker',
      'Rooms Above the Market',
      'The Rooftop Garden',
      'A Measure of Rain',
      'The Night Ferry',
    ],
    notes: [
      'A newcomer follows a promise through the streets and meeting places',
      'A set of borrowed keys opens a series of conversations',
    ],
  },
  contents: {
    topics: ['family', 'society', 'literary'],
    titles: [
      'Letters in the Attic',
      'The Paper Orchard',
      'An Inventory of Small Mercies',
      'The Inheritance',
      'The Brass Album',
      'Guests of the House',
    ],
    notes: [
      'Three generations reconstruct the origins of a family custom',
      'A reply that arrives decades late changes how a household remembers its past',
    ],
  },
  chapter: {
    topics: ['city', 'journeys'],
    titles: [
      'Walking After Midnight',
      'The Unfinished Bridge',
      'The Passenger Notebook',
      'A Quiet Crossing',
      'The Long Way to School',
      'Across the Last Platform',
    ],
    notes: [
      'A sequence of short episodes follows the daily journeys of strangers',
      'The first walk introduces the neighbours who appear throughout the book',
    ],
  },
  finished: {
    topics: ['war', 'society', 'history'],
    titles: [
      'The Broken Signal',
      'A Field of Unsent Letters',
      'The Last Bell',
      'The Return Road',
      'After the Armistice',
      'The Map of Lost Stations',
    ],
    notes: [
      'A family traces its way home through a country altered by war',
      'Two former rivals record how people rebuilt their community after the fighting',
    ],
  },
} as const;

const coverColors = ['#244855', '#783d4b', '#353c65', '#28634f', '#844626', '#43474d', '#7a5348', '#3c4b35'] as const;
type Shelf = keyof typeof shelves;
export type SampleChapter = {
  number: number;
  title: string;
  publishedOn: string;
  text: readonly string[];
};
export type SampleSerial = {
  startedOn: string;
  chapters: readonly [SampleChapter, ...SampleChapter[]];
  chapterCount: number;
  completedOn?: string;
};
type ZoneBook = {
  entry: ReviewItem;
  shelf: Shelf;
  topics: readonly string[];
  note: string;
  listedOn: string;
  readers: number;
  previousReaders: number;
  rating: number;
  ratings: number;
  serial?: SampleSerial;
};

const fixtureDay = Date.UTC(2026, 11, 12);
const day = 86_400_000;
const daysAgo = (days: number) => new Date(fixtureDay - days * day).toISOString().slice(0, 10);
const serialChapters = [
  {
    title: 'The last crossing',
    text: [
      'The ferryman left the chain slack. From the landing we could see the far bank, though the path behind it had already disappeared into rain.',
      'Mira unfolded the note one last time. The hour had been crossed out. Beneath it, in the same thin ink, someone had drawn a little square where the lighthouse should have been.',
    ],
  },
  {
    title: 'The room above the stairs',
    text: [
      'There were two cups on the sill. Each held the same narrow strip of afternoon light. Jun moved neither of them when he set the ledger down.',
      '“She counted the empty rooms too,” he said, holding the page open with his thumb. “That is why nobody could make the numbers add up.”',
    ],
  },
  {
    title: 'A light in the west window',
    text: [
      'A single light had been left burning when they came around the bend. The upper house stood empty all winter, so Ada stopped the bicycle and listened.',
      'A moment later the light went out. In the dark she heard the back gate close with the familiar scrape of wood against stone.',
    ],
  },
  {
    title: 'The second passenger',
    text: [
      'Right before the doors closed, a man in a wet coat took the seat beside Lian. He did not remove his gloves. He set a small tin on the table between them.',
      'Inside was a ticket for the same train, folded once, with yesterday’s date on it. Lian watched the station lamps slip behind them before she asked about it.',
    ],
  },
] as const;

function serialFixture(shelf: Shelf, index: number): SampleSerial | undefined {
  if (shelf !== 'chapter' && shelf !== 'finished') return undefined;
  const completed = shelf === 'finished';
  const finishedDaysAgo = (index * 43) % 260;
  const latestDaysAgo = completed && index % 9 !== 0 ? finishedDaysAgo : index % 28;
  const chapterCount = completed ? 35 + ((index * 11) % 96) : 2 + ((index * 11) % 72);
  const chapterIndex = (index * 3 + Math.floor(index / 4) + (completed ? 1 : 0)) % serialChapters.length;
  const latest = serialChapters[chapterIndex]!;
  const previous = serialChapters[(chapterIndex + 1) % serialChapters.length]!;
  return {
    startedOn: daysAgo((completed ? finishedDaysAgo : latestDaysAgo) + chapterCount * 2),
    chapterCount,
    chapters: [
      { ...latest, number: chapterCount, publishedOn: daysAgo(latestDaysAgo) },
      { ...previous, number: chapterCount - 1, publishedOn: daysAgo(latestDaysAgo + 3 + (index % 4)) },
    ],
    ...(completed ? { completedOn: daysAgo(finishedDaysAgo) } : {}),
  };
}

export const zoneBookFixtures: readonly ZoneBook[] = (Object.keys(shelves) as Shelf[]).flatMap((shelf, shelfIndex) => {
  const { titles, topics, notes } = shelves[shelf];
  return places.flatMap((place, placeIndex) =>
    titles.map((title, titleIndex): ZoneBook => {
      const index = placeIndex * titles.length + titleIndex;
      const id = reviewId(3000 + shelfIndex * places.length * titles.length + index);
      const name =
        placeIndex % 3 === 1 ? `${place.charAt(0).toUpperCase()}${place.slice(1)}: ${title}` : `${title} of ${place}`;
      const description = `${notes[index % notes.length]} in ${place}.`;
      const color = coverColors[(index * 3 + shelfIndex * 5) % coverColors.length]!;
      const seed = index + 66 * shelfIndex;
      const readers = 65 + ((seed * 113 + 387) % 3640);
      const previousReaders = Math.round(readers / (0.65 + ((seed * 97) % 169) / 100));
      const serial = serialFixture(shelf, index);
      const cover =
        index < 30 && index % 13 !== 12
          ? {
              media: id,
              width: 320,
              height: 448,
              placeholder: { thumbhash: '', color },
              variants: [{ format: 'webp' as const, width: 320 }],
              focalPoint: null,
              credit: {
                rightsHolder: 'REZICS synthetic cover artwork',
                via: { name: 'REZICS Books preview', url: 'https://rezics.com' },
                license: 'CC0-1.0',
                obligations: [],
              },
            }
          : null;
      return {
        shelf,
        topics: placeIndex === 0 || placeIndex === 6 ? [...topics, 'coastal'] : topics,
        listedOn: daysAgo((seed * 37 + 18) % 430),
        readers,
        previousReaders,
        rating: (34 + ((seed * 19) % 16)) / 10,
        ratings: 2 + ((seed * 67) % 485),
        ...(serial ? { serial } : {}),
        note:
          titleIndex % 2 === 0
            ? `Start with the opening episode in ${place}.`
            : `The section set in ${place} introduces the recurring cast.`,
        entry: {
          id,
          type: 'schema:Book',
          labels: { en: name },
          ...(index % 19 === 18 ? {} : { creator: reviewCreators[(index + shelfIndex) % reviewCreators.length]! }),
          year: 1950 + ((index * 17 + shelfIndex * 13) % 76),
          description,
          color,
          cover,
        },
      };
    }),
  );
});

export const zoneBookById = new Map(zoneBookFixtures.map(({ entry }) => [entry.id, entry]));
