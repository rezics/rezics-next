import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { publicationSignalsHref } from '../../../moderation/publication-signals/model';
import { m } from '../../../paraglide/messages.js';
import { visitedPageName } from '../../support/visited-page-name';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { queueViewports } from './fixtures';
import { openModerationTasks } from './workspace';

const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const postId = '0192f3a0-6c1e-7b2a-9d4e-000000000101';
const revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000102';
const threadId = '0192f3a0-6c1e-7b2a-9d4e-000000000103';
const signal = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000104',
  placeId,
  postId,
  threadId,
  revisionId,
  kind: 'rapid_publication',
  detectedAt: '2026-11-24T14:35:05.000Z',
  windowSeconds: 60,
  threshold: 6,
  reviewedAt: null,
  assessment: {
    category: 'spam',
    confidence: 0.93,
    disposition: 'prioritize',
    model: 'illustrative-model-v1',
    policy: 'public-post-v1',
    assessedAt: '2026-11-24T14:35:10.000Z',
  },
};

const reviewedAt = '2026-11-24T14:36:00.000Z';
const signalsPath = `/v1/publication-places/${placeId}/moderation/publicationSignals`;
function prepareSignals(access: 'review' | 'read-only' | 'denied', loseReceipt = false) {
  return () => {
    const previous = globalThis.fetch;
    const releaseRequests = prepareStoryServerRequests();
    let retainedKey: string | null = null;
    let attempts = 0;
    async function fetcher(...[input, init]: Parameters<typeof fetch>) {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.origin !== storyKernelOrigin) return previous(input, init);
      const markReviewed = url.pathname === `${signalsPath}/${signal.id}:markReviewed`;
      if (url.pathname !== signalsPath && !markReviewed) return previous(input, init);
      const request = new Request(input, init);
      if (!request.headers.has('authorization') || access === 'denied') return new Response(null, { status: 404 });
      if (markReviewed) {
        if (request.method !== 'POST') return new Response(null, { status: 405 });
        if (access !== 'review') return new Response(null, { status: 403 });
        const key = request.headers.get('idempotency-key');
        if (!key || !/^"[0-9a-f-]{36}"$/i.test(key) || (retainedKey && retainedKey !== key))
          return new Response(null, { status: 422 });
        if (JSON.stringify(await request.json()) !== '{}') return new Response(null, { status: 422 });
        retainedKey = key;
        attempts++;
        if (loseReceipt && attempts <= 2) return new Response(null, { status: attempts === 1 ? 503 : 403 });
        return Response.json({ placeId, signalId: signal.id, reviewedAt });
      }
      if (request.method !== 'GET') return new Response(null, { status: 405 });
      const state = url.searchParams.get('state') === 'reviewed' ? 'reviewed' : 'pending';
      const cursor = url.searchParams.get('cursor');
      const viewer = { markReviewed: access === 'review' ? 'permitted' : 'denied' };
      const items =
        cursor === null && (state === 'reviewed') === (retainedKey !== null)
          ? [{ ...signal, reviewedAt: state === 'reviewed' ? reviewedAt : null }]
          : [];
      const nextCursor =
        state === 'reviewed' || retainedKey
          ? null
          : cursor === null
            ? 'native+frontier/2'
            : cursor === 'native+frontier/2'
              ? 'native+frontier/3'
              : null;
      return Response.json({ state, items, nextCursor, viewer });
    }
    globalThis.fetch = Object.assign(fetcher, { preconnect: previous.preconnect });
    return () => {
      if (globalThis.fetch === fetcher) globalThis.fetch = previous;
      releaseRequests();
    };
  };
}

const prepareModerated = prepareSignals('review');
const prepareReadOnly = prepareSignals('read-only');
const prepareDenied = prepareSignals('denied');
const prepareLostReceipt = prepareSignals('review', true);

function expectedReceipt() {
  return m.moderation_signals_reviewed_at({
    time: new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(reviewedAt),
    ),
  });
}

