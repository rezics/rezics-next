import { artworkUrl } from '../../../../../fixtures/storybook/images';
import {
  AudioLines,
  Crop,
  FileStack,
  Gamepad,
  Image,
  LibraryBig,
  NotebookText,
  Radio,
  ScanLine,
  Video,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { toolFixtureAuthors, toolFixtures } from './software-fixtures';
import { sampleEntries, type SampleList, type SampleWork } from './sample-page';

const framecastSources = artworkUrl('framecast-sources');
const framecastWorkspace = artworkUrl('framecast-workspace');
const paperfoldWorkspace = artworkUrl('paperfold-workspace');
const tonepadWorkspace = artworkUrl('tonepad-workspace');

export const tools = {
  framecast: {
    id: 'framecast',
    platforms: ['linux'],
    title: 'Framecast',
    creator: 'Frame Studio',
    category: 'Recording & streaming',
    summary: 'Combine screen, camera and audio for recordings and live scenes.',
    intent: 'record',
    modes: ['local', 'stream'],
    icon: ScanLine,
    previewGallery: [
      { src: framecastWorkspace, alt: 'Framecast workspace with a camera preview and recording controls' },
      { src: framecastSources, alt: 'Framecast source configuration' },
    ],
    primaryColor: { light: '#ddcef9', dark: '#42285e' },
  },
  deskclip: {
    id: 'deskclip',
    title: 'Deskclip',
    creator: 'Shoreline Tools',
    category: 'Recording & streaming',
    summary: 'Record a region of your desktop to make a quick demonstration.',
    intent: 'record',
    modes: ['local'],
    icon: Crop,
  },
  tonepad: {
    id: 'tonepad',
    title: 'Tonepad',
    creator: 'Woodtone Lab',
    category: 'Audio editing',
    summary: 'Trim silences, adjust the volume and export a single audio track.',
    intent: 'audio',
    modes: ['local'],
    icon: AudioLines,
    previewGallery: [{ src: tonepadWorkspace, alt: 'Tonepad audio editor showing a waveform and timeline' }],
    primaryColor: { light: '#f7d2ad', dark: '#633621' },
  },
  paperfold: {
    id: 'paperfold',
    platforms: ['windows', 'macos'],
    title: 'Paperfold',
    creator: 'Fold Studio',
    category: 'Document organization',
    summary: 'Sort, group and rename scanned documents on your device.',
    intent: 'documents',
    modes: ['local'],
    icon: FileStack,
    previewGallery: [{ src: paperfoldWorkspace, alt: 'Paperfold workspace showing grouped documents and scans' }],
    primaryColor: { light: '#c7ead6', dark: '#1d4d3c' },
  },
  quietdesk: {
    id: 'quietdesk',
    title: 'QuietDesk',
    creator: 'Shoreline Tools',
    category: 'Document organization',
    summary: 'Gather scattered notes into searchable local projects.',
    intent: 'documents',
    modes: ['local'],
    icon: NotebookText,
  },
  relayroom: {
    id: 'relayroom',
    title: 'Relayroom',
    creator: 'Frame Studio',
    category: 'Recording & streaming',
    summary: 'Check audio, video and scene changes before going live.',
    intent: 'record',
    modes: ['stream'],
    icon: Video,
  },
  wavemend: {
    id: 'wavemend',
    title: 'Wavemend',
    creator: 'Woodtone Lab',
    category: 'Audio editing',
    summary: 'Preview noise reduction before cleaning up an interview recording.',
    intent: 'audio',
    modes: ['local'],
    icon: Radio,
  },
} satisfies Record<string, SampleWork>;

export const recordingTask = { id: 'record', label: 'Record & stream', path: 'tasks/record-and-stream' } as const;

export const toolIntents = [
  recordingTask,
  { id: 'audio', label: 'Edit audio', path: 'tasks/edit-audio' },
  { id: 'documents', label: 'Organize documents', path: 'tasks/organize-documents' },
  { id: 'images', label: 'Edit images', path: 'tasks/edit-images' },
  { id: 'automation', label: 'Automate tasks', path: 'tasks/automate-tasks' },
] as const;

const toolTaskDetails = {
  record: {
    category: 'Recording & streaming',
    icon: Video,
    primaryColor: { light: '#dfd4f4', dark: '#4a3869' },
  },
  audio: {
    category: 'Audio editing',
    icon: AudioLines,
    primaryColor: { light: '#f1d8be', dark: '#593923' },
  },
  documents: {
    category: 'Document organization',
    icon: FileStack,
    primaryColor: { light: '#cfe8d9', dark: '#28503f' },
  },
  images: {
    category: 'Image editing',
    icon: Image,
    primaryColor: { light: '#f0d7e6', dark: '#59354a' },
  },
  automation: {
    category: 'Task automation',
    icon: Workflow,
    primaryColor: { light: '#d2e4f5', dark: '#2e4b66' },
  },
};

const extraTools = toolIntents.flatMap(({ id: intent }, groupIndex) =>
  toolFixtures[intent].map(([id, title, summary, platforms, modes = ['local']], index) => {
    const creator = toolFixtureAuthors[(groupIndex + index) % toolFixtureAuthors.length]!;
    return {
      id,
      title,
      summary,
      creator,
      intent,
      modes,
      platforms,
      ...toolTaskDetails[intent],
    } satisfies SampleWork;
  }),
);

export const toolWorks: readonly SampleWork[] = [...Object.values(tools), ...extraTools];

function gameUtilityList(
  title: string,
  icon: LucideIcon,
  items: readonly (readonly [string, string, string])[],
): SampleList {
  return {
    title,
    entries: sampleEntries(
      items.map(([id, name, summary]) => ({
        id,
        title: name,
        summary,
        icon,
        creator: 'Games',
        category: title,
        intent: 'games',
        modes: [],
      })),
    ),
  };
}

const desktopPicks = [
  'batch-trail',
  'archive-indexer',
  'loudness-panel',
  'label-brush',
  'window-raft',
  'tabbed-archive',
].flatMap((id) => toolWorks.filter((work) => work.id === id));

export const toolLists = new Map<string, SampleList>([
  ...toolIntents.map(({ id, path, label }): [string, SampleList] => [
    path,
    {
      title: label,
      entries: sampleEntries(toolWorks.filter((work) => work.intent === id)),
      fixedFilters: { intent: id },
    },
  ]),
  [
    'collections/recording-starter',
    {
      title: 'Recording essentials',
      entries: sampleEntries([
        tools.framecast,
        tools.deskclip,
        tools.relayroom,
        ...toolWorks.filter(({ id }) => ['beam-capture', 'echo-slate', 'harbour-capture'].includes(id)),
      ]),
    },
  ],
  [
    'guides/local-documents',
    {
      title: 'Organize local documents',
      ordered: true,
      entries: [
        { work: tools.paperfold, note: 'Put scans in order and group related pages.' },
        { work: tools.quietdesk, note: 'Gather notes into a searchable project.' },
        ...toolWorks.filter(({ id }) => ['folio-scan', 'receipt-table'].includes(id)).map((work) => ({ work })),
      ],
    },
  ],
  ['tools/recent', { title: 'Desktop picks', entries: sampleEntries([tools.wavemend, ...desktopPicks]) }],
  [
    'tools/emulators',
    gameUtilityList('Emulators', Gamepad, [
      ['pocket-8', 'Pocket 8', 'Play handheld classics with save states.'],
      ['arcade-circuit', 'Arcade Circuit', 'Set up arcade controls for each cabinet.'],
      ['tile-console', 'Tile Console', 'Run cartridge games in a compact player.'],
      ['vector-deck', 'Vector Deck', 'Replay vector games on modern displays.'],
      ['cassette-room', 'Cassette Room', 'Load tapes for early home computers.'],
      ['colour-boot', 'Colour Boot', 'Play colour handheld titles with custom palettes.'],
      ['pad-station', 'Pad Station', 'Run disc games with per-title controller maps.'],
      ['pixel-palm', 'Pixel Palm', 'Save and resume short handheld sessions.'],
      ['frame-rewind', 'Frame Rewind', 'Step through and rewind supported console games.'],
      ['mono-system', 'Mono System', 'Run vintage computer games in monochrome.'],
      ['raster-bay', 'Raster Bay', 'Play sprite-based console titles at integer scale.'],
      ['tape-switch', 'Tape Switch', 'Switch between disk and tape builds of a game.'],
    ]),
  ],
  [
    'tools/game-launchers',
    gameUtilityList('Game Launchers', LibraryBig, [
      ['play-dock', 'Play Dock', 'Launch installed games from a single dock.'],
      ['shortcut-shelf', 'Shortcut Shelf', 'Arrange your games by platform or playlist.'],
      ['controller-home', 'Controller Home', 'Browse a living-room library with a gamepad.'],
      ['offline-library', 'Offline Library', 'Find games available without a connection.'],
      ['cartridge-drawer', 'Cartridge Drawer', 'Group emulator shortcuts by system.'],
      ['after-work', 'After Work', 'Pin a short list of games to play next.'],
      ['portable-start', 'Portable Start', 'Set launch profiles for a handheld.'],
      ['split-screen-lobby', 'Split Screen Lobby', 'Open local multiplayer games with controller presets.'],
      ['game-switchboard', 'Game Switchboard', 'Keep separate display settings for each title.'],
      ['night-library', 'Night Library', 'Browse installed games in a low-light layout.'],
      ['save-and-start', 'Save & Start', 'Show the games with a recent saved session.'],
      ['library-relay', 'Library Relay', 'Add shortcuts from several local launchers.'],
    ]),
  ],
  [
    'tools/featured',
    {
      title: 'Featured tools',
      entries: sampleEntries([
        tools.framecast,
        tools.paperfold,
        tools.tonepad,
        tools.wavemend,
        ...desktopPicks,
        ...toolWorks.filter(({ id }) => id === 'pocket-scene' || id === 'thumb-crop'),
      ]),
    },
  ],
]);

export const toolPlatforms = [
  { id: 'desktop', label: 'Desktop', includes: ['windows', 'macos', 'linux'] },
  { id: 'mobile', label: 'Mobile', includes: ['ios', 'android'] },
  { id: 'linux', label: 'Linux' },
  { id: 'windows', label: 'Windows' },
  { id: 'macos', label: 'macOS' },
  { id: 'ios', label: 'iOS' },
  { id: 'android', label: 'Android' },
] as const;
