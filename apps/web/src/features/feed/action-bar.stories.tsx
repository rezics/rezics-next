import { useLayoutEffect, useMemo } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { FeedCardHeader } from '@rezics/ui/feed-card';
import { ThreadCardMenu, ThreadCardSave } from './thread-card-menu';
import { FeedActionBar } from './action-bar';
import type { FeedReaction } from './vote-control';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

import { conversationDiscussion, conversationDiscussionReplies } from '../../kernel/fake/board-conversation';
import { prepareFavoriteChoices } from '../../kernel/fake/favorite-defaults';
import { likeVisit } from '../../stories/support/like-visit';
import { setStoryRequestContext, storySessionCsrfToken } from '../../../.storybook/react-start';
import { threadLocation, threadCommentsHref } from '../../threads/thread-href';
import { documentText } from '@rezics/document';

const post = conversationDiscussionReplies[0]!;
const longTitle =
  'A very long discussion title about reading together, sharing observations and returning to a work across languages — 一起閱讀的討論';
const cardTitle = () => conversationDiscussion.title ?? m.threads_untitled();
const postHref = () => threadLocation(getLocale(), conversationDiscussion, undefined, post.id);
const discussionHref = () => threadCommentsHref(threadLocation(getLocale(), conversationDiscussion));
const reader = likeVisit(false);

function PreparedCard({
  signedIn = true,
  voted = false,
  refused = false,
  long = false,
  unavailable = false,
  countInspection = false,
}: {
  signedIn?: boolean;
  voted?: boolean;
  refused?: boolean;
  long?: boolean;
  unavailable?: boolean;
  countInspection?: boolean;
}) {
  const locale = getLocale();
  const card = {
    threadId: conversationDiscussion.id,
    postId: post.id,
    title: long ? longTitle : cardTitle(),
    href: postHref(),
    reader: signedIn ? reader.accountId : null,
    origin: { key: 'prepared', isCurrent: () => true },
  };
  const client = useMemo(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }), []);
  useLayoutEffect(() => {
    setStoryRequestContext({
      visitor: signedIn ? 'Signed In' : 'Signed Out',
      accountId: signedIn ? reader.accountId : undefined,
      url: card.href,
    });
    const releaseReader = signedIn ? reader.prepareFixture() : undefined;
    const releaseFavorites = signedIn ? prepareFavoriteChoices(conversationDiscussion.id) : undefined;
    client.setQueryData(
      ['session'],
      signedIn
        ? { state: 'signed-in', subject: reader.accountId, csrfToken: storySessionCsrfToken() }
        : { state: 'signed-out', subject: null, csrfToken: null },
    );
    return () => {
      releaseFavorites?.();
      releaseReader?.();
      client.clear();
    };
  }, [card.href, client, signedIn]);
  const reaction = useMemo<FeedReaction>(() => {
    let value: 'upvote' | 'downvote' | null = voted ? 'upvote' : null;
    const counts = () => ({
      upvote: (countInspection ? 1234567890123 : 8) + Number(value === 'upvote'),
      downvote: (countInspection ? 1234567890130 : 2) + Number(value === 'downvote'),
    });
    return {
      target: { kind: 'post', id: post.id },
      counts: counts(),
      value,
      preparedTransport: {
        change: async ({ data }) => {
          if (refused) return { ok: false as const, reason: 'forbidden' as const };
          value = data.kind === 'upvote' || data.kind === 'downvote' ? data.kind : null;
          return { ok: true as const };
        },
        read: async () => ({
          ok: true as const,
          counts: counts(),
          value,
        }),
      },
    };
  }, [countInspection, voted, refused]);
  return (
    <QueryClientProvider client={client}>
      <main className="mx-auto max-w-3xl space-y-4 p-4">
        <article className="space-y-3 border-b border-border pb-4">
          <FeedCardHeader menu={<ThreadCardMenu {...card} shareHref={card.href} />}>
            <h1 className="text-xl font-semibold">{card.title}</h1>
          </FeedCardHeader>
          <p>{documentText(post.body)}</p>
          <FeedActionBar
            locale={locale}
            title={card.title}
            href={card.href}
            signedIn={signedIn}
            reaction={unavailable ? undefined : reaction}
            replyCount={countInspection ? 987654321012 : conversationDiscussionReplies.length}
            reply={{ href: discussionHref(), public: true }}
            layout="engagement"
          >
            <ThreadCardSave {...card} />
          </FeedActionBar>
        </article>
      </main>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Feeds/Items/Reaction Bar',
  id: 'patterns-feed-action-bar',
  component: PreparedCard,
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'content_favorite.states',
      'content_favorite.save',
      'content_favorite.remove',
      'collections',
      'personal_library',
    ],
    docs: {
      description: {
        component:
          'Vote on a post, read the discussion or save the post to a collection. Changes stay in this example.',
      },
    },
  },
} satisfies Meta<typeof PreparedCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SignedIn: Story = {};

