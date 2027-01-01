import { openConversationTool } from '../post-details-interaction';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ReactNode } from 'react';
import { PresencePreview } from '../../../presence';
import { discussionControls, replyingSample, type DiscussionCounts } from '../../support/presence';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { isPublicationScopeId } from '../../../threads/publication-scope';
import { exactRevisionHref, isExactRevisionCitation } from '../../../threads/exact-revision-href';
import { mountedReplyEditor, replyParentLink } from './reply-editor-interaction';
import {
  concludeDiscussion,
  prepareReplyAccess,
  prepareSharedRanking,
  sharedRanking,
  prepareDiscussionPosition,
  conversationDiscussion,
  conversationDiscussionReplies,
  conversationFailure,
  conversationLong,
  conversationSpoilers,
  conversationPageSize,
  expiredDiscussionCursor,
  conversationReview,
  conversationThreadCursor,
  conversationUntitled,
  interruptReplyContinuation,
  interruptReplyCount,
  interruptVote,
  discussionReaderId,
  largeConversationThread,
  largeThreadReplyCount,
  globalBoardRow,
  missingDiscussionId,
  questionReplies,
  questionThread,
  prepareReplyRecovery,
  resetConversationExamples,
  resetQuestionExamples,
  seedAcceptedQuestionAnswer,
  changeAnswerBeforeCommand,
} from '../../../kernel/fake/board-conversation';
import { boardReturnHref, boardFragment } from '../../../threads/subject-boards/board-source';
import { threadHref, threadLocation } from '../../../threads/thread-href';
import { websiteSignInHref } from '../../../session/return-target';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  interruptFavoriteStatus,
  placementCount,
  prepareFavoriteChoices,
  readingGroupTitle,
  savedDiscussionEntries,
} from '../../../kernel/fake/favorite-defaults';
import { prepareLikes } from '../../../kernel/fake/like-choice';
import { PageStory } from '../../page';

const meta = {
  title: 'Community/Threads/Thread Page',
  id: 'pages-community-thread-conversation',
  component: PageStory,
  beforeEach: resetConversationExamples,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Read a conversation as a visitor or participant. The question examples distinguish the selected revision from the live reply. Interaction entries exercise keyboard jumps, return and the existing reply editor.',
      },
    },
  },
  args: { visitor: 'Signed In', credentialMode: 'session', path: threadHref(conversationDiscussion) },
} satisfies Meta<typeof PageStory>;
export default meta;
type Story = StoryObj<typeof meta>;

const participant = { accountId: discussionReaderId, prepareSessionOnEntry: true };
function voteRecovery(when: 'before' | 'after') {
  return {
    ...participant,
    prepareFixture() {
      const release = prepareStoryServerRequests();
      const clear = interruptVote(when);
      return () => {
        clear();
        release();
      };
    },
  };
}

export const VoteReplyLost: Story = {
  args: voteRecovery('after'),
  parameters: {
    docs: {
      description: {
        story:
          'Upvote the opening. The response is lost after recording the vote. The selected arrow should remain without a second click.',
      },
    },
  },
};
export const VoteInterrupted: Story = {
  args: voteRecovery('before'),
  parameters: {
    docs: {
      description: {
        story:
          'Upvote the opening. The first change never lands. The observed slot is still empty. Retry the original change once.',
      },
    },
  },
};

const favoriteControls = {
  admitted: [
    'content_favorite.list',
    'content_favorite.states',
    'content_favorite.save',
    'content_favorite.update',
    'content_favorite.remove',
    'collections',
    'personal_library',
  ],
};

const participantWithSaves = {
  parameters: favoriteControls,
  args: {
    ...participant,
    prepareFixture() {
      const release = prepareStoryServerRequests();
      const clear = prepareFavoriteChoices(conversationDiscussion.id);
      return () => {
        clear();
        release();
      };
    },
  },
};
function recoveryExample(outcome: 'lost' | 'conflict') {
  return {
    ...participant,
    accountId: conversationDiscussionReplies[0]!.authorId,
    prepareFixture() {
      const release = prepareStoryServerRequests();
      const clear = prepareReplyRecovery(outcome);
      return () => {
        clear();
        release();
      };
    },
  };
}
export const RestoreLost: Story = {
  args: recoveryExample('lost'),
};
export const RestoreConflict: Story = {
  args: recoveryExample('conflict'),
};

export const CheckRestore: Story = {
  ...RestoreLost,
  tags: ['interaction', '!dev'],
  play: async ({ canvas, canvasElement }) => {
    const restore = await canvas.findByRole('button', { name: m.thread_post_restore() });
    restore.focus();
    await userEvent.keyboard('{Enter}');
    const current = () => canvasElement.querySelector('#post-' + conversationDiscussionReplies[0]!.id);
    await waitFor(() => expect(current()).toHaveTextContent('The pause before the fox answers'));
    await waitFor(() => expect(current()).toHaveFocus());
    await expect(canvas.queryByRole('button', { name: m.thread_post_refresh() })).toBeNull();
  },
};

export const PopulatedDiscussion: Story = {
  ...participantWithSaves,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('heading', { level: 1, name: conversationDiscussion.title! }, { timeout: 15_000 });
    const firstReply = `#post-${conversationDiscussionReplies[0]!.id}`;
    await waitFor(() => expect(canvasElement.querySelector(firstReply)).toBeVisible());
  },
};

