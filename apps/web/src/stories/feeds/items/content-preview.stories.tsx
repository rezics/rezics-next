import type { Meta, StoryObj } from '@storybook/react-vite';
import type { BoardPageResponse } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import { expect, userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import type { FeedPage } from '../../../features/pages/home-feed-read';
import recording from '../../../kernel/recorded/thread.json';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pagePaths } from '../../page';

const { thread } = recording;
const body =
  'Watch the baobabs. There is a difference between seeing a seed and recognizing what it will become. ' +
  'We can return to this passage after reading the final chapter and decide whether our first impressions have changed.';
const end = 'whether our first impressions have changed.';
const date = '2026-11-04T00:00:00.000Z';

/** Prepared response content for the same recorded destination at both application entry points. */
function preparePreview() {
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const response = await previous(input, init);
    if (!response.ok || request.method !== 'GET' || url.origin !== storyKernelOrigin) return response;
    if (url.pathname === '/v1/feedItems') {
      const page: FeedPage = await response.json();
      const row = page.feedItems.find(
        ({ destination }) => destination.kind === 'thread' && destination.id === thread.id,
      );
      if (!row) return Response.json(page);
      Object.assign(row.summary, {
        excerpt: body,
        conversationActivity: {
          state: 'current',
          cohort: 'public',
          count: { kind: 'lower-bound', value: 4 },
          lastActivityAt: date,
        },
      });
      return Response.json(page);
    }
    if (url.pathname === `/v1/audiences/${thread.boardId}/page`) {
      const page: BoardPageResponse = await response.json();
      const threads: BoardPageResponse['threads'] = page.threads.map((card) => {
        const post = card.thread.firstPost;
        if (card.thread.id !== thread.id || post.availability !== 'available') return card;
        const comments = {
          state: 'current',
          cohort: 'public',
          count: { kind: 'exact', value: 0 },
          lastActivityAt: null,
          source: { epoch: 1, position: '1' },
        } as const;
        const counts = {
          state: 'as-of',
          values: { like: 0, love: 2 },
          source: { epoch: 1, position: '1' },
        } as const;
        return {
          ...card,
          thread: { ...card.thread, firstPost: { ...post, body: fromPlainText(body, 'blocks') } },
          comments,
          interaction: { ...card.interaction, counts },
        };
      });
      return Response.json({ ...page, threads });
    }
    return response;
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
  };
}

const meta = {
  title: 'Feeds/Items/Content Preview',
  id: 'patterns-feed-content-preview',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function inspect(board: boolean): NonNullable<Story['play']> {
  return async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const preview = await canvas.findByText(/There is a difference.*…$/u);
    const row = preview.closest('li')!;
    const scope = within(row);
    const title = scope.getByRole('link', { name: thread.title! });
    const details = row.querySelector('details')!;
    const summary = details.querySelector('summary')!;
    const fullText = within(details).getByText(new RegExp(end, 'u'));
    await expect(title.getAttribute('href')).toContain(`/threads/${thread.id}/`);
    await expect(fullText).not.toBeVisible();
    await expect(summary).toHaveTextContent(m.subject_summary_expand());
    summary.focus();
    await userEvent.keyboard('{Enter}');
    await expect(fullText).toBeVisible();
    await expect(preview).not.toBeVisible();
    await expect(summary).toHaveFocus();
    await userEvent.keyboard('{Space}');
    await expect(fullText).not.toBeVisible();
    await expect(preview).toBeVisible();
    await expect(row.querySelectorAll('[data-slot="feed-action-bar"]')).toHaveLength(1);
    const reply = row.querySelector('[data-slot="feed-reply-action"]')!;
    await expect(reply).toHaveAccessibleName(`${m.feed_action_reply()} ${board ? '0' : '4+'}`);
    const href = new URL(reply.getAttribute('href')!, window.location.origin);
    if (board) {
      await expect(href.pathname).toBe('/auth/sign-in');
      await expect(href.searchParams.get('return_to')).toContain('#reply');
      await expect(scope.getAllByRole('link', { name: `${m.reaction_like()} 0` })).toHaveLength(1);
      await expect(scope.getByRole('link', { name: `${m.reaction_love()} 2` })).toBeVisible();
      await expect(scope.getByRole('link', { name: m.reaction_downvote() })).toBeVisible();
      await expect(scope.queryByRole('status', { name: '0' })).toBeNull();
    } else {
      await expect(href.hash).toBe('#reply');
      await expect(row.querySelector('[data-slot="vote-unavailable"]')).toBeVisible();
    }
    await userEvent.click(title);
    await expect(await canvas.findByRole('heading', { name: thread.title!, level: 1 })).toBeVisible();
  };
}

export const HomeDiscussion: Story = {
  name: 'Home discussion',
  tags: ['interaction'],
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} prepareFixture={preparePreview} />,
  play: inspect(false),
};

export const BoardDiscussion: Story = {
  name: 'Board discussion',
  tags: ['interaction'],
  render: () => <PageStory visitor="Signed Out" path={pagePaths.board} prepareFixture={preparePreview} />,
  play: inspect(true),
};
