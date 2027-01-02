import { pickText } from '@rezics/composition';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { visualNovel } from '../../../kernel/fixtures/game-showcase';
import { videoGameZoneIds, videoGameWorks } from '../../../kernel/fake/zone-candidates/game';
import { gamesPreview } from '../../../zones/previews/games';
import { PageStory, pageReady } from '../../page';
import { followZoneHome, followZoneMenu } from '../zone-navigation';
import { EditorialZoneSettings } from '../owner-workspace/editorial-settings';
import { discoveryHomePlay, zonePreviewState, ZonePreview } from '../preview';
import { openPreviewCatalogue, searchCatalogue } from './preview-statistic';

const meta = {
  title: 'Zones/Discovery/Game',
  id: 'zones-game',
  component: ZonePreview,
  args: { kind: 'games' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Choose a game for your group and hardware, or find recording software for a session. The editorial preview uses fictional games. The configured Zone reader has separate gated source responses.',
      },
    },
  },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = zonePreviewState('', 'Games');
export const Guest: Story = { globals: { visitor: 'guest' } };

export const Categories: Story = {
  args: { path: 'topics', search: 'collection=co-op' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: 'Find something to play', level: 1 })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Stream a session' })).toHaveAttribute(
      'href',
      `/${getLocale()}/zones/preview/software/tasks/record-and-stream?mode=stream`,
    );
    await expect(canvas.getByRole('link', { name: 'Back to home' })).toHaveAttribute(
      'href',
      `/${getLocale()}/zones/preview/games?collection=co-op`,
    );
  },
};
export const Catalogue: Story = { ...zonePreviewState('games', 'All Games') };
export const CataloguePageTwo: Story = {
  tags: ['!dev', 'interaction'],
  args: { path: 'games', search: 'sort=title&page=2' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByRole('navigation', { name: 'Result pages' });
    const pages = () => within(canvas.getAllByRole('navigation', { name: 'Result pages' })[0]!);
    await expect(pages().getByRole('status', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
    const previous = pages().getByRole('link', { name: 'Page 1' });
    expect(previous).toHaveAttribute('href', `/${getLocale()}/zones/preview/games/games?sort=title`);
    await userEvent.click(previous);
    await waitFor(() =>
      expect(pages().getByRole('status', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page'),
    );
    await expectSelectValue(canvas.getByRole('combobox', { name: 'Sort' }), 'title');
    await userEvent.click(pages().getByRole('link', { name: 'Page 2' }));
    await waitFor(() =>
      expect(pages().getByRole('status', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page'),
    );
    await searchCatalogue(canvasElement, 'harbour');
    const match = await canvas.findByRole('link', { name: 'Harbour Lights' });
    const search = new URL(match.getAttribute('href')!, window.location.href).searchParams;
    await expect(search.get('q')).toBe('harbour');
    await expect(search.get('sort')).toBe('title');
    await expect(search.has('page')).toBe(false);
    await openPreviewCatalogue(canvasElement, gamesPreview, 'games', m.discover_games());
  },
};
export const GenreWithMode: Story = {
  name: 'Solve puzzles together',
  ...zonePreviewState('games/puzzles', 'Puzzles', 'mode=local-co-op', 'Braid and Bridge'),
};
export const AnyCoOpOnSwitch: Story = {
  tags: ['!dev'],
  ...zonePreviewState('games/co-op', 'Play together', 'platform=switch', 'Beacon Crews'),
};
export const LocalCoOpOnSwitch: Story = {
  name: 'Local co-op on Switch',
  ...zonePreviewState('games/local-co-op', 'Local co-op', 'platform=switch', 'Two Lanterns'),
};
export const OnlineCoOpOnLinux: Story = {
  name: 'Online co-op on Linux',
  ...zonePreviewState('games/online-co-op', 'Online co-op', 'platform=linux', 'Counterweight Coast'),
};
export const NoSearchMatches: Story = {
  name: 'No VR matches for Harbour Lights',
  ...zonePreviewState('games', 'All Games', 'q=Harbour+Lights&platform=vr', 'No works match these filters.'),
};
export const InvalidFilterAndPage: Story = {
  tags: ['!dev'],
  ...zonePreviewState('games', 'All Games', 'platform=unknown&sort=invalid&page=999999'),
};
export const NintendoSwitch: Story = {
  tags: ['!dev'],
  ...zonePreviewState('games', 'All Games', 'platform=switch', 'Two Lanterns'),
};
export const PC: Story = {
  name: 'PC',
  tags: ['!dev'],
  ...zonePreviewState('games', 'All Games', 'platform=pc', 'Harbour Lights'),
};
export const PlayStation: Story = {
  tags: ['!dev'],
  ...zonePreviewState('games', 'All Games', 'platform=playstation', 'Pilgrim Tide'),
};
export const VR: Story = {
  name: 'VR',
  tags: ['!dev'],
  ...zonePreviewState('games', 'All Games', 'platform=vr', 'Orbital Dive'),
};
export const BeyondTheMap: Story = {
  ...zonePreviewState('games/hidden-maps', 'Beyond the Map', '', 'Harbour Lights'),
};
export const MoreToExplore: Story = { ...zonePreviewState('games/new', 'More to explore', '', 'Beacon Crews') };
export const PaperMapClub: Story = {
  tags: ['!dev'],
  ...zonePreviewState('collections/paper-maps', 'Paper Map Club picks', '', 'Pocket Harbour'),
};
export const StarterGuide: Story = {
  ...zonePreviewState('guides/first-puzzles', 'Start with story puzzles', '', 'Reflection Station'),
};
export const MissingCollection: Story = { ...zonePreviewState('collections/missing', 'Page not found') };
export const HomeBrowsingInteraction: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, canvas }) => {
    await discoveryHomePlay('Games', 'Play on the go', 'Find your next game')({ canvasElement });
    await userEvent.click(canvas.getByRole('tab', { name: 'Popular' }));
    await canvas.findByRole('tabpanel', { name: 'Popular' });
    await userEvent.click(canvas.getByRole('tab', { name: 'Co-op' }));
    const shelf = within(await canvas.findByRole('tabpanel', { name: 'Co-op' }));
    await activateByKeyboard(shelf.getByRole('link', { name: 'More co-op games' }));
    await canvas.findByRole('heading', { name: 'Play together', level: 1 });
    await chooseSelectValue(canvas.getByRole('combobox', { name: 'Compatible platform' }), 'switch');
    await userEvent.click(canvas.getByRole('button', { name: 'Apply filters' }));
    await canvas.findByRole('link', { name: 'Clear filters' });
    await expect(canvas.getByRole('heading', { name: 'Two Lanterns' })).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: 'Paper Boat Post' })).toBeNull();
    await activateByKeyboard(canvas.getByRole('link', { name: 'Back to home' }));
    const returned = within(await canvas.findByRole('tabpanel', { name: 'Co-op' }));
    await waitFor(() => expect(returned.getByRole('link', { name: 'More co-op games' })).toHaveFocus());
    await expect(canvas.getByRole('tab', { name: 'Popular' })).toHaveAttribute('aria-selected', 'true');
  },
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
    await expect(main.getByText(/These fictional games include a visual novel/)).toBeVisible();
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
    await waitFor(() => expect(main().getByText(/These fictional games include a visual novel/)).toBeVisible());

    await followZoneMenu(canvasElement, 'Add Ons', openGamePage('add-ons'));
    await heading('Add-ons');
    expect(mainElement().querySelector('[data-slot="type-list"]')).toBeNull();

    await followZoneHome(canvasElement, openGamePage());
    await heading('Video games');

    await followZoneMenu(canvasElement, m.subject_releases(), openGamePage('releases'));
    await heading('Releases');
    expect(mainElement().querySelector('[data-slot="type-list"]')).toBeNull();

    await followZoneHome(canvasElement, openGamePage());
    await heading('Video games');

    const genreWork = await main().findByRole('link', { name: pickText(visualNovel.labels, getLocale()).text });
    expect(genreWork.getAttribute('href')).toContain(`${previewPath}/subjects/${visualNovel.id}`);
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
  tags: ['!dev'],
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
  tags: ['!dev'],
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
  tags: ['!dev'],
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
  tags: ['!dev'],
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
  tags: ['!dev'],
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
  tags: ['!dev'],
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
  tags: ['!dev'],
  name: 'Concealed Private Zone',
  render: () => page(zonePath(videoGameZoneIds.concealedPrivate)),
  parameters: {
    docs: {
      description: { story: 'An unreadable private Zone is concealed with the same 404 page used for a missing Zone.' },
    },
  },
};

export const MissingTarget: Story = {
  tags: ['!dev'],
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
