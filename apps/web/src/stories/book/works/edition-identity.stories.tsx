import type { Meta, StoryObj } from '@storybook/react-vite';
import { BookStory } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Edition identity',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ChooseByPrinting: Story = {
  name: 'Check a translator, then read a different printing',
  parameters: {
    docs: {
      description: {
        story:
          'Choose an edition of the Atlas. Open Reading options for the English hardback and paperback. Both credit Mara Chen. On the next page, find ISBN 9784991000010 and open 出発 from Online contents. Change editions and read the Web serial’s opening. These fictional Japanese editions supply no translator credit.',
      },
    },
  },
  render: () => <BookStory state="edition-reading" member={false} />,
};

export const MembershipChanged: Story = {
  name: 'A printing no longer confirms this work',
  parameters: {
    docs: {
      description: {
        story:
          'On the second page open Reading options for the revised English digital edition. Its current record no longer links back to this work. Retry or check the adjacent illustrated edition.',
      },
    },
  },
  render: () => <BookStory view="editions" state="stale-edition-work" member={false} />,
};
