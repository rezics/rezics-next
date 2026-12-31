import type { Meta, StoryObj } from '@storybook/react-vite';
import { BookStory } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Edition ISBN',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

export const ThirdPrinting: StoryObj<typeof meta> = {
  name: 'Check the ISBN from a reading list without losing two hardbacks',
  parameters: {
    docs: {
      description: {
        story:
          'Choose an edition. Add the revised Japanese hardback from its menu, add the illustrated hardback and open the comparison. Return to the list and open the selected count. Check 9784991000126 for the Web serial from another page, keep it and compare. Remove just the serial. Try 4-9910000-2-5 for two English printings, 9784991000041 for another work, 9784991000140 for a missing link, 9784991000065 for conflicting links and 9784991000034 for incomplete results. For 9784991000058 the release changes on confirmation.',
      },
    },
  },
  render: () => <BookStory state="edition-isbn" member={false} />,
};
