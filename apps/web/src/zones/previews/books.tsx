import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, BookOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import { coverSrc } from '../../media/cover-src';
import { DiscoveryHome, type DiscoveryHomeData } from './discovery-home';
import { SampleCataloguePage, sampleListPage, type SampleCatalogue } from './sample-catalogue';
import {
  sampleEntries,
  SampleHeading,
  sampleWorkAnchor,
  type SampleEntry,
  type SampleList,
  type SamplePage,
  type SampleVisit,
  type SampleWork,
  type SampleZone,
} from './sample-page';

const topics = {
  'city-at-night': 'Cities after dark',
  'local-memory': 'Local memory',
  'near-future': 'Near future',
  'growing-up': 'Growing up',
  family: 'Family relationships',
  travel: 'Travel',
} as const;

export type SampleBookWork = SampleWork & { subjectId: string; coverMedia?: string };

type Book = Pick<SampleWork, 'id' | 'title' | 'creator' | 'summary'> & {
  topic: keyof typeof topics;
  cover?: number;
};

const books: readonly Book[] = [
  {
    id: 'quiet-harbours',
    title: 'The Quiet Harbours Atlas',
    creator: 'Nao Mizuno',
    topic: 'city-at-night',
    summary: 'A night surveyor discovers that the tide has been quietly redrawing the old city.',
    cover: 101,
  },
  {
    id: 'after-midnight',
    title: 'The Midnight Train',
    creator: 'Alan Vale',
    topic: 'city-at-night',
    summary: 'The last train skips its stop, and three passengers recognize the same lighted window.',
    cover: 103,
  },
  {
    id: 'letters',
    title: 'The Letter Ten Years Late',
    creator: 'Qiu Lin',
    topic: 'city-at-night',
    summary: 'A letter sent into the future arrives in the same mailbox a decade later.',
    cover: 107,
  },
  {
    id: 'garden',
    title: 'A Garden Planted for Rain',
    creator: 'Layla Haddad',
    topic: 'growing-up',
    summary: 'Seeds left by three generations wake in the same rain.',
    cover: 102,
  },
  {
    id: 'repairs',
    title: 'The Corner Repair Shop',
    creator: 'Mara Chen',
    topic: 'local-memory',
    summary: 'A small repair shop helps neighbours keep hold of the everyday things most easily forgotten.',
    cover: 104,
  },
  {
    id: 'islands',
    title: 'Blue Islands',
    creator: 'Nao Mizuno',
    topic: 'local-memory',
    summary: 'A sailing journal records three islands whose names no one remembers.',
    cover: 105,
  },
  {
    id: 'lighthouse',
    title: 'The Last Lighthouse',
    creator: 'Qiu Lin',
    topic: 'near-future',
    summary: 'Someone leaves a lantern at a decommissioned lighthouse on the night of a blackout.',
    cover: 106,
  },
  {
    id: 'tidebound',
    title: 'Letters on the Tide',
    creator: 'Nao Mizuno',
    topic: 'local-memory',
    summary: 'The sea returns a misdelivered letter to two households that have not spoken in years.',
    cover: 111,
  },
  {
    id: 'orchard',
    title: 'The Orchard Agreement',
    creator: 'Ru Xu',
    topic: 'growing-up',
    summary: 'Before inheriting the old orchard, a woman must find an agreement that was never written down.',
    cover: 112,
  },
  {
    id: 'lantern',
    title: 'The Lantern in the Gallery',
    creator: 'Alan Vale',
    topic: 'near-future',
    summary: 'Every floor has a door, but a traveller can ask for directions only once.',
    cover: 113,
  },
  {
    id: 'paper-boats',
    title: 'Paper Boats Come Home',
    creator: 'Mara Chen',
    topic: 'family',
    summary: 'Two siblings follow a trail of paper boats to find the last photograph of their old home.',
    cover: 114,
  },
  {
    id: 'wind',
    title: 'When the Wind Stops',
    creator: 'Layla Haddad',
    topic: 'travel',
    summary: 'A stranded voyage turns into a series of visits along the coast.',
  },
];