// Follow your reply to its parent. Each menu keeps the corresponding post as its Paths destination.
export const ReplyChain: Story = {
  ...participantWithSaves,
  tags: ['!dev', 'interaction'],
  args: { ...participantWithSaves.args, accountId: conversationDiscussionReplies[1]!.authorId },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const parent = conversationDiscussionReplies[0]!;
    const reply = conversationDiscussionReplies[1]!;
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`#post-${id}`)!;
    const more = (id: string) => {
      const label = id === reply.id ? m.thread_content_more_actions() : m.report_more();
      return within(row(id)).getByRole('button', { name: (name) => name.startsWith(label) });
    };
    async function inspect(id: string) {
      await userEvent.click(more(id));
      const { chain, manage } = await waitFor(() => {
        const dropdown = page.queryByRole('menu');
        const menu = within(dropdown ?? page.getByRole('dialog'));
        const chain = menu.getByRole(dropdown ? 'menuitem' : 'button', { name: m.conversation_show_reply_chain() });
        const manage = menu.getByRole(dropdown ? 'menuitem' : 'link', { name: m.paths_open_manager() });
        expect(chain).toBeVisible();
        expect(manage).toBeVisible();
        return { chain, manage };
      });
      await expect(chain).toHaveTextContent(m.conversation_show_reply_chain());
      await expect(chain).not.toHaveAttribute('href');
      await expect(manage).toHaveTextContent(m.paths_open_manager());
      await expect(manage).toHaveAttribute('href', `/${getLocale()}/my/paths?family=post&targetId=${id}`);
      return chain;
    }
    await waitFor(() => expect(row(reply.id)).toBeVisible());
    const chain = await inspect(reply.id);
    await waitFor(() => expect(page.getByText(m.thread_content_edit())).toBeVisible());
    await userEvent.click(chain);
    const link = await page.findByRole('link', {
      name: (name) => name.startsWith(m.thread_branch_position({ position: 2 })),
    });
    await userEvent.click(link);
    await waitFor(() => expect(row(parent.id)).toHaveFocus());
    await inspect(parent.id);
    await expect(page.queryByText(m.thread_content_edit())).toBeNull();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(canvas.getByRole('button', { name: m.thread_branch_return({ position: 3 }) }));
    await waitFor(() => expect(more(reply.id)).toHaveFocus());
  },
};

export const InterruptedCollectionChoice: Story = {
  name: 'Public collection selected above its private namesake',
  parameters: {
    ...favoriteControls,
    docs: {
      description: {
        story:
          'At phone390, return to the checked public collection or cancel while its private namesake is in view. Like visibility is independent.',
      },
    },
  },
  args: {
    ...participant,
    prepareFixture() {
      const clear = participantWithSaves.args.prepareFixture();
      const resetLikes = prepareLikes(false, discussionReaderId);
      return () => {
        resetLikes();
        clear();
      };
    },
  },
  play: async ({ canvasElement }) => {
    const reply = await waitFor(() => {
      const row = canvasElement.querySelector<HTMLElement>('#post-' + conversationDiscussionReplies[0]!.id);
      if (!row) throw new Error('Waiting for the reply');
      return row;
    });
    await openConversationTool(reply, m.favorites_save_to());
    const page = within(canvasElement.ownerDocument.body);
    const dialog = within(await page.findByRole('dialog', { name: m.favorites_save_to() }));
    const choice = await dialog.findByRole('radio', { name: readingGroupTitle + ' ' + m.library_visibility_public() });
    await userEvent.click(choice);
    dialog.getAllByRole('radio').at(-1)!.scrollIntoView({ block: 'nearest' });
    const namesake = await dialog.findByRole('radio', {
      name: readingGroupTitle + ' ' + m.library_visibility_private(),
    });
    namesake.scrollIntoView({ block: 'nearest' });
    await expect(choice).toBeChecked();
    await expect(namesake).not.toBeChecked();
    await expect(await dialog.findByText(m.like_visibility())).toBeVisible();
    await expect(dialog.getByRole('button', { name: m.library_subject_add_public() })).toHaveAccessibleDescription(
      new RegExp(readingGroupTitle),
    );
    await expect(placementCount()).toBe(0);
  },
};
export const CheckWatchOptions: Story = {
  tags: ['interaction'],
  args: participant,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const portal = within(canvasElement.ownerDocument.body);
    const bell = await canvas.findByRole('button', { name: m.thread_reply_notifications() });
    bell.focus();
    await userEvent.keyboard('{Enter}');
    const watch = await portal.findByRole('button', { name: m.thread_watch_watch() });
    watch.focus();
    await userEvent.keyboard('{Enter}');
    await expect(portal.queryByRole('button', { name: m.thread_watch_refresh_advice() })).toBeNull();
    const stop = await portal.findByRole('button', { name: m.thread_watch_stop() });
    await waitFor(() => expect(stop).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(bell).toHaveFocus());
  },
};

export const ReplyDenied: Story = {
  args: participant,
  beforeEach: () => prepareReplyAccess('denied'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.thread_reading_reply_denied())).toBeVisible();
    await expect(canvas.queryByText(m.gaplock_locked())).toBeNull();
    await expect(canvas.queryByRole('textbox', { name: m.thread_reply_label() })).toBeNull();
  },
};

export const CheckReplyAccess: Story = {
  args: participant,
  beforeEach: () => prepareReplyAccess('interrupted'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.thread_reply_placeholder() })).toBeEnabled();
    await expect(canvas.queryByText(m.thread_reading_participation_unavailable())).toBeNull();
  },
};

export const InterruptedTwice: Story = {
  args: participant,
  beforeEach: () => prepareReplyAccess('interrupted-again'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.thread_reading_participation_unavailable())).toBeVisible();
    const refresh = canvas.getByRole('button', { name: m.thread_answer_refresh() });
    refresh.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('button', { name: m.thread_reply_placeholder() })).toBeEnabled();
    await expect(canvas.queryByText(m.thread_reading_participation_unavailable())).toBeNull();
  },
};

