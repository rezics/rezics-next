import type { Meta, StoryObj } from '@storybook/react-vite';
import { zonePreviewState, ZonePreview } from './preview';

const meta = {
  title: 'Zones/Realm Directory',
  id: 'zones-realm-directory',
  component: ZonePreview,
  args: { kind: 'realms' },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {};
export const Catalogue: Story = { ...zonePreviewState('directory', 'All Realms') };
