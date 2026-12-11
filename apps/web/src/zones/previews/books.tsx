import type { SubjectRead } from '@rezics/client';
import type { ContentItemHeadingLevel } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Cover } from '@rezics/ui/cover';
import type { CoverDensity } from '@rezics/ui/cover-card';
import { ArrowLeft, ArrowRight, LibraryBig } from 'lucide-react';
import type { ReactNode } from 'react';
import { coverSrc } from '../../media/cover-src';
import classics from '../../../../../fixtures/literature/classics.json';
import { BookCard, bookCoverProps } from '../../books/book-card';
import {
  reviewArchiveBooks,
  reviewBooks,
  reviewCover,
  reviewId,
  type ReviewItem,
} from '../../kernel/fixtures/collection-showcase';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { zoneBookFixtures } from './books-fixtures';
import { DiscoveryHome, type DiscoveryHomeData } from './discovery-home';
import { SampleCataloguePage, samplePageWindow, type SampleCatalogue } from './sample-catalogue';
import {
  rememberSectionHeading,
  sampleEntries,
  sampleSectionAnchor,
  SampleHeading,
  sampleWorkAnchor,
  type SampleEntry,
  type SampleList,
  type SamplePage,
  type SampleVisit,
  type SampleWork,
  type SampleZone,
} from './sample-page';
import './books-home.css';

const topics: Record<string, string> = {
  family: 'Family relationships',
  society: 'Society',
  war: 'War',
  city: 'City life',
};

type SampleBookCover = NonNullable<NonNullable<SubjectRead['summary']>['cover']>;
export type SampleBookWork = SampleWork & { subjectId: string; cover: SampleBookCover | null };

const classicWorks = classics.works.map((work): SampleBookWork => {
  const cover: SampleBookCover | null = work.cover
    ? {
        media: work.cover.media,
        width: work.cover.width,
        height: work.cover.height,
        placeholder: { thumbhash: '', color: '#584231' },
        variants: [
          { format: 'webp', width: 320 },
          { format: 'webp', width: 640 },
        ],
        focalPoint: null,
        credit: work.cover.credit,
      }
    : null;
  return {
    id: work.key,
    title: work.title.en,
    creator: work.author.label.en,
    summary: work.synopsis.en,
    subjectId: work.id,
    cover,
    intent: work.topics[0]!,
    intents: work.topics,
    category: work.topics.map((topic) => topics[topic]).join(' · '),
    modes: [],
    ...(cover ? { art: coverSrc(cover.media, 'webp', 320) } : {}),
  };
});
const redChamber = 'dream-of-the-red-chamber';
const warAndPeace = 'war-and-peace';
const lesMiserables = 'les-miserables';
const ulysses = 'ulysses';
const atlas = reviewId(1);
const garden = reviewId(2);
const trains = reviewId(3);
const repairs = reviewId(4);
const islands = reviewId(5);
const lighthouse = reviewId(6);
const letters = reviewId(7);
const missingCover = reviewId(8);

const reviewTopics: Readonly<Record<string, readonly string[]>> = {
  [atlas]: ['city', 'society'],
  [garden]: ['family', 'city'],
  [trains]: ['society'],
  [repairs]: ['city', 'society'],
  [islands]: ['society'],
  [lighthouse]: ['society'],
  [letters]: ['family'],
};

function reviewWork(entry: ReviewItem, intents: readonly string[]): SampleBookWork {
  const cover = reviewCover(entry);
  return {
    id: entry.id,
    subjectId: entry.id,
    title: entry.labels.en!,
    creator: entry.creator?.label ?? '',
    summary: entry.description,
    intent: intents[0] ?? '',
    intents,
    category: intents.map((topic) => topics[topic]).join(' · '),
    modes: [],
    cover,
    ...(cover ? { art: coverSrc(cover.media, 'webp', 320) } : {}),
  };
}

