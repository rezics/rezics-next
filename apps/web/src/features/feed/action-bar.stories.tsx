import { useMemo } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, within } from 'storybook/test';
import { ThreadCardMenu, ThreadCardSave, FeedCardHeader } from './thread-card-menu';
import { FeedActionBar } from './action-bar';
import type { FeedReaction } from './vote-control';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

import { conversationDiscussion, conversationDiscussionReplies } from '../../kernel/fake/board-conversation';
import { threadLocation, threadCommentsHref } from '../../threads/thread-href';
import { documentText } from '@rezics/document';

const post = conversationDiscussionReplies[0]!;
const postHref = () => threadLocation(getLocale(), conversationDiscussion, undefined, post.id);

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
    title: conversationDiscussion.title ?? m.threads_untitled(),
    href: postHref(),
    reader: signedIn ? 'prepared-reader' : null,
    origin: { key: 'prepared', isCurrent: () => true },
  };
  const client = useMemo(() => {
    const value = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    value.setQueryData(
      ['session'],
      signedIn
        ? { state: 'signed-in', subject: 'prepared-reader', csrfToken: 'prepared-csrf' }
        : { state: 'signed-out', subject: null, csrfToken: null },
    );
    return value;
  }, [signedIn]);
  const reaction = useMemo<FeedReaction>(() => {
    let value: 'upvote' | 'downvote' | null = voted ? 'upvote' : null;
    return {
      target: { kind: 'post', id: post.id },
      counts: countInspection ? { upvote: 1234567890123, downvote: 1234567890130 } : { upvote: 8, downvote: 2 },
      value,
      preparedTransport: {
        change: async ({ data }) => {
          if (refused) return { ok: false as const, reason: 'forbidden' as const };
          value = data.kind === 'upvote' || data.kind === 'downvote' ? data.kind : null;
          return { ok: true as const };
        },
        read: async () => ({
          ok: true as const,
          counts: { upvote: value === 'upvote' ? 9 : 8, downvote: value === 'downvote' ? 3 : 2 },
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
            <h1 className="text-xl font-semibold">
              {long
                ? 'A very long discussion title about reading together, sharing observations and returning to a work across languages — 一起閱讀的討論'
                : card.title}
            </h1>
          </FeedCardHeader>
          <p>{documentText(post.body)}</p>
          <FeedActionBar
            locale={locale}
            title={card.title}
            href={card.href}
            signedIn={signedIn}
            reaction={unavailable ? undefined : reaction}
            {...(countInspection ? { replyCount: 987654321012 } : {})}
            reply={{
              href: countInspection ? threadCommentsHref(threadLocation(locale, conversationDiscussion)) : card.href,
              public: true,
            }}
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
    docs: {
      description: {
        component: 'Cast a vote, open the original reply or copy its address. Vote results are local to this example.',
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
    await expect(canvas.getByRole('link', { name: m.thread_posts_heading() })).toHaveAttribute('href', postHref());
    await expect(canvas.getByRole('button', { name: m.favorites_save() })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.report_more() }));
    await expect(await screen.findByText(m.thread_reading_share())).toBeVisible();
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
      await userEvent.click(canvas.getByRole('button', { name: m.report_more() }));
      await userEvent.click(await screen.findByText(m.thread_reading_share()));
      await expect(await canvas.findByText(m.report_copy_success())).toHaveTextContent(m.report_copy_success());
      await expect(copied).toBe(new URL(postHref(), location.origin).href);
      await expect(canvas.getByRole('button', { name: m.report_more() })).toBeEnabled();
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
    const menu = canvas.getByRole('button', { name: m.report_more() });
    menu.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await screen.findByText(m.thread_reading_share())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(menu).toHaveFocus();
  },
};
