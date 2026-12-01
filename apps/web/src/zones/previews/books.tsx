import type { SubjectRead } from '@rezics/client';
import { CoverCard } from '@rezics/ui/cover-card';
import { Button } from '@rezics/ui/shadcn/button';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '@rezics/ui/shadcn/carousel';
import { ArrowLeft, BookOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import { coverSrc } from '../../media/cover-src';
import classics from '../../../../../fixtures/literature/classics.json';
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
    category: work.topics.map((topic) => topics[topic]).join(' · '),
    modes: [],
    ...(cover ? { art: coverSrc(cover.media, 'webp', 320) } : {}),
  };
});
const redChamber = 'dream-of-the-red-chamber';
const warAndPeace = 'war-and-peace';
const lesMiserables = 'les-miserables';
const ulysses = 'ulysses';
const topicsByWork = new Map(classics.works.map(({ key, topics }) => [key, topics]));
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

const lists = new Map<string, SampleList>();
for (const { id, label } of topicOptions) {
  lists.set(`works/${id}`, {
    title: label,
    entries: sampleEntries(works.filter((work) => topicsByWork.get(work.id)?.includes(id))),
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
lists.set('works/short', {
  title: 'A chapter at a time',
  entries: bookEntries(ulysses, lesMiserables),
});
lists.set('works/finished', {
  title: 'Completed works',
  entries: bookEntries(redChamber, warAndPeace, lesMiserables, ulysses),
});
lists.set('collections/way-home', {
  title: 'Families and their cities',
  entries: bookEntries(redChamber, lesMiserables, ulysses),
});
lists.set('guides/read-classics', {
  title: 'Explore the classics',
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
  feature(redChamber, 'guides/read-classics'),
  feature(warAndPeace, 'works/finished'),
  feature(lesMiserables, 'collections/way-home'),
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
    { ...shelf('works/new'), id: 'new', label: 'New to this Zone' },
    { ...shelf('works/updates'), id: 'updates', label: 'Contents' },
    { ...shelf('works/short'), id: 'short', label: 'Read by chapter' },
    { ...shelf('works/finished'), id: 'finished', label: 'Completed works' },
  ],
} satisfies DiscoveryHomeData;

function bookDetailPath(work: SampleWork): string {
  return `works/book/${work.id}`;
}

function BookCover({ work, href }: { work: SampleWork; href?: string | undefined }) {
  const book = byId.get(work.id);
  return (
    <CoverCard
      {...(href ? { href } : {})}
      density="large"
      cover={{
        subject: { id: book?.subjectId ?? work.id, title: work.title, types: ['schema:Book'], byline: work.creator },
        cover: book?.cover ?? null,
        src: coverSrc,
      }}
      title={work.title}
      titleLang="en"
      secondary={work.creator}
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
          <BookCover work={work} href={href} />
        </li>
      ))}
    </ul>
  );
}

function BookTabCarousel({
  works,
  label,
  hrefFor,
}: {
  works: readonly SampleWork[];
  label: string;
  hrefFor: (work: SampleWork) => string;
}) {
  return (
    <Carousel aria-label={label} className="min-w-0" opts={{ align: 'start' }}>
      <div className="mb-2 flex justify-end gap-2">
        <CarouselPrevious className="static m-0" aria-label="Previous books" />
        <CarouselNext className="static m-0" aria-label="Next books" />
      </div>
      <CarouselContent className="-ml-3 py-1 @md:-ml-4">
        {works.map((work) => (
          <CarouselItem
            key={work.id}
            className="basis-[44%] pl-3 @md:basis-1/3 @md:pl-4 @xl:basis-1/4 @3xl:basis-1/5 @5xl:basis-1/6"
          >
            <BookCover work={work} href={hrefFor(work)} />
          </CarouselItem>
        ))}
      </CarouselContent>
    </Carousel>
  );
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
        Back to Books catalogue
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
        render: (visit) => (
          <DiscoveryHome
            data={home}
            visit={visit}
            renderTabWorks={(works, label, hrefFor) => (
              <BookTabCarousel works={works} label={label} hrefFor={hrefFor} />
            )}
          />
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
        links: [shelf('guides/read-classics').destination, shelf('collections/way-home').destination],
      },
    ],
  };
}

export const booksPreview = createBooksPreview();
