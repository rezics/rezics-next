import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { prepareRealmBookLabels } from '../../../kernel/fake/realm-book-labels';
import { m } from '../../../paraglide/messages.js';
import { atView, BookStory, visit } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Realm labels',
  parameters: {
    layout: 'fullscreen',
    admitted: ['realm.book_labels', 'realm.decide_book_label', 'personal_library', 'collections', 'reading_progress'],
    docs: {
      description: {
        component:
          'Open Categories and choose night-ferry. This simulated club starts with no genres and two pages of topics, including two namesakes. Paste 0193b000-0000-7000-8000-000000000963 to review Night watches.',
      },
    },
  },
  beforeEach: prepareRealmBookLabels,
  play: async (context) => {
    await atView(context, 'overview');
    await visit(context, 'classification');
    await waitFor(() =>
      expect(within(context.canvasElement).getByRole('button', { name: m.realm_book_label_title() })).toBeVisible(),
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Club: Story = {
  render: () => <BookStory />,
};

export const ReadOnlyManager: Story = {
  ...Club,
  parameters: {
    admitted: ['realm_book_labels', 'realm.book_labels', 'personal_library', 'collections', 'reading_progress'],
    docs: {
      description: {
        story:
          'Open night-ferry to browse its labels with a read-only session. Search and Review are unavailable even for the Realm manager.',
      },
    },
  },
};

export const Unclassified: Story = {
  render: () => <BookStory state="sparse" />,
  parameters: {
    docs: {
      description: {
        story: 'No editorial labels and no Realm endorsements. Review a Concept by ID to make the first decision.',
      },
    },
  },
};