const fictionalWorks = reviewBooks.map((entry) => reviewWork(entry, reviewTopics[entry.id] ?? []));
const archiveWorks = reviewArchiveBooks.map((entry) => reviewWork(entry, []));
const additionalWorks = zoneBookFixtures.map(({ entry, topics }) => reviewWork(entry, topics));
const works = [...classicWorks, ...fictionalWorks, ...additionalWorks, ...archiveWorks];
const byId = new Map(works.map((work) => [work.id, work]));
const topicOptions = Object.entries(topics).map(([id, label]) => ({ id, label }));
const catalogue = {
  path: 'works',
  title: 'All Books',
  description: 'Browse books by title, author or topic.',
  works,
  intent: { label: 'Topic', options: topicOptions },
} satisfies SampleCatalogue;
const allBooks = { path: catalogue.path, label: catalogue.title };
const chapterPath = 'works/short';
const collectionPath = 'collections/way-home';
const guidePath = 'guides/read-classics';

const lists = new Map<string, SampleList>();
for (const { id, label } of topicOptions) {
  lists.set(`works/${id}`, {
    title: label,
    entries: sampleEntries(works.filter((work) => work.intents?.includes(id))),
  });
}

function bookEntries(...ids: string[]): SampleEntry[] {
  return sampleEntries(ids.map((id) => byId.get(id)!));
}

function readingEntry(id: string, note: string): SampleEntry {
  return { work: byId.get(id)!, note };
}

function generatedEntries(shelf: (typeof zoneBookFixtures)[number]['shelf'], includeNotes = false): SampleEntry[] {
  return zoneBookFixtures
    .filter((fixture) => fixture.shelf === shelf)
    .map(({ entry, note }) => ({ work: byId.get(entry.id)!, ...(includeNotes ? { note } : {}) }));
}

const fictionReading = [
  readingEntry(atlas, 'Start with the apprentice’s first chart of the harbour.'),
  readingEntry(garden, 'Read the opening letter before the sisters return to the garden.'),
  readingEntry(trains, 'Begin with the first passenger and compare how the next one remembers the summer.'),
  readingEntry(repairs, 'Follow the first object brought to the repair shop.'),
  readingEntry(islands, 'Start with the borrowed book that gives the translator her first clue.'),
  readingEntry(lighthouse, 'Begin with the keeper’s first night on duty.'),
  readingEntry(letters, 'Read the opening letter as an introduction to the family.'),
  readingEntry(missingCover, 'Keep this title on the list while its catalogue record is being completed.'),
];

lists.set('works/new', {
  title: 'New to this Zone',
  entries: [
    ...bookEntries(ulysses, warAndPeace, atlas, garden, trains, repairs, islands, lighthouse, letters, missingCover),
    ...generatedEntries('new'),
  ],
});
lists.set('works/updates', {
  title: 'Explore the contents',
  entries: [
    readingEntry(redChamber, '120 chapters in the Cheng–Jia edition'),
    readingEntry(ulysses, '18 episodes in the 1922 novel'),
    readingEntry(warAndPeace, 'The four volumes follow the families through the Napoleonic wars.'),
    readingEntry(lesMiserables, 'The five volumes begin with Fantine and end with Jean Valjean.'),
    ...fictionReading,
    ...generatedEntries('contents', true),
  ],
});
lists.set(chapterPath, {
  title: 'A chapter at a time',
  entries: [
    readingEntry(ulysses, 'Start with Telemachus, the first of 18 episodes.'),
    readingEntry(lesMiserables, 'Start with Fantine, the first of five volumes.'),
    ...fictionReading.slice(0, 7),
    ...generatedEntries('chapter', true),
  ],
});
lists.set('works/finished', {
  title: 'Completed works',
  entries: [
    ...bookEntries(
      redChamber,
      warAndPeace,
      lesMiserables,
      ulysses,
      letters,
      lighthouse,
      islands,
      repairs,
      garden,
      atlas,
    ),
    ...generatedEntries('finished'),
  ],
});
lists.set(collectionPath, {
  title: 'Families and their cities',
  description:
    'Six stories about households shaped by the places around them, from the Jia estate and the streets of Paris to a railway garden and a harbour repair shop.',
  entries: bookEntries(redChamber, lesMiserables, ulysses, garden, repairs, letters),
});
lists.set(guidePath, {
  title: 'Explore the classics',
  description:
    'Follow a household, a pair of families or a single day in Dublin. Each entry in the guide gives you a thread to follow as you read.',
  ordered: true,
  entries: [
    { work: byId.get(redChamber)!, note: 'Follow the Jia household through its family relationships.' },
    { work: byId.get(warAndPeace)!, note: 'Follow the Rostovs and Bolkonskys through the Napoleonic wars.' },
    { work: byId.get(lesMiserables)!, note: 'Trace the paths of Valjean, Cosette and Javert through France.' },
    { work: byId.get(ulysses)!, note: 'Follow Bloom and Dedalus through Dublin on a single day.' },
  ],
});

