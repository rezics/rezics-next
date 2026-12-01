import { useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { HomeFeed } from '../../../features/pages/home-feed';
import type { FeedItem, FeedPage } from '../../../features/pages/home-feed-read';
import { getLocale } from '../../../paraglide/runtime.js';
import { Button } from '@rezics/ui/shadcn/button';
import { reactionKinds } from '@rezics/ui/reactions';

function preparedClient(anonymous: boolean) {
  const client = new QueryClient();
  client.setQueryData(
    ['session'],
    anonymous
      ? { state: 'signed-out', subject: null, csrfToken: null }
      : { state: 'signed-in', subject: 'prepared-reader', csrfToken: 'prepared-csrf' },
  );
  return client;
}

function PreparedHome({ anonymous = false }: { anonymous?: boolean }) {
  const [signedIn, setSignedIn] = useState(!anonymous);
  const [revision, setRevision] = useState(0);
  const client = useMemo(() => preparedClient(anonymous), [anonymous]);
  const result = useMemo(() => {
    const feedItems = ['discussion', 'review', 'post', 'reply'].map((kind, index): FeedItem => {
      const id = `00000000-0000-7000-8000-${String(revision * 10 + index).padStart(12, '0')}`;
      const threadId = '00000000-0000-7000-8000-000000000099';
      const post = kind === 'post' || kind === 'reply';
      return post
        ? {
            id: `prepared:${id}`,
            source: 'following',
            occurredAt: null,
            key: { owner: 'content', kind: 'post', route: 0, id },
            summary: { id, threadId, title: `Prepared ${kind}`, createdAt: '2026-11-04T00:00:00Z' },
            destination: { kind: 'post', id, postId: id, threadId, title: `Prepared ${kind}` },
          }
        : {
            id: `prepared:${id}`,
            source: 'following',
            occurredAt: null,
            key: { owner: 'content', kind: 'thread', route: 0, id },
            summary: {
              id,
              kind: kind === 'review' ? 'review' : 'discussion',
              title: `Prepared ${kind}`,
              createdAt: '2026-11-04T00:00:00Z',
            },
            destination: { kind: 'thread', id, title: `Prepared ${kind}` },
          };
    });
    return {
      state: 'ready' as const,
      page: {
        feedItems,
        next: null,
        asOf: '2026-11-04T00:00:00Z',
        sources: { following: 'ready', discovery: 'not_requested', continue: 'not_requested' },
      } satisfies FeedPage,
    };
  }, [revision]);
  return (
    <QueryClientProvider client={client}>
      <div className="space-y-4 p-4">
        <p role="note">These prepared rows omit reaction fields to show unavailable counts and actions.</p>
        <div className="flex flex-wrap gap-4">
          <Button type="button" variant="link" size="sm" onClick={() => setRevision(revision + 1)}>
            Replace page
          </Button>
          <Button
            type="button"
            variant="link"
            size="sm"
            onClick={() => {
              client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
              setSignedIn(false);
            }}
          >
            Revoke viewer
          </Button>
        </div>
        <HomeFeed result={result} locale={getLocale()} signedIn={signedIn} />
      </div>
    </QueryClientProvider>
  );
}

const reviewId = '00000000-0000-7000-8000-000000000419';
const reviewTitle = 'Prepared public review';
const reviewTarget = { targetKind: 'thread', targetId: reviewId } as const;
const advisedReview = {
  id: 'prepared:review',
  source: 'discovery',
  occurredAt: null,
  key: { owner: 'content', kind: 'review', route: 0, id: reviewId },
  summary: {
    id: reviewId,
    kind: 'review',
    title: reviewTitle,
    author: { displayName: 'Marisol-Fernández de la Cruz · 長谷川 鈴木', handle: 'reader' },
    excerpt: 'A public review with disclosed reaction counts.',
    reactionTarget: reviewTarget,
    reactions: { like: 3, love: 1 },
    viewerReaction: 'love',
    reactionAdvice: { target: reviewTarget, state: 'current', allowed: [...reactionKinds] },
  },
  destination: { kind: 'thread', id: reviewId, title: reviewTitle },
} satisfies FeedItem;

function AdvisedReview() {
  const [client] = useState(() => preparedClient(false));
  const [page] = useState<FeedPage>(() => ({
    feedItems: [advisedReview],
    next: null,
    asOf: '2026-11-04T00:00:00Z',
    sources: { following: 'not_requested', discovery: 'ready', continue: 'not_requested' },
    reactionsAsOf: { epoch: 1, position: '1' },
  }));
  return (
    <QueryClientProvider client={client}>
      <HomeFeed result={{ state: 'ready', page }} locale={getLocale()} signedIn />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Feeds/Home/Native Reactions',
  id: 'pages-discovery-home-native-reactions-prepared',
  component: PreparedHome,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof PreparedHome>;
export default meta;
type Story = StoryObj<typeof meta>;
export const CurrentViewer: Story = {};

export const Anonymous: Story = { ...CurrentViewer, args: { anonymous: true } };

export const ReviewWithCurrentAdvice: Story = {
  render: () => <AdvisedReview />,
  globals: { viewport: { value: 'phone390' }, theme: 'light', locale: 'en' },
};
