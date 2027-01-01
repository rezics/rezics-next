import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { lastLine } from '../post-section-article';
import { openConversationTool, openPostDetails } from '../post-details-interaction';
import { getLocale } from '../../../paraglide/runtime.js';
import { ThreadReadingPreview } from './thread-reading-preview';
import { thread } from '../../../kernel/recorded/thread.json';
import { posts } from '../../../kernel/recorded/thread-posts.json';
import owned from '../../../kernel/recorded/thread-owned.json';
import subject from '../../../kernel/recorded/subject.json';
import historyThread from '../../../kernel/recorded/thread-history-thread.json';
import historyRealm from '../../../kernel/recorded/thread-history-realm.json';
import { mountedReplyEditor, replyParentLink } from './reply-editor-interaction';
import { PageStory, pagePaths } from '../../page';
import { PresencePreview } from '../../../presence';
import { discussionControls, replyingSample, type DiscussionCounts } from '../../support/presence';

const meta = {
  title: 'Community/Threads/Thread Reading States',
  id: 'pages-community-thread-reading',
  component: ThreadReadingPreview,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ThreadReadingPreview>;
export default meta;
type Story = StoryObj<typeof meta>;

async function populatedReading({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  await canvas.findByRole('heading', { level: 1, name: thread.title });
  const postsHeading = await canvas.findByRole('heading', { level: 2, name: m.thread_posts_heading() });
  await expect(postsHeading).toHaveAttribute('data-content-item-slot', 'title');
  await expect(canvasElement.querySelectorAll('[data-slot="content-item-frame"]').length).toBeGreaterThan(0);
  const opening = canvasElement.querySelector<HTMLElement>(`#post-${thread.firstPost.id}`)!;
  await expect(await within(opening).findByText(m.thread_post_edited())).toBeVisible();
  const labels = subject.subject.labels as Record<string, string>;
  await canvas.findByRole('link', { name: labels[getLocale()] ?? labels.en! });
  await canvas.findByRole('heading', { level: 2, name: 'Flight notes' });
  // Hydrating the member visit can replace the public document between the two reads.
  await waitFor(() => {
    const rows = canvas.getAllByRole('listitem');
    const note = canvas.getByText('Watch the baobabs');
    const asteroid = canvas.getByRole('link', { name: 'The asteroid' });
    expect(rows.some((item) => item.contains(note))).toBe(true);
    expect(rows.some((item) => item.contains(asteroid))).toBe(true);
    expect(canvas.getByRole('button', { name: m.thread_reveal_spoiler() })).toBeVisible();
  });
  return canvas;
}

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
        <ThreadReadingPreview />
      </PresencePreview>
    );
  },
};

