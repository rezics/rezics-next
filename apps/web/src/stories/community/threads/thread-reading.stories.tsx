import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import owned from '../../../kernel/recorded/thread-owned.json';
import { thread } from '../../../kernel/recorded/thread.json';
import { posts } from '../../../kernel/recorded/thread-posts.json';
import { PresencePreview } from '../../../presence';
import { discussionControls, replyingSample, type DiscussionCounts } from '../../support/presence';
import { ThreadReadingPreview } from './thread-reading-preview';
import * as Reading from './thread-reading-region.stories';

const meta = {
  ...Reading.default,
  tags: ['dev'],
  title: 'Community/Threads/Thread Reading States',
  id: 'pages-community-thread-reading',
  component: ThreadReadingPreview,
  args: { shell: true },
} satisfies Meta<typeof ThreadReadingPreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const LiveDiscussion: StoryObj<DiscussionCounts> = {
  args: { viewing: 128, replying: 16 },
  argTypes: discussionControls,
  parameters: { controls: { include: ['viewing', 'replying'] } },
  render: ({ viewing, replying }) => {
    const threadId = thread.id;
    return (
      <PresencePreview
        entries={[
          { topic: { kind: 'thread.viewing', threadId }, value: { users: [], count: viewing } },
          { topic: { kind: 'thread.replying', threadId }, value: replyingSample(replying) },
          {
            topic: { kind: 'thread.replying', threadId, parentId: posts[1]!.id },
            value: replyingSample(Math.ceil(replying / 2)),
          },
          {
            topic: { kind: 'post.editing', threadId, postId: posts[2]!.id },
            value: { users: [{ accountId: thread.authorId, name: 'Mira Okabe' }] },
          },
        ]}
      >
        <ThreadReadingPreview shell />
      </PresencePreview>
    );
  },
};
export const Populated: Story = {
  ...Reading.Populated,
  play: async (context) => Reading.Populated.play!(context),
};
export const InteractivePost: Story = {
  args: { state: 'interactive' },
  parameters: { admitted: ['interactive_post.admission'] },
  play: async (context) => {
    await Reading.Populated.play!(context);
    const canvas = within(context.canvasElement);
    const buttons = await canvas.findAllByRole('button', { name: m.interactive_player_open() });
    await expect(buttons).toHaveLength(2);
    await expect(context.canvasElement.querySelector('[data-slot="interactive-player"] iframe')).toBeNull();
  },
};
export const InteractivePostTextOnly: Story = {
  args: { state: 'interactive' },
  parameters: { admitted: [] },
  play: async (context) => {
    await Reading.Populated.play!(context);
    await expect(context.canvasElement.querySelector('[data-slot="interactive-player"]')).toBeNull();
  },
};
export const LongDocument: Story = {
  ...Reading.LongDocument,
  play: async (context) => Reading.LongDocument.play!(context),
};
export const SignedOut: Story = {
  ...Reading.SignedOut,
  play: async (context) => Reading.SignedOut.play!(context),
};
export const Community: Story = { ...Reading.Community };
export const ExistingReplyRelationship: Story = {
  ...Reading.ExistingReplyRelationship,
  play: async (context) => Reading.ExistingReplyRelationship.play!(context),
};
export const SelectedParent: Story = {
  tags: ['interaction'],
  ...Reading.SelectedParent,
  play: async (context) => Reading.SelectedParent.play!(context),
};
export const CancelledParent: Story = {
  tags: ['interaction'],
  ...Reading.CancelledParent,
  play: async (context) => Reading.CancelledParent.play!(context),
};
export const DeletedPost: Story = {
  ...Reading.DeletedPost,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const tombstone = await canvas.findByText(m.thread_post_deleted());
    const item = tombstone.closest('li');
    await expect(item).not.toBeNull();
    await expect(item?.querySelector('[data-slot="document-body"]')).toBeNull();
  },
};
export const DeletedOrganization: Story = {
  ...Reading.DeletedOrganization,
  play: async (context) => Reading.DeletedOrganization.play!(context),
};
export const WithheldPost: Story = {
  ...Reading.WithheldPost,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const tombstone = await canvas.findByText(m.thread_post_withheld());
    const item = tombstone.closest('li');
    await expect(item).not.toBeNull();
    await expect(item?.querySelector('[data-slot="document-body"]')).toBeNull();
  },
};
export const OwnEdit: Story = {
  tags: ['interaction'],
  ...Reading.OwnEdit,
  play: async (context) => Reading.OwnEdit.play!(context),
};
export const EditDiscardProtection: Story = {
  tags: ['interaction'],
  args: { state: 'own' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
    await userEvent.click(
      await canvas.findByRole('button', { name: `${m.thread_content_more_actions()}: ${owned.thread.title}` }),
    );
    await userEvent.click(await screen.findByText(m.thread_content_edit(), { exact: true }));
    const editor = await canvas.findByRole('textbox', { name: m.thread_reply_body_label() });
    await userEvent.click(editor);
    await userEvent.keyboard(' An edit that has not been saved.');
    await userEvent.click(await canvas.findByRole('button', { name: m.thread_edit_cancel() }));
    let dialog = await screen.findByRole('alertdialog', { name: m.thread_authoring_discard_title() });
    await expect(dialog).toHaveTextContent(m.thread_authoring_discard_unsaved());
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_stay() }));
    await expect(editor).toHaveTextContent('An edit that has not been saved.');
    await userEvent.click(await canvas.findByRole('button', { name: m.thread_edit_cancel() }));
    dialog = await screen.findByRole('alertdialog', { name: m.thread_authoring_discard_title() });
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_discard() }));
    await expect(canvas.queryByRole('textbox', { name: m.thread_reply_body_label() })).toBeNull();
  },
};
export const History: Story = {
  tags: ['interaction'],
  ...Reading.History,
  play: async (context) => Reading.History.play!(context),
};
export const HistoryRetry: Story = {
  tags: ['interaction'],
  ...Reading.HistoryRetry,
  play: async (context) => Reading.HistoryRetry.play!(context),
};
export const Report: Story = {
  tags: ['interaction'],
  ...Reading.Report,
  play: async (context) => Reading.Report.play!(context),
};
export const Loading: Story = { ...Reading.Loading };
export const Unavailable: Story = { ...Reading.Unavailable };
export const CurrentDenial: Story = { ...Reading.CurrentDenial };

export const RestorablePost: Story = {
  ...Reading.RestorablePost,
  play: async (context) => Reading.RestorablePost.play!(context),
};
