import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { PageStory, pageReady } from '../../page';
import { followZoneHome, followZoneMenu } from '../zone-navigation';
import { anime, animeSpecial, animeSummary } from '../../../kernel/fixtures/anime-showcase';
import { selectAnimeShowcase } from '../../../kernel/fake/anime-showcase';
import { animeCandidateIds, animeCandidateSubjectIds } from '../../../kernel/fake/zone-candidates/anime';
import {
  animeCurrentQuarter,
  animeDiscoveryWorks,
  animePairRoute,
  animeQuarterRoute,
  animeShortRoute,
} from '../../../kernel/fake/zone-candidates/anime-discovery';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const previewPath = (id: string, route = '') => `/zones/${id}${route ? `/${route}` : ''}`;
const discoveryPath = (route = '') => previewPath(animeCandidateIds.admittedPreview, route);
const cataloguePath = discoveryPath('catalogue');
const airingRoute = animeQuarterRoute(animeCurrentQuarter.id, 'airing');

const meta = {
  title: 'Zones/Discovery/Anime',
  id: 'zones-candidates-anime',
  component: PageStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'This gated Anime Zone uses a fictional 29 November 2026 schedule and original illustrations. Browse by broadcast quarter, follow an airing series or pick a film by runtime. After dark pairs two existing screen works. Their subject pages own the production details.',
      },
    },
  },
  args: {
    visitor: 'Signed In',
    path: discoveryPath(),
    prepareFixture: () => {
      selectAnimeShowcase('rich');
      return () => selectAnimeShowcase();
    },
    previewNewTabs: true,
  },
} satisfies Meta<typeof PageStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AdmittedPreviewDeferred: Story = {
  name: 'Home',
};

export const Guest: Story = { args: { visitor: 'Signed Out' } };

export const Index: Story = {
  name: 'Catalogue',
  args: { path: cataloguePath },
};

export const WeeklyBroadcasts: Story = {
  name: 'Broadcasts this week',
  args: { path: discoveryPath('seasons') },
};

export const CurrentSeasonAiring: Story = {
  name: 'Season · airing',
  args: { path: discoveryPath(airingRoute) },
};

export const CurrentSeasonCompleted: Story = {
  name: 'Season · completed',
  args: { path: discoveryPath(animeQuarterRoute(animeCurrentQuarter.id, 'completed')) },
};

export const WinterPremiere: Story = {
  name: 'Season · winter premiere',
  args: { path: discoveryPath(animeQuarterRoute('winter-2027')) },
};

export const ShortFilms: Story = {
  name: 'Films under 90 minutes',
  args: { path: discoveryPath(animeShortRoute) },
};

export const AfterDark: Story = {
  name: 'After dark · companion film and series',
  args: { path: discoveryPath(animePairRoute) },
};

async function visitAndReturn(
  { canvas, userEvent }: Parameters<NonNullable<Story['play']>>[0],
  work: { id: string; label: string },
  route: string,
  backName: string,
) {
  const returnPath = `/${getLocale()}${discoveryPath(route)}`;
  const title = { name: (name: string) => name.startsWith(work.label) };
  const link = await canvas.findByRole('link', title);
  const destination = new URL(link.getAttribute('href')!, location.origin);
  await expect(destination.pathname).toBe(`/${getLocale()}${discoveryPath(`subjects/${work.id}`)}`);
  await expect(destination.searchParams.get('via')).toBe(returnPath);
  await userEvent.click(link);
  await canvas.findByRole('heading', { name: work.label });
  const back = await canvas.findByRole('link', { name: m.zone_subject_return({ name: backName }) });
  await expect(back).toHaveAttribute('href', returnPath);
  await userEvent.click(back);
  await canvas.findByRole('link', title);
}

export const NavigationInteraction: Story = {
  name: 'Switch from films to a completed season',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    await pageReady({ canvasElement });
    await canvas.findByRole('heading', { name: 'Discover anime' });
    for (const name of [`${animeCurrentQuarter.label} lineup`, 'Coming · Winter 2027', 'Films']) {
      await canvas.findByRole('region', { name });
    }
    await followZoneMenu(canvasElement, 'Films');
    await canvas.findByRole('heading', { name: 'Anime films' });
    await expect(canvas.queryByRole('link', { name: /^Moss and Meteors/ })).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole('link', { name: /^The Lantern on Sora Bay/ }));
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
    await expect(canvas.queryByRole('link', { name: /^Glass Sky Express/ })).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole('link', { name: /^Orchard of Echoes/ }));
    await canvas.findByRole('heading', { name: 'Orchard of Echoes' });
  },
};

