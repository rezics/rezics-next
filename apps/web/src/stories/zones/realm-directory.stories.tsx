import { pickZoneName } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { directoryZoneFixtureIdentity, directoryZoneFixtureIds } from '../../kernel/fake/directory-zone-identity';
import { littlePrinceRealm, littlePrinceSpace } from '../../kernel/fake/little-prince-readers';
import { interfaceRealmHome } from '../../kernel/fake/realm-home-interface';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from '../page';
import { prepareDirectoryZoneBindings } from './directory-bindings';
import { discoveryHomePlay, ZonePreview } from './preview';

const path = `/zones/${directoryZoneFixtureIds.realms}`;
const { realm } = interfaceRealmHome(false);
const entries = [realm, littlePrinceRealm].map(({ realmId, spaceId, title, summary }) => ({
  realmId,
  spaceId,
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
      await expect(link.closest('li')).toHaveAttribute('data-discovery-card', 'row');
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
    const link = await canvas.findByRole('link', { name: littlePrinceRealm.title });
    await waitFor(() => expect(current?.router.state.location.publicHref).toBe(`/${getLocale()}${path}`));
    await userEvent.click(link);
    await canvas.findByRole('heading', { level: 1, name: littlePrinceSpace.title });
  },
};

export const Home: Story = {
  name: 'Editorial Preview',
  tags: ['!dev'],
  render: () => <ZonePreview kind="realms" />,
  play: discoveryHomePlay('Realms', 'Meet the makers', 'Find your people'),
};