const works = books.map(({ topic, cover, ...book }, index): SampleBookWork => {
  const coverMedia = cover ? `0193c000-0000-7000-8000-${String(cover).padStart(12, '0')}` : undefined;
  return {
    ...book,
    subjectId: `0193c200-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
    intent: topic,
    category: topics[topic],
    modes: [],
    ...(coverMedia ? { art: coverSrc(coverMedia, 'webp', 320), coverMedia } : {}),
  };
});
const byId = new Map(works.map((work) => [work.id, work]));
const topicOptions = Object.entries(topics).map(([id, label]) => ({ id, label }));
const catalogue = {
  path: 'works',
  title: 'All Books',
  description: 'Browse this fictional collection by title, creator or topic.',
  works,
  intent: { label: 'Topic', options: topicOptions },
} satisfies SampleCatalogue;
const allBooks = { path: catalogue.path, label: catalogue.title };

const lists = new Map<string, SampleList>();
for (const { id, label } of topicOptions) {
  lists.set(`works/${id}`, {
    title: label,
    entries: sampleEntries(works.filter((work) => work.intent === id)),
    fixedFilters: { intent: id },
  });
}

function bookEntries(...ids: string[]): SampleEntry[] {
  return sampleEntries(ids.map((id) => byId.get(id)!));
}

lists.set('works/new', { title: 'New arrivals', entries: bookEntries('orchard', 'paper-boats', 'wind') });
lists.set('works/updates', {
  title: 'Serial updates',
  entries: [
    { work: byId.get('after-midnight')!, note: 'Chapter 8 · The Last Ferry' },
    { work: byId.get('letters')!, note: 'Chapter 5 · The Old Mailbox' },
  ],
});
lists.set('works/short', {
  title: 'Read in one evening',
  description: 'Completed works under 30,000 words.',
  entries: bookEntries('repairs', 'lighthouse', 'garden'),
});
lists.set('works/finished', { title: 'Completed picks', entries: bookEntries('islands', 'orchard', 'quiet-harbours') });
lists.set('collections/way-home', {
  title: 'The Way Home',
  description: 'Three ways of going home, chosen by a reader.',
  entries: bookEntries('letters', 'repairs', 'paper-boats'),
});
lists.set('guides/harbour', {
  title: 'Where to start with the harbour stories',
  ordered: true,
  entries: [
    { work: byId.get('quiet-harbours')!, note: 'Start with the harbour and its surveyor.' },
    { work: byId.get('tidebound')!, note: 'Follow the letters to see another side of the harbour.' },
    { work: byId.get('islands')!, note: 'Follow the journal out to sea.' },
  ],
});

function shelf(path: string) {
  const list = lists.get(path)!;
  return { destination: { path, label: list.title }, works: list.entries.map(({ work }) => work) };
}

const feature = (id: string, path: string) => ({ work: byId.get(id)!, destination: shelf(path).destination });
const featured = [
  feature('quiet-harbours', 'guides/harbour'),
  feature('after-midnight', 'works/updates'),
  feature('orchard', 'works/new'),
];
const categories = [
  ...topicOptions.map(({ id }) => shelf(`works/${id}`)),
  shelf('works/short'),
  shelf('collections/way-home'),
];
const home = {
  title: 'Books',
  catalogue: catalogue.path,
  featured,
  daily: featured,
  categories,
  tabs: [
    { ...shelf('works/new'), id: 'new', label: 'New arrivals' },
    { ...shelf('works/updates'), id: 'updates', label: 'Serial updates' },
    { ...shelf('works/short'), id: 'short', label: 'Short reads' },
    { ...shelf('works/finished'), id: 'finished', label: 'Completed picks' },
  ],
} satisfies DiscoveryHomeData;

function bookDetailPath(work: SampleWork): string {
  return `works/book/${work.id}`;
}

type RenderBookOverview = (work: SampleBookWork) => ReactNode;

function BookDetail({
  work,
  visit,
  renderOverview,
}: {
  work: SampleBookWork;
  visit: SampleVisit;
  renderOverview?: RenderBookOverview | undefined;
}) {
  const back = visit.href(catalogue.path, visit.query, sampleWorkAnchor(work.id));
  return (
    <div className="zone-sample-reading">
      <Button nativeButton={false} render={<a href={back} role="link" />} variant="link">
        <ArrowLeft data-icon="inline-start" aria-hidden="true" />
        Back to Books index
      </Button>
      <p className="text-muted-foreground mb-4 text-sm">
        {work.creator} · {work.category}
      </p>
      {renderOverview ? (
        renderOverview(work)
      ) : (
        <>
          <SampleHeading title={work.title} />
          <p>{work.summary}</p>
        </>
      )}
    </div>
  );
}

export function createBooksPreview(renderOverview?: RenderBookOverview): SampleZone {
  const pages = new Map<string, SamplePage>([
    ['', { title: home.title, render: (visit) => <DiscoveryHome data={home} visit={visit} /> }],
    [
      catalogue.path,
      {
        title: catalogue.title,
        render: (visit) => <SampleCataloguePage catalogue={catalogue} visit={visit} detailPath={bookDetailPath} />,
      },
    ],
  ]);
  for (const work of works) {
    pages.set(bookDetailPath(work), {
      title: work.title,
      render: (visit) => <BookDetail work={work} visit={visit} renderOverview={renderOverview} />,
    });
  }
  const homePaths = new Set([...categories, ...featured].map(({ destination }) => destination.path));
  for (const [path, list] of lists) pages.set(path, sampleListPage(list, catalogue, homePaths.has(path)));
  return {
    name: 'Books',
    slug: 'books',
    icon: BookOpen,
    pages,
    menu: [
      { label: 'Browse', links: [allBooks, ...home.tabs.map(({ destination }) => destination)] },
      { label: 'Topics', links: topicOptions.map(({ id }) => shelf(`works/${id}`).destination) },
      {
        label: 'Reading lists',
        links: [shelf('guides/harbour').destination, shelf('collections/way-home').destination],
      },
    ],
  };
}

export const booksPreview = createBooksPreview();
