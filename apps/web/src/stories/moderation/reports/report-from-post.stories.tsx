import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import {
  prepareStoryServerRequests,
  storySessionCsrfToken,
  setStoryRequestContext,
} from '../../../../.storybook/react-start';
import { ExactRevisionView } from '../../../threads/exact-revision-view';
import { ready } from '../../community/publishing-and-revisions/exact-revision/fixture';
import type { ReportDraft } from '../../../report/draft';
import { ResourceMoreActions } from '../../../report/content-actions';
import { sessionQuery } from '../../../session/query';
import { m } from '../../../paraglide/messages.js';
import { postFiling } from './fixtures';

const { targetId, revisionId, reportId, reporterId } = postFiling;
const verificationSource = `
  let next = 0;
  const widgets = new Map();
  window.turnstile = {
    render(container, options) {
      const id = String(++next);
      container.dataset.sitekey = options.sitekey;
      container.dataset.language = options.language;
      const verify = document.createElement('button');
      verify.type = 'button';
      verify.textContent = 'Verify report challenge';
      verify.onclick = () => options.callback('story-turnstile-' + id);
      const expire = document.createElement('button');
      expire.type = 'button';
      expire.textContent = 'Expire report challenge';
      expire.onclick = () => options['expired-callback']();
      container.style.display = 'grid';
      verify.className = expire.className = 'min-h-11 underline';
      container.append(verify, expire);
      widgets.set(id, { container, options });
      return id;
    },
    reset(id) { widgets.get(id)?.options['expired-callback'](); },
    remove(id) { widgets.get(id)?.container.replaceChildren(); widgets.delete(id); }
  };
`;

type HeldReport = {
  request: {
    headers: Pick<Headers, 'get'>;
    clone: () => { json: () => Promise<unknown> };
  };
  resolve: (response: Response) => void;
};
type StoryTransport = { scriptUrl: string; requests: HeldReport[] };
let transport: StoryTransport | undefined;

function ConnectedReportEntry({ recorded = false }: { recorded?: boolean }) {
  const [client] = useState(() => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in' as const,
      subject: reporterId,
      csrfToken: storySessionCsrfToken(),
    });
    return queryClient;
  });
  useEffect(() => () => client.clear(), [client]);
  if (!transport) throw new Error('The report entry story transport was not initialized.');

  return (
    <QueryClientProvider client={client}>
      {recorded ? (
        <ExactRevisionView
          identity={{ postId: targetId, revisionId }}
          page={{
            ...ready,
            revision: { ...ready.revision, id: targetId, revisionId },
            thread: { ...ready.thread, differentHead: true },
            verification: { sitekey: 'story-report-key', scriptUrl: transport.scriptUrl },
          }}
        />
      ) : (
        <article className="mx-auto flex max-w-2xl flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="font-heading text-xl">A shared reading</h1>
              <p className="text-muted-foreground text-sm">Mira · 12 min ago</p>
            </div>
            <ResourceMoreActions
              target={{ kind: 'post', id: targetId }}
              shareTitle="A shared reading"
              revisionId={revisionId}
              verification={{ sitekey: 'story-report-key', scriptUrl: transport.scriptUrl }}
            />
          </div>
          <p>Does anyone have the reading list for next month? I missed the last meeting.</p>
        </article>
      )}
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Moderation/Reports/Report from a Post',
  id: 'pages-community-report-entry',
  component: ConnectedReportEntry,
  parameters: { layout: 'padded', viewport: {} },
  beforeEach: ({ args }) => {
    const release = prepareStoryServerRequests();
    const previousFetch = globalThis.fetch;
    const blob = new Blob([verificationSource], { type: 'text/javascript' });
    const scriptUrl = URL.createObjectURL(blob);
    const state: StoryTransport = { scriptUrl, requests: [] };
    transport = state;
    setStoryRequestContext({
      visitor: 'Signed In',
      accountId: reporterId,
      url: new URL('/en/threads/one/reading', window.location.href).href,
    });

    const intercepted = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin === 'http://kernel.local' && url.pathname === '/v1/reports' && request.method === 'POST') {
        if (args.recorded) {
          const body = (await request.json()) as Pick<ReportDraft, 'target' | 'revisionId'>;
          if (body.target.kind !== 'post' || body.target.id !== targetId || body.revisionId !== revisionId)
            return new Response(null, { status: 422 });
          return Response.json({ reportId }, { status: 201 });
        }
        if (state.requests.length) {
          const original = state.requests[0]!.request.headers.get('idempotency-key');
          if (request.headers.get('idempotency-key') !== original) throw new Error('Retry changed the report');
          return Response.json({ reportId }, { status: 201 });
        }
        return new Promise<Response>((resolve) => state.requests.push({ request: request.clone(), resolve }));
      }
      return previousFetch(input, init);
    }) as typeof fetch;
    globalThis.fetch = intercepted;

    return () => {
      if (globalThis.fetch === intercepted) globalThis.fetch = previousFetch;
      release();
      URL.revokeObjectURL(scriptUrl);
      if (transport === state) transport = undefined;
    };
  },
} satisfies Meta<typeof ConnectedReportEntry>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RecordedRevision: Story = { args: { recorded: true } };

