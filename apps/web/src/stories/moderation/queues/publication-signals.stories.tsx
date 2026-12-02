import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { boardPublicationSignalsHref } from '../../../moderation/publication-signals/model';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { queueViewports } from './fixtures';

const boardId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const postId = '0192f3a0-6c1e-7b2a-9d4e-000000000101';
const revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000102';
const threadId = '0192f3a0-6c1e-7b2a-9d4e-000000000103';
const signal = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000104',
  boardId,
  postId,
  threadId,
  revisionId,
  kind: 'rapid_publication',
  detectedAt: '2026-11-24T14:35:05.000Z',
  windowSeconds: 60,
  threshold: 5,
  assessment: {
    category: 'spam',
    confidence: 0.82,
    disposition: 'prioritize',
    model: 'illustrative-model-v1',
    policy: 'public-post-v1',
    assessedAt: '2026-11-24T14:35:10.000Z',
  },
};

function prepareSignals(denied: boolean) {
  return () => {
    const previous = globalThis.fetch;
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.origin !== storyKernelOrigin || url.pathname !== `/v1/boards/${boardId}/moderation/publicationSignals`)
        return previous(input, init);
      const request = new Request(input, init);
      if (request.method !== 'GET') return new Response(null, { status: 405 });
      if (!request.headers.has('authorization') || denied) return new Response(null, { status: 404 });
      const cursor = url.searchParams.get('cursor');
      if (cursor === null) return Response.json({ items: [signal], nextCursor: 'native+frontier/2' });
      if (cursor === 'native+frontier/2') return Response.json({ items: [], nextCursor: 'native+frontier/3' });
      return Response.json({ items: [], nextCursor: null });
    };
    globalThis.fetch = fetcher;
    return () => {
      if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    };
  };
}

const prepareModerated = prepareSignals(false);
const prepareDenied = prepareSignals(true);

const meta = {
  id: 'pages-moderation-publication-signals',
  title: 'Moderation/Queues/Automated Signals',
  parameters: { layout: 'fullscreen', viewport: { options: queueViewports } },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReviewQueue: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={boardPublicationSignalsHref(boardId)}
      prepareFixture={prepareModerated}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('heading', { name: m.moderation_signals_title(), level: 1 });
    const link = await view.findByRole('link', { name: m.moderation_signals_open_exact({ id: postId }) });
    await expect(link).toHaveAttribute(
      'href',
      expect.stringContaining(`/threads/${threadId}?post=${postId}#post-${postId}`),
    );
    await expect(view.getByText(m.moderation_signals_assessment_prioritize())).toBeVisible();
    await expect(view.queryByText('illustrative-model-v1')).not.toBeInTheDocument();
    await expect(view.queryByRole('button', { name: m.moderation_take_down() })).not.toBeInTheDocument();
    await userEvent.click(view.getByRole('link', { name: m.threads_next_page() }));
    await expect(await view.findByText(m.moderation_signals_sparse())).toBeVisible();
    await expect(view.queryByText(m.moderation_signals_rapid())).not.toBeInTheDocument();
    await userEvent.click(view.getByRole('link', { name: m.moderation_signals_first() }));
    await expect(await view.findByText(m.moderation_signals_rapid())).toBeVisible();
  },
};

export const Denied: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={boardPublicationSignalsHref(boardId)}
      prepareFixture={prepareDenied}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.moderation_signals_denied())).toBeVisible();
    await expect(view.queryByText(m.moderation_signals_rapid())).not.toBeInTheDocument();
    await expect(view.queryByRole('link', { name: m.threads_next_page() })).not.toBeInTheDocument();
  },
};
