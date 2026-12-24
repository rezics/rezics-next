import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { AtlasReader } from '../../../atlas/reader';
import { AtlasSourcePreview } from '../../../atlas/sources';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';
import { AtlasJourney } from './atlas-journey';
import { town } from './lantern-bay';
import { atlas, drawings, station } from './lantern-atlas';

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
