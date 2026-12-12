import { pickZoneName } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { directoryZoneFixtureIdentity, directoryZoneFixtureIds } from '../../../kernel/fake/directory-zone-identity';
import { littlePrinceRealm } from '../../../kernel/fake/little-prince-readers';
import { interfaceRealmHome } from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { prepareDirectoryZoneBindings } from '../../zones/directory/directory-bindings';
import { discoveryHomePlay, ZonePreview } from '../../zones/preview';

const path = `/zones/${directoryZoneFixtureIds.realms}`;
const popularCursor = 'zone-realm-directory-next';
const { realm } = interfaceRealmHome(false);
const entries = [realm, littlePrinceRealm].map(({ realmId, address, title, summary }) => ({
  realmId,
  address,
  name: title,
  description: summary,
  avatar: null,
}));
let current: PageStoryContext | undefined;

function capture(context: PageStoryContext) {
  current = context;
  return () => {
    if (current === context) current = undefined;
  };
}

function prepareDirectory() {
  const releaseBindings = prepareDirectoryZoneBindings();
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== storyKernelOrigin || url.pathname !== '/v1/realms/discovery') return previous(input, init);
    if (request.method !== 'GET' || request.headers.has('authorization') || url.searchParams.get('limit') !== '20')
      return Response.json({ code: 'invalid_request' }, { status: 400 });
    const sort = url.searchParams.get('sort');
    if (sort === 'popular') {
      const cursor = url.searchParams.get('cursor');
      if (cursor === null) return Response.json({ realms: [], next: popularCursor });
      if (cursor === popularCursor) return Response.json({ realms: entries, next: null });
      return Response.json({ code: 'invalid_cursor' }, { status: 400 });
    }
    const realms = sort === 'trending' ? [] : entries;
    return Response.json({ realms, next: null });
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    releaseBindings();
  };
}

const meta = {
  title: 'Realms/Directory/Browse Realms',
  id: 'zones-realm-directory',
  parameters: {
    layout: 'fullscreen',
    reportPreview: true,
    docs: {
      description: {
        component: 'The public Realm directory rendered as a configured Zone home with fixture communities.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={prepareDirectory} onReady={capture} />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function directory({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const canvas = within(canvasElement);
  const title = pickZoneName(directoryZoneFixtureIdentity('realms'), getLocale()).text;
  await expect(await canvas.findByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(canvasElement.querySelector('[data-zone-shell]')).toBeVisible();
  return { canvas, title };
}

export const PublicHome: Story = {
  name: 'Home',
  play: async (context) => {
    const { canvas } = await directory(context);
    for (const entry of entries) {
      const link = await canvas.findByRole('link', { name: entry.name });
      await expect(link).toHaveAttribute('href', `/${getLocale()}/realms/${entry.realmId}`);
      const row = link.closest('li')!;
      await expect(row).toHaveAttribute('data-discovery-card', 'row');
      await expect(within(row).getByRole('button', { name: m.report_more() })).toBeVisible();
    }
  },
};

function trendingDirectory() {
  return (
    <PageStory
      visitor="Signed Out"
      path="/realms/directory?sort=trending#directory"
      prepareFixture={prepareDirectory}
      onReady={capture}
    />
  );
}

async function trending(context: { canvasElement: HTMLElement }) {
  const { canvas, title } = await directory(context);
  const sort = within(canvas.getByRole('group', { name: title }));
  await expect(sort.getByRole('button', { name: m.realm_discovery_trending() })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(await canvas.findByText(m.realm_discovery_empty())).toBeVisible();
  await waitFor(() =>
    expect(current?.router.state.location.publicHref).toBe(`/${getLocale()}${path}?sort=trending#directory`),
  );
  return { canvas, sort };
}

export const Catalogue: Story = {
  name: 'Trending · empty',
  render: trendingDirectory,
  play: async (context) => {
    await trending(context);
  },
};

export const SortAndEnter: Story = {
  tags: ['!dev', 'interaction'],
  render: trendingDirectory,
  play: async (context) => {
    const { canvas, sort } = await trending(context);
    await userEvent.click(sort.getByRole('button', { name: m.realm_directory_all() }));
    await expect(await canvas.findByRole('link', { name: littlePrinceRealm.title })).toBeVisible();
    await waitFor(() => expect(current?.router.state.location.publicHref).toBe(`/${getLocale()}${path}`));
    const popular = { name: m.realm_discovery_popular() };
    await userEvent.click(canvas.getByRole('button', popular));
    await expect(await canvas.findByText(m.realm_discovery_page_empty())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_discovery_continue() }));
    const link = await canvas.findByRole('link', { name: littlePrinceRealm.title });
    const href = `/${getLocale()}/realms/${littlePrinceRealm.realmId}`;
    await expect(link).toHaveAttribute('href', href);
    if (!current) throw new Error('The configured Realm directory router did not mount.');
    const { router } = current;
    const origin = `/${getLocale()}${path}?sort=popular`;
    await expect(router.state.location.publicHref).toBe(origin);
    for (let step = 0; step < 48 && link.ownerDocument.activeElement !== link; step++) await userEvent.tab();
    await expect(link).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: littlePrinceRealm.title })).toBeVisible();
    await expect(router.state.location.publicHref).toBe(
      `/${getLocale()}/realms/by-address/${littlePrinceRealm.address}`,
    );

    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
    const restored = await canvas.findByRole('link', { name: littlePrinceRealm.title });
    await waitFor(() => expect(restored).toHaveFocus());
    await expect(restored).toHaveAttribute('href', href);
    await expect(canvas.getByRole('button', popular)).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('link', { name: realm.title })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.realm_discovery_continue() })).toBeNull();
  },
};

export const Home: Story = {
  name: 'Editorial Preview',
  tags: ['!dev'],
  render: () => <ZonePreview kind="realms" />,
  play: discoveryHomePlay('Realms', 'Meet the makers', 'Find your people'),
};