function shelf(path: string) {
  const list = lists.get(path)!;
  return { destination: { path, label: list.title }, works: list.entries.map(({ work }) => work) };
}

const feature = (id: string, path: string) => ({ work: byId.get(id)!, destination: shelf(path).destination });
const featured = [
  feature(redChamber, guidePath),
  feature(warAndPeace, 'works/finished'),
  feature(lesMiserables, collectionPath),
  feature(atlas, 'works/new'),
  feature(garden, 'works/updates'),
];
const categories = [
  ...topicOptions.map(({ id }) => shelf(`works/${id}`)),
  shelf(chapterPath),
  shelf(collectionPath),
  shelf(guidePath),
];
const home = {
  title: 'Books',
  catalogue: catalogue.path,
  featured,
  daily: featured,
  overview: {
    title: 'Books catalogue',
    description: 'Find books by title, author or topic.',
    destination: { ...allBooks, label: 'Browse all books' },
    icon: LibraryBig,
  },
  categories,
  tabs: [
    { ...shelf('works/new'), id: 'new', label: 'New to this Zone' },
    { ...shelf('works/updates'), id: 'updates', label: 'Contents' },
    { ...shelf(chapterPath), id: 'short', label: 'Read by chapter' },
    { ...shelf('works/finished'), id: 'finished', label: 'Completed works' },
  ],
} satisfies DiscoveryHomeData;
const homePaths = new Set([...categories, ...featured].map(({ destination }) => destination.path));

function bookDetailPath(work: SampleWork): string {
  return `works/book/${work.id}`;
}

function sampleBook(work: SampleWork) {
  const book = byId.get(work.id);
  return { id: book?.subjectId ?? work.id, title: work.title, author: work.creator, cover: book?.cover ?? null };
}

function SampleBookCard({
  work,
  href,
  layout,
  density,
  headingLevel,
  note,
}: {
  work: SampleWork;
  href?: string | undefined;
  layout?: 'cover' | 'compact' | undefined;
  density?: CoverDensity | undefined;
  headingLevel?: ContentItemHeadingLevel | undefined;
  note?: string | undefined;
}) {
  return (
    <BookCard
      book={sampleBook(work)}
      href={href}
      layout={layout}
      density={density}
      headingLevel={headingLevel}
      note={note}
    />
  );
}

function BookCatalogueResults({ entries }: { entries: readonly SampleEntry[] }) {
  return (
    <ul
      role="list"
      aria-label="Book results"
      className="grid grid-cols-2 gap-4 @md:grid-cols-3 @2xl:grid-cols-4 @5xl:grid-cols-5"
    >
      {entries.map(({ work, href }) => (
        <li
          key={work.id}
          id={sampleWorkAnchor(work.id)}
          tabIndex={-1}
          className="min-w-0 focus:outline-2 focus:outline-ring"
        >
          <SampleBookCard work={work} href={href} headingLevel={2} density="large" />
        </li>
      ))}
    </ul>
  );
}

function scopedBookHref(visit: SampleVisit, work: SampleWork, section = visit.path) {
  const query = new URLSearchParams(visit.query);
  query.set('from', visit.path || `home/${section}`);
  return visit.href(bookDetailPath(work), query);
}

