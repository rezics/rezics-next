import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { HomeWorkLibraryProvider } from '../features/feed/home-work-library/view';
import { HomeFeed } from '../features/pages/home-feed';
import { feedCardStoryLibrary, feedCardStoryPage, type FeedCardStoryCase } from './feed-card-fixtures';
import { storyViewerId } from '../kernel/fake/identities';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { sessionQuery } from '../session/query';

const mixed: FeedCardStoryCase[] = [
  'workWithCover',
  'discussion',
  'reply',
  'review',
  'collection',
  'account',
  'space',
  'continueReading',
];

function Reading({ cases = mixed }: { cases?: FeedCardStoryCase[] }) {
  const locale = getLocale();
  const [client] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    client.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: storyViewerId,
      csrfToken: 'story-csrf-token',
    });
    return client;
  });
  const page = useMemo(() => feedCardStoryPage(cases, locale), [cases, locale]);
  const library = useMemo(() => feedCardStoryLibrary(page, locale), [page, locale]);
  return (
    <QueryClientProvider client={client}>
      <div className="mx-auto w-full max-w-[50rem] px-3 py-4 sm:px-0">
        <HomeWorkLibraryProvider signedIn enabled expectedScope={library.scope} projection={library}>
          <HomeFeed result={{ state: 'ready', page }} locale={locale} signedIn />
        </HomeWorkLibraryProvider>
      </div>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Community/Feeds/Feed Card Reading',
  id: 'patterns-feed-card-reading',
  component: Reading,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Reading>;
export default meta;
type Story = StoryObj<typeof meta>;

const checkRows: NonNullable<Story['play']> = async ({ canvasElement, args }) => {
  const expected = args.cases ?? mixed;
  await waitFor(() => expect(canvasElement.querySelectorAll('li[data-feed-id]')).toHaveLength(expected.length));
  const rows = canvasElement.querySelectorAll<HTMLElement>('li[data-feed-id]');
  for (const [index, row] of rows.entries()) {
    const name = expected[index]!;
    await expect(row.querySelector('a[data-slot="list-row-link"]')).toBeVisible();
    await expect(row.querySelector('a a,a button,button a')).toBeNull();
    await expect(row.querySelector('[data-content-item-slot="menu"] button')).toBeVisible();
    // A failed cover replaces itself with a generated placeholder. Require the supplied artwork in its own story.
    const withCover =
      name === 'workWithCover' || name === 'workLibraryUnavailable' || name === 'account' || name === 'collection';
    const photoCount =
      name === 'discussionWithPhotos' ? 3 : name === 'replyWithPhoto' || name === 'reviewWithPhoto' ? 1 : 0;
    if (expected.length === 1) {
      if (withCover)
        await waitFor(() => expect(row.querySelector('[data-content-item-slot="visual"] picture img')).toBeVisible());
      await expect(row.querySelectorAll('[data-slot="post-image-gallery"] img')).toHaveLength(photoCount);
      for (const image of row.querySelectorAll('img')) {
        await image.decode();
        await expect(image.naturalWidth).toBeGreaterThan(0);
      }
    }
  }
  const document = canvasElement.ownerDocument;
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
};

function one(name: FeedCardStoryCase): Story {
  return { args: { cases: [name] }, play: checkRows };
}

export const WorkWithCover: Story = one('workWithCover');
export const WorkLibraryUnavailable: Story = {
  ...one('workLibraryUnavailable'),
  play: async (context) => {
    await checkRows(context);
    const row = context.canvasElement.querySelector<HTMLElement>('li[data-feed-id]')!;
    const statuses = row.querySelectorAll('[data-slot="home-work-library-unavailable"][role="status"]');
    await expect(statuses).toHaveLength(1);
    const status = statuses[0]!;
    await expect(status).toHaveTextContent(m.library_rich_entry_unavailable());
    await expect(status).toHaveTextContent(m.library_my_ratings_unavailable());
    await expect(row.querySelector('[data-slot="feed-library-action"]')).toBeVisible();
  },
};
export const WorkWithoutCover: Story = one('workWithoutCover');
export const CatalogueSubject: Story = one('catalogueSubject');
export const Collection: Story = one('collection');
export const CollectionWithoutCover: Story = one('collectionWithoutCover');
export const Account: Story = one('account');
export const AccountWithoutAvatar: Story = one('accountWithoutAvatar');
export const Discussion: Story = {
  ...one('discussion'),
  play: async (context) => {
    await checkRows(context);
    const row = context.canvasElement.querySelector<HTMLElement>('li[data-feed-id]')!;
    const votes = within(row.querySelector<HTMLElement>('[data-slot="vote-control"]')!);
    const counts = new Intl.NumberFormat(getLocale());
    const upvote = `${m.reaction_upvote()} ${counts.format(18)}`;
    const downvote = `${m.reaction_downvote()} ${counts.format(1)}`;
    await waitFor(() => expect(votes.getByRole('button', { name: upvote })).toBeEnabled());
    await expect(votes.getByRole('button', { name: downvote })).toBeEnabled();
    await expect(row.querySelector('[data-slot="feed-reply-action"]')).toBeVisible();
  },
};
export const Reply: Story = one('reply');
export const SpoilerReply: Story = {
  ...one('spoilerReply'),
  play: async (context) => {
    await checkRows(context);
    const canvas = within(context.canvasElement);
    const reveal = () => canvas.getByRole('button', { name: m.thread_reveal_spoiler() });
    await waitFor(() => expect(reveal()).toBeEnabled());
    await userEvent.click(reveal());
    const hide = await canvas.findByRole('button', { name: m.subject_spoiler_hide() });
    await expect(hide).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(hide);
    await waitFor(() => expect(reveal()).toHaveAttribute('aria-expanded', 'false'));
    reveal().blur();
  },
};
export const Review: Story = one('review');
export const ConversationActivity: Story = one('conversationActivity');
export const ContinueReading: Story = one('continueReading');
export const Space: Story = one('space');
export const DiscussionWithPhotos: Story = one('discussionWithPhotos');
export const ReplyWithPhoto: Story = one('replyWithPhoto');
export const ReviewWithPhoto: Story = one('reviewWithPhoto');
export const FollowingSubject: Story = one('followingSubject');
export const FollowingCollection: Story = one('followingCollection');
export const LongContent: Story = one('longContent');
export const ReadingJourney: Story = { play: checkRows };
export const LongKeyboard: Story = {
  args: { cases: ['longContent', 'workWithCover', 'spoilerReply', 'continueReading'] },
  play: async (context) => {
    await checkRows(context);
    const row = context.canvasElement.querySelector<HTMLElement>('li[data-feed-id]')!;
    const primary = row.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]')!;
    primary.focus();
    await userEvent.tab();
    const current = context.canvasElement.querySelector<HTMLElement>('li[data-feed-id]')!;
    await expect(current.dataset.feedId).toBe(row.dataset.feedId);
    await expect(within(current).getByRole('button', { name: m.report_more() })).toHaveFocus();
    (current.ownerDocument.activeElement as HTMLElement).blur();
  },
};