export const ReopenReplies: Story = {
  args: participant,
  beforeEach: () => prepareReplyAccess('managed'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.gaplock_manage() }));
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.gaplock_manage() }),
    );
    await userEvent.click(dialog.getByText(m.gaplock_reopen()));
    await userEvent.click(dialog.getByRole('button', { name: m.gaplock_review() }));
    dialog.getByRole('button', { name: m.gaplock_reopen() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('button', { name: m.thread_reply_placeholder() })).toBeEnabled();
    await waitFor(() => expect(canvas.getByRole('button', { name: m.gaplock_lock() })).toHaveFocus());
    await expect(canvas.queryByRole('button', { name: m.thread_answer_refresh() })).toBeNull();
  },
};

export const ReadingSpoilers: Story = {
  args: { visitor: 'Signed Out', credentialMode: 'anonymous', path: threadHref(conversationSpoilers) },
};
export const SpoilerReferenceReturn: Story = {
  ...ReadingSpoilers,
  tags: ['interaction'],
  async play({ canvasElement }) {
    const view = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const controls = () => view.getAllByRole('button', { name: m.thread_reveal_spoiler() });
    const references = await view.findByRole('button', { name: m.post_references_title() });
    const inspect = async () => {
      await userEvent.click(references);
      return within(await page.findByRole('navigation', { name: m.post_references_title() }));
    };
    await expect(controls()).toHaveLength(2);
    await expect(canvasElement).not.toHaveTextContent('harbour log');
    controls()[0]!.focus();
    await userEvent.keyboard(' ');
    const source = await view.findByRole('link', { name: 'harbour log' });
    await expect(controls()).toHaveLength(1);
    await expect(source.closest('.document-spoiler-revealed')).toHaveFocus();
    await userEvent.tab();
    await expect(source).toHaveFocus();
    const choose = m.post_references_entry({ number: 2, label: 'harbour log' });
    await userEvent.click((await inspect()).getByRole('button', { name: choose }));
    const detail = within(await page.findByRole('dialog'));
    await expect(detail.getByRole('link', { name: m.post_references_follow() })).toHaveAttribute(
      'href',
      source.getAttribute('href'),
    );
    await userEvent.click(detail.getByRole('button', { name: m.post_references_return() }));
    await waitFor(() => expect(source).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(controls()[0]).toHaveFocus());
    await expect(source).not.toBeInTheDocument();
    await expect(canvasElement).not.toHaveTextContent('harbour log');
    await expect((await inspect()).queryByRole('button', { name: choose })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(references).toHaveFocus());
  },
};
export const SavePost: Story = participantWithSaves;
let checks: ReturnType<typeof interruptFavoriteStatus>;
export const CheckSavedStatus: Story = {
  name: 'Check a failed discussion bookmark read',
  parameters: favoriteControls,
  args: {
    ...participant,
    prepareFixture() {
      const clear = participantWithSaves.args.prepareFixture();
      checks = interruptFavoriteStatus();
      return clear;
    },
  },
};
export const CheckThenSave: Story = {
  ...CheckSavedStatus,
  name: 'Retry a discussion read before saving the selected reply',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await within(canvasElement).findByRole(
      'heading',
      { level: 1, name: conversationDiscussion.title! },
      { timeout: 15_000 },
    );
    const opening = await waitFor(async () => {
      const opener = canvasElement.querySelector<HTMLElement>(
        '[data-slot="conversation-opening"] [data-slot="thread-save"]',
      );
      await expect(opener).toHaveAccessibleName(m.favorites_check_saved());
      return opener!;
    });
    await expect(opening).not.toHaveAttribute('aria-pressed');
    const post = conversationDiscussionReplies[0]!;
    const reply = canvasElement.querySelector<HTMLElement>('#post-' + post.id)!;
    checks.failures = 1;
    const more = await openConversationTool(reply, m.favorites_check_saved());
    const menuLabel = { selector: '[data-slot="menu-entry-label"]' };
    const retry = await page.findByText(m.favorites_check_saved_again(), menuLabel);
    expect(checks).toMatchObject({ batches: 2, singles: 0, writes: 0 });
    await userEvent.click(retry);
    const action = await page.findByText(m.favorites_save(), menuLabel);
    expect(checks).toMatchObject({ batches: 3, singles: 0, writes: 0 });
    await expect(opening).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(action);
    await waitFor(() =>
      expect(savedDiscussionEntries(conversationDiscussion.id)?.map(([id]) => id)).toEqual([post.id]),
    );
    await waitFor(() =>
      expect(canvasElement.ownerDocument.querySelector('[data-slot="toast-title"] bdi')).toHaveTextContent(
        'Jonas Lind',
      ),
    );
    await waitFor(() => expect(more).toHaveFocus());
    expect(checks).toMatchObject({ singles: 0, writes: 1 });
  },
};
export const VoteAndRead: Story = {
  tags: ['interaction'],
  args: participant,
  play: async ({ canvasElement }) => {
    const up = await waitFor(
      () => {
        const button = canvasElement.querySelector<HTMLButtonElement>(
          '[data-slot="conversation-opening"] [data-slot="reaction-vote-button"]',
        );
        if (!button || button.disabled) throw new Error('Waiting for voting');
        return button;
      },
      { timeout: 10000 },
    );
    await userEvent.click(up);
    await waitFor(() => {
      expect(up).toHaveAttribute('aria-pressed', 'true');
      expect(up.closest('[data-slot="reactions"]')).toHaveAttribute('aria-busy', 'false');
    });
    const jump = canvasElement.querySelector<HTMLElement>(
      '[data-slot="conversation-opening"] [data-slot="community-activity"]',
    )!;
    await expect(jump).toHaveTextContent(/^5\+$/);
    await expect(jump).toHaveAccessibleName(m.board_thread_replies_lower_bound({ count: '5' }));
    jump.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(canvasElement.querySelector(`#post-${conversationDiscussionReplies[0]!.id}`)).toHaveFocus(),
    );
    await userEvent.click(within(canvasElement).getByRole('button', { name: m.thread_branch_return({ position: 1 }) }));
    await expect(jump).toHaveFocus();
  },
};
export const LikedRecovery: Story = {
  parameters: favoriteControls,
  args: {
    ...participant,
    prepareFixture: () => prepareLikes(true, discussionReaderId, true),
  },
  play: async ({ canvasElement }) => {
    const opening = await waitFor(
      () => {
        const button = canvasElement.querySelector<HTMLButtonElement>(
          '[data-slot="conversation-opening"] button[data-slot="content-action-trigger"]',
        );
        if (!button) throw new Error('Waiting for opening post collection picker');
        return button;
      },
      { timeout: 10000 },
    );
    await userEvent.click(opening);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByText(m.favorites_save_to(), { exact: true }));
    // A passive read on mount would consume this failure before the chooser opened.
    await expect(await page.findByText(m.subject_reaction_recovery_failure())).toBeVisible();
  },
};
export const LockedParticipant: Story = { args: participant, beforeEach: concludeDiscussion };
export const MissingDiscussion: Story = {
  args: {
    visitor: 'Signed Out',
    credentialMode: 'anonymous',
    path: threadHref({ id: missingDiscussionId, title: null }),
  },
};
export const ExpiredContinuation: Story = {
  name: 'Restart an expired page of newest replies',
  args: {
    visitor: 'Signed Out',
    credentialMode: 'anonymous',
    path: `${threadHref(largeConversationThread)}?sort=new&cursor=${encodeURIComponent(expiredDiscussionCursor)}`,
  },
  play: async ({ canvas }) => {
    const restart = await canvas.findByRole('link', { name: m.thread_page_restart() });
    await expect(restart).toHaveAttribute('href', `/${getLocale()}/threads/${largeConversationThread.id}?sort=new`);
    await expect(canvas.queryByRole('link', { name: m.thread_write_retry() })).toBeNull();
  },
};
export const LockedDiscussion: Story = {
  args: { visitor: 'Signed Out', credentialMode: 'anonymous' },
  beforeEach: concludeDiscussion,
};
export const ReviewCitation: Story = { args: { ...participant, path: threadHref(conversationReview) } };
export const LongWriting: Story = {
  args: { ...participant, path: threadHref(conversationLong) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const entry = await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
    await expect(canvas.queryByRole('textbox', { name: m.thread_reply_label() })).toBeNull();
    await userEvent.click(entry);
    await mountedReplyEditor(canvas);
    await expect(canvas.queryByText(m.rw_discussion_no_replies())).toBeNull();
  },
};
export const SparseContinuation: Story = {
  args: {
    ...participant,
    path: `${threadHref(conversationDiscussion)}?cursor=${encodeURIComponent(conversationThreadCursor)}`,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.rw_discussion_no_replies());
    await expect(canvas.queryByRole('link', { name: m.rw_discussion_first_reply() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.thread_reading_position_restart() })).toHaveAttribute(
      'href',
      `/${getLocale()}${threadHref(conversationDiscussion)}`,
    );
  },
};
export const IndependentFailure: Story = {
  args: { ...participant, path: threadHref(conversationFailure) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.thread_reply_placeholder() })).toBeEnabled();
    await expect(canvas.getByText(m.board_thread_activity_unavailable())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.thread_activity_refresh_count() })).toBeEnabled();
    await expect(canvas.getByText(/The written description gives us enough/u)).toBeVisible();
    await expect(canvas.queryByText(m.rw_discussion_no_replies())).toBeNull();
  },
};

