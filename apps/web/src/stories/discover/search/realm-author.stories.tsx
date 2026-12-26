import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { realm } from '../../../kernel/recorded/board-realm-realm.json';
import { thread } from '../../../kernel/recorded/board-realm-thread.json';
import { expect, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory, type PageStoryContext } from '../../page';

function prepareAuthor() {
  const release = prepareStoryServerRequests();
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin === storyKernelOrigin && request.method === 'GET') {
      if (pathname === '/v1/accounts' && searchParams.has('handle'))
        return Response.json({
          accounts:
            searchParams.get('handle') === 'mira' ? [{ id: thread.authorId, state: 'active', handle: 'mira' }] : [],
        });
      if (pathname === '/v1/accounts/' + thread.authorId + '/threads' && searchParams.get('realmId') === realm.realmId)
        return Response.json({ threads: searchParams.get('kind') === 'discussion' ? [thread] : [], next: null });
      if (pathname === '/v1/accounts/' + thread.authorId + '/posts') return Response.json({ posts: [], next: null });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    release();
  };
}

let visit: PageStoryContext | undefined;
const meta = {
  title: 'Discover/Search/Posts by author',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareSessionOnEntry
      path={'/search/realm-author?realm=' + realm.realmId + '&author=mira'}
      prepareFixture={prepareAuthor}
      onReady={(context) => {
        visit = context;
        return () => {
          if (visit === context) visit = undefined;
        };
      }}
    />
  ),
} satisfies Meta;
export default meta;
export const Discussions: StoryObj<typeof meta> = {};

export const OrderAndReturn: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    const result = () => canvas.findByRole('link', { name: /Which edition should I start with/ });
    await userEvent.click(await canvas.findByRole('link', { name: m.library_sort_oldest() }));
    await waitFor(() =>
      expect(canvas.getByRole('link', { name: m.library_sort_oldest() })).toHaveAttribute('aria-current', 'page'),
    );
    const kind = () => canvas.getByRole('combobox', { name: m.search_result_kind() });
    await chooseSelectValue(kind(), 'review');
    await userEvent.click(canvas.getByRole('button', { name: m.search_submit() }));
    await waitFor(() => expect(visit!.router.state.location.search).toMatchObject({ order: 'oldest', kind: 'review' }));
    visit!.router.history.back();
    (await result()).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: thread.title, level: 1 });
    visit!.router.history.back();
    const returned = await result();
    await waitFor(() => expect(returned).toHaveFocus());
  },
};
