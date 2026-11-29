import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PageStory, pageReady } from './page';
import { followZoneHome, followZoneMenu } from './zone-navigation';
import { mangaCandidateIds } from '../zones/candidates/manga';
import { mangaOngoingCatalogueRoute } from '../zones/candidates/manga-discovery';

const meta = {
  title: 'Zones/Manga',
  id: 'zones-candidates-manga',
  decorators: [
    (Story) => (
      <div className="[&_[data-zone-page]_[data-slot=type-list]_[data-slot=see-all]]:hidden">
        <Story />
      </div>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A gated Manga candidate with illustrated local samples. The discovery home highlights short reads, fantasy and ongoing series. The Catalogue route lists works, and Volumes is a static guide.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function zonePath(id: string, route = '') {
  return `/zones/${id}${route ? `/${route}` : ''}`;
}

function MangaPreview({ route }: { route?: string }) {
  return <PageStory visitor="Signed Out" path={zonePath(mangaCandidateIds.preview, route)} previewNewTabs />;
}

export const AdmittedPreview = {
  name: 'Home',
  render: () => <MangaPreview />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByRole('heading', { name: 'Discover manga' });
    for (const name of ['Short reads', 'Fantasy', 'Ongoing series']) await view.findByRole('heading', { name });
  },
} satisfies Story;

export const OngoingCatalogue = {
  render: () => <MangaPreview route={mangaOngoingCatalogueRoute} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByRole('heading', { name: 'Ongoing', exact: true });
    await view.findByRole('link', { name: /^Paper Lantern Derby/ });
  },
} satisfies Story;

export const NavigationInteraction = {
  tags: ['interaction'],
  render: () => <MangaPreview />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: 'Browse ongoing manga', exact: true }));
    await view.findByRole('heading', { name: 'Ongoing', exact: true });
    await userEvent.click(await view.findByRole('link', { name: /^Paper Lantern Derby/ }));
    await view.findByRole('heading', { name: 'Paper Lantern Derby' });
    await followZoneMenu(canvasElement, 'Catalogue');
    await view.findByRole('heading', { name: 'Manga catalogue' });
    await view.findByRole('link', { name: /^Clockwork Kites/ });
    await followZoneMenu(canvasElement, 'Volumes');
    await view.findByRole('heading', { name: 'Volumes', level: 2 });
    await view.findByText(/This is a static guide route/);
    await followZoneHome(canvasElement);
    await view.findByRole('heading', { name: 'Discover manga' });
    for (const title of ['Clockwork Kites', 'Moonlit Postcards']) {
      await userEvent.click(await view.findByRole('link', { name: new RegExp(`^${title}`) }));
      await view.findByRole('heading', { name: title });
      await followZoneHome(canvasElement);
      await view.findByRole('heading', { name: 'Discover manga' });
    }
  },
} satisfies Story;

export const ReadyEmpty = {
  name: 'Ready empty · development preview',
  parameters: {
    docs: {
      description: {
        story: 'The configured ComicSeries read is ready and contains no subjects.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(mangaCandidateIds.empty)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByRole('heading', { name: 'Manga' });
    await view.findByText(/Fictional examples for a gated development preview/);
    await expect(view.queryByRole('link', { name: /^Clockwork Kites/ })).not.toBeInTheDocument();
    await expect(view.queryByRole('link', { name: /^Moonlit Postcards/ })).not.toBeInTheDocument();
  },
} satisfies Story;

export const Sparse = {
  name: 'Sparse home · development preview',
  parameters: {
    docs: {
      description: {
        story: 'A ready ComicSeries read with one illustrated local work.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(mangaCandidateIds.sparse)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByRole('link', { name: /^Clockwork Kites/ });
    await expect(view.queryByRole('link', { name: /^Moonlit Postcards/ })).not.toBeInTheDocument();
  },
} satisfies Story;

export const PlatformClosed = {
  name: 'Platform closed · 403 · deferred',
  parameters: {
    docs: {
      description: {
        story: 'The readable public Zone is distinct from its closed source platform.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(mangaCandidateIds.closed)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await within(canvasElement).findByText(/platform_closed/i);
  },
} satisfies Story;

export const SemanticNotReady = {
  name: 'Semantic not ready · 503 · Retry-After 1',
  parameters: {
    docs: {
      description: {
        story: 'Source preparation is unavailable and offers a one-second retry hint.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(mangaCandidateIds.unavailable)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await within(canvasElement).findByText(/semantic_not_ready/i);
  },
} satisfies Story;

export const PrivateOrMissing = {
  name: 'Private or missing · concealed 404',
  parameters: {
    docs: {
      description: {
        story: 'Private and missing targets share the same concealed response.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(mangaCandidateIds.concealed)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByText(/not found/i);
    await expect(view.queryByText(/Clockwork Kites|Moonlit Postcards/)).not.toBeInTheDocument();
  },
} satisfies Story;
