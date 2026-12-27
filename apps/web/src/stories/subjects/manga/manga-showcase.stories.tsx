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
export const AfterTheAnime: Story = {
  args: { interruption: 'chapters' },
  parameters: {
    docs: {
      description: {
        story:
          'Open After the anime. Add the serial extra at 2.5, retry the interrupted second page, then compare chapter 13 in the series with chapter 1 in Volume 02. The invented season has no recorded chapter coverage.',
      },
    },
  },
};
export const SparseSeries: Story = { args: { entry: 'sparse' } };
export const Volume: Story = { args: { entry: 'volume' } };
export const Contents: Story = { args: { view: 'contents' } };
export const StoryArc: Story = { args: { entry: 'arc' } };
