import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../.storybook/kernel-origin';
import { littlePrinceRealm, littlePrinceSpace } from '../kernel/fake/little-prince-readers';
import {
  interfaceBoardId,
  interfaceBoardTitle,
  interfaceRealmHome,
  interfaceReviewBoardTitle,
  interfaceSpaceAddress,
} from '../kernel/fake/realm-home-interface';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from './page';

const meta = {
  title: 'Realms/Directory/Direct Route',
  id: 'community-realms-realm-directory',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The direct Realm directory when a configured site is absent, with fixture communities and ranking pages.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const path = '/realms/directory';
const cursor = 'realm-directory-story-next';
const { realm } = interfaceRealmHome(false);
const quietRealm = {
  realmId: realm.realmId,
  spaceId: realm.spaceId,
  name: realm.title,
  description: realm.summary,
  avatar: null,
};
const activeRealm = {
  realmId: littlePrinceRealm.realmId,
  spaceId: littlePrinceRealm.spaceId,
  name: littlePrinceRealm.title,
  description: littlePrinceRealm.summary,
  avatar: null,
};

/** Preview-only responses. The destination uses the existing Realm home fixture. */
function prepareDirectory(
  respond: (query: URLSearchParams) => Response,
  readDestination?: (pathname: string) => Response | undefined,
) {
  return () => {
    const previous = globalThis.fetch;
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== storyKernelOrigin) return previous(input, init);
      if (url.pathname !== '/v1/realms/discovery') return readDestination?.(url.pathname) ?? previous(input, init);
      if (request.method !== 'GET' || request.headers.has('authorization') || url.searchParams.get('limit') !== '20')
        return Response.json({ code: 'invalid_request' }, { status: 400 });
      return respond(url.searchParams);
    }) as typeof fetch;
    globalThis.fetch = fetcher;
    return () => {
      if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    };
  };
}

const sampleNames = [
  'Reading across languages',
  'Harbour walking club',
  '大聲讀詩與討論翻譯的地方',
  'A community for writers revisiting the long coastal routes and the stories people tell along the way',
  'Les lecteurs du soir',
];
const directoryId = (index: number) => `01a1a801-0000-7000-8000-${String(index).padStart(12, '0')}`;
const longDirectory = Array.from({ length: 240 }, (_, index) => ({
  realmId: directoryId(index + 1),
  spaceId: directoryId(index + 1001),
  name: `${sampleNames[index % sampleNames.length]} · ${index + 1}`,
  description: index % 4 === 0 ? '' : quietRealm.description,
  avatar: null,
}));
const largeFrontiers = Array.from({ length: 11 }, (_, index) => `realm-directory-archive/+page=${index + 2}`);
const prepareLarge = prepareDirectory(
  (query) => {
    const cursor = query.get('cursor');
    const frontier = cursor ? largeFrontiers.indexOf(cursor) : -1;
    if (cursor && frontier === -1) return Response.json({ code: 'invalid_cursor' }, { status: 400 });
    const start = (frontier + 1) * 20;
    const rows = query.get('sort') === 'all' ? longDirectory : longDirectory.toReversed();
    return Response.json({ realms: rows.slice(start, start + 20), next: largeFrontiers[frontier + 1] ?? null });
  },
  (pathname) => {
    const base = interfaceRealmHome(false);
    const space = longDirectory.find((item) => pathname === `/v1/spaces/${item.spaceId}`);
    const spaceFor = ({ realmId, spaceId, name, description }: (typeof longDirectory)[number]) => ({
      ...base.space,
      realmId,
      spaceId,
      address: `realm-directory-${realmId.slice(-12)}`,
      title: name,
      summary: description,
    });
    if (space) return Response.json({ space: spaceFor(space) });
    const [, id, home] = /^\/v1\/realms\/([^/]+)(\/home)?$/.exec(pathname) ?? [];
    const found = longDirectory.find(({ realmId }) => realmId === id);
    if (!found) return;
    const { realmId, spaceId, name, description } = found;
    const realm = { ...base.realm, realmId, spaceId, title: name, summary: description };
    return Response.json(
      home
        ? {
            ...base,
            realm,
            space: spaceFor(found),
            presentation: { ...base.presentation, realmId, spaceId, name, description },
            boards: { items: [], next: null },
            publications: { items: [], next: null },
          }
        : { realm },
    );
  },
);

