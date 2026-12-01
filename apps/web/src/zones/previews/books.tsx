import { Button } from '@rezics/ui/shadcn/button';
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

export type SampleBookWork = SampleWork & { subjectId: string; coverMedia?: string };

const works = classics.works.map((work): SampleBookWork => {
  const coverMedia = work.cover?.media;
  return {
    id: work.key,
    title: work.title.en,
    creator: work.author.label.en,
    summary: work.synopsis.en,
    subjectId: work.id,
    intent: work.topics[0]!,
    category: work.topics.map((topic) => topics[topic]).join(' · '),
    modes: [],
    ...(coverMedia ? { art: coverSrc(coverMedia, 'webp', 320), coverMedia } : {}),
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
        links: [shelf('guides/read-classics').destination, shelf('collections/way-home').destination],
      },
    ],
  };
}

export const booksPreview = createBooksPreview();
