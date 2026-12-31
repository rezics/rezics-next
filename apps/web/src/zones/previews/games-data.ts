import { artworkUrl } from '../../../../../fixtures/storybook/images';
import { Compass, FlaskConical, Gamepad2, Puzzle, Sprout, Timer } from 'lucide-react';
import { gameFixtureStudios, gameFixtures } from './game-fixtures';
import { sampleEntries, type SampleList, type SampleWork } from './sample-page';

const glasshouse = artworkUrl('glasshouse');
const harbour = artworkUrl('harbour');
const lanterns = artworkUrl('lanterns');
const post = artworkUrl('post');
const signal = artworkUrl('signal');
const station = artworkUrl('station');

export const games = {
  harbour: {
    id: 'harbour',
    platforms: ['windows', 'linux', 'switch'],
    title: 'Harbour Lights',
    creator: 'North Quay Studio',
    category: 'Story adventure',
    summary: 'Catch the last ferry to deliver a letter to the past.',
    intent: 'adventure',
    modes: ['solo'],
    art: harbour,
    icon: Gamepad2,
    previewGallery: [{ src: harbour, alt: 'A boat approaching a lamp-lit harbour' }],
    primaryColor: { light: '#c6dbea', dark: '#203d53' },
  },
  signal: {
    id: 'signal',
    title: 'Signal at the Old Station',
    creator: 'Fern Tape',
    category: 'Puzzle',
    summary: 'Use an old radio to trace signals from different decades.',
    intent: 'puzzles',
    modes: ['solo'],
    art: signal,
  },
  station: {
    id: 'station',
    title: 'Reflection Station',
    creator: 'Silt Studio',
    category: 'Puzzle',
    summary: 'The platforms are flooded. Their reflections still run on the old timetable.',
    intent: 'puzzles',
    modes: ['solo'],
    art: station,
    icon: Puzzle,
    previewGallery: [{ src: station, alt: 'A railway station reflected in floodwater' }],
    primaryColor: { light: '#dbccef', dark: '#3f2e57' },
  },
  glasshouse: {
    id: 'glasshouse',
    title: 'The Glasshouse',
    creator: 'Fern Tape',
    category: 'Life sim',
    summary: 'Collect rainwater on the roof and care for the seedlings below.',
    intent: 'management',
    modes: ['solo'],
    art: glasshouse,
    icon: Sprout,
    previewGallery: [{ src: glasshouse, alt: 'A light-filled greenhouse among green hills' }],
    primaryColor: { light: '#d4e5ba', dark: '#30451f' },
  },
  post: {
    id: 'post',
    title: 'Paper Boat Post',
    creator: 'Pine Ferry',
    category: 'Co-op',
    summary: 'Sort the mail together and launch your paper boats before the water rises.',
    intent: 'puzzles',
    modes: ['co-op', 'online-co-op'],
    art: post,
  },
  lanterns: {
    id: 'lanterns',
    platforms: ['linux', 'switch'],
    title: 'Two Lanterns',
    creator: 'Juniper Games',
    category: 'Co-op puzzle',
    summary: 'Light different trail markers and find your way out of the valley together.',
    intent: 'puzzles',
    modes: ['co-op', 'local-co-op'],
    art: lanterns,
    icon: Gamepad2,
    previewGallery: [{ src: lanterns, alt: 'Two lanterns on a trail through the woods' }],
    primaryColor: { light: '#f3d6ad', dark: '#563527' },
  },
  smallPort: {
    icon: Timer,
    id: 'small-port',
    title: 'Pocket Harbour',
    creator: 'North Quay Studio',
    category: 'Short play',
    summary: 'Use a tide clock to plan the three daily ferry crossings.',
    intent: 'short',
    modes: ['solo'],
  },
  radio: {
    icon: Timer,
    id: 'radio',
    title: 'Distant Radio',
    creator: 'Fern Tape',
    category: 'Short play',
    summary: 'Find the mountain behind a handwritten radio schedule.',
    intent: 'short',
    modes: ['solo'],
  },
  moor: {
    icon: Compass,
    id: 'moor',
    title: 'The Room on the Hill',
    creator: 'Silt Studio',
    category: 'Story adventure',
    summary: 'Piece together routes through a mountain town from the objects in your grandfather’s room.',
    intent: 'adventure',
    modes: ['solo'],
  },
  comet: {
    icon: FlaskConical,
    id: 'comet',
    title: 'Comet Waiting Room',
    creator: 'Juniper Games',
    category: 'Experimental',
    summary: 'Put three observation logs in order before the comet arrives.',
    intent: 'experimental',
    modes: ['solo'],
  },
} satisfies Record<string, SampleWork>;