export const CheckReplyCount: Story = {
  name: 'Check the public count on a page with no visible replies',
  args: { ...participant, path: threadHref(conversationUntitled) },
  beforeEach: interruptReplyCount,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.thread_reply_placeholder() })).toBeEnabled();
    await expect(canvas.getByText(m.board_thread_activity_unavailable())).toBeVisible();
    await expect(canvas.getByText(m.rw_discussion_no_replies())).toBeVisible();
    await expect(canvas.queryByText(m.rwreplies_zero())).toBeNull();
  },
};
export const SignedOutDiscussion: Story = { args: { visitor: 'Signed Out', credentialMode: 'anonymous' } };

const publicParent = conversationDiscussionReplies[1]!;
const replyAddress = `${threadHref(conversationDiscussion)}?post=${publicParent.id}#reply`;

export const ReplyFromGuest: Story = {
  tags: ['interaction'],
  args: { visitor: 'Signed Out', credentialMode: 'anonymous' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const document = canvasElement.ownerDocument;
    await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
    const parent = document.getElementById(`post-${publicParent.id}`)!;
    const reply = within(parent).getByRole('button', { name: m.thread_reply_to_post() });
    reply.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await within(document.body).findByRole('dialog', { name: m.thread_reply_to_post() });
    await expect(dialog).toHaveTextContent(m.thread_branch_position({ position: 3 }));
    const login = within(dialog).getByRole('link', { name: m.account_sign_in() });
    const href = new URL(login.getAttribute('href')!, window.location.href);
    await expect(href.searchParams.get('return_to')).toBe(`/${getLocale()}${replyAddress}`);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(reply).toHaveFocus());
    await expect(canvas.queryByRole('textbox', { name: m.thread_reply_label() })).toBeNull();
  },
};

