import {
  BookOpen,
  CalendarDays,
  Compass,
  Gamepad2,
  Grid2X2,
  LibraryBig,
  Map as MapIcon,
  MessagesSquare,
  Paintbrush,
  UsersRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { DiscoveryHome, rankedDiscoveryTabs, type DiscoveryHomeData } from './discovery-home';
import { SampleCataloguePage, sampleListPage, type SampleCatalogue } from './sample-catalogue';
import { sampleEntries, type SamplePage, type SampleWork, type SampleZone } from './sample-page';

type Group = {
  id: string;
  label: string;
  icon: LucideIcon;
  primaryColor: NonNullable<SampleWork['primaryColor']>;
  entries: readonly (readonly [id: string, title: string, description: string])[];
};
type Four<T> = readonly [T, T, T, T];
type CollectionTab = { id: string; label: string; groups: readonly [0 | 1 | 2 | 3, 0 | 1 | 2 | 3] };

const reading = {
  id: 'reading',
  label: 'Reading',
  icon: BookOpen,
  primaryColor: { light: '#f5dbb9', dark: '#57391f' },
};
const creative = {
  id: 'creative',
  label: 'Creative work',
  icon: Paintbrush,
  primaryColor: { light: '#ddcff2', dark: '#47315f' },
};
const reference = {
  id: 'reference',
  label: 'Reference',
  icon: LibraryBig,
  primaryColor: { light: '#d2e9de', dark: '#244d40' },
};
const playing = {
  id: 'playing',
  label: 'Games & play',
  icon: Gamepad2,
  primaryColor: { light: '#ead4e3', dark: '#522c48' },
};
const making = {
  id: 'making',
  label: 'Making & learning',
  icon: Wrench,
  primaryColor: { light: '#cfdef4', dark: '#294667' },
};

const zoneGroups: Four<Group> = [
  {
    ...reading,
    entries: [
      ['small-press-shelf', 'Small Press Shelf', 'Read independent fiction through hand-picked lists.'],
      ['field-guides', 'Field Guides', 'Find natural history guides by region.'],
      ['reading-routes', 'Reading Routes', 'Explore suggested sequences for works in translation.'],
      ['city-shelves', 'City Shelves', 'Discover books by the cities that shape them.'],
      ['serialized-stories', 'Serialized Stories', 'Browse long-running stories by publication and genre.'],
      ['illustrated-essays', 'Illustrated Essays', 'Find visual essays, art books and short anthologies.'],
    ],
  },
  {
    ...creative,
    entries: [
      ['independent-animation', 'Independent Animation', 'Browse short films and collectives by technique.'],
      ['small-stage', 'Small Stage', 'Discover recordings and scripts from small theatre companies.'],
      ['poster-index', 'Poster Index', 'Browse poster design by period and printing method.'],
      ['album-artwork', 'Album Artwork', 'Explore artwork and designers across recorded music.'],
      ['type-sampler', 'Type Sampler', 'Browse editorial typefaces by script and era.'],
      ['colour-notes', 'Colour Notes', 'Find collections on pigments and practical colour study.'],
    ],
  },
  {
    ...reference,
    entries: [
      ['coastal-atlas', 'Coastal Atlas', 'Browse harbour records, maps and navigation terms.'],
      ['architecture-reference', 'Architecture Reference', 'Find building types and records by place.'],
      ['camera-reference', 'Camera Reference', 'Explore cameras, mounts and photographic processes.'],
      ['print-dictionary', 'Print Dictionary', 'Look up bookbinding and printmaking terminology.'],
      ['regional-collections', 'Regional Collections', 'Find cultural collections organized by region.'],
      ['open-notation', 'Open Notation', 'Browse symbols and standards used across disciplines.'],
    ],
  },
  {
    ...making,
    entries: [
      ['workbench-library', 'Workbench Library', 'Browse tools and handbooks by workshop task.'],
      ['film-workshop', 'Film Workshop', 'Find practical guides to shooting and editing.'],
      ['sound-tools', 'Sound Tools', 'Discover software and gear for field recording.'],
      ['paper-studio', 'Paper Studio', 'Browse materials, paper sizes and craft collections.'],
      ['open-techniques', 'Open Techniques', 'Find open instructional collections by discipline.'],
      ['learning-shelf', 'Learning Shelf', 'Explore beginner-friendly guides and short courses.'],
    ],
  },
];

const realmGroups: Four<Group> = [
  {
    ...playing,
    entries: [
      ['tabletop-circle', 'Tabletop Circle', 'Swap scenarios, share tables and organize a game night.'],
      ['co-op-room', 'Co-op Room', 'Find co-op partners and compare short multiplayer games.'],
      ['shaders-and-mods', 'Shaders & Mods', 'Discuss creative add-ons and compatible mod setups.'],
      ['strategy-corner', 'Strategy Corner', 'Trade tactics and annotated playthroughs.'],
      ['puzzle-forum', 'Puzzle Forum', 'Discuss puzzle design with marked spoiler threads.'],
      ['arcade-archive', 'Arcade Archive', 'Share repair notes and historical arcade finds.'],
    ],
  },
  {
    ...making,
    entries: [
      ['tool-makers', 'Tool Makers', 'Exchange ideas for small utilities and creative workflows.'],
      ['desktop-audio', 'Desktop Audio', 'Discuss recording setups and accessible audio tools.'],
      ['workbench-hour', 'Workbench Hour', 'Share work-in-progress builds and practical tips.'],
      ['home-lab', 'Home Lab', 'Compare notes on small personal servers and self-hosting.'],
      ['print-club', 'Print Club', 'Show print projects and talk about materials.'],
      ['careful-automation', 'Careful Automation', 'Compare repeatable workflows and useful integrations.'],
    ],
  },
  {
    ...reading,
    entries: [
      ['translated-fiction', 'Translated Fiction', 'Read and discuss novels in translation together.'],
      ['serial-readers', 'Serial Readers', 'Follow ongoing stories and organize read-alongs.'],
      ['poetry-table', 'Poetry Table', 'Read, discuss and annotate poems as a group.'],
      ['sci-fi-reading-room', 'Science Fiction Reading Room', 'Choose a work each month and share reading notes.'],
      ['comics-desk', 'Comics Desk', 'Share comics and discuss visual storytelling.'],
      ['annotation-club', 'Annotation Club', 'Compare notes and editions without spoilers.'],
    ],
  },
  {
    ...creative,
    entries: [
      ['indie-animation-club', 'Indie Animation Club', 'Discuss techniques, shorts and student films.'],
      ['one-photo', 'One Photo', 'Share one image and discuss the choices behind it.'],
      ['little-studio', 'Little Studio', 'Trade feedback on small creative projects.'],
      ['sketchbook', 'Sketchbook', 'Share studies, sketches and short drawing prompts.'],
      ['film-editors', 'Film Editors', 'Discuss cuts, pacing and how sequences come together.'],
      ['stage-door', 'Stage Door', 'Talk about small productions and emerging playwrights.'],
    ],
  },
];

function directory({
  slug,
  name,
  groups: [firstGroup, secondGroup, thirdGroup, fourthGroup],
  icon,
  spotlight,
  collection,
}: {
  slug: 'zones' | 'realms';
  name: string;
  groups: Four<Group>;
  icon: LucideIcon;
  spotlight: { title: string; description: string; marks: readonly LucideIcon[]; group: 0 | 1 | 2 | 3 };
  collection: { title: string; description: string; marks: readonly LucideIcon[]; tabs: Four<CollectionTab> };
}): SampleZone {
  const shelf = ({ id: categoryId, label, entries, icon, primaryColor }: Group) => ({
    id: categoryId,
    destination: { label, path: `categories/${categoryId}` },
    works: entries.map(([id, title, summary]): SampleWork => ({
      id,
      title,
      summary,
      icon,
      primaryColor,
      ...(slug === 'realms' ? { artStyle: 'avatar' } : {}),
      intent: categoryId,
      creator: name,
      category: label,
      modes: [],
    })),
  });
  const first = shelf(firstGroup);
  const second = shelf(secondGroup);
  const third = shelf(thirdGroup);
  const fourth = shelf(fourthGroup);
  const categories = [first, second, third, fourth] as const;
  const works = categories.flatMap((category) => category.works);
  const catalogue = {
    path: 'directory',
    title: `All ${name}`,
    description:
      slug === 'zones'
        ? 'Find shelves, archives and guides by topic.'
        : 'Find communities grouped by what they do together.',
    works,
    intent: { label: 'Category', options: categories.map(({ id, destination }) => ({ id, label: destination.label })) },
  } satisfies SampleCatalogue;
  const browse = { path: catalogue.path, label: catalogue.title };
  const featured = categories.flatMap(({ works: groupWorks, destination }) =>
    groupWorks.slice(0, 1).map((work) => ({ work, destination })),
  );
  const selection = {
    destination: { path: 'collections/editor-picks', label: 'More featured picks' },
    works: categories.flatMap(({ works }) => works.slice(0, 3)),
  };
  const tabs = rankedDiscoveryTabs(catalogue.path, {
    trending: selection.works,
    popular: [
      ...second.works.slice(2),
      ...third.works.slice(0, 4),
      ...first.works.slice(1, 3),
      ...fourth.works.slice(0, 2),
    ],
    new: [...fourth.works.slice(3), ...third.works.slice(3), ...second.works.slice(3), ...first.works.slice(3)],
    updated: [
      ...third.works.slice(1, 4),
      ...first.works.slice(2, 5),
      ...fourth.works.slice(1, 4),
      ...second.works.slice(2, 5),
    ],
  });
  const spotlightShelf = categories[spotlight.group];
  const makeCollectionTab = ({ id, label, groups: [left, right] }: CollectionTab) => ({
    id,
    label,
    destination: { path: `collections/${id}`, label: `More ${label}` },
    works: [...categories[left].works, ...categories[right].works],
  });
  const collectionTabs = [
    makeCollectionTab(collection.tabs[0]),
    makeCollectionTab(collection.tabs[1]),
    makeCollectionTab(collection.tabs[2]),
    makeCollectionTab(collection.tabs[3]),
  ] as const;
  const home = {
    title: name,
    catalogue: catalogue.path,
    featured,
    daily: featured,
    overview: {
      title: catalogue.title,
      description: catalogue.description,
      destination: { ...browse, label: `Browse ${name}` },
      icon,
    },
    categories,
    tabs,
    spotlight: {
      ...spotlight,
      destination: { ...spotlightShelf.destination, label: `More ${spotlightShelf.destination.label.toLowerCase()}` },
      works: spotlightShelf.works,
    },
    collection: { ...collection, tabs: collectionTabs },
  } satisfies DiscoveryHomeData;
  const menu = [
    {
      label: 'Browse',
      links: [
        browse,
        selection.destination,
        slug === 'zones' ? { label: 'Realms', path: '', zone: 'realms' } : { label: 'Zones', path: '', zone: 'zones' },
      ],
    },
    { label: 'Categories', links: categories.map(({ destination }) => destination) },
  ];
  const pages = new Map<string, SamplePage>([
    ['', { title: name, render: (visit, zone) => <DiscoveryHome data={zone.home} visit={visit} /> }],
    [
      catalogue.path,
      { title: catalogue.title, render: (visit) => <SampleCataloguePage catalogue={catalogue} visit={visit} /> },
    ],
    [
      selection.destination.path,
      sampleListPage({ title: 'Featured picks', entries: sampleEntries(selection.works) }, catalogue),
    ],
  ]);
  for (const tab of [...tabs, ...collectionTabs]) {
    pages.set(tab.destination.path, sampleListPage({ title: tab.label, entries: sampleEntries(tab.works) }, catalogue));
  }
  for (const { id, destination, works } of categories) {
    pages.set(
      destination.path,
      sampleListPage(
        {
          title: destination.label,
          entries: sampleEntries(works),
          fixedFilters: { intent: id },
        },
        catalogue,
        true,
      ),
    );
  }
  return { slug, name, home, menu, pages };
}

export const zonesPreview = directory({
  slug: 'zones',
  name: 'Zones',
  icon: Grid2X2,
  groups: zoneGroups,
  spotlight: {
    title: 'The reading room',
    description: 'Browse independent fiction, visual essays and books in translation.',
    marks: [BookOpen, LibraryBig, BookOpen],
    group: 0,
  },
  collection: {
    title: 'Find your next Zone',
    description: 'Start with an interest and find a shelf, archive or guide devoted to it.',
    marks: [MapIcon, Compass, Grid2X2],
    tabs: [
      { id: 'read-and-research', label: 'Read & research', groups: [0, 2] },
      { id: 'arts-and-craft', label: 'Arts & craft', groups: [1, 3] },
      { id: 'books-and-culture', label: 'Books & culture', groups: [0, 1] },
      { id: 'learn-and-make', label: 'Learn & make', groups: [2, 3] },
    ],
  },
});
export const realmsPreview = directory({
  slug: 'realms',
  name: 'Realms',
  icon: UsersRound,
  groups: realmGroups,
  spotlight: {
    title: 'Meet the makers',
    description: 'Find groups that share work in progress, compare tools and swap practical advice.',
    marks: [Paintbrush, Wrench, MessagesSquare],
    group: 1,
  },
  collection: {
    title: 'Find your people',
    description: 'Find a Realm for your next game night, reading group or creative project.',
    marks: [MessagesSquare, UsersRound, CalendarDays],
    tabs: [
      { id: 'play-and-build', label: 'Play & build', groups: [0, 1] },
      { id: 'make-and-share', label: 'Make & share', groups: [1, 3] },
      { id: 'games-and-stories', label: 'Games & stories', groups: [0, 2] },
      { id: 'read-and-create', label: 'Read & create', groups: [2, 3] },
    ],
  },
});
