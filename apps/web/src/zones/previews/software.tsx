import { AppWindow, Gamepad2 } from 'lucide-react';
import { DiscoveryHome, type DiscoveryHomeData, type DiscoveryShelf } from './discovery-home';
import { SampleCataloguePage, sampleListPage, samplePlatformWorks, type SampleCatalogue } from './sample-catalogue';
import {
  SampleHeading,
  SampleLinks,
  SampleSection,
  sampleDestinationHref,
  type SamplePage,
  type SampleVisit,
  type SampleZone,
} from './sample-page';
import { recordingTask, toolIntents, toolLists, toolPlatforms, toolWorks, tools } from './software-data';

const catalogue = {
  path: 'tools',
  title: 'All Tools',
  description: 'Find a tool for your task, device and workflow.',
  works: toolWorks,
  intent: { label: 'Task', options: toolIntents },
  mode: {
    label: 'Workflow',
    options: [
      { id: 'local', label: 'Local processing' },
      { id: 'stream', label: 'Livestreaming' },
    ],
  },
  platform: { label: 'Platform', options: toolPlatforms },
} satisfies SampleCatalogue;
const topics = { path: 'topics', title: 'Tasks' } as const;
const allTools = { path: catalogue.path, label: catalogue.title };
const platforms = toolPlatforms.map(({ id, label }) => ({ label, path: catalogue.path, search: { platform: id } }));
const [desktop, mobile] = platforms;
const menu = [
  {
    label: 'Browse',
    links: [
      allTools,
      { label: 'Recording essentials', path: 'collections/recording-starter' },
      { label: 'Desktop picks', path: 'tools/recent' },
      { label: 'Organize local documents', path: 'guides/local-documents' },
    ],
  },
  { label: 'Categories', links: [{ label: 'All categories', path: topics.path }, ...toolIntents] },
  { label: 'Platforms', links: platforms },
];

function listShelf(path: string, label = toolLists.get(path)!.title): DiscoveryShelf {
  return { destination: { path, label }, works: toolLists.get(path)!.entries.map(({ work }) => work) };
}

const featured = [
  { work: tools.framecast, destination: { path: 'collections/recording-starter', label: 'Recording essentials' } },
  { work: tools.paperfold, destination: { path: 'guides/local-documents', label: 'Organize local documents' } },
  { work: tools.tonepad, destination: { path: 'tasks/edit-audio', label: 'Edit audio' } },
  { work: tools.wavemend, destination: { path: 'tools/recent', label: 'Desktop picks' } },
];
const home = {
  title: 'Software',
  catalogue: catalogue.path,
  featured,
  daily: featured,
  tabs: [
    { ...listShelf('tools/featured', 'More featured tools'), id: 'featured', label: 'Featured' },
    { ...listShelf(recordingTask.path), id: 'recording', label: 'Recording' },
    { ...listShelf('tasks/automate-tasks'), id: 'automation', label: 'Automation' },
    {
      id: 'alphabetical',
      label: 'A–Z',
      destination: { ...allTools, search: { sort: 'title' } },
      works: [...toolWorks].sort((left, right) => left.title.localeCompare(right.title, 'en')),
    },
  ],
  categories: toolIntents.map(({ path, label }) => listShelf(path, label)),
  device: {
    handheld: {
      destination: { ...mobile!, label: 'More mobile apps' },
      works: samplePlatformWorks(toolWorks, toolPlatforms[1]),
    },
    desktop: {
      destination: { ...desktop!, label: 'More desktop apps' },
      works: samplePlatformWorks(toolWorks, toolPlatforms[0]),
    },
  },
} satisfies DiscoveryHomeData;

function SoftwareHome(visit: SampleVisit) {
  return (
    <DiscoveryHome
      data={{
        ...home,
        related: {
          title: 'We ♥ Games',
          description: 'Browse games by genre, platform or how you like to play.',
          action: { label: 'Explore Games', href: visit.zoneHref('games') },
          icon: Gamepad2,
        },
      }}
      visit={visit}
    />
  );
}

function SoftwareTopics(visit: SampleVisit) {
  return (
    <div className="zone-sample-reading zone-sample-discovery">
      <SampleHeading title={topics.title} />
      <SampleSection title="By task">
        <SampleLinks
          label="Software tasks"
          links={toolIntents.map((link) => ({ label: link.label, href: sampleDestinationHref(visit, link) }))}
        />
      </SampleSection>
      <SampleSection title="By platform">
        <SampleLinks
          label="Software platforms"
          links={platforms.map((link) => ({ label: link.label, href: sampleDestinationHref(visit, link) }))}
        />
      </SampleSection>
    </div>
  );
}

const pages = new Map<string, SamplePage>([
  ['', { title: 'Software', render: SoftwareHome }],
  [
    catalogue.path,
    { title: catalogue.title, render: (visit) => <SampleCataloguePage catalogue={catalogue} visit={visit} /> },
  ],
  [topics.path, { title: topics.title, render: SoftwareTopics }],
]);

const homePaths = new Set([...home.categories, ...featured].map(({ destination }) => destination.path));
for (const [path, list] of toolLists) {
  pages.set(path, sampleListPage(list, catalogue, homePaths.has(path)));
}

export const softwarePreview: SampleZone = {
  name: 'Software',
  slug: 'software',
  icon: AppWindow,
  menu,
  pages,
};