export const ReplyAfterSignIn: Story = {
  args: { ...participant, path: replyAddress },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const composer = await canvas.findByRole('region', { name: m.thread_reply_label() });
    const parent = await within(composer).findByRole('link', { name: replyParentLink });
    await expect(parent).toHaveAttribute('href', `#post-${publicParent.id}`);
    const editor = await mountedReplyEditor(canvas);
    await waitFor(() => expect(editor).toHaveFocus());
    await expect(within(composer).getByRole('button', { name: m.thread_write_send() })).toBeDisabled();
  },
};

const rankingPost = `${threadHref(largeConversationThread)}?post=${sharedRanking.postId}#post-${sharedRanking.postId}`;
const rankingReturn = boardReturnHref(rankingPost, { ...sharedRanking, action: 'rank' });
const rankingEntry = {
  ...participant,
  path: rankingReturn,
  prepareFixture: () => prepareSharedRanking('current'),
};
export const SharedRanking: Story = {
  args: { ...rankingEntry, path: rankingPost, visitor: 'Signed Out', credentialMode: 'anonymous' },
};
export const GuestRankSignIn: Story = {
  ...SharedRanking,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const buttons = await canvas.findAllByRole('button', { name: m.board_preview_remake() }, { timeout: 15_000 });
    await expect(buttons).toHaveLength(2);
    const rank = buttons[1]!;
    rank.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await page.findByRole('dialog', { name: m.board_preview_remake() });
    const login = within(dialog).getByRole('link', { name: m.account_sign_in() });
    const href = new URL(login.getAttribute('href')!, window.location.href);
    await expect(href.searchParams.get('return_to')).toBe(`/${getLocale()}${rankingReturn}`);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(rank).toHaveFocus());
    await expect(canvas.queryByRole('textbox', { name: m.thread_reply_label() })).toBeNull();
  },
};
export const OpeningRankings: Story = {
  args: {
    visitor: 'Signed Out',
    credentialMode: 'anonymous',
    path: threadHref(largeConversationThread),
    prepareFixture: () => prepareSharedRanking('opening'),
  },
};
export const RankAfterSignIn: Story = { args: rankingEntry };
export const RankingRevised: Story = {
  args: { ...rankingEntry, prepareFixture: () => prepareSharedRanking('revised') },
};
export const RankingWithdrawn: Story = {
  args: { ...rankingEntry, prepareFixture: () => prepareSharedRanking('withdrawn') },
};
export const LongRanking: Story = {
  args: { ...rankingEntry, prepareFixture: () => prepareSharedRanking('long') },
};

export const RankAndCompare: Story = {
  tags: ['!dev', 'interaction'],
  args: rankingEntry,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const buttons = await canvas.findAllByRole('button', { name: m.board_preview_remake() }, { timeout: 15_000 });
    await expect(buttons).toHaveLength(2);
    await expect(canvas.queryByRole('textbox', { name: m.thread_reply_label() })).toBeNull();
    await waitFor(() => expect(canvas.getAllByRole('button', { name: m.board_preview_remake() })[1]).toHaveFocus());
    const previous = canvasElement.querySelector<HTMLElement>('[data-reply-id]')!;
    await userEvent.click(within(previous).getByRole('button', { name: m.thread_reply_to_post() }));
    const draft = await mountedReplyEditor(canvas);
    await waitFor(() => expect(draft).toHaveFocus());
    const text = 'I kept the library copy.';
    await userEvent.keyboard(text);
    const destination = '#post-' + previous.dataset.replyId;
    await waitFor(() => expect(draft).toHaveTextContent(text));
    if (draft.closest('[data-reply-dock]')) {
      await userEvent.click(canvas.getByRole('button', { name: m.thread_reply_minimize(), exact: true }));
    }
    const rank = canvas.getAllByRole('button', { name: m.board_preview_remake() })[1]!;
    rank.scrollIntoView({ block: 'center' });
    await userEvent.click(rank);
    const work = within(
      await page.findByRole('dialog', { name: 'Which translation would you read aloud?' }, { timeout: 10_000 }),
    );
    await expect(work.queryByText('I like the short sentences.')).toBeNull();
    const candidate = m.board_layout_select({ cell: m.board_layout_pool(), number: 2, name: 'The Ferryman' });
    await userEvent.click(await work.findByRole('button', { name: candidate }));
    await userEvent.click(work.getByRole('button', { name: m.board_layout_place({ name: m.board_layout_ranked() }) }));
    await userEvent.click(work.getByRole('button', { name: m.board_rerank_compare() }));
    const comparison = await work.findByRole('table', { name: m.board_compare_title() });
    await expect(comparison).toHaveTextContent(m.board_rerank_yours());
    await expect(comparison).toHaveTextContent(m.board_compare_up({ count: 1 }));
    await userEvent.click(work.getByRole('button', { name: m.board_compare_differences() }));
    await expect(comparison).not.toHaveTextContent('Going Home');
    await expect(draft).toHaveTextContent(text);
    await expect(draft).not.toHaveTextContent('The Ferryman');
    await userEvent.click(work.getByRole('button', { name: m.board_rerank_add() }));
    const editor = await mountedReplyEditor(canvas);
    const href =
      window.location.origin +
      exactRevisionHref(sharedRanking, getLocale()) +
      boardFragment({ ...sharedRanking, threadId: largeConversationThread.id });
    await expect(editor).toHaveTextContent(text);
    const composer = canvas.getByRole('region', { name: m.thread_reply_label() });
    await expect(within(composer).getByRole('link', { name: replyParentLink })).toHaveAttribute('href', destination);
    await expect(editor.querySelector('a[href]')).toHaveAttribute('href', href);
    await expect(editor).toHaveTextContent('The Ferryman');
    await expect(editor).not.toHaveTextContent('I like the short sentences.');
  },
};

