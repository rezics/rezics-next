import type { Meta, StoryObj } from '@storybook/react-vite';
import { ClassicBookStory, classicBookReady } from '../../support/classic-book-story';
import { atView } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Ulysses',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  parameters: { __id: 'pages-library-books--ulysses' },
  render: () => <ClassicBookStory book="ulysses" />,
  play: classicBookReady('ulysses'),
};

export const Characters: Story = {
  render: () => <ClassicBookStory book="ulysses" view="characters" />,
  play: (context) => atView(context, 'characters'),
};

export const Reviews: Story = {
  render: () => <ClassicBookStory book="ulysses" view="reviews" />,
  play: (context) => atView(context, 'reviews'),
};
