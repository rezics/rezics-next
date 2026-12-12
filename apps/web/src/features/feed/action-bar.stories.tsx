import { useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, within } from 'storybook/test';
import { ThreadCardMenu, ThreadCardSave, FeedCardHeader } from './thread-card-menu';
import { FeedActionBar } from './action-bar';
import type { FeedReaction } from './vote-control';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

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
    threadId: 'prepared',
    postId: 'prepared-post',
    title: 'Reading together',
    href: `/${locale}/threads/prepared/reading`,
    reader: signedIn ? 'prepared-reader' : null,
    origin: { key: 'prepared', isCurrent: () => true },
  };
  const [replies, setReplies] = useState(0);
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
      target: { kind: 'post', id: 'prepared-post' },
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
        <p role="note" className="text-sm text-muted-foreground">
          Prepared responses: illustrative vote receipts and unavailable feedback commands.
        </p>
        <article className="space-y-3 border-b border-border pb-4">
          <FeedCardHeader menu={<ThreadCardMenu {...card} shareHref={card.href} />}>
            <h1 className="text-xl font-semibold">
              {long
                ? 'A very long discussion title about reading together, sharing observations and returning to a work across languages — 一起閱讀的討論'
                : 'Reading together'}
            </h1>
          </FeedCardHeader>
          <p>What did you notice on the second reading?</p>
          <FeedActionBar
            locale={locale}
            title="Reading together"
            href={`/${locale}/threads/prepared/reading`}
            signedIn={signedIn}
            reaction={unavailable ? undefined : reaction}
            {...(countInspection ? { replyCount: 987654321012 } : {})}
            reply={
              countInspection
                ? { href: `/${locale}/threads/prepared/reading#thread-posts-heading`, public: true }
                : { onReply: () => setReplies((n) => n + 1) }
            }
            layout="engagement"
          >
            <ThreadCardSave {...card} />
          </FeedActionBar>
          {replies ? <p role="status">Prepared reply destination opened.</p> : null}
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
        component:
          'Prepared Home item controls with local outcomes for voting, replies and sharing. Interaction stories exercise the actions with supplied callbacks.',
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
    await userEvent.click(canvas.getByRole('button', { name: m.feed_action_reply() }));
    await expect(canvas.getByText('Prepared reply destination opened.')).toHaveTextContent(
      'Prepared reply destination opened.',
    );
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
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/threads/prepared/reading`)}`,
    );
    await expect(canvas.queryByRole('button', { name: m.report_action() })).toBeNull();
  },
};
export const Voted: Story = { args: { voted: true } };
export const PlainReply: Story = { args: { voted: true } };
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
    try {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
      const canvas = within(canvasElement);
      await userEvent.click(canvas.getByRole('button', { name: m.report_more() }));
      await userEvent.click(await screen.findByText(m.thread_reading_share()));
      await expect(await canvas.findByText(m.report_copy_success())).toHaveTextContent(m.report_copy_success());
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
    await expect(await screen.findByText(m.report_copy())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(menu).toHaveFocus();
  },
};