export const SaveAsGuest: Story = {
  ...SignedOutDiscussion,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    // The opening is a saveable post, independent of the discussion in Reader tools.
    for (const post of [conversationDiscussion.firstPost, conversationDiscussionReplies[0]!]) {
      const row = await waitFor(() => {
        const article = canvasElement.querySelector<HTMLElement>('#post-' + post.id);
        if (!article) throw new Error('Waiting for the post');
        return article;
      });
      const opening = post.id === conversationDiscussion.firstPost.id;
      const trigger = opening
        ? await within(row).findByRole('button', { name: m.favorites_save() })
        : await openConversationTool(row, m.favorites_save());
      if (opening) await userEvent.click(trigger);
      const dialog = within(
        await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.favorites_save() }),
      );
      const postAddress = threadLocation(getLocale(), conversationDiscussion, undefined, post.id);
      await expect(dialog.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
        'href',
        websiteSignInHref(postAddress),
      );
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(trigger).toHaveFocus());
    }
  },
};

function returningReader(scenario: Parameters<typeof prepareDiscussionPosition>[0]) {
  return {
    ...participant,
    path: threadHref(largeConversationThread),
    prepareFixture() {
      const release = prepareStoryServerRequests();
      const reset = prepareDiscussionPosition(scenario);
      const clearFavorites = prepareFavoriteChoices(largeConversationThread.id);
      return () => {
        clearFavorites();
        reset();
        release();
      };
    },
  };
}

export const LongDiscussionMember: Story = { parameters: favoriteControls, args: returningReader('empty') };
export const ResumeDiscussion: Story = { parameters: favoriteControls, args: returningReader('saved') };
export const LaterPage: Story = {
  tags: ['interaction'],
  parameters: favoriteControls,
  args: returningReader('saved'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const resume = await canvas.findByRole('link', { name: m.thread_reading_position_resume() });
    const locator = new URL(resume.getAttribute('href')!, window.location.href);
    await expect(locator.hash).toBe('#post-' + locator.searchParams.get('post'));
    resume.focus();
    await userEvent.keyboard('{Enter}');
    // The public row can mount before the new window's private position read completes.
    await waitFor(() => {
      const note = canvas.getByText('On the envelope. You can just make out the address under the postmark.');
      const destination = note.closest<HTMLElement>('[data-slot="post-reading-frame"]')!;
      expect(destination.id).toBe(locator.hash.slice(1));
      expect(destination).toHaveFocus();
      expect(within(destination).getByText(m.thread_reading_position_saved())).toBeVisible();
    });
    const repeat = await canvas.findByRole('link', { name: m.thread_reading_position_resume() });
    repeat.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement?.id).toBe(locator.hash.slice(1)));
  },
};
export const LostPosition: Story = { parameters: favoriteControls, args: returningReader('missing') };
export const RetryPosition: Story = {
  tags: ['interaction'],
  parameters: favoriteControls,
  args: returningReader('uncertain'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Wait for the admitted member window before opening its local path.
    await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
    const origin = canvasElement.querySelector<HTMLElement>(
      '[data-conversation-row="2"] [data-slot="post-reading-frame"]',
    )!;
    await openConversationTool(origin);
    const screen = within(canvasElement.ownerDocument.body);
    const save = await screen.findByRole('button', { name: m.thread_reading_position_save() });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await screen.findByText(m.thread_reading_position_unconfirmed());
    await userEvent.keyboard('{Escape}');
    await openConversationTool(
      canvasElement.querySelector<HTMLElement>('[data-conversation-row="3"] [data-reply-id]')!,
    );
    await screen.findByText(m.thread_reading_position_elsewhere());
    await userEvent.keyboard('{Escape}');
    await openConversationTool(origin);
    const retry = await screen.findByRole('button', { name: m.thread_watch_retry_exact() });
    await userEvent.click(retry);
    await screen.findByRole('button', { name: m.thread_reading_position_saved() });
    await userEvent.keyboard('{Escape}');
    const resume = await canvas.findByRole('link', { name: m.thread_reading_position_resume() });
    await expect(resume.getAttribute('href')).toContain('#' + origin.closest('[data-slot="post-reading-frame"]')!.id);
  },
};

// Admit the exact public reply or revision in a separate reader, leaving search and its position mounted.
function largeReplyDestination(path: string) {
  if (!path.startsWith(`/${getLocale()}/`)) return false;
  const post = new URL(path, window.location.origin).searchParams.get('post');
  return (
    (isPublicationScopeId(post) && path === threadLocation(getLocale(), largeConversationThread, undefined, post)) ||
    isExactRevisionCitation(window.location.origin + path, window.location.origin)
  );
}

function largeReplyTab(destination: URL) {
  const path = destination.pathname + destination.search + destination.hash;
  if (!largeReplyDestination(path)) return;
  const preview = new URL('iframe.html', window.location.href);
  preview.searchParams.set('viewMode', 'story');
  preview.searchParams.set('id', 'pages-community-thread-conversation--large-conversation');
  preview.searchParams.set('globals', 'locale:' + getLocale());
  preview.searchParams.set('reply', path);
  return preview;
}

export const LargeConversation: Story = {
  name: '237 replies',
  render: (args) => {
    const target = new URLSearchParams(window.location.search).get('reply');
    const path = target && largeReplyDestination(target) ? target : args.path;
    return <PageStory {...args} path={path} prepareSessionOnEntry previewNewTabs={largeReplyTab} />;
  },
  args: { path: threadHref(largeConversationThread), visitor: 'Signed Out', credentialMode: 'anonymous' },
  parameters: {
    docs: {
      description: {
        story: `Synthetic thread with ${largeThreadReplyCount} replies, multiple branch depths and continuous scrolling.`,
      },
    },
  },
  play: async ({ canvasElement }) => {
    const target = new URLSearchParams(window.location.search).get('reply');
    if (target && largeReplyDestination(target)) return;
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-conversation-part="reply"]')).toHaveLength(conversationPageSize),
    );
  },
};

