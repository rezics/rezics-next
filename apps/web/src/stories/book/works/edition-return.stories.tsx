import type { Meta, StoryObj } from '@storybook/react-vite';
import { BookStory } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Edition return',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

export const AcrossPages: StoryObj<typeof meta> = {
  name: 'Compare a hardback with two translations on the next page',
  parameters: {
    docs: {
      description: {
        story:
          'Choose an edition and keep the revised Japanese hardback from Reading options. Filter to Japanese and apply the filters to the next page. In Compare editions add the first printing and Web serial. Compare the two credits, check each printing for online text, read the Web serial and change editions. Narrow to Bunko to see all three retained choices outside the current results.',
      },
    },
  },
  render: () => <BookStory state="edition-find" member={false} />,
};