export const IndexReadingJourney: Story = {
  name: 'Return to the catalogue and browse series',
  tags: ['!dev', 'interaction'],
  args: { path: cataloguePath },
  play: async (context) => {
    const { canvas, canvasElement } = context;
    const works = within(await canvas.findByRole('region', { name: 'Works' }));
    await works.findByRole('link', { name: /^A Map for Cloud Harbour/ });
    await works.findByRole('link', { name: /^Moss and Meteors/ });
    await expect(works.getAllByRole('listitem')).toHaveLength(animeDiscoveryWorks.length);
    await expect(works.queryByRole('link', { name: /home-video release/ })).not.toBeInTheDocument();
    await expect(works.queryByRole('link', { name: m.home_see_all() })).not.toBeInTheDocument();
    await visitAndReturn(
      context,
      { id: animeCandidateSubjectIds.film, label: 'The Lantern on Sora Bay' },
      'catalogue',
      'Catalogue',
    );
    await followZoneMenu(canvasElement, 'Series');
    await canvas.findByRole('heading', { name: 'Anime series' });
    await canvas.findByRole('link', { name: /^Moss and Meteors/ });
    await expect(canvas.queryByRole('link', { name: /^The Lantern on Sora Bay/ })).not.toBeInTheDocument();
  },
};

export const AiringReturn: Story = {
  name: 'Find this week’s episode and return to airing series',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const { canvas, userEvent } = context;
    await userEvent.click(await canvas.findByRole('link', { name: 'This week’s broadcasts' }));
    const day = within(await canvas.findByRole('region', { name: 'Wednesday, December 2' }));
    await day.findByText(/Moss and Meteors · Episode 9/);
    await userEvent.click(await canvas.findByRole('link', { name: 'Browse airing series' }));
    await visitAndReturn(
      context,
      { id: animeCandidateSubjectIds.series, label: 'Moss and Meteors' },
      airingRoute,
      'Airing',
    );
    await canvas.findByRole('heading', { name: 'Airing' });
    await expect(canvas.queryByRole('link', { name: /^Orchard of Echoes/ })).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole('link', { name: 'Winter 2027' }));
    await canvas.findByRole('link', { name: /^Snowlight Patrol/ });
    await expect(canvas.queryByRole('link', { name: /^Moss and Meteors/ })).not.toBeInTheDocument();
  },
};

export const FilmReturn: Story = {
  name: 'Return to short films and find the companion series',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const { canvas, userEvent } = context;
    await userEvent.click(await canvas.findByRole('link', { name: 'Films under 90 minutes' }));
    await canvas.findByRole('heading', { name: 'One short evening' });
    await visitAndReturn(context, animeSpecial, animeShortRoute, 'Under 90 Minutes');
    await canvas.findByRole('link', { name: /^A Map for Cloud Harbour/ });
    await expect(canvas.queryByRole('link', { name: /^After the Tide/ })).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole('link', { name: 'After dark · a series and its film' }));
    const pair = within(await canvas.findByRole('region', { name: 'The observatory and the night bus' }));
    await expect(pair.getAllByRole('listitem')).toHaveLength(2);
    for (const work of [anime, animeSpecial]) {
      const title = animeSummary(work.id, getLocale()).label.value;
      const link = pair.getByRole('link', { name: (name) => name.startsWith(title) });
      await expect(link).toHaveAttribute('href', expect.stringContaining(`/subjects/${work.id}?`));
    }
  },
};

export const ReadyEmptyPreviewDeferred: Story = {
  name: 'Empty Home',
  args: { path: previewPath(animeCandidateIds.readyEmpty) },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Anime', level: 1 });
    await canvas.findByText('Films and television series by title.');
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
  play: async ({ canvas }) => {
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
  tags: ['!dev'],
  args: { path: previewPath(animeCandidateIds.platformClosed) },
  play: async ({ canvas }) => {
    await canvas.findByText(/platform_closed/i);
  },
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
  tags: ['!dev'],
  args: { path: previewPath(animeCandidateIds.semanticUnavailable) },
  play: async ({ canvas }) => {
    await canvas.findByText(/semantic_not_ready/i);
  },
  parameters: {
    docs: {
      description: {
        story: 'The source is unavailable with semantic_not_ready and Retry-After: 1.',
      },
    },
  },
};

async function concealedAnime({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: m.not_found_heading() });
  await expect(view.queryByRole('navigation', { name: m.zone_navigation() })).toBeNull();
  await expect(view.queryByRole('link', { name: /Moss and Meteors/ })).toBeNull();
}

export const PrivatePreviewDeferred: Story = {
  name: 'Private or Missing Zone',
  tags: ['!dev'],
  args: { path: previewPath(animeCandidateIds.private) },
  play: concealedAnime,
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
  tags: ['!dev'],
  args: { path: previewPath(animeCandidateIds.missing) },
  play: concealedAnime,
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
  args: { path: discoveryPath('films') },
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
  args: { path: discoveryPath('releases') },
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
  args: { path: discoveryPath('series') },
  parameters: {
    docs: {
      description: {
        story: 'The series view of the local Anime catalogue.',
      },
    },
  },
};
