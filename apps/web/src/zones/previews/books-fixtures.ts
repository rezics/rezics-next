import { illustratedCover, type ArtworkKey } from '../../../../../fixtures/storybook/artwork';
import { reviewBooks, reviewCreators, reviewId, type ReviewItem } from '../../kernel/fixtures/collection-showcase';

export type SampleChapter = {
  number: number;
  title: string;
  publishedOn: string;
  text: readonly string[];
};

export type SampleSerial = {
  startedOn: string;
  chapterCount: number;
  chapters: readonly [SampleChapter, ...SampleChapter[]];
};

type Completed = {
  completedOn: string;
  chapterCount: number;
  rating: number;
  ratings: number;
  bonus?: SampleChapter;
};

export function latestChapter(serial: SampleSerial | Completed) {
  if ('chapters' in serial) return serial.chapters[0];
  return serial.bonus ?? { number: serial.chapterCount, publishedOn: serial.completedOn };
}

type ZoneBook = {
  entry: ReviewItem;
  topics: readonly string[];
  listedOn: string;
  readers: number;
  previousReaders: number;
  serial?: SampleSerial | Completed;
};

const shared = (number: number) => reviewBooks.find((book) => book.id === reviewId(number))!;
const [nao, leila, elian, mara, aki] = reviewCreators;

function story(
  number: number,
  title: string,
  creator: NonNullable<ReviewItem['creator']>,
  description: string,
  illustration?: ArtworkKey,
): ReviewItem {
  return {
    id: reviewId(number),
    type: 'schema:Book',
    labels: { en: title },
    creator,
    description,
    color: '#536761',
    cover: illustration ? illustratedCover(illustration) : null,
  };
}

function completed(completedOn: string, chapterCount: number, rating: number, ratings: number): Completed {
  return { completedOn, chapterCount, rating, ratings };
}