function browseResponse(query: URLSearchParams) {
  if (query.get('sort') === 'all' && !query.has('cursor'))
    return Response.json({ realms: [quietRealm, activeRealm], next: null });
  if (query.get('sort') === 'trending') return Response.json({ realms: [], next: null });
  if (query.get('sort') === 'popular') {
    if (!query.has('cursor')) return Response.json({ realms: [], next: cursor });
    if (query.get('cursor') === cursor) return Response.json({ realms: [activeRealm], next: null });
  }
  return Response.json({ code: 'invalid_cursor' }, { status: 400 });
}

const prepareBrowse = prepareDirectory(browseResponse);

function prepareQuietRealm(includeDiscussionBoard: boolean) {
  return prepareDirectory(browseResponse, (pathname) => {
    if (pathname !== `/v1/realms/${quietRealm.realmId}/home`) return;
    const home = interfaceRealmHome(false);
    const items = home.boards.items
      .filter((board) => includeDiscussionBoard || board.purpose !== 'discussion')
      .map((board) => ({ ...board, recent: { state: 'current', complete: true, threads: [] } }));
    return Response.json({ ...home, boards: { ...home.boards, items } });
  });
}

const prepareQuietRealmWithDiscussion = prepareQuietRealm(true);
const prepareQuietRealmWithReviews = prepareQuietRealm(false);
const browseRead = fn(browseResponse);
const prepareBrowseReturn = prepareDirectory(browseRead);
let browsePage: PageStoryContext | undefined;

function captureBrowsePage(context: PageStoryContext) {
  browsePage = context;
  return () => {
    if (browsePage === context) browsePage = undefined;
  };
}

export const Home: Story = {
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={prepareBrowse} />,
};

async function enterQuietRealm(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const canvas = within(context.canvasElement);
  const directory = within(canvas.getByRole('main'));
  await userEvent.click(await directory.findByRole('link', { name: quietRealm.name }));
  const feed = within(await canvas.findByRole('region', { name: m.realm_board_recent() }));
  await expect(feed.getByText(m.realm_board_recent_empty())).toBeVisible();
  return { canvas, feed };
}

export const QuietRealmDiscussion: Story = {
  name: 'Quiet Realm · find a discussion Board',
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={prepareQuietRealmWithDiscussion} />,
  play: async (context) => {
    const { canvas, feed } = await enterQuietRealm(context);
    const link = feed.getByRole('link', { name: m.realm_view_categories() });
    await expect(link).toHaveAttribute('href', `/${getLocale()}/spaces/${interfaceSpaceAddress}?view=categories`);
    for (let step = 0; step < 48 && link.ownerDocument.activeElement !== link; step++) await userEvent.tab();
    await expect(link).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const categories = within(await canvas.findByRole('region', { name: m.realm_view_categories() }));
    const board = categories.getByRole('link', { name: interfaceBoardTitle });
    await expect(board).toHaveAttribute('href', `/${getLocale()}/audiences/${interfaceBoardId}`);
    await userEvent.click(board);
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceBoardTitle })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: m.board_sign_in_to_start() })).toBeVisible();
  },
};

export const QuietRealmReviewsOnly: Story = {
  name: 'Quiet Realm · reviews only',
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={prepareQuietRealmWithReviews} />,
  play: async (context) => {
    const { canvas, feed } = await enterQuietRealm(context);
    await expect(feed.queryByRole('link', { name: m.realm_view_categories() })).toBeNull();
    const navigation = within(canvas.getByRole('navigation', { name: m.realm_view_navigation() }));
    await userEvent.click(navigation.getByRole('link', { name: m.realm_view_categories() }));
    const categories = within(await canvas.findByRole('region', { name: m.realm_view_categories() }));
    await expect(categories.getByRole('link', { name: interfaceReviewBoardTitle })).toBeVisible();
    await expect(categories.queryByRole('link', { name: interfaceBoardTitle })).toBeNull();
  },
};

