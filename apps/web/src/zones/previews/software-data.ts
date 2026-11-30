import { AudioLines, Crop, FileStack, Image, NotebookText, Radio, ScanLine, Video, Workflow } from 'lucide-react';
import framecastSources from './art/framecast-sources.webp?url';
import framecastWorkspace from './art/framecast-workspace.webp?url';
import paperfoldWorkspace from './art/paperfold-workspace.webp?url';
import tonepadWorkspace from './art/tonepad-workspace.webp?url';
import { toolFixtureAuthors, toolFixtures } from './software-fixtures';
import { sampleEntries, type SampleList, type SampleWork } from './sample-page';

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
  record: { category: 'Recording & streaming', icon: Video },
  audio: { category: 'Audio editing', icon: AudioLines },
  documents: { category: 'Document organization', icon: FileStack },
  images: { category: 'Image editing', icon: Image },
  automation: { category: 'Task automation', icon: Workflow },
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