// Advance the snapshot on the first edit without relying on timers or a live connection.
function ReplyArrival({ viewing, replying, children }: DiscussionCounts & { children: ReactNode }) {
  const [arrived, setArrived] = useState(false);
  const threadId = largeConversationThread.id;
  const latest = arrived ? globalBoardRow(largeConversationThread).activity.latestReply : undefined;
  return (
    <PresencePreview
      entries={[
        {
          topic: { kind: 'thread.viewing', threadId },
          value: {
            users: [],
            count: viewing,
            ...(latest ? { latestPostId: latest.postId, latestPostAt: latest.at } : { latestPostId: null }),
          },
        },
        {
          topic: { kind: 'thread.replying', threadId },
          value: replyingSample(replying),
        },
      ]}
    >
      <div
        className="contents"
        onInputCapture={(event) => {
          if (event.target instanceof HTMLElement && event.target.isContentEditable) setArrived(true);
        }}
      >
        {children}
      </div>
    </PresencePreview>
  );
}

const draftDiscussion = returningReader('empty');

export const NewReplyDuringDraft: StoryObj<DiscussionCounts> = {
  tags: ['interaction'],
  args: { viewing: 500, replying: 128 },
  argTypes: discussionControls,
  parameters: { ...favoriteControls, controls: { include: ['viewing', 'replying'] } },
  render: (counts) => (
    <ReplyArrival {...counts}>
      <PageStory visitor="Signed In" credentialMode="session" {...draftDiscussion} />
    </ReplyArrival>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.thread_reply_placeholder() }));
    const editor = await mountedReplyEditor(canvas);
    await waitFor(() => expect(editor).toHaveFocus());
    const draft = 'I kept the library copy.';
    await userEvent.keyboard(draft);
    await expect(editor).toHaveFocus();
    await expect(editor).toHaveTextContent(draft);
  },
};

export const ContinueReading: Story = {
  tags: ['interaction'],
  args: returningReader('empty'),
  parameters: favoriteControls,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const write = await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
    await userEvent.click(write);
    const editor = await mountedReplyEditor(canvas);
    await waitFor(() => expect(editor).toHaveFocus());
    const draft = 'I kept the library copy.';
    await userEvent.keyboard(draft);
    const replies = () => canvasElement.querySelectorAll<HTMLElement>('[data-reply-id]');
    const first = replies()[0]!;
    replies()[conversationPageSize - 1]!.scrollIntoView({ block: 'end' });
    await waitFor(() => expect(replies()).toHaveLength(conversationPageSize * 2), { timeout: 10000 });
    await expect(replies()[0]).toBe(first);
    await expect(canvasElement.querySelectorAll('[data-slot="conversation-opening"]')).toHaveLength(1);
    await expect(editor).toHaveFocus();
    await expect(await mountedReplyEditor(canvas)).toBe(editor);
    await expect(editor).toHaveTextContent(draft);

    interruptReplyContinuation();
    replies()[conversationPageSize * 2 - 1]!.scrollIntoView({ block: 'end' });
    const retry = await canvas.findByRole('button', { name: m.thread_replies_retry_more() });
    await expect(replies()).toHaveLength(conversationPageSize * 2);
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(replies()).toHaveLength(conversationPageSize * 3));
    await expect(replies()[conversationPageSize * 2]).toContainElement(canvasElement.ownerDocument.activeElement);
    await expect(await mountedReplyEditor(canvas)).toBe(editor);
    await expect(editor).toHaveTextContent(draft);
  },
};

function answered() {
  resetQuestionExamples();
  seedAcceptedQuestionAnswer(1);
  return resetQuestionExamples;
}

const chosen = questionReplies[1]!;
const guestQuestion = {
  visitor: 'Signed Out',
  credentialMode: 'anonymous',
  prepareSessionOnEntry: true,
  path: threadHref(questionThread),
  prepareFixture: answered,
} as const;

export const AcceptedAnswer: Story = {
  args: guestQuestion,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: m.rw_discussion_answer_jump() });
    const answer = canvasElement.querySelector<HTMLElement>('[data-slot="thread-accepted-answer"]')!;
    await expect(answer.querySelector('a')).toHaveAttribute(
      'href',
      exactRevisionHref({ postId: chosen.id, revisionId: chosen.revisionId }, getLocale()),
    );
    await expect(canvas.queryByRole('button', { name: m.thread_answer_clear() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.thread_answer_replace() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.thread_reply_placeholder() })).toBeNull();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

export const QuestionAuthor: Story = {
  args: { path: threadHref(questionThread), accountId: questionThread.authorId, prepareFixture: answered },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.thread_answer_clear() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.thread_answer_replace() })).toBeVisible();
  },
};

export const ChangedAnswer: Story = {
  args: {
    path: threadHref(questionThread),
    accountId: questionThread.authorId,
    prepareFixture: () => {
      answered();
      changeAnswerBeforeCommand();
      return resetQuestionExamples;
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const clear = await canvas.findByRole('button', { name: m.thread_answer_clear() });
    clear.focus();
    await userEvent.keyboard('{Enter}');
    const result = await canvas.findByText(m.thread_answer_stale());
    await waitFor(() => expect(result).toHaveFocus());
    const replacement = questionReplies[0]!;
    await expect(canvasElement.querySelector('[data-slot="thread-accepted-answer"] a')).toHaveAttribute(
      'href',
      exactRevisionHref({ postId: replacement.id, revisionId: replacement.revisionId }, getLocale()),
    );
    await expect(canvas.getByRole('button', { name: m.thread_answer_clear() })).toBeEnabled();
  },
};

export const WithheldAnswer: Story = {
  args: {
    ...guestQuestion,
    prepareFixture: () => {
      resetQuestionExamples();
      seedAcceptedQuestionAnswer(1, { concealed: true });
      return resetQuestionExamples;
    },
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1, name: questionThread.title! });
    await expect(canvasElement.querySelector('[data-slot="thread-accepted-answer"]')).toBeNull();
    await expect(canvasElement.querySelector(`#post-${chosen.id}`)).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="accepted-reply"]')).toBeNull();
  },
};

