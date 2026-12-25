import type { Meta, StoryObj } from '@storybook/react-vite';
import { MangaShowcase } from './manga-showcase';

const meta = {
  title: 'Subjects/Manga/Overview',
  id: 'pages-subjects-manga-showcase',
  component: MangaShowcase,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Follow the invented series After the Last Tram to eight volumes, their chapters and the characters appearing in its opening story arc.',
      },
    },
  },
} satisfies Meta<typeof MangaShowcase>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Series: Story = { args: { member: true } };
export const Visitor: Story = {};
export const SparseSeries: Story = { args: { entry: 'sparse' } };
export const Volume: Story = { args: { entry: 'volume' } };
export const Contents: Story = { args: { view: 'contents' } };
export const StoryArc: Story = { args: { entry: 'arc' } };
