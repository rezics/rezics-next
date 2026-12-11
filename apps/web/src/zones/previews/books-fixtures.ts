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
    topics: ['city', 'society'],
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
    topics: ['family', 'society'],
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
    topics: ['city'],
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
    topics: ['war', 'society'],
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
type ZoneBook = { entry: ReviewItem; shelf: Shelf; topics: readonly string[]; note: string };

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
                license: 'CC0-1.0',
                obligations: [],
              },
            }
          : null;
      return {
        shelf,
        topics,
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
