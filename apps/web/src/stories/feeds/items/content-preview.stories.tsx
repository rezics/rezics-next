import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import type { FeedPage } from '../../../features/pages/home-feed-read';
import recording from '../../../kernel/recorded/thread.json';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pagePaths } from '../../page';

const { thread } = recording;
const body =
  'Watch the baobabs. There is a difference between seeing a seed and recognizing what it will become. ' +
  'Each planet has its own version of that question. When we reach the garden we know something the traveller has yet to learn.\n\n' +
  'The fox waits for him in a particular place at a particular hour. Listen to the words they use as they part. ' +
  'We can return to this passage after reading the final chapter and decide whether our first impressions have changed.';
const end = 'whether our first impressions have changed.';
const date = '2026-11-04T00:00:00.000Z';

/** Show a long excerpt for the recorded conversation in Home. */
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

const inspect: Story['play'] = async ({ canvasElement }) => {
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
  await expect(summary).toHaveTextContent(m.home_card_expand());
  await userEvent.click(summary);
  await expect(fullText).toBeVisible();
  await expect(preview).not.toBeVisible();
  await expect(summary).toHaveFocus();
  await userEvent.click(summary);
  await expect(fullText).not.toBeVisible();
  await expect(preview).toBeVisible();
  const count = m.board_thread_replies({ count: '4+' });
  const minimum = m.board_thread_replies_lower_bound({ count: '4' });
  const replies = scope.getByRole('link', { name: `${count} (${minimum})` });
  await expect(replies).toHaveAttribute('href', `${title.getAttribute('href')}#thread-posts-heading`);
  await expect(scope.queryByRole('button', { name: m.reaction_upvote() })).toBeNull();
  await userEvent.click(title);
  await expect(await canvas.findByRole('heading', { name: thread.title!, level: 1 })).toBeVisible();
};

export const HomeDiscussion: Story = {
  name: 'Home discussion',
  tags: ['interaction'],
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} prepareFixture={preparePreview} />,
  play: inspect,
};