export const DeferredSubmission: Story = {
  tags: ['interaction'],
  name: 'Report from a post menu',
  play: async ({ canvasElement, parameters }) => {
    const state = transport;
    if (!state) throw new Error('The report entry story transport was not initialized.');
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'A shared reading' });
    await expect(document.querySelectorAll(`script[src="${state.scriptUrl}"]`)).toHaveLength(0);

    await userEvent.click(canvas.getByRole('button', { name: m.report_more() }));
    const sheet = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const actions = sheet
      ? await screen.findByRole('dialog', { name: m.report_more() })
      : await screen.findByRole('menu');
    await userEvent.click(await within(actions).findByRole(sheet ? 'button' : 'menuitem', { name: m.report_action() }));
    const dialog = await screen.findByRole('dialog', { name: m.report_title() });
    await expect(document.querySelectorAll(`script[src="${state.scriptUrl}"]`)).toHaveLength(1);
    await expect(dialog).toHaveTextContent('A shared reading');
    await userEvent.click(within(dialog).getByRole('radio', { name: m.report_off_topic() }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Verify report challenge' }));
    await userEvent.click(within(dialog).getByRole('button', { name: m.report_submit() }));

    await waitFor(() => expect(state.requests).toHaveLength(1));
    const held = state.requests[0]!;
    await expect(held.request.headers.get('authorization')).toBe('Bearer recorded-story-token');
    await expect(held.request.headers.get('idempotency-key')).toMatch(/^"[0-9a-f-]{36}"$/i);
    await expect(await held.request.clone().json()).toEqual({
      target: { kind: 'post', id: targetId },
      revisionId,
      reason: 'off_topic',
      botToken: 'story-turnstile-1',
    });
    await expect(within(dialog).getByRole('button', { name: m.report_submit() })).toBeDisabled();
    await expect(within(dialog).queryByRole('status', { name: m.report_success() })).toBeNull();

    if (parameters.loseResponse) {
      held.resolve(new Response(null, { status: 503 }));
      await screen.findByText(m.report_retry_uncertain());
      return;
    }
    held.resolve(Response.json({ reportId }, { status: 201 }));
    await within(dialog).findByRole('status', { name: m.report_success() });
    await waitFor(() => expect(dialog).not.toBeInTheDocument(), { timeout: 3000 });
    await expect(await canvas.findByRole('link', { name: m.reporter_status_view() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/moderation/reports/${reportId}`),
    );
    await expect(state.requests).toHaveLength(1);
  },
};

export const LostResponse: Story = {
  ...DeferredSubmission,
  name: 'Verify again after an uncertain submission',
  parameters: { loseResponse: true },
};
