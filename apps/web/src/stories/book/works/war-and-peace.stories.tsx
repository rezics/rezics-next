import type { Meta, StoryObj } from '@storybook/react-vite';
import { ClassicBookStory, classicBookReady } from '../../support/classic-book-story';
import { atView } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/War and Peace',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  parameters: { __id: 'pages-library-books--war-and-peace' },
  render: () => <ClassicBookStory book="war-and-peace" />,
  play: classicBookReady('war-and-peace'),
};

export const Characters: Story = {
  render: () => <ClassicBookStory book="war-and-peace" view="characters" />,
  play: (context) => atView(context, 'characters'),
};

export const Reviews: Story = {
  render: () => <ClassicBookStory book="war-and-peace" view="reviews" />,
  play: (context) => atView(context, 'reviews'),
};