const meta = {
  id: 'pages-moderation-publication-signals',
  title: 'Staff/Moderation/Automated Signals',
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
      path={publicationSignalsHref(placeId)}
      prepareFixture={prepareModerated}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('heading', { name: m.moderation_signals_title(), level: 1 });
    await expect(view.getByRole('link', { name: m.moderation_queue_back() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${placeId}`,
    );
    const link = await view.findByRole('link', { name: m.moderation_signals_open_exact({ id: postId }) });
    await expect(link).toHaveAttribute(
      'href',
      expect.stringContaining(`/threads/${threadId}?post=${postId}#post-${postId}`),
    );
    await expect(view.getByText(m.moderation_signals_assessment_prioritize())).toBeVisible();
    await expect(view.queryByText('illustrative-model-v1')).not.toBeInTheDocument();
    await expect(view.queryByRole('button', { name: m.moderation_take_down() })).not.toBeInTheDocument();
    const second = view.getByRole('link', { name: visitedPageName(2) });
    await expect(second).toHaveAttribute('href', expect.stringContaining('cursor=native%2Bfrontier%2F2'));
    await userEvent.click(second);
    await expect(await view.findByText(m.moderation_signals_sparse())).toBeVisible();
    await expect(view.queryByText(m.moderation_signals_rapid())).not.toBeInTheDocument();
    await userEvent.click(view.getByRole('link', { name: visitedPageName(3) }));
    await expect(await view.findByText(m.moderation_signals_empty())).toBeVisible();
    await expect(view.getByRole('link', { name: visitedPageName(2) })).toHaveAttribute(
      'href',
      second.getAttribute('href'),
    );
    await userEvent.click(view.getByRole('link', { name: visitedPageName(1) }));
    await expect(await view.findByText(m.moderation_signals_rapid())).toBeVisible();

    const mark = await view.findByRole('button', { name: m.moderation_signals_mark_exact({ id: signal.id }) });
    mark.focus();
    await userEvent.keyboard('{Enter}');
    const receipt = await view.findByText(expectedReceipt());
    await expect(receipt).toHaveFocus();
    await expect(receipt).toHaveAttribute('role', 'status');
    await userEvent.click(view.getByRole('link', { name: m.moderation_signals_reviewed() }));
    await view.findByRole('link', { name: m.moderation_filter_pending() });
    await expect(await view.findByText(expectedReceipt())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.moderation_signals_mark_exact({ id: signal.id }) })).toBeNull();
    await userEvent.click(view.getByRole('link', { name: m.moderation_filter_pending() }));
    await expect(await view.findByText(m.moderation_signals_empty())).toBeVisible();
  },
};

export const ReadOnly: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={publicationSignalsHref(placeId)}
      prepareFixture={prepareReadOnly}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.moderation_signals_rapid())).toBeVisible();
    const tasks = await openModerationTasks(canvasElement);
    await expect(tasks.getByRole('link', { name: m.moderation_signals_title() })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(tasks.getByRole('link', { name: m.moderation_appeals_tab() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/moderation/workbench?place=${placeId}&tab=appeals`),
    );
    if (window.matchMedia('(max-width: 767px)').matches) await userEvent.keyboard('{Escape}');
    await expect(view.queryByRole('button', { name: m.moderation_signals_mark_exact({ id: signal.id }) })).toBeNull();
  },
};

export const RetryReview: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={publicationSignalsHref(placeId)}
      prepareFixture={prepareLostReceipt}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const mark = await view.findByRole('button', { name: m.moderation_signals_mark_exact({ id: signal.id }) });
    mark.focus();
    await userEvent.keyboard('{Enter}');
    const retry = await view.findByRole('button', { name: m.moderation_queue_retry_action() });
    await expect(retry).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await view.findByText(`${m.moderation_queue_uncertain()} ${m.moderation_queue_denied()}`);
    const retryAfterRefusal = view.getByRole('button', { name: m.moderation_queue_retry_action() });
    await expect(retryAfterRefusal).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByText(expectedReceipt())).toHaveFocus();
  },
};

export const Denied: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={publicationSignalsHref(placeId)}
      prepareFixture={prepareDenied}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.moderation_signals_denied())).toBeVisible();
    await expect(canvasElement.querySelector('[data-shell-context-navigation]')).toBeNull();
    await expect(view.queryByText(m.moderation_signals_rapid())).not.toBeInTheDocument();
    await expect(view.queryByRole('link', { name: visitedPageName('next') })).not.toBeInTheDocument();
  },
};