function BookReadingEntries({
  list,
  visit,
  path,
  headingLevel,
}: {
  list: SampleList;
  visit: SampleVisit;
  path: string;
  headingLevel: ContentItemHeadingLevel;
}) {
  const List = list.ordered ? 'ol' : 'ul';
  return (
    <List role="list" className="divide-y divide-border border-y border-border">
      {list.entries.map(({ work, note }) => (
        <li
          key={work.id}
          id={visit.path ? sampleWorkAnchor(work.id) : undefined}
          tabIndex={visit.path ? -1 : undefined}
        >
          <SampleBookCard
            work={work}
            href={scopedBookHref(visit, work, path)}
            layout="compact"
            headingLevel={headingLevel}
            note={note}
          />
        </li>
      ))}
    </List>
  );
}

function BookHomeLink({ visit, path, children }: { visit: SampleVisit; path: string; children: ReactNode }) {
  return (
    <a
      id={sampleSectionAnchor(path)}
      href={visit.href(path, visit.query)}
      onClick={rememberSectionHeading}
      className="inline-flex min-h-11 items-center gap-2"
    >
      {children}
      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
    </a>
  );
}

function BookHomeSections({ visit, zone }: { visit: SampleVisit; zone: SampleZone }) {
  const collection = zone.pages.get(collectionPath)!.list!;
  const chapters = zone.pages.get(chapterPath)!.list!;
  const guide = zone.pages.get(guidePath)!.list!;
  return (
    <>
      <nav aria-labelledby="book-home-topics" className="books-home-topics">
        <h2 id="book-home-topics">Browse by topic</h2>
        <ul role="list" className="flex min-w-0 flex-wrap gap-2">
          {zone.home.categories
            .filter(({ destination }) => topicOptions.some(({ id }) => destination.path === `works/${id}`))
            .map(({ destination: { path, label } }) => (
              <li key={path}>
                <BookHomeLink visit={visit} path={path}>
                  {label}
                </BookHomeLink>
              </li>
            ))}
        </ul>
      </nav>

      <section aria-labelledby="book-home-selection" className="books-home-selection">
        <div className="min-w-0 space-y-2">
          <h2 id="book-home-selection">
            <BookHomeLink visit={visit} path={collectionPath}>
              {collection.title}
            </BookHomeLink>
          </h2>
          <p>{collection.description}</p>
        </div>
        <ul role="list" className="books-home-selection-covers">
          {collection.entries.map(({ work }) => (
            <li key={work.id} className="min-w-0">
              <SampleBookCard work={work} href={scopedBookHref(visit, work, collectionPath)} />
            </li>
          ))}
        </ul>
      </section>

      <div className="books-home-reading">
        <section aria-labelledby="book-home-chapters" className="min-w-0 space-y-2">
          <h2 id="book-home-chapters">
            <BookHomeLink visit={visit} path={chapterPath}>
              {chapters.title}
            </BookHomeLink>
          </h2>
          <BookReadingEntries
            list={{ ...chapters, entries: chapters.entries.slice(0, 4) }}
            visit={visit}
            path={chapterPath}
            headingLevel={3}
          />
        </section>
        <section aria-labelledby="book-home-guide" className="books-home-guide">
          <h2 id="book-home-guide">
            <BookHomeLink visit={visit} path={guidePath}>
              {guide.title}
            </BookHomeLink>
          </h2>
          <p>{guide.description}</p>
        </section>
      </div>
    </>
  );
}

function BookListPage({ list, visit }: { list: SampleList; visit: SampleVisit }) {
  const back = homePaths.has(visit.path)
    ? { label: 'Back to home', href: visit.href('', visit.query, sampleSectionAnchor(visit.path)) }
    : undefined;
  const { page, pages, rows: entries } = samplePageWindow(list.entries, visit.query.get('page'));
  const hrefForPage = (number: number) => {
    const query = new URLSearchParams(visit.query);
    if (number === 1) query.delete('page');
    else query.set('page', String(number));
    return visit.href(visit.path, query);
  };
  return (
    <div className="zone-sample-reading">
      <SampleHeading
        title={list.title}
        {...(list.description ? { subtitle: list.description } : {})}
        {...(back ? { back } : {})}
      />
      {list.entries.some((entry) => entry.note) ? (
        <BookReadingEntries list={{ ...list, entries }} visit={visit} path={visit.path} headingLevel={2} />
      ) : (
        <BookCatalogueResults entries={entries.map(({ work }) => ({ work, href: scopedBookHref(visit, work) }))} />
      )}
      <CataloguePageNavigation
        page={page}
        pages={pages}
        hrefForPage={hrefForPage}
        labels={{
          navigation: 'Result pages',
          previous: 'Previous page',
          next: 'Next page',
          page: (number) => `Page ${number}`,
        }}
        className="mt-4 justify-start"
      />
    </div>
  );
}

