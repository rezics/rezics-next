import type { Meta, StoryObj } from '@storybook/react-vite';
import { BookStory } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Edition find',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

export const SameTitle: StoryObj<typeof meta> = {
  name: 'Find the readable translation across two pages',
  parameters: {
    docs: {
      description: {
        story:
          'Choose an edition and filter the fifteen identical titles by Japanese. Apply the filters to the next page. Check the first printing by Mara Chen, then check the next edition by Sofia Lin. Read the Web serial and change editions. Narrow by “Bunko” for the alternate opening. Try English on the first page for a continued page with no matches.',
      },
    },
  },
  render: () => <BookStory state="edition-find" member={false} />,
};
