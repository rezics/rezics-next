import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useLocation,
  useParams,
  useSearch,
  useRouter,
} from '@tanstack/react-router';
import { useLayoutEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ContentActionMenu } from '@rezics/ui/content-actions';
import { PostInspection } from '../../../threads/post-inspection';
import { threadLocation, threadSearch } from '../../../threads/thread-href';
import { PostHistory } from '../../../threads/post-history';
import { ExactRevisionView } from '../../../threads/exact-revision-view';
import { exactRevisionHref, exactRevisionRoute } from '../../../threads/exact-revision-href';
import { historicalReaderSource } from '../../../threads/historical-reader-provenance';
import { parseHistoryReturnToken, resolveHistoryReturnTarget } from '../../../threads/revision-return/history-return';
import { m } from '../../../paraglide/messages.js';
import { openPostDetails } from '../post-details-interaction';
import { deLocalizeUrl, getLocale, localizeUrl } from '../../../paraglide/runtime.js';
import { currentHistoryEnvelope } from './post-history-current-fixture';
import { current, ready, selected, later, exactRevisionViewports } from './exact-revision/fixture';

type RouterContext = { queryClient: QueryClient; credentialMode: 'anonymous' };
const lostToken = '00000000-0000-4000-8000-000000000000';

const historyPage = currentHistoryEnvelope(2, 'review');
const firstRevision = historyPage.revisions[0]!;
const placeReturn = (locale: string) => `/${locale}/discussions?sort=hot&cursor=notes%2Bnext`;

function ThreadHistoryRoute() {
  const origin = new URL(useLocation().publicHref, 'https://site.test');
  const router = useRouter();
  return (
    <main className="mx-auto min-w-0 max-w-3xl space-y-4 p-4 sm:p-8">
      <PostInspection
        postId={selected.id}
        search={origin.search}
        details={
          <PostHistory
            postId={selected.id}
            threadId={selected.threadId}
            review
            returnOrigin={{ pathname: origin.pathname, search: origin.search }}
            navigateToExactRevision={(identity, historyReturn) => {
              void router.navigate(exactRevisionRoute(identity, historyReturn));
            }}
          />
        }
      >
        {(entries, triggerRef) => (
          <ContentActionMenu title={m.report_more()} entries={entries} triggerRef={triggerRef} closeOnNavigation />
        )}
      </PostInspection>
    </main>
  );
}

function RecordedRoute({ available }: { available: boolean }) {
  const { id: postId, revisionId } = useParams({ from: '/posts/$id/revisions/$revisionId' });
  const { historyReturn } = useSearch({ from: '/posts/$id/revisions/$revisionId' });
  const client = useQueryClient();
  const returnTarget = resolveHistoryReturnTarget(
    historyReturn,
    { postId, revisionId },
    getLocale(),
    'anonymous',
    historicalReaderSource(client),
  );
  return (
    <main className="mx-auto min-w-0 max-w-3xl p-4 sm:p-8">
      <ExactRevisionView
        identity={{ postId, revisionId }}
        page={
          available
            ? {
                ...ready,
                revision: firstRevision,
                thread: { ...ready.thread, title: current.thread.title, differentHead: true },
              }
            : { state: 'unavailable', status: 404 }
        }
        {...(historyReturn ? { historyReturn: returnTarget ?? null } : {})}
      />
    </main>
  );
}

function ReturnJourney({ lostReceipt = false, available = false }: { lostReceipt?: boolean; available?: boolean }) {
  const [client] = useState(() => {
    const value = new QueryClient();
    value.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
    return value;
  });
  const locale = getLocale();
  const router = useMemo(() => {
    const root = createRootRouteWithContext<RouterContext>()({ component: Outlet });
    const thread = createRoute({
      getParentRoute: () => root,
      path: 'threads/$id/$slug',
      validateSearch: threadSearch,
      component: ThreadHistoryRoute,
    });
    const exact = createRoute({
      getParentRoute: () => root,
      path: 'posts/$id/revisions/$revisionId',
      validateSearch: (search: Record<string, unknown>) => {
        const historyReturn = parseHistoryReturnToken(search.historyReturn);
        return historyReturn ? { historyReturn } : {};
      },
      component: () => <RecordedRoute available={available} />,
    });
    const initial = lostReceipt
      ? `${exactRevisionHref({ postId: selected.id, revisionId: selected.revisionId }, locale)}?historyReturn=${lostToken}`
      : threadLocation(
          locale,
          { id: selected.threadId, title: current.thread.title },
          undefined,
          selected.id,
          undefined,
          placeReturn(locale),
        );
    return createRouter({
      routeTree: root.addChildren([thread, exact]),
      context: { queryClient: client, credentialMode: 'anonymous' },
      history: createMemoryHistory({ initialEntries: [initial] }),
      rewrite: {
        input: ({ url }) => deLocalizeUrl(url).href,
        output: ({ url }) => localizeUrl(url).href,
      },
    });
  }, [client, locale, lostReceipt, available]);

  useLayoutEffect(() => {
    const previous = globalThis.fetch;
    const transport = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      if (path === `/v1/posts/${selected.id}/revisions`) return Response.json(historyPage);
      if (path === `/v1/posts/${selected.id}/revisions/${later.revisionId}`) return Response.json({ post: later });
      if (path === `/v1/posts/${selected.id}/revisions/${selected.revisionId}`)
        return Response.json({ post: selected });
      if (path === `/v1/threads/${selected.threadId}`) return Response.json(current);
      if (path === '/v1/accounts') return Response.json({ accounts: [] });
      if (path.startsWith('/v1/subjects/')) return new Response(null, { status: 404 });
      return previous(input, init);
    }) as typeof fetch;
    globalThis.fetch = transport;
    return () => {
      if (globalThis.fetch === transport) globalThis.fetch = previous;
      client.clear();
    };
  }, [client, router]);

  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Community/Publishing and Revisions/Revision History Return',
  id: 'interfaces-community-revision-history-return',
  component: ReturnJourney,
  args: { lostReceipt: false },
  parameters: {
    layout: 'fullscreen',
    viewport: { options: exactRevisionViewports },
    docs: {
      description: {
        component:
          'Mounted history and exact-reading components with constructed native responses. Return to the selected history entry after a recorded revision or an unavailable read.',
      },
    },
  },
} satisfies Meta<typeof ReturnJourney>;
export default meta;
type Story = StoryObj<typeof meta>;

