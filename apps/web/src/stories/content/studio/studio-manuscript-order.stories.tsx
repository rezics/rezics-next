import type { Meta, StoryObj } from '@storybook/react-vite';
import { HandoffPage } from './studio-manuscript-handoff-fixture';

const meta = {
  title: 'Studio/Books/Share editing/Chapter order',
  id: 'pages-studio-manuscript-order',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Open Organize for The Last Ferry in From Books. Preview the permitted labels and choose @mara or a specific @harbor role. Ready To Share and Reclaim Without Names open existing assignments. Compare the Book ID in Ready To Share with Editor Swap and Another Draft. The chapters look the same in both drafts. In Editor Swap, compare the two log entries, try positions 20 and 21 on the next page, or continue through an empty page. In Withheld On Return, review 2 and 3, switch tabs and return. The pair disappears without a revision change. In the other interruption scenes, save once. Changed Group requires a fresh review. Lost Reply allows exact retry. Rejoined Before Retry rejects the old command on the same revision. These independent simulated sessions send no messages.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const FromBooks: Story = { render: () => <HandoffPage scope="order" scene="books" /> };
export const AuthorPreview: Story = { render: () => <HandoffPage scope="order" scene="choose" /> };
export const ReadyToShare: Story = { render: () => <HandoffPage scope="order" scene="assigned" /> };
export const ReclaimWithoutNames: Story = { render: () => <HandoffPage scope="order" scene="unavailable" /> };
export const EditorSwap: Story = { render: () => <HandoffPage scope="order" scene="edit" /> };
export const AnotherDraft: Story = { render: () => <HandoffPage scope="order" scene="another-book" /> };
export const WithheldOnReturn: Story = { render: () => <HandoffPage scope="order" scene="withheld" /> };
export const AuthorRestoredOrder: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'As a team editor, swap positions 1 and 2 and save. Switch tabs and return once to see the same saved pair. On the second return the author has restored the original order. Read the current order to see the two chapters without the previous confirmation.',
      },
    },
  },
  render: () => <HandoffPage scope="order" scene="restored" />,
};
export const ChangedGroup: Story = { render: () => <HandoffPage scope="order" scene="changed" /> };
export const LostReply: Story = { render: () => <HandoffPage scope="order" scene="interrupted" /> };
export const RemovedBeforeSave: Story = { render: () => <HandoffPage scope="order" scene="revoked" /> };
export const RejoinedBeforeRetry: Story = { render: () => <HandoffPage scope="order" scene="rejoined" /> };
