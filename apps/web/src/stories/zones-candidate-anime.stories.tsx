import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PageStory } from './page';
import { followZoneHome, followZoneMenu } from './zone-navigation';
import { animeCandidateIds } from '../zones/candidates/anime';
import { animeCurrentQuarter, animeQuarterRoute } from '../zones/candidates/anime-discovery';

const previewPath = (id: string, route = '') => `/zones/${id}${route ? `/${route}` : ''}`;

const meta = {
  title: 'Zones/Anime',
  id: 'zones-candidates-anime',
  component: PageStory,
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
          'The routed Anime home with development fixtures. Browse illustrated sample works by broadcast quarter, status and medium and open the Catalogue, Films, Series and Releases routes.',
      },
    },
  },
  args: {
    visitor: 'Signed Out',
    path: previewPath(animeCandidateIds.admittedPreview),
    previewNewTabs: true,
  },
} satisfies Meta<typeof PageStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AdmittedPreviewDeferred: Story = {
  name: 'Home',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Discover anime' });
    for (const name of [`${animeCurrentQuarter.label} lineup`, 'Coming · Winter 2027', 'Films']) {
      await canvas.findByRole('heading', { name });
    }
  },
};

export const CurrentSeasonAiring: Story = {
  name: 'Season · airing',
  args: { path: previewPath(animeCandidateIds.admittedPreview, animeQuarterRoute(animeCurrentQuarter.id, 'airing')) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: animeCurrentQuarter.label, level: 1 });
    await canvas.findByRole('heading', { name: 'Airing' });
    await canvas.findByRole('link', { name: /^Glass Sky Express/ });
  },
};

export const CurrentSeasonCompleted: Story = {
  name: 'Season · completed',
  args: {
    path: previewPath(animeCandidateIds.admittedPreview, animeQuarterRoute(animeCurrentQuarter.id, 'completed')),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: animeCurrentQuarter.label, level: 1 });
    await canvas.findByRole('heading', { name: 'Completed' });
    await canvas.findByRole('link', { name: /^Orchard of Echoes/ });
  },
};

export const NavigationInteraction: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await followZoneMenu(canvasElement, 'Catalogue');
    await canvas.findByRole('heading', { name: 'Anime catalogue' });
    await canvas.findByRole('link', { name: /^Moss and Meteors/ });
    await followZoneMenu(canvasElement, 'Films');
    await canvas.findByRole('heading', { name: 'Anime films' });
    await expect(canvas.queryByRole('link', { name: /^Moss and Meteors/ })).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole('link', { name: /The Lantern on Sora Bay/ }));
    await canvas.findByRole('heading', { name: 'The Lantern on Sora Bay' });
    await followZoneHome(canvasElement);
    await canvas.findByRole('heading', { name: 'Discover anime' });
    await userEvent.click(await canvas.findByRole('link', { name: animeCurrentQuarter.label }));
    await canvas.findByRole('heading', { name: 'Full lineup' });
    await userEvent.click(await canvas.findByRole('link', { name: 'Airing' }));
    await canvas.findByRole('heading', { name: 'Airing' });
    await canvas.findByRole('link', { name: /^Glass Sky Express/ });
    await userEvent.click(await canvas.findByRole('link', { name: 'Completed' }));
    await canvas.findByRole('heading', { name: 'Completed' });
    await userEvent.click(await canvas.findByRole('link', { name: /^Orchard of Echoes/ }));
    await canvas.findByRole('heading', { name: 'Orchard of Echoes' });
  },
};

export const ReadyEmptyPreviewDeferred: Story = {
  name: 'Empty Home',
  args: { path: previewPath(animeCandidateIds.readyEmpty) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Anime' });
    await canvas.findByText(/Anime candidate — gated development preview/);
    await expect(canvas.queryByRole('link', { name: /The Lantern on Sora Bay/ })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('link', { name: /Moss and Meteors/ })).not.toBeInTheDocument();
  },
  parameters: {
    docs: {
      description: {
        story: 'The home source is ready and returns no matching works.',
      },
    },
  },
};

export const SparsePreviewDeferred: Story = {
  name: 'Sparse Home',
  args: { path: previewPath(animeCandidateIds.sparse) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: /The Lantern on Sora Bay/ });
    await canvas.findByRole('link', { name: /Moss and Meteors/ });
    await expect(canvas.queryByRole('link', { name: /A Map for Cloud Harbour/ })).not.toBeInTheDocument();
  },
  parameters: {
    docs: {
      description: {
        story: 'The home source is ready with a small fictional sample.',
      },
    },
  },
};

export const PlatformClosedPreviewDeferred: Story = {
  name: 'Platform Closed',
  args: { path: previewPath(animeCandidateIds.platformClosed) },
  parameters: {
    docs: {
      description: {
        story: 'The configured source read is explicitly gated with platform_closed.',
      },
    },
  },
};

export const SemanticUnavailablePreviewDeferred: Story = {
  name: 'Source Unavailable',
  args: { path: previewPath(animeCandidateIds.semanticUnavailable) },
  parameters: {
    docs: {
      description: {
        story: 'The source is unavailable with semantic_not_ready and Retry-After: 1.',
      },
    },
  },
};

export const PrivatePreviewDeferred: Story = {
  name: 'Concealed Private Zone',
  args: { path: previewPath(animeCandidateIds.private) },
  parameters: {
    docs: {
      description: {
        story: 'An anonymous private target is concealed with a 404 response.',
      },
    },
  },
};

export const MissingPreviewDeferred: Story = {
  name: 'Missing Zone',
  args: { path: previewPath(animeCandidateIds.missing) },
  parameters: {
    docs: {
      description: {
        story: 'A missing target has the same concealed 404 response as a private target.',
      },
    },
  },
};

export const FilmsStaticPreviewDeferred: Story = {
  name: 'Film catalogue',
  args: { path: previewPath(animeCandidateIds.admittedPreview, 'films') },
  parameters: {
    docs: {
      description: {
        story: 'The film view of the local Anime catalogue.',
      },
    },
  },
};

export const ReleasesPreviewDeferred: Story = {
  name: 'Releases Catalogue',
  args: { path: previewPath(animeCandidateIds.admittedPreview, 'releases') },
  parameters: {
    docs: {
      description: {
        story: 'A fictional carrier list using the distinct rezics:AnimeRelease type.',
      },
    },
  },
};

export const SeriesStaticPreviewDeferred: Story = {
  name: 'Series catalogue',
  args: { path: previewPath(animeCandidateIds.admittedPreview, 'series') },
  parameters: {
    docs: {
      description: {
        story: 'The series view of the local Anime catalogue.',
      },
    },
  },
};