export const gameIntents = [
  { id: 'adventure', label: 'Story adventure', path: 'games/adventure' },
  { id: 'puzzles', label: 'Puzzles', path: 'games/puzzles' },
  { id: 'management', label: 'Life sims', path: 'games/life' },
  { id: 'short', label: 'Short play', path: 'games/short' },
  { id: 'experimental', label: 'Experimental', path: 'games/experimental' },
] as const;

export const gameModes = [
  { id: 'solo', label: 'Solo' },
  { id: 'co-op', label: 'Any co-op' },
  { id: 'local-co-op', label: 'Local co-op' },
  { id: 'online-co-op', label: 'Online co-op' },
] as const;

const gameIntentIcons = {
  adventure: Compass,
  puzzles: Puzzle,
  management: Sprout,
  short: Timer,
  experimental: FlaskConical,
};

const extraGames = gameIntents.flatMap(({ id: intent, label: category }, groupIndex) =>
  gameFixtures[intent].map(([id, title, summary, platforms, playModes = ['solo']], index) => {
    const creator = gameFixtureStudios[(groupIndex + index) % gameFixtureStudios.length]!;
    const modes = playModes.some((mode) => mode !== 'solo') ? [...playModes, 'co-op'] : playModes;
    return {
      id,
      title,
      summary,
      creator,
      category,
      intent,
      modes,
      platforms,
      icon: gameIntentIcons[intent],
    } satisfies SampleWork;
  }),
);

export const gameWorks: readonly SampleWork[] = [...Object.values(games), ...extraGames];

export const playTogether = { path: 'games/co-op', title: 'Play together' } as const;

const coOpLists = [
  { ...playTogether, mode: 'co-op' },
  { path: 'games/local-co-op', title: 'Local co-op', mode: 'local-co-op' },
  { path: 'games/online-co-op', title: 'Online co-op', mode: 'online-co-op' },
] as const;

export const coOpLinks = coOpLists.map(({ path, title }) => ({ path, label: title }));

const moreToExplore = gameWorks.filter(({ id }) =>
  [
    'after-the-rain',
    'beacon-crews',
    'atlas-without-north',
    'hinges-at-noon',
    'shortwave-supper',
    'cinder-route',
    'pilgrim-tide',
    'aquarium-depths',
    'echo-theatre',
    'courier-pulse',
  ].includes(id),
);

export const gameLists = new Map<string, SampleList>([
  ...gameIntents.map(({ id, label, path }): [string, SampleList] => [
    path,
    {
      title: label,
      entries: sampleEntries(gameWorks.filter((work) => work.intent === id)),
      fixedFilters: { intent: id },
    },
  ]),
  ...coOpLists.map(({ path, title, mode }): [string, SampleList] => [
    path,
    { title, entries: sampleEntries(gameWorks.filter((work) => work.modes.includes(mode))), fixedFilters: { mode } },
  ]),
  [
    'games/hidden-maps',
    {
      title: 'Beyond the Map',
      entries: sampleEntries([games.harbour, games.signal, games.station, games.smallPort, games.moor]),
    },
  ],
  [
    'games/new',
    { title: 'More to explore', entries: sampleEntries([games.glasshouse, games.comet, ...moreToExplore]) },
  ],
  [
    'guides/first-puzzles',
    {
      title: 'Start with story puzzles',
      ordered: true,
      entries: [
        { work: games.station, note: 'Start by reading clues in a single station.' },
        { work: games.signal, note: 'Use sound to follow clues beyond the platforms.' },
        { work: games.harbour, note: 'Then follow the clues through a whole harbour.' },
      ],
    },
  ],
  [
    'collections/paper-maps',
    {
      title: 'Paper Map Club picks',
      entries: sampleEntries([games.harbour, games.smallPort, games.signal, games.station, games.moor]),
    },
  ],
]);

export const gameHardware = [
  { id: 'pc', label: 'PC', includes: ['windows', 'linux', 'macos'] },
  { id: 'playstation', label: 'PlayStation' },
  { id: 'switch', label: 'Nintendo Switch' },
  { id: 'vr', label: 'VR' },
] as const;

export const gamePlatforms = [
  ...gameHardware,
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
  { id: 'macos', label: 'macOS' },
] as const;
