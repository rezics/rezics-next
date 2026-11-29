import type { Meta, StoryObj } from '@storybook/react-vite';
import { zonePreviewState, ZonePreview } from './preview';

const meta = {
  title: 'Zones/Zone Directory',
  id: 'zones-zone-directory',
  component: ZonePreview,
  args: { kind: 'zones' },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {};
export const Catalogue: Story = { ...zonePreviewState('directory', 'All Zones') };
