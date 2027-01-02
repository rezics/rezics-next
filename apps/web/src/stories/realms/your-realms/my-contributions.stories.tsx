import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  interfaceCursors,
  interfaceInventory,
  interfaceRealmId,
  interfaceRealmTitle,
  newestRealmDiscussions,
} from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { PageStory, type PageStoryContext } from '../../page';

const first = newestRealmDiscussions[0]!;
const reader = first.authorId;
const older = newestRealmDiscussions[4]!;
const inventory = '/realms';
const mine = '/search/realm-author?realm=' + interfaceRealmId + '&scope=self';
type Mode = 'member' | 'retry' | 'closed' | 'sparse';

function fixture(mode: Mode) {
  let visit: PageStoryContext | undefined;
  let interrupted = mode === 'retry';
  function prepare() {
    const release = prepareStoryServerRequests();
    const previous = globalThis.fetch;
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.origin !== storyKernelOrigin) return previous(input, init);
      const request = new Request(input, init);
      if (request.method !== 'GET' || !request.headers.has('authorization')) return previous(request);
      if (url.pathname === '/v1/me/realms') {
        const page = interfaceInventory(interfaceCursors.member)!;
        page.items[0]!.current.actions.manage = { state: 'prohibited', reason: 'not_authorized' };
        return Response.json(page);
      }
      const params = url.searchParams;
      if (params.get('realmId') !== interfaceRealmId || !url.pathname.startsWith('/v1/accounts/' + reader + '/'))
        return previous(request);
      if (interrupted) {
        interrupted = false;
        return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      }
      if (mode === 'closed') return Response.json({ code: 'not_found' }, { status: 404 });
      if (mode === 'sparse' && !params.has('cursor') && params.get('kind') === 'discussion')
        return Response.json({
          threads: [],
          next: params.get('order') === 'oldest' ? 'newer/+posts=' : 'older/+posts=',
        });
      return previous(request);
    }) as typeof fetch;
    globalThis.fetch = fetcher;
    return () => {
      if (globalThis.fetch === fetcher) globalThis.fetch = previous;
      release();
    };
  }
  return {
    prepare,
    capture(context: PageStoryContext) {
      visit = context;
      return () => {
        if (visit === context) visit = undefined;
      };
    },
    back: () => visit!.router.history.back(),
    signOut: () =>
      visit!.queryClient.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null }),
  };
}
type Fixture = ReturnType<typeof fixture>;
const load =
  (path: string, mode: Mode = 'member') =>
  () => ({ source: fixture(mode), path });
const meta = {
  title: 'Realms/Your Realms/My contributions',
  parameters: { layout: 'fullscreen' },
  loaders: [load(mine)],
  render: (_, { loaded }) => {
    const source = loaded.source as Fixture;
    return (
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        accountId={reader}
        path={loaded.path}
        prepareFixture={source.prepare}
        onReady={source.capture}
      />
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Discussions: Story = {};
export const FromMembership: Story = { loaders: [load(inventory)] };
export const NoLongerVisible: Story = { loaders: [load(mine, 'closed')] };
export const Retry: Story = { loaders: [load(mine, 'retry')] };
export const Expired: Story = { loaders: [load(mine + '&cursor=expired')] };
export const Sparse: Story = { loaders: [load(mine, 'sparse')] };

export const ReturnToReply: Story = {
  loaders: [load(inventory)],
  play: async ({ canvasElement, userEvent, loaded }) => {
    const canvas = within(canvasElement);
    const source = loaded.source as Fixture;
    const contributions = () => canvas.findByRole('link', { name: m.my_realms_contributions() });
    (await contributions()).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await canvas.findByRole('link', { name: m.search_realm_author_replies() }));
    const result = () => canvas.findByRole('link', { name: /I want to read both translations side by side/ });
    const reply = await result();
    const href = new URL(reply.getAttribute('href')!, location.origin);
    const id = href.searchParams.get('post');
    await expect(id).toBeTruthy();
    await expect(href.hash).toBe('#post-' + id);
    reply.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: first.title });
    await waitFor(() => expect(canvasElement.ownerDocument.getElementById('post-' + id)).toHaveFocus());
    await expect(canvas.queryByText(m.thread_post_unavailable())).toBeNull();
    await expect(canvas.queryByText(m.board_pin_pin())).toBeNull();
    source.back();
    await waitFor(async () => expect(await result()).toHaveFocus());
    source.back();
    await canvas.findByRole('link', { name: /Reading The Little Prince again as an adult/ });
    source.back();
    await waitFor(async () => expect(await contributions()).toHaveFocus());
  },
};
export const SessionEnded: Story = {
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: /Reading The Little Prince again as an adult/ });
    (loaded.source as Fixture).signOut();
    await within(canvas.getByRole('main')).findByRole('link', { name: m.account_sign_in() });
    await expect(canvas.queryByText(interfaceRealmTitle)).toBeNull();
    await expect(canvasElement.querySelector('[data-author-result]')).toBeNull();
  },
};

export const OlderDiscussion: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, userEvent, loaded }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const source = loaded.source as Fixture;
    await userEvent.click(await main.findByRole('link', { name: m.library_sort_oldest() }));
    await userEvent.click(
      await main.findByRole('link', {
        name: (name) => name.endsWith([m.library_window_number({ page: 2 }), interfaceRealmTitle].join(' · ')),
      }),
    );
    const chosen = () => main.findByRole('link', { name: /Which translation stayed with you/ });
    (await chosen()).focus();
    await userEvent.keyboard('{Enter}');
    await main.findByRole('heading', { level: 1, name: first.title });
    source.back();
    await waitFor(async () => expect(await chosen()).toHaveFocus());
    await expect(main.getByRole('link', { name: m.library_sort_oldest() })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(
      main.getByRole('link', {
        name: (name) => name.endsWith([m.library_window_number({ page: 1 }), interfaceRealmTitle].join(' · ')),
      }),
    );
    await expect(await main.findByText(older.title)).toBeVisible();
  },
};
