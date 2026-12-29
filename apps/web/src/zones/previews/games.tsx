import { Compass, Gamepad, Gamepad2, MonitorPlay, Puzzle } from 'lucide-react';
import { sampleHomeLink } from './address';
import { DiscoveryHome, rankedDiscoveryTabs, type DiscoveryHomeData, type DiscoveryShelf } from './discovery-home';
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
import {
  catalogueWindow,
  scopedCatalogue,
  sampleCataloguePage,
  sampleListPage,
  samplePlatformWorks,
  type SampleCatalogue,
} from './sample-catalogue';
import {
  SampleHeading,
  sampleWorkAnchor,
  type SampleWork,
  SampleLinks,
  SampleSection,
  sampleDestinationHref,
  sampleEntries,
  type SampleDestination,
  type SamplePage,
  type SampleVisit,
  type SampleZone,
} from './sample-page';
import { recordingTask } from './software-data';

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
const switchPlatform = gameHardware.find(({ id }) => id === 'switch')!;
const sessionTools = [
  { label: 'Record a playthrough', zone: 'software', path: recordingTask.path, search: { mode: 'local' } },
  { label: 'Stream a session', zone: 'software', path: recordingTask.path, search: { mode: 'stream' } },
];
const menu = [
  {
    label: 'Browse',
    links: [
      allGames,
      ...coOpLinks,
      { label: 'More to explore', path: 'games/new' },
      { label: 'Paper Map Club picks', path: 'collections/paper-maps' },
      { label: 'Software', path: '', zone: 'software' },
      { label: 'Creative assets', path: '', zone: 'assets' },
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

const gamesById = new Map(gameWorks.map((work) => [work.id, work]));
const picks = (ids: readonly string[]) => ids.map((id) => gamesById.get(id)!);
const tabs = rankedDiscoveryTabs('games/discover', {
  trending: picks([
    'harbour',
    'lanterns',
    'station',
    'beacon-crews',
    'glasshouse',
    'post',
    'comet',
    'cinder-route',
    'echo-theatre',
    'hinges-at-noon',
    'pilgrim-tide',
    'atlas-without-north',
  ]),
  popular: picks([
    'glasshouse',
    'harbour',
    'post',
    'signal',
    'small-port',
    'moor',
    'station',
    'pilgrim-tide',
    'aquarium-depths',
    'lanterns',
    'shortwave-supper',
    'after-the-rain',
  ]),
  new: picks([
    'orbital-dive',
    'bus-stop-echo',
    'warm-front',
    'one-drifting-room',
    'map-of-sparrows',
    'braid-and-bridge',
    'evening-terminal',
    'doubled-forest',
    'courier-at-dusk',
    'cardinal-repair',
    'hearth-library',
    'bell-before-dawn',
  ]),
  updated: picks([
    'lanterns',
    'courier-pulse',
    'beacon-crews',
    'hinges-at-noon',
    'signal',
    'station',
    'glasshouse',
    'cinder-route',
    'moor',
    'post',
    'radio',
    'aquarium-depths',
  ]),
});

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
  daily: [
    { work: games.signal, destination: { path: 'guides/first-puzzles', label: 'Start with story puzzles' } },
    { work: games.post, destination: { path: 'games/online-co-op', label: 'Online co-op' } },
    { work: games.smallPort, destination: { path: 'collections/paper-maps', label: 'Paper Map Club picks' } },
    { work: games.radio, destination: { path: 'games/short', label: 'Short play' } },
  ],
  overview: {
    title: 'All Games',
    description: catalogue.description,
    destination: { ...allGames, label: 'Browse games' },
    secondary: { path: 'games/local-co-op', label: 'Find local co-op games' },
    icon: Gamepad2,
  },
  tabs,
  categories: gameIntents.map(({ path, label }) => listShelf(path, label)),
  spotlight: {
    title: 'Play on the go',
    description: 'Take a story, a puzzle or a co-op session along on Nintendo Switch.',
    marks: [Gamepad, MonitorPlay, Gamepad2],
    destination: { ...allGames, label: 'More Switch games', search: { platform: switchPlatform.id } },
    works: samplePlatformWorks(gameWorks, switchPlatform),
  },
  collection: {
    title: 'Find your next game',
    description: 'Pick a story to get lost in, a puzzle to solve or a game to share.',
    marks: [Compass, Gamepad2, Puzzle],
    tabs: [
      { ...listShelf('games/adventure', 'More story adventures'), id: 'story', label: 'Story' },
      { ...listShelf('games/puzzles', 'More puzzles'), id: 'puzzles', label: 'Puzzles' },
      { ...listShelf(playTogether.path, 'More co-op games'), id: 'co-op', label: 'Co-op' },
      { ...listShelf('games/short', 'More short games'), id: 'short', label: 'Short play' },
    ],
  },
} satisfies DiscoveryHomeData;

function GamesTopics(visit: SampleVisit) {
  return (
    <div className="zone-sample-reading zone-sample-discovery">
      <SampleHeading title={topics.title} back={sampleHomeLink(visit)} />
      <SampleSection title="Genres and play styles">
        <SampleLinks label="Genres and play styles" links={hrefs(visit, gameIntents)} />
      </SampleSection>
      <SampleSection title="Hardware">
        <SampleLinks label="Game platforms" links={hrefs(visit, hardware)} />
      </SampleSection>
      <SampleSection title="Ways to play">
        <SampleLinks label="Ways to play" links={hrefs(visit, coOpLinks)} />
      </SampleSection>
      <SampleSection title="Share a session">
        <SampleLinks label="Recording and streaming software" links={hrefs(visit, sessionTools)} />
      </SampleSection>
    </div>
  );
}

const pages = new Map<string, SamplePage>([
  ['', { title: home.title, render: (visit, zone) => <DiscoveryHome data={zone.home} visit={visit} /> }],
  [catalogue.path, sampleCataloguePage(catalogue)],
  [topics.path, { title: topics.title, render: GamesTopics }],
]);

const homePaths = new Set([...home.categories, ...featured].map(({ destination }) => destination.path));
for (const [path, list] of gameLists) {
  pages.set(path, sampleListPage(list, catalogue, homePaths.has(path)));
}
for (const tab of tabs) {
  pages.set(
    tab.destination.path,
    sampleListPage({ title: `${tab.label} games`, entries: sampleEntries(tab.works) }, catalogue),
  );
}

function gameReturn(visit: SampleVisit, work: SampleWork, zone: SampleZone) {
  const source = visit.query.get('from');
  if (!source) return sampleHomeLink(visit);
  const page = zone.pages.get(source);
  if (!page || (!page.catalogue && !page.list)) return sampleHomeLink(visit);
  const scoped = page.catalogue ?? scopedCatalogue(catalogue, source, page.list);
  const window = scoped && catalogueWindow(scoped, visit.query);
  if (!(window?.entries ?? page.list?.entries)?.some((entry) => entry.work.id === work.id))
    return sampleHomeLink(visit);
  const query = window?.selection() ?? new URLSearchParams();
  for (const [key, value] of visit.homeQuery) query.set(key, value);
  if (visit.homeAnchor) query.set('shelf', visit.homeAnchor);
  return { label: 'Back to ' + page.title, href: visit.href(source, query, sampleWorkAnchor(work.id)) };
}

function GamePage({ visit, work, zone }: { visit: SampleVisit; work: SampleWork; zone: SampleZone }) {
  const platforms = gamePlatforms.filter((platform) => work.platforms?.includes(platform.id));
  const modes = gameModes.filter(
    (mode) => work.modes.includes(mode.id) && (mode.id !== 'co-op' || work.modes.length === 1),
  );
  const related = [...zone.home.featured, ...zone.home.daily].find((item) => item.work.id === work.id);
  const category = gameIntents.find((intent) => intent.id === work.intent);
  const links = [
    ...(related ? [related.destination] : []),
    ...(category && category.path !== related?.destination.path ? [category] : []),
  ];
  return (
    <article className="zone-sample-reading">
      <SampleHeading
        title={work.title}
        subtitle={work.creator + ' · ' + work.category}
        back={gameReturn(visit, work, zone)}
      />
      <div className="grid items-start gap-6 @xl:grid-cols-2">
        {work.art && (
          <img
            src={work.art}
            alt={work.previewGallery?.[0]?.alt ?? ''}
            className="aspect-square w-full max-w-lg rounded-xl"
          />
        )}
        <div className="grid gap-5">
          <p className="text-lg leading-relaxed">{work.summary}</p>
          {modes.length > 0 && (
            <SampleSection title={catalogue.mode.label}>
              <p>{modes.map((m) => m.label).join(' · ')}</p>
            </SampleSection>
          )}
          {platforms.length > 0 && (
            <SampleSection title={catalogue.platform.label}>
              <p>{platforms.map((p) => p.label).join(' · ')}</p>
            </SampleSection>
          )}
          <SampleLinks label="Explore more games" links={hrefs(visit, links)} />
        </div>
      </div>
    </article>
  );
}

const detailPath = (id: string) => 'game/' + id;
for (const work of gameWorks)
  pages.set(detailPath(work.id), {
    title: work.title,
    render: (visit, zone) => <GamePage zone={zone} visit={visit} work={work} />,
  });

export const gamesPreview: SampleZone = { name: 'Games', slug: 'games', home, menu, pages, detailPath };
