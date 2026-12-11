import type { SubjectRead } from '@rezics/client';
import type { ContentItemHeadingLevel } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Cover } from '@rezics/ui/cover';
import { CoverRow, type CoverDensity } from '@rezics/ui/cover-card';
import { ArrowLeft, ArrowRight, LibraryBig } from 'lucide-react';
import type { ReactNode } from 'react';
import { coverSrc } from '../../media/cover-src';
import classics from '../../../../../fixtures/literature/classics.json';
import { BookCard, bookCoverProps } from '../../books/book-card';
import { DiscoveryHome, type DiscoveryHomeData } from './discovery-home';
import { SampleCataloguePage, type SampleCatalogue } from './sample-catalogue';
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

const works = classics.works.map((work): SampleBookWork => {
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
const byId = new Map(works.map((work) => [work.id, work]));
const topicOptions = Object.entries(topics).map(([id, label]) => ({ id, label }));
const catalogue = {
  path: 'works',
  title: 'All Books',
  description: 'Browse classic novels by title, author or topic.',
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

lists.set('works/new', { title: 'New to this Zone', entries: bookEntries(ulysses, warAndPeace) });
lists.set('works/updates', {
  title: 'Explore the contents',
  entries: [
    { work: byId.get(redChamber)!, note: '120 chapters in the Cheng–Jia edition' },
    { work: byId.get(ulysses)!, note: '18 episodes in the 1922 novel' },
  ],
});
lists.set(chapterPath, {
  title: 'A chapter at a time',
  entries: [
    { work: byId.get(ulysses)!, note: 'Start with Telemachus, the first of 18 episodes.' },
    { work: byId.get(lesMiserables)!, note: 'Start with Fantine, the first of five volumes.' },
  ],
});
lists.set('works/finished', {
  title: 'Completed works',
  entries: bookEntries(redChamber, warAndPeace, lesMiserables, ulysses),
});
lists.set(collectionPath, {
  title: 'Families and their cities',
  description:
    'Three novels about households shaped by the places around them, from the Jia estate to the streets of Paris and Dublin.',
  entries: bookEntries(redChamber, lesMiserables, ulysses),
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
          <BookReadingEntries list={chapters} visit={visit} path={chapterPath} headingLevel={3} />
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
  return (
    <div className="zone-sample-reading">
      <SampleHeading
        title={list.title}
        {...(list.description ? { subtitle: list.description } : {})}
        {...(back ? { back } : {})}
      />
      {list.entries.some((entry) => entry.note) ? (
        <BookReadingEntries list={list} visit={visit} path={visit.path} headingLevel={2} />
      ) : (
        <BookCatalogueResults entries={list.entries.map(({ work }) => ({ work, href: scopedBookHref(visit, work) }))} />
      )}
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
              <CoverRow
                ratio="5:7"
                label={label}
                layout="container"
                navigation={{ previous: 'Previous books', next: 'Next books', placement: 'before' }}
              >
                {works.map((work) => (
                  <SampleBookCard key={work.id} work={work} href={hrefFor(work)} />
                ))}
              </CoverRow>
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
