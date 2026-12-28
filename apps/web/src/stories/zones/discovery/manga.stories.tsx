import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PageStory, pageReady } from '../../page';
import { followZoneHome, followZoneMenu } from '../zone-navigation';
import { mangaCandidateIds } from '../../../kernel/fake/zone-candidates/manga';
import { mangaCatalogueRoutes } from '../../../kernel/fake/zone-candidates/manga-discovery';
import { m } from '../../../paraglide/messages.js';

const meta = {
  title: 'Zones/Discovery/Manga',
  id: 'zones-candidates-manga',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Browse fictional manga by genre, chapter count or publication status. Readers can return from a work to the same list or catalogue window. The Volumes guide explains how chapters are collected.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function zonePath(id: string, route = '') {
  return `/zones/${id}${route ? `/${route}` : ''}`;
}

function MangaPreview({ route, visitor = 'Signed In' }: { route?: string; visitor?: 'Signed In' | 'Signed Out' }) {
  return <PageStory visitor={visitor} path={zonePath(mangaCandidateIds.preview, route)} previewNewTabs />;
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

export const Guest: Story = { render: () => <MangaPreview visitor="Signed Out" /> };

export const Catalogue = {
  render: () => <MangaPreview route={mangaCatalogueRoutes.all} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('heading', { name: 'Manga catalogue', level: 1 });
    await view.findByRole('link', { name: /^Clockwork Kites/ });
    await view.findByRole('link', { name: m.library_more() });
  },
} satisfies Story;

export const OngoingCatalogue = {
  render: () => <MangaPreview route={mangaCatalogueRoutes.ongoing} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByRole('heading', { name: 'Ongoing' });
    await view.findByRole('link', { name: /^Paper Lantern Derby/ });
  },
} satisfies Story;

export const NavigationInteraction = {
  tags: ['!dev', 'interaction'],
  render: () => <MangaPreview />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    const ongoing = await view.findByRole('link', { name: 'Browse ongoing manga' });
    const selection = ongoing.getAttribute('href');
    await userEvent.click(ongoing);
    await view.findByRole('heading', { name: 'Ongoing' });
    await userEvent.click(await view.findByRole('link', { name: /^Paper Lantern Derby/ }));
    await view.findByRole('heading', { name: 'Paper Lantern Derby' });
    const back = await view.findByRole('link', { name: m.zone_subject_return({ name: 'Ongoing' }) });
    await expect(back).toHaveAttribute('href', selection);
    await userEvent.click(back);
    await view.findByRole('heading', { name: 'Ongoing' });
    await view.findByRole('link', { name: /^Paper Lantern Derby/ });
    await expect(view.queryByRole('link', { name: /^Moonlit Postcards/ })).toBeNull();
    await followZoneMenu(canvasElement, 'Catalogue');
    await view.findByRole('heading', { name: 'Manga catalogue' });
    await view.findByRole('heading', { name: 'All manga' });
    await view.findByRole('link', { name: /^Clockwork Kites/ });
    await followZoneMenu(canvasElement, 'Volumes');
    await view.findByRole('heading', { name: 'Volumes', level: 2 });
    await view.findByText(/A volume collects chapters/);
    await userEvent.click(await view.findByRole('link', { name: 'One-shots' }));
    await view.findByRole('heading', { name: 'One-shots' });
    await view.findByRole('link', { name: /^Moonlit Postcards/ });
    await userEvent.click(await view.findByRole('link', { name: 'Completed series' }));
    await view.findByRole('heading', { name: 'Completed series' });
    await view.findByRole('link', { name: /^Tea at Low Tide/ });
    await expect(view.queryByRole('link', { name: /^Moonlit Postcards/ })).toBeNull();
    await userEvent.click(await view.findByRole('link', { name: 'By genre' }));
    await view.findByRole('heading', { name: 'Manga by genre' });
    const fantasy = await view.findByRole('link', { name: 'Fantasy' });
    const genrePath = fantasy.getAttribute('href');
    await userEvent.click(fantasy);
    await view.findByRole('heading', { name: 'Fantasy' });
    await userEvent.click(await view.findByRole('link', { name: /^Under the Glass Orchard/ }));
    await view.findByRole('heading', { level: 1, name: 'Under the Glass Orchard' });
    const genreReturn = await view.findByRole('link', { name: m.zone_subject_return({ name: 'Fantasy' }) });
    await expect(genreReturn).toHaveAttribute('href', genrePath);
    await userEvent.click(genreReturn);
    await view.findByRole('heading', { name: 'Fantasy' });
    await view.findByRole('link', { name: /^Mountain of Small Gods/ });
    await expect(view.queryByRole('link', { name: /^Tea at Low Tide/ })).toBeNull();
    await followZoneHome(canvasElement);
    await view.findByRole('heading', { name: 'Discover manga' });
  },
} satisfies Story;

export const CatalogueContinuation = {
  tags: ['!dev', 'interaction'],
  render: () => <MangaPreview route={mangaCatalogueRoutes.all} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const more = await view.findByRole('link', { name: m.library_more() });
    const returnPath = more.getAttribute('href');
    await expect(returnPath).toMatch(/\?cursor=/);
    await userEvent.click(more);
    const last = /^Under the Glass Orchard/;
    const work = await view.findByRole('link', { name: last });
    await expect(view.queryByRole('link', { name: /^Clockwork Kites/ })).toBeNull();
    await expect(view.queryByRole('link', { name: m.library_more() })).toBeNull();
    await userEvent.click(work);
    await view.findByRole('heading', { level: 1, name: 'Under the Glass Orchard' });
    const back = await view.findByRole('link', { name: m.zone_subject_return({ name: 'Catalogue' }) });
    await expect(back).toHaveAttribute('href', returnPath);
    await userEvent.click(back);
    await view.findByRole('link', { name: last });
    await expect(view.queryByRole('link', { name: /^Clockwork Kites/ })).toBeNull();
  },
} satisfies Story;

export const ReadyEmpty = {
  name: 'Empty Home',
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
    await view.findByText(/Browse manga by title and compare chapter counts/);
    await expect(view.queryByRole('link', { name: /^Clockwork Kites/ })).not.toBeInTheDocument();
    await expect(view.queryByRole('link', { name: /^Moonlit Postcards/ })).not.toBeInTheDocument();
  },
} satisfies Story;

export const Sparse = {
  name: 'Sparse Home',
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
  name: 'Platform Closed',
  tags: ['!dev'],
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
  name: 'Source Unavailable',
  tags: ['!dev'],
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
  name: 'Private or Missing Zone',
  tags: ['!dev'],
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