type RenderBookOverview = (work: SampleBookWork) => ReactNode;

function bookReturn(visit: SampleVisit, work: SampleWork, zone: SampleZone) {
  const query = new URLSearchParams(visit.query);
  const from = query.get('from');
  query.delete('from');
  const homeSection = from?.startsWith('home/') ? from.slice(5) : undefined;
  if (homeSection && homePaths.has(homeSection)) {
    return { label: 'Back to Books home', href: visit.href('', query, sampleSectionAnchor(homeSection)) };
  }
  const list = from ? zone.pages.get(from)?.list : undefined;
  if (from && list) return { label: `Back to ${list.title}`, href: visit.href(from, query, sampleWorkAnchor(work.id)) };
  return { label: 'Back to Books catalogue', href: visit.href(catalogue.path, query, sampleWorkAnchor(work.id)) };
}

function BookDetail({
  work,
  visit,
  renderOverview,
  zone,
}: {
  work: SampleBookWork;
  visit: SampleVisit;
  renderOverview?: RenderBookOverview | undefined;
  zone: SampleZone;
}) {
  const back = bookReturn(visit, work, zone);
  return (
    <div className="zone-sample-reading">
      <Button nativeButton={false} render={<a href={back.href} role="link" />} variant="link">
        <ArrowLeft data-icon="inline-start" aria-hidden="true" />
        {back.label}
      </Button>
      {(work.creator || work.category) && (
        <p className="text-muted-foreground mb-4 text-sm">
          {[work.creator, work.category].filter(Boolean).join(' · ')}
        </p>
      )}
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
    [
      '',
      {
        title: home.title,
        render: (visit, zone) => (
          <DiscoveryHome
            data={zone.home}
            visit={visit}
            renderFeatureCover={(work, priority) => (
              <Cover {...bookCoverProps(sampleBook(work))} size="fill" decorative priority={priority} />
            )}
            renderTabWorks={(works, label, hrefFor) => (
              <ul role="list" aria-label={label} className="books-discovery-grid">
                {works.map((work) => (
                  <li key={work.id} className="min-w-0">
                    <SampleBookCard work={work} href={hrefFor(work)} />
                  </li>
                ))}
              </ul>
            )}
          >
            <BookHomeSections visit={visit} zone={zone} />
          </DiscoveryHome>
        ),
      },
    ],
    [
      catalogue.path,
      {
        title: catalogue.title,
        render: (visit) => (
          <SampleCataloguePage
            catalogue={catalogue}
            visit={visit}
            detailPath={bookDetailPath}
            results={BookCatalogueResults}
          />
        ),
      },
    ],
  ]);
  for (const work of works) {
    pages.set(bookDetailPath(work), {
      title: work.title,
      render: (visit, zone) => <BookDetail work={work} visit={visit} renderOverview={renderOverview} zone={zone} />,
    });
  }
  for (const [path, list] of lists) {
    pages.set(path, {
      title: list.title,
      list,
      render: (visit, zone) => <BookListPage list={zone.pages.get(path)?.list ?? list} visit={visit} />,
    });
  }
  return {
    name: 'Books',
    slug: 'books',
    home,
    pages,
    menu: [
      { label: 'Browse', links: [allBooks, ...home.tabs.map(({ destination }) => destination)] },
      { label: 'Topics', links: topicOptions.map(({ id }) => shelf(`works/${id}`).destination) },
      {
        label: 'Reading lists',
        links: [shelf(guidePath).destination, shelf(collectionPath).destination],
      },
    ],
  };
}

export const booksPreview = createBooksPreview();
