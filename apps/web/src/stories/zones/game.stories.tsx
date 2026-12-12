import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { getLocale } from '../../paraglide/runtime.js';
import { videoGameZoneIds, videoGameWorks } from '../../zones/candidates/game';
import { gamesPreview } from '../../zones/previews/games';
import { PageStory, pageReady } from '../page';
import { followZoneHome, followZoneMenu } from '../zone-navigation';
import { EditorialZoneSettings } from './editorial-settings';
import { discoveryHomePlay, zonePreviewState, ZonePreview } from './preview';

const meta = {
  title: 'Zones/Game',
  id: 'zones-game',
  component: ZonePreview,
  args: { kind: 'games' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Home, Categories and Catalogue use an illustrated Game Zone preview. The gated source examples render the routed Zone reader with fictional catalogue responses.',
      },
    },
  },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = zonePreviewState('', 'Games');
export const Categories: Story = { ...zonePreviewState('topics', 'Find something to play') };
export const Catalogue: Story = { ...zonePreviewState('games', 'All Games') };
export const CataloguePageTwo: Story = {
  args: { path: 'games', search: 'sort=title&page=2' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('navigation', { name: 'Result pages' });
    const pages = () => within(canvas.getByRole('navigation', { name: 'Result pages' }));
    await expect(pages().getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
    const previous = pages().getByRole('button', { name: 'Previous page' });
    expect(previous).toHaveAttribute('href', `/${getLocale()}/zones/preview/games/games?sort=title`);
    await userEvent.click(previous);
    await waitFor(() =>
      expect(pages().getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page'),
    );
    await expect(canvas.getByRole('combobox', { name: 'Sort' })).toHaveValue('title');
  },
};
export const GenreWithMode: Story = { ...zonePreviewState('games/puzzles', 'Puzzles', 'mode=local-co-op') };
export const AnyCoOpOnSwitch: Story = { ...zonePreviewState('games/co-op', 'Play together', 'platform=switch') };
export const LocalCoOpOnSwitch: Story = {
  ...zonePreviewState('games/local-co-op', 'Local co-op', 'platform=switch'),
};
export const OnlineCoOpOnLinux: Story = {
  ...zonePreviewState('games/online-co-op', 'Online co-op', 'platform=linux'),
};
export const NoSearchMatches: Story = {
  ...zonePreviewState('games', 'All Games', 'q=unlisted-sample-title', 'No works match these filters.'),
};
export const InvalidFilterAndPage: Story = {
  ...zonePreviewState('games', 'All Games', 'platform=unknown&sort=invalid&page=999999'),
};
export const NintendoSwitch: Story = { ...zonePreviewState('games', 'All Games', 'platform=switch') };
export const PC: Story = { name: 'PC', ...zonePreviewState('games', 'All Games', 'platform=pc') };
export const PlayStation: Story = {
  ...zonePreviewState('games', 'All Games', 'platform=playstation', 'Pilgrim Tide'),
};
export const VR: Story = { name: 'VR', ...zonePreviewState('games', 'All Games', 'platform=vr', 'Orbital Dive') };
export const BeyondTheMap: Story = {
  ...zonePreviewState('games/hidden-maps', 'Beyond the Map', '', 'Harbour Lights'),
};
export const MoreToExplore: Story = { ...zonePreviewState('games/new', 'More to explore', '', 'Beacon Crews') };
export const PaperMapClub: Story = { ...zonePreviewState('collections/paper-maps', 'Paper Map Club picks') };
export const StarterGuide: Story = { ...zonePreviewState('guides/first-puzzles', 'Start with story puzzles') };
export const MissingCollection: Story = { ...zonePreviewState('collections/missing', 'Page not found') };
export const HomeBrowsingInteraction: Story = {
  tags: ['!dev', 'interaction'],
  play: discoveryHomePlay('Games', 'Play on the go', 'Find your next game'),
};

const previewPath = `/zones/${videoGameZoneIds.admittedPreview}`;

function zonePath(id: string): string {
  return `/zones/${id}`;
}

function page(path: string) {
  return <PageStory visitor="Signed Out" path={path} previewNewTabs />;
}

function openGamePage(route = '') {
  return async (link: HTMLElement) => {
    const suffix = route ? `${previewPath}/${route}` : previewPath;
    expect(link.getAttribute('href')?.split(/[?#]/, 1)[0]?.endsWith(suffix)).toBe(true);
    await activateByKeyboard(link);
  };
}

async function activateByKeyboard(link: HTMLElement): Promise<void> {
  link.focus();
  await userEvent.keyboard('{Enter}');
}

export const AdmittedPreview: Story = {
  name: 'Gated Source Preview',
  render: () => page(previewPath),
  parameters: {
    docs: {
      description: {
        story:
          'The real Zone route renders the starter home through an explicit development-only admitted fixture. Each row is a fictional schema:VideoGame work and opens its own Zone subject read.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(within(canvasElement).getByRole('main'));
    await expect(await main.findByRole('heading', { name: 'Video games', level: 2 })).toBeVisible();
    await expect(main.getByText(/Development preview, deferred/)).toBeVisible();
  },
};

export const GatedSourceJourney: Story = {
  tags: ['!dev', 'interaction'],
  render: () => page(previewPath),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const mainElement = () => canvas.getByRole('main');
    const main = () => within(mainElement());
    const heading = (name: string) =>
      waitFor(() => expect(main().getByRole('heading', { name, level: 2 })).toBeVisible());
    await heading('Video games');
    await waitFor(() => expect(main().getByText(/Development preview, deferred/)).toBeVisible());

    await followZoneMenu(canvasElement, 'Add Ons', openGamePage('add-ons'));
    await heading('Add-ons');
    expect(mainElement().querySelector('[data-slot="type-list"]')).toBeNull();

    await followZoneHome(canvasElement, openGamePage());
    await heading('Video games');

    await followZoneMenu(canvasElement, 'Releases', openGamePage('releases'));
    await heading('Releases');
    expect(mainElement().querySelector('[data-slot="type-list"]')).toBeNull();

    await followZoneHome(canvasElement, openGamePage());
    await heading('Video games');

    const firstWork = videoGameWorks[0]!;
    const subjectLink = () => main().getByRole('link', { name: new RegExp('^' + RegExp.escape(firstWork.label)) });
    await waitFor(() => expect(subjectLink()).toBeVisible());
    expect(subjectLink().getAttribute('href')).toContain(
      `/zones/${videoGameZoneIds.admittedPreview}/subjects/${firstWork.id}`,
    );
    await activateByKeyboard(subjectLink());
    await waitFor(() => expect(canvas.getByText(firstWork.description)).toBeVisible());

    await followZoneHome(canvasElement, openGamePage());
    await heading('Video games');
  },
};

export const StaticAddOns: Story = {
  name: 'Add-ons Guide',
  render: () => page(`${previewPath}/add-ons`),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const mainElement = within(canvasElement).getByRole('main');
    const main = within(mainElement);
    await expect(await main.findByRole('heading', { name: 'Add-ons', level: 2 })).toBeVisible();
    expect(mainElement.querySelector('[data-slot="type-list"]')).toBeNull();
  },
};

export const StaticReleases: Story = {
  name: 'Releases Guide',
  render: () => page(`${previewPath}/releases`),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const mainElement = within(canvasElement).getByRole('main');
    const main = within(mainElement);
    await expect(await main.findByRole('heading', { name: 'Releases', level: 2 })).toBeVisible();
    expect(mainElement.querySelector('[data-slot="type-list"]')).toBeNull();
  },
};

export const ReadyEmpty: Story = {
  name: 'Empty Home',
  render: () => page(zonePath(videoGameZoneIds.readyEmpty)),
  parameters: {
    docs: {
      description: {
        story: 'The Zone read succeeds and returns an empty VideoGame result with no continuation.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(within(canvasElement).getByRole('main'));
    await expect(await main.findByRole('status')).toBeVisible();
    expect(main.queryByRole('link', { name: videoGameWorks[0]!.label })).toBeNull();
  },
};

export const SparseHome: Story = {
  name: 'Sparse Home',
  render: () => page(zonePath(videoGameZoneIds.sparse)),
  parameters: {
    docs: {
      description: {
        story: 'A successful admitted preview with one fictional VideoGame work and no implied total count.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(within(canvasElement).getByRole('main'));
    await expect(await main.findByRole('link', { name: videoGameWorks[0]!.label })).toBeVisible();
    expect(main.queryByRole('link', { name: videoGameWorks[1]!.label })).toBeNull();
  },
};

export const PlatformClosed: Story = {
  name: 'Platform Closed',
  render: () => page(zonePath(videoGameZoneIds.platformClosed)),
  parameters: {
    docs: {
      description: {
        story:
          'The exact Zone read returns 403 platform_closed. The app keeps its existing fail-closed route behavior; this preview does not turn the denial into an empty list.',
      },
    },
  },
};

export const SemanticNotReady: Story = {
  name: 'Source Unavailable',
  render: () => page(zonePath(videoGameZoneIds.semanticNotReady)),
  parameters: {
    docs: {
      description: {
        story:
          'The Zone read returns 503 semantic_not_ready with Retry-After: 1 and renders the existing unavailable state.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(within(canvasElement).getByRole('main'));
    await expect(await main.findByRole('button')).toBeVisible();
  },
};

export const ConcealedPrivate: Story = {
  name: 'Concealed Private Zone',
  render: () => page(zonePath(videoGameZoneIds.concealedPrivate)),
  parameters: {
    docs: {
      description: { story: 'An unreadable private Zone is concealed with the same 404 page used for a missing Zone.' },
    },
  },
};

export const MissingTarget: Story = {
  name: 'Missing Zone',
  render: () => page(zonePath(videoGameZoneIds.missing)),
  parameters: {
    docs: {
      description: { story: 'A missing Zone receives the same 404 page as a concealed private target.' },
    },
  },
};

export const Settings: Story = {
  render: () => <EditorialZoneSettings zone={gamesPreview} />,
  parameters: {
    docs: {
      description: {
        story:
          'Edit the sample’s existing home, navigation and curated pages. Save stores changes for this Storybook visit. Preview uses the same reader and fixture as the editorial home.',
      },
    },
  },
};
