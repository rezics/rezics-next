import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../.storybook/kernel-origin';
import { interfaceRealmHome } from '../kernel/fake/realm-home-interface';
import recordedRealm from '../kernel/recorded/realm.json';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageStory, pageReady } from './page';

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
  realmId: recordedRealm.realm.realmId,
  spaceId: recordedRealm.realm.spaceId,
  name: recordedRealm.realm.title,
  description: recordedRealm.realm.summary,
  avatar: null,
};

/** Preview-only responses. The destination uses the existing Realm home fixture. */
function prepareDirectory(respond: (query: URLSearchParams) => Response) {
  return () => {
    const previous = globalThis.fetch;
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== storyKernelOrigin || url.pathname !== '/v1/realms/discovery') return previous(input, init);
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

const prepareBrowse = prepareDirectory((query) => {
  if (query.get('sort') === 'all' && !query.has('cursor'))
    return Response.json({ realms: [quietRealm, activeRealm], next: null });
  if (query.get('sort') === 'trending') return Response.json({ realms: [], next: null });
  if (query.get('sort') === 'popular') {
    if (!query.has('cursor')) return Response.json({ realms: [], next: cursor });
    if (query.get('cursor') === cursor) return Response.json({ realms: [activeRealm], next: null });
  }
  return Response.json({ code: 'invalid_cursor' }, { status: 400 });
});

export const BrowseAndEnter: Story = {
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={prepareBrowse} />,
  play: async (context) => {
    await pageReady(context);
    const view = within(await within(context.canvasElement).findByRole('main'));
    await expect(await view.findByRole('heading', { level: 1, name: m.realm_directory_heading() })).toBeVisible();
    await expect(await view.findByRole('link', { name: quietRealm.name })).toBeVisible();
    const sort = within(view.getByRole('group', { name: m.realm_directory_heading() }));
    await expect(sort.getByRole('button', { name: m.realm_directory_all() })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(sort.getByRole('button', { name: m.realm_discovery_trending() }));
    await expect(await view.findByText(m.realm_discovery_empty())).toBeVisible();
    await expect(view.getByText(m.realm_directory_ranked())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_discovery_continue() })).toBeNull();

    await userEvent.click(sort.getByRole('button', { name: m.realm_discovery_popular() }));
    await expect(await view.findByText(m.realm_discovery_page_empty())).toBeVisible();
    await userEvent.click(await view.findByRole('button', { name: m.realm_discovery_continue() }));
    const rankedLink = await view.findByRole('link', { name: activeRealm.name });
    await expect(rankedLink).toHaveAttribute('href', `/${getLocale()}/realms/${activeRealm.realmId}`);
    await expect(view.queryByRole('link', { name: quietRealm.name })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_discovery_continue() })).toBeNull();

    await userEvent.click(sort.getByRole('button', { name: m.realm_directory_all() }));
    const link = await view.findByRole('link', { name: quietRealm.name });
    await expect(link).toHaveAttribute('href', `/${getLocale()}/realms/${quietRealm.realmId}`);
    await userEvent.click(link);
    const destination = within(await within(context.canvasElement).findByRole('main'));
    await expect(await destination.findByRole('heading', { level: 2, name: quietRealm.name })).toBeVisible();
  },
};

const prepareClosed = prepareDirectory((query) =>
  query.has('cursor')
    ? Response.json({ code: 'platform_closed' }, { status: 403 })
    : Response.json({ realms: [quietRealm], next: cursor }),
);

export const Closed: Story = {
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
