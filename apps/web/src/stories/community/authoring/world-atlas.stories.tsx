import type { SubjectMap } from '@rezics/document';
import type { AtlasDetail } from '@rezics/document/atlas';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { AtlasReader } from '../../../atlas/reader';
import type { AtlasDrawing } from '../../../atlas/source-model';
import { AtlasSourcePreview } from '../../../atlas/sources';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';
import { AtlasJourney } from './atlas-journey';
import { town } from './lantern-bay';

const id = (digit: number) => '0193f000-0000-7000-8000-0000000000' + digit;
const city = { postId: id(20), revisionId: id(21), occurrenceId: 'city' };
const platform = { postId: id(22), revisionId: id(23), occurrenceId: 'platform' };
const station: SubjectMap = {
  title: 'Old Town station plan',
  upload: id(11),
  layers: [
    { key: 'rail', label: 'Transfer', icon: 'pin', color: '#0369a1', spoiler: false },
    { key: 'crew', label: 'Night shift', icon: 'person', color: '#047857', spoiler: false },
  ],
  markers: [
    { key: 'hall', layer: 'rail', shape: 'point', label: 'Main entrance', points: [{ x: 4980, y: 6420 }] },
    { key: 'west', layer: 'rail', shape: 'point', label: 'Steps to Market Street', points: [{ x: 1780, y: 3750 }] },
    { key: 'east', layer: 'rail', shape: 'point', label: 'Steps to the ferry', points: [{ x: 8200, y: 3750 }] },
    { key: 'driver', layer: 'crew', shape: 'point', label: 'The missing driver', points: [{ x: 5900, y: 3740 }] },
  ],
};
function drawing(source: AtlasDrawing['source'], map: SubjectMap, digest: string): AtlasDrawing {
  return {
    source,
    map,
    image: {
      id: map.upload!,
      containerId: id(30),
      digest,
      width: 1280,
      height: 800,
      variants: [{ format: 'webp', width: 1280, height: 800 }],
      placeholder: null,
      focalPoint: null,
      credit: null,
    },
  };
}
const drawings = [
  drawing(city, town, '169a5b8948240996c312be618bfb8fa7dcbef267fa056ee07c955d91c6c9bf43'),
  drawing(platform, station, '3367c5d31dd42eaa095902e2f957e89fb773634592e6720fdbd40b4471e85e95'),
];
const atlas: AtlasDetail = {
  id: id(24),
  ownerId: id(25),
  realmId: null,
  title: 'Lantern Bay · The last train',
  description: 'Follow Mira from West Hill to the ferry. At midnight the market gates close.',
  latest: 3,
  published: 3,
  revision: 3,
  version: 3,
  source: null,
  editable: false,
  retired: false,
  visibility: 'public',
  subjectIds: [],
  history: [],
  nextHistory: null,
  updatedAt: '2026-12-12T23:40:00Z',
  definition: {
    format: 1,
    calendar: 'Minutes from midnight',
    start: -20,
    end: 30,
    initial: -5,
    branches: ['Ferry', 'Night train'],
    sheets: [
      {
        key: 'bay',
        title: 'Lantern Bay',
        source: city,
        bindings: [
          { marker: 'central', target: 'transfer', to: 'old-town' },
          { marker: 'port', until: -1, to: 'old-town' },
          { marker: 'route', until: 0 },
          { marker: 'reunion', from: 3, branch: 'Night train', chapter: 5 },
        ],
      },
      {
        key: 'old-town',
        title: 'Old Town',
        parent: 'bay',
        floor: 'Platform 6',
        source: platform,
        bindings: [
          { marker: 'hall', target: 'transfer', to: 'bay' },
          { marker: 'east', branch: 'Ferry', to: 'bay' },
          { marker: 'west', until: -1, to: 'bay' },
          { marker: 'driver', from: 4, branch: 'Night train', choice: 'stay-on-board' },
        ],
      },
    ],
    events: [
      { key: 'depart', at: -20, title: 'The train leaves West Hill', sheet: 'bay', marker: 'west' },
      {
        key: 'arrive',
        at: -5,
        title: 'A five-minute transfer',
        sheet: 'old-town',
        marker: 'hall',
        note: 'The station clock has stopped.',
      },
      { key: 'boat', at: 2, title: 'The last ferry', branch: 'Ferry', sheet: 'old-town', marker: 'east' },
      {
        key: 'ending',
        at: 4,
        title: 'A second passenger',
        branch: 'Night train',
        sheet: 'old-town',
        marker: 'driver',
        spoiler: true,
      },
    ],
  },
};

function WorldAtlas({ unavailable }: { unavailable: boolean }) {
  return (
    <PatternStory visitor="Signed Out" path={'/en/atlases/' + atlas.id}>
      <main className="mx-auto w-full max-w-5xl space-y-3 px-3 py-6">
        <h1 className="text-xl font-semibold">{atlas.title}</h1>
        <p>{atlas.description}</p>
        <AtlasSourcePreview value={unavailable ? drawings.slice(0, 1) : drawings}>
          <AtlasReader atlas={atlas} view={unavailable ? { id: atlas.id, sheet: 'old-town' } : undefined} />
        </AtlasSourcePreview>
      </main>
    </PatternStory>
  );
}
const meta = {
  title: 'Community/Authoring/World atlas',
  id: 'pages-community-world-atlas',
  component: WorldAtlas,
  parameters: { layout: 'fullscreen' },
  args: { unavailable: false },
} satisfies Meta<typeof WorldAtlas>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LastTrain: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const bay = within(await page.findByRole('region', { name: town.title }));
    await userEvent.click(await bay.findByRole('button', { name: 'Old Town' }));
    const checkbox = () => page.getByRole('checkbox', { name: m.subject_map_visited() });
    const checked = (checkbox() as HTMLInputElement).checked;
    if (!checked) await userEvent.click(checkbox());
    await userEvent.click(page.getByRole('button', { name: 'Old Town · Platform 6' }));
    const floor = within(await page.findByRole('region', { name: station.title }));
    await expect(floor.queryByRole('button', { name: 'The missing driver' })).toBeNull();
    await userEvent.click(await floor.findByRole('button', { name: 'Main entrance' }));
    await expect(checkbox()).toBeChecked();
    if (!checked) await userEvent.click(checkbox());
    await userEvent.click(page.getByRole('button', { name: m.atlas_reader_back() }));
    await expect(await page.findByRole('region', { name: town.title })).toBeVisible();
  },
};
export const WithdrawnSource: Story = {
  args: { unavailable: true },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(await page.findByText(m.atlas_reader_unavailable())).toBeVisible();
    await expect(page.queryByText('Main entrance')).toBeNull();
  },
};

export const Explore: Story = {
  render: ({ unavailable }) => (
    <PatternStory visitor="Signed In" path="/atlases?scope=mine&cursor=more">
      <AtlasJourney unavailable={unavailable} atlas={atlas} drawings={drawings} />
    </PatternStory>
  ),
};