export const VoteAndReplyInteraction: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: new RegExp(`^${m.reaction_upvote()}\\s`) }));
    await expect(canvas.getByRole('button', { name: new RegExp(`^${m.reaction_upvote()}\\s`) })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const count = new Intl.NumberFormat(getLocale(), { notation: 'compact' }).format(
      conversationDiscussionReplies.length,
    );
    await expect(canvas.getByRole('link', { name: m.board_thread_replies({ count }) })).toHaveAttribute(
      'href',
      discussionHref(),
    );
    await expect(await canvas.findByRole('button', { name: m.favorites_save() })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: `${m.report_more()}: ${cardTitle()}` }));
    await waitFor(() => expect(screen.getByText(m.thread_reading_share())).toBeVisible());
    await userEvent.keyboard('{Escape}');
  },
};
export const SignedOut: Story = {
  args: { signedIn: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: new RegExp(`^${m.reaction_upvote()}\\s`) })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(postHref())}`,
    );
    await expect(canvas.getByRole('link', { name: m.favorites_save() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(postHref())}`,
    );
    await expect(canvas.queryByRole('button', { name: m.report_action() })).toBeNull();
  },
};
export const Voted: Story = { args: { voted: true } };
export const UnavailableVotes: Story = { args: { unavailable: true } };
export const ExactCounts: Story = {
  args: { countInspection: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const upvoteCount = 1234567890123;
    const replyCount = 987654321012;
    await expect(
      canvas.getByRole('button', {
        name: `${m.reaction_upvote()} ${new Intl.NumberFormat(getLocale()).format(upvoteCount)}`,
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', {
        name: `${m.board_thread_replies({ count: new Intl.NumberFormat(getLocale(), { notation: 'compact' }).format(replyCount) })} (${new Intl.NumberFormat(getLocale()).format(replyCount)})`,
      }),
    ).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="vote-control"] output')).toHaveAttribute('aria-label', '-7');
  },
};

export const CopiedLink: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const share = Object.getOwnPropertyDescriptor(navigator, 'share');
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let copied = '';
    try {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (url: string) => {
            copied = url;
          },
        },
      });
      const canvas = within(canvasElement);
      await userEvent.click(canvas.getByRole('button', { name: `${m.report_more()}: ${cardTitle()}` }));
      await userEvent.click(await screen.findByText(m.thread_reading_share()));
      await expect(await canvas.findByText(m.report_copy_success())).toHaveTextContent(m.report_copy_success());
      await expect(copied).toBe(new URL(postHref(), location.origin).href);
      await expect(canvas.getByRole('button', { name: `${m.report_more()}: ${cardTitle()}` })).toBeEnabled();
    } finally {
      if (share) Object.defineProperty(navigator, 'share', share);
      else Reflect.deleteProperty(navigator, 'share');
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  },
};
export const Refused: Story = {
  tags: ['interaction'],
  args: { refused: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: new RegExp(`^${m.reaction_downvote()}\\s`) }));
    await expect(await canvas.findByText(m.reaction_forbidden())).toHaveTextContent(m.reaction_forbidden());
    await expect(canvas.getByRole('button', { name: new RegExp(`^${m.reaction_downvote()}\\s`) })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  },
};

export const LongStrings: Story = {
  args: { long: true },
};
export const KeyboardActions: Story = {
  tags: ['interaction'],
  args: { long: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const up = await canvas.findByRole('button', { name: new RegExp(`^${m.reaction_upvote()}\\s`) });
    up.focus();
    await userEvent.keyboard('{Enter}');
    await expect(up).toHaveAttribute('aria-pressed', 'true');
    const menu = () => canvas.getByRole('button', { name: `${m.report_more()}: ${longTitle}` });
    menu().focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByText(m.thread_reading_share())).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(menu()).toHaveFocus());
  },
};