export const Populated: Story = {
  play: async (context) => {
    const canvas = await populatedReading(context);
    await expect(await canvas.findByRole('button', { name: m.thread_reply_placeholder() })).toBeEnabled();
  },
};
export const InteractivePost: Story = {
  args: { state: 'interactive' },
  parameters: { admitted: ['interactive_post.admission'] },
  play: async (context) => {
    await Populated.play!(context);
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
    await Populated.play!(context);
    await expect(context.canvasElement.querySelector('[data-slot="interactive-player"]')).toBeNull();
  },
};
export const LongDocument: Story = {
  args: { state: 'long-document', visitor: 'Signed Out' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(lastLine);
    const frames = canvasElement.querySelectorAll('[data-slot="content-item-frame"]');
    await expect(frames.length).toBeGreaterThan(0);
    const document = canvasElement.querySelector('[data-slot="document-body"]');
    await expect(document).not.toBeNull();
    await expect(document?.className).not.toContain('line-clamp');

    // Repeat from the reader itself to catch a stale return to the previous visit's offscreen link.
    for (const label of ['Notes', 'Harbour']) {
      const heading = canvas.getByRole('heading', { name: label, level: 2 });
      await userEvent.click(canvas.getByRole('button', { name: m.post_sections_title() }));
      const outline = await screen.findByRole('navigation', { name: m.post_sections_title() });
      await userEvent.click(within(outline).getByRole('button', { name: m.post_sections_entry({ level: 2, label }) }));
      await waitFor(() => expect(heading).toHaveFocus());
      if (label === 'Notes') {
        await userEvent.tab();
        await expect(canvas.getByRole('link', { name: 'field notebook' })).toHaveFocus();
      }
      await userEvent.click(canvas.getByRole('button', { name: m.post_sections_return() }));
      await expect(heading.closest('[data-slot="post-reading-body"]')).toHaveFocus();
    }
  },
};
export const SignedOut: Story = {
  args: { visitor: 'Signed Out' },
  play: async (context) => {
    const canvas = await populatedReading(context);
    const reply = await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
    await userEvent.click(reply);
    const dialog = await screen.findByRole('dialog', { name: m.thread_reply_placeholder() });
    const invite = within(dialog).getByRole('link', { name: m.account_sign_in() });
    const destination = new URL(invite.getAttribute('href')!, window.location.href).searchParams.get('return_to');
    await expect(destination).toContain('/' + thread.id + '/');
    await expect(destination).toMatch(/#reply$/);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(reply).toHaveFocus());
    await expect(canvas.queryByRole('textbox', { name: m.thread_reply_label() })).toBeNull();
  },
};
export const Community: Story = { args: { state: 'community' } };
export const ExistingReplyRelationship: Story = {
  args: { state: 'existing-reply', visitor: 'Signed Out' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    const first = await waitFor(() => {
      const row = canvasElement.querySelector<HTMLElement>('[data-reply-id]');
      expect(row).toBeTruthy();
      return row!;
    });
    await openConversationTool(first);
    const parent = await canvas.findByRole('link', {
      name: (name) => name.startsWith(m.thread_branch_position({ position: 1 })),
    });
    await expect(parent).toBeVisible();
    await expect(parent).toHaveAttribute('href', `#post-${owned.thread.firstPost.id}`);
    await expect(canvasElement.querySelector(`#post-${owned.thread.firstPost.id}`)).toBeVisible();
  },
};
const selectedReply = 'The relationship matters as much as the journey.';

async function selectParent({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
  const parentId = posts[1]!.id;
  const parent = canvasElement.querySelector<HTMLElement>(`#post-${parentId}`)!;
  const reply = await within(parent).findByRole('button', { name: m.thread_reply_to_post() });
  await waitFor(() => expect(reply).toBeEnabled());
  await userEvent.click(reply);
  const editor = await mountedReplyEditor(canvas);
  await waitFor(() => expect(editor).toHaveFocus());
  const composer = canvas.getByRole('region', { name: m.thread_reply_label() });
  const phone = canvasElement.ownerDocument.defaultView!.matchMedia('(max-width: 767px)').matches;
  if (phone) {
    await expect(composer.closest('[data-reply-dock]')).toHaveStyle({ position: 'fixed' });
  } else {
    await expect(parent.closest('[data-slot="conversation-reply"]')?.nextElementSibling).toContainElement(composer);
  }
  await within(composer).findByRole('button', { name: m.thread_reply_cancel_target() });
  await userEvent.keyboard(selectedReply);
  // Blur flushes the native snapshot before changing the destination or another query render.
  await userEvent.tab();
  await waitFor(() => expect(within(composer).getByRole('button', { name: m.thread_write_send() })).toBeEnabled());
  await expect(await mountedReplyEditor(canvas)).toBe(editor);
  await expect(editor).toHaveTextContent(selectedReply);
  await expect(within(composer).getByRole('button', { name: m.thread_reply_cancel_target() })).toBeVisible();
  await expect(within(composer).getByRole('link', { name: replyParentLink })).toHaveAttribute(
    'href',
    `#post-${parentId}`,
  );
  await expect(canvas.getAllByRole('textbox', { name: m.thread_reply_label() })).toHaveLength(1);
  return { canvas, editor, composer, reply, phone };
}
export const SelectedParent: Story = {
  tags: ['interaction'],
  play: async (context) => {
    await selectParent(context);
  },
};
export const CancelledParent: Story = {
  name: 'Minimize, resume and switch to the thread',
  tags: ['interaction'],
  play: async (context) => {
    const { canvas, editor, composer, reply, phone } = await selectParent(context);
    const send = within(composer).getByRole('button', { name: m.thread_write_send() });
    if (!phone) await expect(canvas.getByRole('button', { name: m.conversation_jump_reply() })).toBeVisible();
    within(composer).getByRole('button', { name: m.thread_reply_minimize(), exact: true }).focus();
    await userEvent.keyboard('{Enter}');
    const resume = canvas.getByRole('button', { name: m.conversation_resume_reply() });
    await expect(phone ? resume : reply).toHaveFocus();
    await expect(canvas.queryByRole('textbox', { name: m.thread_reply_label() })).toBeNull();
    await userEvent.click(resume);
    await waitFor(() => expect(editor).toHaveFocus());
    await expect(editor).toHaveTextContent(selectedReply);
    await expect(within(composer).getByRole('link', { name: replyParentLink })).toHaveAttribute(
      'href',
      `#post-${posts[1]!.id}`,
    );
    canvas.getByRole('button', { name: m.thread_reply_cancel_target() }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(editor).toHaveFocus());
    await expect(await mountedReplyEditor(canvas)).toBe(editor);
    await expect(editor).toHaveTextContent(selectedReply);
    await expect(canvas.queryByRole('button', { name: m.thread_reply_cancel_target() })).toBeNull();
    await expect(within(composer).queryByRole('link', { name: replyParentLink })).toBeNull();
    await expect(send).toHaveAccessibleDescription(`${m.thread_reply_to_discussion()} · ${thread.title}`);
    await expect(canvas.getAllByRole('textbox', { name: m.thread_reply_label() })).toHaveLength(1);
  },
};
export const DeletedPost: Story = {
  args: { state: 'deleted' },
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const tombstone = await canvas.findByText(m.thread_post_deleted());
    const item = tombstone.closest('li');
    await expect(item).not.toBeNull();
    await expect(item?.querySelector('[data-slot="document-body"]')).toBeNull();
  },
};
export const DeletedOrganization: Story = {
  args: { state: 'deleted-organization', visitor: 'Signed Out' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: owned.thread.title });
    await canvas.findByRole('heading', { level: 2, name: 'Watering plan' });
    const bylines = await canvas.findAllByText(m.thread_author_deleted_organization());
    for (const byline of bylines) await expect(byline).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.thread_author_deleted_organization() })).toBeNull();
  },
};
export const WithheldPost: Story = {
  args: { state: 'withheld' },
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
  args: { state: 'own' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
    await userEvent.click(
      await canvas.findByRole('button', { name: `${m.thread_content_more_actions()}: ${owned.thread.title}` }),
    );
    await userEvent.click(await screen.findByText(m.thread_content_edit(), { exact: true }));
    await expect(await canvas.findByRole('button', { name: m.thread_edit_save() })).toBeVisible();
  },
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
  render: () => <PageStory visitor="Signed Out" path={pagePaths['thread-history']} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: historyThread.thread.title });
    await canvas.findByRole('link', { name: historyRealm.realm.title });
    const details = await openPostDetails(canvasElement);
    await userEvent.click(await details.findByRole('button', { name: m.thread_history_show() }));
    const history = within(await details.findByRole('region', { name: m.thread_history_heading() }));
    const versions = await history.findByRole('list', { name: m.thread_history_heading() });
    await expect(versions.children).toHaveLength(2);
    const inspect = (number: string) => history.getByRole('button', { name: m.revision_history_inspect({ number }) });
    await userEvent.click(inspect('1'));
    const first = within(await history.findByRole('region', { name: m.revision_history_inspector({ number: '1' }) }));
    await expect(first.getByText('The first words stay visible.')).toBeVisible();
    await expect(first.getByRole('link', { name: 'An example link' })).toBeVisible();
    await expect(first.getByText('const saved = true;')).toBeVisible();
    await userEvent.click(first.getByText(m.thread_provenance_heading(), { selector: 'summary' }));
    await expect(first.getByRole('complementary', { name: m.post_history_recorded_context() })).toBeVisible();
    await expect(versions.children[0]).toHaveTextContent('LicenseRef-rezics-terms');

    await userEvent.click(inspect('2'));
    const second = within(await history.findByRole('region', { name: m.revision_history_inspector({ number: '2' }) }));
    await expect(second.getByText('The current version adds this sentence.')).toBeVisible();
    await expect(history.queryByRole('region', { name: m.revision_history_inspector({ number: '1' }) })).toBeNull();
  },
};
export const HistoryRetry: Story = {
  tags: ['interaction'],
  args: { visitor: 'Signed Out' },
  play: async ({ canvasElement }) => {
    const details = await openPostDetails(canvasElement);
    await userEvent.click(await details.findByRole('button', { name: m.thread_history_show() }));
    const history = within(await details.findByRole('region', { name: m.thread_history_heading() }));
    // This thread has no recorded history endpoint; an explicit retry must remain honestly unavailable.
    await history.findByText(m.thread_history_unavailable());
    await userEvent.click(await history.findByRole('button', { name: m.exact_revision_retry() }));
    await waitFor(() => expect(history.getByRole('button', { name: m.exact_revision_retry() })).toBeEnabled());
    await expect(history.getByText(m.thread_history_unavailable())).toBeVisible();
    await expect(history.queryByRole('list', { name: m.thread_history_heading() })).toBeNull();
  },
};
export const Report: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: `${m.report_more()}: ${thread.title}` }));
    await userEvent.click(await screen.findByText(m.report_action(), { exact: true }));
    await expect(await screen.findByRole('dialog', { name: m.report_title() })).toBeVisible();
  },
};
export const Loading: Story = { args: { state: 'loading' } };
export const Unavailable: Story = { args: { state: 'unavailable' } };
export const CurrentDenial: Story = { args: { state: 'denied' } };

export const RestorablePost: Story = {
  args: { state: 'restorable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.thread_post_restore() })).toBeVisible();
    await expect(canvasElement.querySelector('time[datetime="2026-11-23T03:04:05.000Z"]')).toBeVisible();
  },
};
