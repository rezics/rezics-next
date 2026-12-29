import { Gamepad, Gamepad2, MonitorPlay, Smartphone, Tablet } from 'lucide-react';
import { sampleHomeLink } from './address';
import { DiscoveryHome, rankedDiscoveryTabs, type DiscoveryHomeData, type DiscoveryShelf } from './discovery-home';
import { gameLists, playTogether } from './games-data';
import { sampleCataloguePage, sampleListPage, samplePlatformWorks, type SampleCatalogue } from './sample-catalogue';
import {
  SampleHeading,
  SampleLinks,
  SampleSection,
  sampleEntries,
  sampleDestinationHref,
  type SamplePage,
  type SampleVisit,
  type SampleZone,
} from './sample-page';
import { recordingTask, toolIntents, toolLists, toolPlatforms, toolWorks, tools } from './software-data';

const catalogue = {
  path: 'tools',
  title: 'All Applications',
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
const allApplications = { path: catalogue.path, label: catalogue.title };
const platforms = toolPlatforms.map(({ id, label }) => ({ label, path: catalogue.path, search: { platform: id } }));
const mobile = toolPlatforms.find(({ id }) => id === 'mobile')!;
const workflows = [
  { label: 'Stream on Linux', path: recordingTask.path, search: { platform: 'linux', mode: 'stream' } },
  {
    label: 'Edit an interview on Linux',
    path: 'tasks/edit-audio',
    search: { platform: 'linux', mode: 'local', q: 'interview' },
  },
  { label: 'Organize scans on Windows', path: 'tasks/organize-documents', search: { platform: 'windows' } },
] as const;
const menu = [
  {
    label: 'Browse',
    links: [
      allApplications,
      { label: 'Featured tools', path: 'tools/featured' },
      { label: 'Recording essentials', path: 'collections/recording-starter' },
      { label: 'Desktop picks', path: 'tools/recent' },
      { label: 'Organize local documents', path: 'guides/local-documents' },
      { label: 'Creative assets', path: '', zone: 'assets' },
    ],
  },
  { label: 'Categories', links: [{ label: 'All categories', path: topics.path }, ...toolIntents] },
  { label: 'Platforms', links: platforms },
];

function listShelf(path: string, label = toolLists.get(path)!.title): DiscoveryShelf {
  return { destination: { path, label }, works: toolLists.get(path)!.entries.map(({ work }) => work) };
}

const toolsById = new Map(toolWorks.map((work) => [work.id, work]));
const picks = (ids: readonly string[]) => ids.map((id) => toolsById.get(id)!);

const tabs = rankedDiscoveryTabs('tools', {
  trending: picks([
    'framecast',
    'pocket-scene',
    'batch-trail',
    'audio-overview',
    'label-brush',
    'folio-scan',
    'field-note',
    'draft-stacks',
    'beam-capture',
    'tonepad',
    'thumb-crop',
    'harmonic-fold',
  ]),
  popular: picks([
    'paperfold',
    'quietdesk',
    'deskclip',
    'tonepad',
    'framecast',
    'pocket-scene',
    'batch-trail',
    'echo-slate',
    'archive-indexer',
    'wavemend',
    'relayroom',
    'label-brush',
  ]),
  new: picks([
    'pocket-scene',
    'clip-compass',
    'field-note',
    'tiny-mixer',
    'thumb-crop',
    'studio-slate',
    'batch-trail',
    'loudness-panel',
    'label-brush',
    'window-raft',
    'overlook-cast',
    'harbour-capture',
  ]),
  updated: picks([
    'tonepad',
    'framecast',
    'relayroom',
    'wavemend',
    'echo-slate',
    'fable-filter',
    'groove-notes',
    'harmonic-fold',
    'clip-chime',
    'drop-marker',
    'cueboard-live',
    'beam-capture',
  ]),
});

const gameTools = picks([
  'framecast',
  'relayroom',
  'pocket-scene',
  'cueboard-live',
  'tonepad',
  'clip-compass',
  'echo-slate',
  'overlook-cast',
  'scene-lattice',
  'beam-capture',
  'deskclip',
  'window-raft',
]);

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
  daily: [
    { work: tools.deskclip, destination: { path: 'collections/recording-starter', label: 'Recording essentials' } },
    { work: tools.quietdesk, destination: { path: 'guides/local-documents', label: 'Organize local documents' } },
    { work: tools.relayroom, destination: { path: 'tools/game-tools', label: 'Game Tools' } },
  ],
  overview: {
    title: catalogue.title,
    description: catalogue.description,
    destination: { ...allApplications, label: 'Browse all applications' },
    secondary: { path: 'tools', label: 'Browse desktop apps', search: { platform: 'desktop' } },
    icon: MonitorPlay,
  },
  tabs,
  categories: toolIntents.map(({ path, label }) => listShelf(path, label)),
  spotlight: {
    title: 'On the go',
    description: 'Tools for recording, editing and making things on your phone or tablet.',
    marks: [Smartphone, Tablet, Smartphone],
    destination: { ...allApplications, label: 'More mobile apps', search: { platform: mobile.id } },
    works: samplePlatformWorks(toolWorks, mobile),
  },
  collection: {
    title: 'We ♥ Games',
    description: 'Pick a co-op game, set up a launcher or record a session with friends.',
    marks: [Gamepad, MonitorPlay, Gamepad2],
    tabs: [
      {
        id: 'games',
        label: 'Co-op games',
        destination: { zone: 'games', path: playTogether.path, label: 'More co-op games' },
        catalogue: playTogether.path,
        works: gameLists.get(playTogether.path)!.entries.map(({ work }) => work),
      },
      {
        ...listShelf('tools/emulators', 'More Emulators'),
        catalogue: 'tools/emulators',
        id: 'emulators',
        label: 'Emulators',
      },
      {
        ...listShelf('tools/game-launchers', 'More Game Launchers'),
        catalogue: 'tools/game-launchers',
        id: 'launchers',
        label: 'Game Launchers',
      },
      {
        id: 'game-tools',
        label: 'Game Tools',
        destination: { path: 'tools/game-tools', label: 'More Game Tools' },
        works: gameTools,
      },
    ],
  },
} satisfies DiscoveryHomeData;

function SoftwareTopics(visit: SampleVisit) {
  return (
    <div className="zone-sample-reading zone-sample-discovery">
      <SampleHeading title={topics.title} back={sampleHomeLink(visit)} />
      <SampleSection title="Common workflows">
        <SampleLinks
          label="Common workflows"
          links={workflows.map((link) => ({ label: link.label, href: sampleDestinationHref(visit, link) }))}
        />
      </SampleSection>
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
  ['', { title: home.title, render: (visit, zone) => <DiscoveryHome data={zone.home} visit={visit} pagedTabs /> }],
  [catalogue.path, sampleCataloguePage(catalogue)],
  [topics.path, { title: topics.title, render: SoftwareTopics }],
]);

const homePaths = new Set([...home.categories, ...featured].map(({ destination }) => destination.path));
for (const [path, list] of toolLists) {
  pages.set(path, sampleListPage(list, catalogue, homePaths.has(path)));
}
for (const tab of tabs) {
  pages.set(
    tab.destination.path,
    sampleListPage({ title: `${tab.label} tools`, entries: sampleEntries(tab.works) }, catalogue),
  );
}
pages.set('tools/game-tools', sampleListPage({ title: 'Game Tools', entries: sampleEntries(gameTools) }, catalogue));

export const softwarePreview: SampleZone = {
  name: 'Software',
  slug: 'software',
  home,
  menu,
  pages,
};
