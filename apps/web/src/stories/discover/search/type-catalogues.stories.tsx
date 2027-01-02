import type { Meta, StoryObj } from '@storybook/react-vite';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import {
  reviewCreators,
  reviewGenres,
  reviewId,
  reviewMedia,
  type ReviewItem,
} from '../../../kernel/fixtures/collection-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { BookListVisit } from '../../book/book-list-visit';

const meta = {
  title: 'Discover/Search/Type catalogues',
  parameters: { layout: 'fullscreen', admitted: [...defaultStoryAdmissions, 'search', 'search_advanced'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function catalogue(entries: ReviewItem[]): Story {
  const types = [...new Set(entries.map((item) => item.type))];
  const params = new URLSearchParams();
  for (const type of types) params.append(types.length === 1 ? 'type' : 'f.type', type);
  const scenario = { catalogue: entries };
  return { render: () => <BookListVisit key={getLocale()} scenario={scenario} path={'/search?' + params} /> };
}

// Use the same route and fixture reader as book browsing. Each type contributes only its own facts.
function entries(
  offset: number,
  type: ReviewItem['type'],
  names: string[],
  creatorProperty: NonNullable<ReviewItem['creatorProperty']>,
  genre = false,
): ReviewItem[] {
  return names.map((name, index) => ({
    id: reviewId(8300 + offset + index),
    type,
    labels: { en: name },
    description: '',
    color: ['#304560', '#6c4937', '#426251'][index % 3]!,
    creator: reviewCreators[index % 2]!,
    creatorProperty,
    ...(genre && { genre: reviewGenres[index % 3]! }),
  }));
}
export const Games = catalogue(
  reviewMedia.filter((entry) => entry.type === 'schema:VideoGame').map((entry, index) => ({
    ...entry,
    creatorProperty: 'wdt:P178',
    creator: reviewCreators[index]!,
  })),
);
export const Comics = catalogue(
  entries(10, 'schema:ComicSeries', ['After the Crossing', 'The Way Home', 'Lantern Tide'], 'schema:author', true),
);
export const Films = catalogue(
  entries(
    20,
    'schema:Movie',
    ['An Orchard in Winter', 'The Long Way North', 'Last Boat to Sun Island'],
    'schema:director',
    true,
  ),
);
export const Television = catalogue(
  entries(
    30,
    'schema:TVSeries',
    ['From the Lighthouse', 'Find Your Way', 'Coastguard Stories'],
    'schema:director',
    true,
  ),
);
export const Video = catalogue(
  entries(
    40,
    'rezics:VideoWork',
    ['How to draw a sound map', 'Carving a canoe', 'Weaving a rope ladder'],
    'schema:author',
  ),
);
export const Software = catalogue(
  entries(50, 'schema:SoftwareApplication', ['Cloud Atlas', 'Sail Planner', 'Map Studio'], 'wdt:P178'),
);
export const Models = catalogue([
  ...entries(60, 'rezics:AIModel', ['Cloud Reader', 'Weather Glass'], 'wdt:P178'),
  ...entries(70, 'rezics:AIModelRelease', ['Cloud Reader 2.1', 'Weather Glass 1.3'], 'wdt:P178'),
  ...entries(80, 'rezics:AIModelFamily', ['Cloud Reader family'], 'wdt:P178'),
]);
export const Benchmarks = catalogue(
  entries(
    90,
    'rezics:Benchmark',
    ['Sail plan retrieval', 'Coastline detection', 'Cloud classification'],
    'schema:author',
  ),
);