export const AnswerReturnInteraction: Story = {
  tags: ['interaction'],
  args: guestQuestion,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const jump = await canvas.findByRole('link', { name: m.rw_discussion_answer_jump() });
    await openConversationTool(
      canvasElement.querySelector<HTMLElement>('[data-slot="conversation-opening"]')!,
      m.conversation_scope(),
    );
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('button', {
        name: m.thread_branch_collapse({ count: 2 }),
      }),
    );
    await userEvent.keyboard('{Escape}');
    const target = canvasElement.querySelector<HTMLElement>(`#post-${chosen.id}`)!;
    await expect(target).not.toBeVisible();
    jump.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(target).toHaveFocus());
    await expect(
      target.closest('[data-conversation-row]')?.querySelector('[data-slot="accepted-reply"]'),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.thread_branch_return({ position: 1 }) }));
    await expect(jump).toHaveFocus();

    const activity = canvasElement.querySelector<HTMLElement>(
      '[data-slot="conversation-opening"] [data-slot="community-activity"]',
    )!;
    await expect(activity).toHaveAccessibleName(
      m.board_thread_replies({ count: new Intl.NumberFormat(getLocale()).format(questionReplies.length) }),
    );
    activity.focus();
    await userEvent.keyboard('{Enter}');
    const first = canvasElement.querySelector<HTMLElement>(`#post-${questionReplies[0]!.id}`)!;
    await waitFor(() => expect(first).toHaveFocus());
    const back = canvas.getByRole('navigation', { name: m.thread_branch_return_navigation() });
    const controls = first
      .closest('[data-conversation-row]')!
      .querySelector('[data-slot="conversation-row-controls"]')!;
    await waitFor(() =>
      expect(controls.getBoundingClientRect().top).toBeGreaterThanOrEqual(back.getBoundingClientRect().bottom),
    );
    await userEvent.click(within(back).getByRole('button', { name: m.thread_branch_return({ position: 1 }) }));
    await expect(activity).toHaveFocus();
  },
};

export const ResumeDraftInteraction: Story = {
  args: participant,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: m.thread_reply_placeholder() });
    const parent = conversationDiscussionReplies[0]!;
    const post = canvasElement.querySelector<HTMLElement>(`#post-${parent.id}`)!;
    await userEvent.click(within(post).getByRole('button', { name: m.thread_reply_to_post() }));
    const editor = await mountedReplyEditor(canvas);
    await waitFor(() => expect(editor).toHaveFocus());
    await userEvent.keyboard('I missed that pause until our second reading.');
    await userEvent.tab();
    const docked = editor.closest('[data-reply-dock]');
    if (docked) {
      await userEvent.click(
        within(editor.closest('#reply') as HTMLElement).getByRole('button', {
          name: m.thread_reply_minimize(),
          exact: true,
        }),
      );
    }
    const tools = within(canvasElement.querySelector<HTMLElement>('[data-slot="conversation-comments"]')!);
    const field = await canvas.findByRole('searchbox', { name: m.gapreplysearch_title() });
    await expect(tools.queryByRole('search', { name: m.gapreplysearch_title() })).toBeNull();
    await expect(tools.queryByRole('button', { name: m.gapreplysearch_title() })).toBeNull();
    const tree = post.closest('.conversation-tree')!;
    const postTop = () => post.getBoundingClientRect().top - tree.getBoundingClientRect().top;
    const before = postTop();
    await userEvent.click(field);
    await userEvent.keyboard('fox{Enter}');
    const matches = await canvas.findByRole('list', { name: m.gapreplysearch_title() });
    const [context, revision] = within(matches).getAllByRole('link');
    await expect(context).toHaveAttribute(
      'href',
      threadLocation(getLocale(), conversationDiscussion, undefined, parent.id),
    );
    await expect(context).toHaveAttribute('target', '_blank');
    await expect(revision).toHaveAttribute(
      'href',
      exactRevisionHref({ postId: parent.id, revisionId: parent.revisionId }, getLocale()),
    );
    await expect(postTop()).toBe(before);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(field).toHaveFocus());
    await expect(field).toHaveValue('');
    await expect(postTop()).toBe(before);
    await expect(matches).not.toBeInTheDocument();
    await openConversationTool(
      canvasElement.querySelector<HTMLElement>('[data-slot="conversation-opening"]')!,
      m.conversation_scope(),
    );
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('link', { name: m.rw_discussion_last_reply() }),
    );
    await waitFor(() =>
      expect(canvasElement.querySelector(`#post-${conversationDiscussionReplies.at(-1)!.id}`)).toHaveFocus(),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: docked ? m.conversation_resume_reply() : m.conversation_jump_reply() }),
    );
    await waitFor(() => expect(editor).toHaveFocus());
    await expect(editor).toHaveTextContent('I missed that pause');
    const composer = canvas.getByRole('region', { name: m.thread_reply_label() });
    await expect(within(composer).getByRole('link', { name: replyParentLink })).toHaveAttribute(
      'href',
      `#post-${parent.id}`,
    );
  },
};
