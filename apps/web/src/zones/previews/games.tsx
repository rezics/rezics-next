import { AppWindow, Gamepad2 } from 'lucide-react';
import { DiscoveryHome, type DiscoveryHomeData, type DiscoveryShelf } from './discovery-home';
import {
  coOpLinks,
  gameHardware,
  gameIntents,
  gameLists,
  gameModes,
  gamePlatforms,
  gameWorks,
  games,
  playTogether,
} from './games-data';
import { SampleCataloguePage, sampleListPage, samplePlatformWorks, type SampleCatalogue } from './sample-catalogue';
import {
  SampleHeading,
  SampleLinks,
  SampleSection,
  sampleDestinationHref,
  type SampleDestination,
  type SamplePage,
  type SampleVisit,
  type SampleZone,
} from './sample-page';

const catalogue = {
  path: 'games',
  title: 'All Games',
  description: 'Find a game by how and where you want to play.',
  works: gameWorks,
  intent: { label: 'Play style', options: gameIntents },
  mode: { label: 'Player mode', options: gameModes },
  platform: { label: 'Compatible platform', options: gamePlatforms },
} satisfies SampleCatalogue;

const topics = { path: 'topics', title: 'Find something to play' } as const;
const allGames = { path: catalogue.path, label: catalogue.title };
const hardware = gameHardware.map(({ id, label }) => ({ label, path: catalogue.path, search: { platform: id } }));
const menu = [
  {
    label: 'Browse',
    links: [
      allGames,
      ...coOpLinks,
      { label: 'More to explore', path: 'games/new' },
      { label: 'Paper Map Club picks', path: 'collections/paper-maps' },
    ],
  },
  { label: 'Categories', links: [{ label: 'All categories', path: topics.path }, ...gameIntents] },
  { label: 'Hardware', links: hardware },
];
const hrefs = (visit: SampleVisit, links: readonly SampleDestination[]) =>
  links.map((link) => ({ label: link.label, href: sampleDestinationHref(visit, link) }));

function listShelf(path: string, label = gameLists.get(path)!.title): DiscoveryShelf {
  return { destination: { path, label }, works: gameLists.get(path)!.entries.map(({ work }) => work) };
}

const featured = [
  { work: games.harbour, destination: { path: 'games/hidden-maps', label: 'Beyond the Map' } },
  { work: games.lanterns, destination: { path: playTogether.path, label: 'Play together' } },
  { work: games.station, destination: { path: 'guides/first-puzzles', label: 'Start with story puzzles' } },
  { work: games.glasshouse, destination: { path: 'games/new', label: 'More to explore' } },
];
const home = {
  title: 'Games',
  catalogue: catalogue.path,
  featured,
  daily: featured,
  tabs: [
    { ...listShelf('games/new'), id: 'featured', label: 'Featured' },
    { ...listShelf(playTogether.path), id: 'co-op', label: 'Co-op' },
    { ...listShelf('games/short', 'More short games'), id: 'short', label: 'Short play' },
    {
      id: 'alphabetical',
      label: 'A–Z',
      destination: { ...allGames, search: { sort: 'title' } },
      works: [...gameWorks].sort((left, right) => left.title.localeCompare(right.title, 'en')),
    },
  ],
  categories: gameIntents.map(({ path, label }) => listShelf(path, label)),
  device: {
    handheld: {
      destination: { ...hardware[2]!, label: 'More Switch games' },
      works: samplePlatformWorks(gameWorks, gameHardware[2]),
    },
    desktop: {
      destination: { ...hardware[0]!, label: 'More PC games' },
      works: samplePlatformWorks(gameWorks, gameHardware[0]),
    },
  },
} satisfies DiscoveryHomeData;

function GamesHome(visit: SampleVisit) {
  return (
    <DiscoveryHome
      data={{
        ...home,
        related: {
          title: 'We ♥ Software',
          description: 'Find tools for creating, recording and sharing what you play.',
          action: { label: 'Explore Software', href: visit.zoneHref('software') },
          icon: AppWindow,
        },
      }}
      visit={visit}
    />
  );
}

function GamesTopics(visit: SampleVisit) {
  return (
    <div className="zone-sample-reading zone-sample-discovery">
      <SampleHeading title={topics.title} />
      <SampleSection title="Genres and play styles">
        <SampleLinks label="Genres and play styles" links={hrefs(visit, gameIntents)} />
      </SampleSection>
      <SampleSection title="Hardware">
        <SampleLinks label="Game platforms" links={hrefs(visit, hardware)} />
      </SampleSection>
      <SampleSection title="Ways to play">
        <SampleLinks label="Ways to play" links={hrefs(visit, coOpLinks)} />
      </SampleSection>
    </div>
  );
}

const pages = new Map<string, SamplePage>([
  ['', { title: 'Games', render: GamesHome }],
  [
    catalogue.path,
    { title: catalogue.title, render: (visit) => <SampleCataloguePage catalogue={catalogue} visit={visit} /> },
  ],
  [topics.path, { title: topics.title, render: GamesTopics }],
]);

const homePaths = new Set([...home.categories, ...featured].map(({ destination }) => destination.path));
for (const [path, list] of gameLists) {
  pages.set(path, sampleListPage(list, catalogue, homePaths.has(path)));
}

export const gamesPreview: SampleZone = { name: 'Games', slug: 'games', icon: Gamepad2, menu, pages };