async function inspectFirstRevision(canvasElement: HTMLElement) {
  const canvas = await openPostDetails(canvasElement);
  const show = await canvas.findByRole('button', { name: m.thread_history_show() });
  await waitFor(() => expect(show).toBeVisible());
  show.focus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(show).toHaveAttribute('aria-expanded', 'true'));
  await waitFor(() => expect(canvas.getByText(m.prq_global())).toBeVisible());

  const locale = getLocale();
  const number = new Intl.NumberFormat(locale).format(1);
  const version = m.thread_history_version({ number });
  const link = await canvas.findByRole('link', { name: version });
  await expect(link).toHaveAttribute(
    'href',
    exactRevisionHref({ postId: firstRevision.id, revisionId: firstRevision.revisionId }, locale),
  );
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const inspect = canvas.getByRole('button', { name: m.revision_history_inspect({ number }) });
  await expect(inspect).toBeVisible();
  inspect.focus();
  await userEvent.keyboard('{Enter}');
  const inspector = await canvas.findByRole('region', { name: m.revision_history_inspector({ number }) });
  await expect(inspector).toBeVisible();
  const openHere = within(inspector).getByRole('button', { name: m.revision_return_open_here() });
  await expect(openHere).toBeVisible();
  return { canvas: within(canvasElement.ownerDocument.body), version, openHere };
}

export const CurrentSlice: Story = {
  play: async ({ canvasElement }) => {
    await inspectFirstRevision(canvasElement);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

export const RecordedWithReturn: Story = {
  args: { available: true },
  play: async ({ canvasElement }) => {
    const { canvas, openHere } = await inspectFirstRevision(canvasElement);
    await userEvent.click(openHere);
    await canvas.findByText(m.exact_revision_different_head());
    const footer = canvasElement.querySelector<HTMLElement>('article footer')!;
    const back = within(footer).getByRole('link', { name: m.revision_return_to_history() });
    back.focus();
  },
};

export const UnavailableExactWithReturn: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, version, openHere } = await inspectFirstRevision(canvasElement);
    await userEvent.click(openHere);
    await expect(await canvas.findByRole('heading', { name: m.exact_revision_heading() })).toBeVisible();
    await expect(canvas.getByRole('status', { name: m.exact_revision_unavailable() })).toBeVisible();
    const back = canvas.getByRole('link', { name: m.revision_return_to_history() });
    await expect(back).toBeVisible();
    const href = new URL(back.getAttribute('href') ?? '', 'https://site.test');
    await expect(href.pathname).toBe(`/${getLocale()}/threads/${selected.threadId}/reading-the-quiet-ending`);
    await expect(href.searchParams.get('post')).toBe(firstRevision.id);
    await expect(href.searchParams.get('historyRevision')).toBe(firstRevision.revisionId);
    await expect(href.searchParams.get('placeReturn')).toBe(placeReturn(getLocale()));
    await expect(href.hash).toBe(`#post-${firstRevision.id}`);
    back.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByText(m.revision_return_restored())).toBeVisible());
    await expect(await canvas.findByRole('heading', { level: 4, name: version })).toHaveFocus();
    await expect(canvas.getByRole('button', { name: m.revision_return_open_here() })).toBeVisible();
  },
};

export const LostReceipt: Story = {
  args: { lostReceipt: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.exact_revision_heading() })).toBeVisible();
    await expect(canvas.getByText(m.revision_return_unavailable())).toBeVisible();
    expect(canvas.queryByRole('link', { name: m.revision_return_to_history() })).toBeNull();
    expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
  },
};
