import {
  BookOpen,
  Compass,
  Gamepad2,
  Grid2X2,
  LibraryBig,
  Paintbrush,
  UsersRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { DiscoveryHome, type DiscoveryHomeData } from './discovery-home';
import { SampleCataloguePage, sampleListPage, type SampleCatalogue } from './sample-catalogue';
import { sampleEntries, type SamplePage, type SampleWork, type SampleZone } from './sample-page';

type Group = {
  id: string;
  label: string;
  icon: LucideIcon;
  primaryColor: NonNullable<SampleWork['primaryColor']>;
  entries: readonly (readonly [id: string, title: string, description: string])[];
};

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

const zoneGroups: readonly Group[] = [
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

const realmGroups: readonly Group[] = [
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
  groups,
  icon,
  related,
}: {
  slug: string;
  name: string;
  groups: readonly Group[];
  icon: LucideIcon;
  related: { slug: string; name: string; icon: LucideIcon; description: string };
}): SampleZone {
  const categories = groups.map(({ id: categoryId, label, entries, icon, primaryColor }) => ({
    id: categoryId,
    destination: { label, path: `categories/${categoryId}` },
    works: entries.map(([id, title, summary]): SampleWork => ({
      id,
      title,
      summary,
      icon,
      primaryColor,
      intent: categoryId,
      creator: name,
      category: label,
      modes: [],
    })),
  }));
  const works = categories.flatMap((category) => category.works);
  const catalogue = {
    path: 'directory',
    title: `All ${name}`,
    description: `Browse the ${name.toLowerCase()} directory by topic.`,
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
  const home = {
    title: name,
    catalogue: catalogue.path,
    featured,
    daily: featured,
    categories,
    tabs: [
      { ...selection, id: 'featured', label: 'Featured' },
      { ...categories[0]!, label: categories[0]!.destination.label },
      { ...categories[1]!, label: categories[1]!.destination.label },
      {
        id: 'alphabetical',
        label: 'A–Z',
        destination: { ...browse, search: { sort: 'title' } },
        works: [...works].sort((left, right) => left.title.localeCompare(right.title, 'en')),
      },
    ],
  } satisfies DiscoveryHomeData;
  const menu = [
    { label: 'Browse', links: [browse, selection.destination] },
    { label: 'Categories', links: categories.map(({ destination }) => destination) },
  ];
  const pages = new Map<string, SamplePage>([
    [
      '',
      {
        title: name,
        render: (visit) => (
          <DiscoveryHome
            data={{
              ...home,
              related: {
                title: `Explore ${related.name}`,
                description: related.description,
                action: { label: `Browse ${related.name}`, href: visit.zoneHref(related.slug) },
                icon: related.icon,
              },
            }}
            visit={visit}
          />
        ),
      },
    ],
    [
      catalogue.path,
      { title: catalogue.title, render: (visit) => <SampleCataloguePage catalogue={catalogue} visit={visit} /> },
    ],
    [
      selection.destination.path,
      sampleListPage({ title: 'Featured picks', entries: sampleEntries(selection.works) }, catalogue),
    ],
  ]);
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
  return { slug, name, icon, menu, pages };
}

export const zonesPreview = directory({
  slug: 'zones',
  name: 'Zones',
  icon: Grid2X2,
  groups: zoneGroups,
  related: { slug: 'realms', name: 'Realms', icon: UsersRound, description: 'Find people who share your interests.' },
});
export const realmsPreview = directory({
  slug: 'realms',
  name: 'Realms',
  icon: UsersRound,
  groups: realmGroups,
  related: { slug: 'zones', name: 'Zones', icon: Compass, description: 'Find curated routes into the catalogue.' },
});