export const LargeDirectory: Story = {
  name: 'Directory with 240 Realms',
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={prepareLarge} />,
};

export const SparseDirectory: Story = {
  name: 'Popular · sparse first page',
  render: () => <PageStory visitor="Signed Out" path={`${path}?sort=popular`} prepareFixture={prepareBrowse} />,
  play: async (context) => {
    await pageReady(context);
    const view = within(await within(context.canvasElement).findByRole('main'));
    await expect(await view.findByText(m.realm_discovery_page_empty())).toBeVisible();
    await expect(view.getByRole('button', { name: m.realm_discovery_continue() })).toBeVisible();
  },
};

export const BrowseAndEnter: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory visitor="Signed Out" path={path} prepareFixture={prepareBrowseReturn} onReady={captureBrowsePage} />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const view = within(await canvas.findByRole('main'));
    await expect(await view.findByRole('heading', { level: 1, name: m.realm_directory_heading() })).toBeVisible();
    await expect(await view.findByRole('link', { name: quietRealm.name })).toBeVisible();
    const sort = within(view.getByRole('group', { name: m.realm_directory_heading() }));
    await expect(sort.getByRole('button', { name: m.realm_directory_all() })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(sort.getByRole('button', { name: m.realm_discovery_trending() }));
    await expect(await view.findByText(m.realm_discovery_empty())).toBeVisible();
    await expect(view.getByText(m.realm_directory_ranked())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_discovery_continue() })).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: m.realm_discovery_popular() }));
    await expect(await view.findByText(m.realm_discovery_page_empty())).toBeVisible();
    await userEvent.click(await view.findByRole('button', { name: m.realm_discovery_continue() }));
    const rankedLink = await view.findByRole('link', { name: activeRealm.name });
    await expect(rankedLink).toHaveAttribute('href', `/${getLocale()}/realms/${activeRealm.realmId}`);
    await expect(view.queryByRole('link', { name: quietRealm.name })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_discovery_continue() })).toBeNull();

    if (!browsePage) throw new Error('The Realm directory router did not mount.');
    const { router } = browsePage;
    const origin = `/${getLocale()}${path}?sort=popular`;
    await expect(router.state.location.publicHref).toBe(origin);
    for (let step = 0; step < 48 && rankedLink.ownerDocument.activeElement !== rankedLink; step++)
      await userEvent.tab();
    await expect(rankedLink).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: littlePrinceSpace.title })).toBeVisible();
    await expect(router.state.location.publicHref).toBe(`/${getLocale()}/spaces/${littlePrinceSpace.address}`);

    const readsBeforeBack = browseRead.mock.calls.length;
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
    const restored = await canvas.findByRole('link', { name: activeRealm.name });
    await waitFor(() => expect(restored).toHaveFocus());
    await expect(restored).toHaveAttribute('href', `/${getLocale()}/realms/${activeRealm.realmId}`);
    await expect(canvas.getByRole('button', { name: m.realm_discovery_popular() })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.queryByRole('button', { name: m.realm_discovery_continue() })).toBeNull();
    await expect(
      browseRead.mock.calls.slice(readsBeforeBack).map(([query]) => [query.get('sort'), query.get('cursor')]),
    ).toEqual([['popular', cursor]]);
  },
};

const prepareClosed = prepareDirectory((query) =>
  query.has('cursor')
    ? Response.json({ code: 'platform_closed' }, { status: 403 })
    : Response.json({ realms: [quietRealm], next: cursor }),
);

export const Closed: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={path}
      prepareFixture={prepareDirectory(() => Response.json({ code: 'platform_closed' }, { status: 403 }))}
    />
  ),
};

export const ContinuationCloses: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={prepareClosed} />,
  play: async (context) => {
    await pageReady(context);
    const view = within(await within(context.canvasElement).findByRole('main'));
    await expect(await view.findByRole('link', { name: quietRealm.name })).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.realm_discovery_continue() }));
    await expect(await view.findByText(m.realm_discovery_closed())).toBeVisible();
    await expect(view.queryByRole('link', { name: quietRealm.name })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_discovery_continue() })).toBeNull();
  },
};
