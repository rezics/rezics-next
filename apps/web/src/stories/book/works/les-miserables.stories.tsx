import type { Meta, StoryObj } from '@storybook/react-vite';
import { ClassicBookStory, classicBookReady } from '../../support/classic-book-story';
import { atView } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Les Misérables',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  parameters: { __id: 'pages-library-books--les-miserables' },
  render: () => <ClassicBookStory book="les-miserables" />,
  play: classicBookReady('les-miserables'),
};

export const Characters: Story = {
  render: () => <ClassicBookStory book="les-miserables" view="characters" />,
  play: (context) => atView(context, 'characters'),
};

export const Reviews: Story = {
  render: () => <ClassicBookStory book="les-miserables" view="reviews" />,
  play: (context) => atView(context, 'reviews'),
};