// Seven shared works and nine local finales fill the widest two-row completed shelf.
export const zoneBookFixtures: readonly ZoneBook[] = [
  {
    entry: shared(1),
    topics: ['city', 'society', 'coastal'],
    listedOn: '2026-12-09',
    readers: 1840,
    previousReaders: 460,
    serial: completed('2014-09-16', 42, 4.6, 314),
  },
  {
    entry: shared(2),
    topics: ['family', 'city'],
    listedOn: '2026-11-22',
    readers: 2380,
    previousReaders: 2170,
    serial: completed('2018-04-12', 18, 4.9, 167),
  },
  {
    entry: shared(3),
    topics: ['society', 'journeys', 'coastal'],
    listedOn: '2026-10-01',
    readers: 3120,
    previousReaders: 1980,
    serial: {
      ...completed('2021-08-23', 7, 4.7, 452),
      bonus: {
        number: 8,
        title: 'The ticket collector',
        publishedOn: '2026-12-09',
        text: [
          'Seven tickets, seven names. I kept the stubs in the back of my notebook until the train came through again.',
        ],
      },
    },
  },
  {
    entry: shared(4),
    topics: ['city', 'society'],
    listedOn: '2026-11-15',
    readers: 1240,
    previousReaders: 780,
    serial: completed('2016-01-11', 32, 4.4, 95),
  },
  {
    entry: shared(5),
    topics: ['society', 'journeys', 'coastal'],
    listedOn: '2026-12-07',
    readers: 1620,
    previousReaders: 640,
    serial: completed('2024-06-18', 52, 4.8, 296),
  },
  {
    entry: shared(6),
    topics: ['society', 'journeys', 'coastal'],
    listedOn: '2026-10-25',
    readers: 568,
    previousReaders: 762,
    serial: completed('2009-02-14', 16, 4.1, 359),
  },
  {
    entry: shared(7),
    topics: ['family', 'literary', 'coastal'],
    listedOn: '2026-12-10',
    readers: 1360,
    previousReaders: 500,
    serial: completed('2025-11-21', 48, 4.5, 122),
  },
  {
    entry: shared(8),
    topics: ['journeys'],
    listedOn: '2026-12-12',
    readers: 54,
    previousReaders: 12,
  },
  {
    entry: story(
      3005,
      'The Night Ferry of the Amber Coast',
      nao,
      'The apprentice from Quiet Harbours returns to chart a ferry route that vanishes at low tide.',
      'island',
    ),
    topics: ['journeys', 'coastal'],
    listedOn: '2026-12-05',
    readers: 3710,
    previousReaders: 1484,
    serial: {
      startedOn: '2026-12-06',
      chapterCount: 3,
      chapters: [
        {
          number: 3,
          title: 'The last crossing',
          publishedOn: '2026-12-12',
          text: [
            'The ferryman left the chain slack. From the landing we could see the far bank, though the path behind it had already disappeared into rain.',
            'Mira unfolded the note one last time. Someone had drawn a little square where the lighthouse should have been.',
          ],
        },
        {
          number: 2,
          title: 'The surveyor’s note',
          publishedOn: '2026-12-10',
          text: [
            'The envelope arrived with the morning catch. A damp line of blue ink ran all the way to the ferry landing.',
          ],
        },
      ],
    },
  },
  {
    entry: story(
      3066,
      'Letters in the Attic of the Amber Coast',
      leila,
      'A box of letters reveals who tended the railway garden before the sisters arrived.',
      'portrait',
    ),
    topics: ['family', 'city', 'coastal'],
    listedOn: '2026-11-28',
    readers: 946,
    previousReaders: 448,
    serial: {
      startedOn: '2026-11-29',
      chapterCount: 8,
      chapters: [
        {
          number: 8,
          title: 'The room above the stairs',
          publishedOn: '2026-12-11',
          text: [
            'There were two cups on the sill. Jun lifted the first and found a packet of seeds with a name he knew.',
          ],
        },
      ],
    },
  },
  {
    entry: story(
      3139,
      'Marrow Vale: The Unfinished Bridge',
      mara,
      'A former apprentice at the repair shop takes over a city construction project.',
      'bridge',
    ),
    topics: ['city', 'society'],
    listedOn: '2026-11-11',
    readers: 715,
    previousReaders: 550,
    serial: {
      startedOn: '2026-11-14',
      chapterCount: 12,
      chapters: [
        {
          number: 12,
          title: 'The missing span',
          publishedOn: '2026-12-06',
          text: ['Ada rode out to the yard at dawn. The steel had arrived overnight, still warm from the mill.'],
        },
      ],
    },
  },
  {
    entry: story(
      3152,
      'The Passenger Notebook of Bellwater',
      elian,
      'A ticket collector retraces the route of the seven passengers who crossed the inland sea.',
      'moon',
    ),
    topics: ['city', 'journeys'],
    listedOn: '2026-12-03',
    readers: 695,
    previousReaders: 270,
    serial: {
      startedOn: '2026-12-04',
      chapterCount: 4,
      chapters: [
        {
          number: 4,
          title: 'The second passenger',
          publishedOn: '2026-12-08',
          text: [
            'Right before the doors closed, a man in a wet coat took the seat beside Lian. His ticket was dated yesterday.',
          ],
        },
      ],
    },
  },
  {
    entry: story(
      3007,
      'Marrow Vale: The Lantern Maker',
      aki,
      'A lighthouse keeper commissions a set of lamps for the flooded streets of the old port.',
      'fireworks',
    ),
    topics: ['city', 'coastal'],
    listedOn: '2026-10-20',
    readers: 1120,
    previousReaders: 840,
    serial: {
      startedOn: '2026-10-22',
      chapterCount: 21,
      chapters: [
        {
          number: 21,
          title: 'A light in the west window',
          publishedOn: '2026-12-07',
          text: [
            'One lamp still burned when the tide turned. The keeper held it above the water until the last boat passed.',
          ],
        },
      ],
    },
  },
  {
    entry: story(
      3160,
      'The Salt Road: The Long Way to School',
      leila,
      'Two cousins learn the names of the city streets by following a retired postwoman.',
      'snow',
    ),
    topics: ['city', 'family', 'journeys'],
    listedOn: '2026-11-30',
    readers: 274,
    previousReaders: 315,
    serial: {
      startedOn: '2026-12-01',
      chapterCount: 2,
      chapters: [
        {
          number: 2,
          title: 'The old address',
          publishedOn: '2026-12-05',
          text: ['Number nine was a vacant lot. We stood at the gate until our guide pointed up at the bell.'],
        },
      ],
    },
  },
  {
    entry: story(
      3198,
      'The Broken Signal of the Amber Coast',
      aki,
      'The keeper deciphers a wartime distress call in the lighthouse log.',
      'storm',
    ),
    topics: ['war', 'history', 'coastal'],
    listedOn: '2026-11-03',
    readers: 1820,
    previousReaders: 810,
    serial: completed('2026-12-04', 26, 4.6, 213),
  },
  {
    entry: story(
      3205,
      'Marrow Vale: A Field of Unsent Letters',
      leila,
      'A postwoman returns letters to the families who left the valley during the war.',
      'mountains',
    ),
    topics: ['family', 'war', 'history'],
    listedOn: '2026-09-02',
    readers: 820,
    previousReaders: 670,
    serial: completed('2026-11-28', 39, 4.2, 131),
  },
  {
    entry: story(
      3218,
      'The Last Bell of Bellwater',
      elian,
      'On the final day of the steam railway, a stationmaster invites passengers to ring the bell.',
      'bells',
    ),
    topics: ['city', 'history', 'journeys'],
    listedOn: '2026-10-14',
    readers: 175,
    previousReaders: 210,
    serial: completed('2026-11-17', 12, 3.8, 42),
  },
  {
    entry: story(
      3243,
      'The Northern Reach: The Return Road',
      nao,
      'An apprentice redraws the old trade route using a map stitched into a coat.',
      'road',
    ),
    topics: ['journeys', 'history'],
    listedOn: '2026-09-14',
    readers: 403,
    previousReaders: 345,
    serial: completed('2026-11-09', 28, 4.2, 57),
  },
  {
    entry: story(
      3232,
      'After the Armistice of Lake Ilex',
      mara,
      'Former rivals rebuild their workshops on opposite banks of the lake.',
      'bay',
    ),
    topics: ['war', 'society', 'history'],
    listedOn: '2026-11-26',
    readers: 980,
    previousReaders: 755,
    serial: completed('2026-10-02', 35, 4.5, 193),
  },
  {
    entry: story(
      3227,
      'The Salt Road: The Map of Lost Stations',
      elian,
      'Seven abandoned platforms hold the clues to a missing train.',
      'coast',
    ),
    topics: ['city', 'journeys', 'coastal'],
    listedOn: '2026-12-11',
    readers: 387,
    previousReaders: 130,
    serial: completed('2026-09-17', 14, 4.3, 78),
  },
  {
    entry: story(
      3073,
      'Marrow Vale: The Paper Orchard',
      leila,
      'Three generations record the names of the trees that once stood on their street.',
    ),
    topics: ['family', 'literary', 'city'],
    listedOn: '2026-11-12',
    readers: 680,
    previousReaders: 415,
    serial: completed('2026-10-23', 22, 4.7, 108),
  },
  {
    entry: story(
      3000,
      'The Cartographer of the Amber Coast',
      nao,
      'Mira’s first commission takes her from the city archives to the island where her teacher grew up.',
      'wave',
    ),
    topics: ['city', 'coastal', 'journeys'],
    listedOn: '2026-09-23',
    readers: 1290,
    previousReaders: 810,
    serial: completed('2026-11-02', 37, 4.8, 249),
  },
  {
    entry: story(
      3095,
      'The Salt Road: Guests of the House',
      mara,
      'A city innkeeper discovers why four strangers have booked the same room every autumn.',
    ),
    topics: ['city', 'society', 'literary'],
    listedOn: '2026-10-24',
    readers: 590,
    previousReaders: 478,
    serial: completed('2026-11-30', 17, 4.4, 135),
  },
];
