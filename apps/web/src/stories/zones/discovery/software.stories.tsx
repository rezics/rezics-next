import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { followZoneHome } from '../zone-navigation';
import { softwarePreview } from '../../../zones/previews/software';
import { EditorialZoneSettings } from '../owner-workspace/editorial-settings';
import { discoveryHomePlay, zonePreviewState, ZonePreview } from '../preview';
import { openPreviewCatalogue } from './preview-statistic';

const meta = {
  title: 'Zones/Discovery/Software',
  id: 'zones-software',
  component: ZonePreview,
  args: { kind: 'software' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Choose software by task and device, from organizing scans to streaming a game. The fictional tools use the Software catalogue. Co-op picks open the same games in the Games Zone.',
      },
    },
  },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = zonePreviewState('', 'Software');
export const Guest: Story = { args: { visitor: 'Signed Out' } };

export const Categories: Story = { ...zonePreviewState('topics', 'Tasks') };
export const Catalogue: Story = { ...zonePreviewState('tools', 'All Applications') };
export const IOSAndAndroid: Story = {
  name: 'Phone and tablet apps',
  ...zonePreviewState('tools', 'All Applications', 'platform=mobile', 'Pocket Scene'),
};
export const WindowsMacOSAndLinux: Story = {
  name: 'Desktop apps',
  ...zonePreviewState('tools', 'All Applications', 'platform=desktop', 'Framecast'),
};
export const CataloguePageTwo: Story = {
  tags: ['!dev'],
  ...zonePreviewState('tools', 'All Applications', 'sort=title&page=2'),
};
export const RecordingOnLinux: Story = {
  name: 'Stream on Linux',
  ...zonePreviewState('tasks/record-and-stream', 'Record & stream', 'platform=linux&mode=stream', 'Cueboard Live'),
};
export const AudioEditingOnLinux: Story = {
  name: 'Edit an interview offline',
  ...zonePreviewState('tasks/edit-audio', 'Edit audio', 'platform=linux&mode=local&q=interview', 'Track Ribbon'),
};
export const ImageEditing: Story = {
  tags: ['!dev'],
  ...zonePreviewState('tasks/edit-images', 'Edit images', '', 'Thumb Crop'),
};
export const TaskAutomation: Story = {
  name: 'Rename files in batches',
  ...zonePreviewState('tasks/automate-tasks', 'Automate tasks', 'q=rename', 'Batch Trail'),
};
export const NoMatches: Story = {
  name: 'No image editors for livestreaming',
  ...zonePreviewState('tasks/edit-images', 'Edit images', 'mode=stream', 'No works match these filters.'),
};
export const RecordingEssentials: Story = {
  ...zonePreviewState('collections/recording-starter', 'Recording essentials', '', 'Framecast'),
};
export const ToolsForComputers: Story = { ...zonePreviewState('tools/recent', 'Desktop picks', '', 'Batch Trail') };
export const DocumentGuide: Story = {
  ...zonePreviewState(
    'guides/local-documents',
    'Organize local documents',
    '',
    'Put scans in order and group related pages.',
  ),
};
export const DocumentToolsOnWindows: Story = {
  name: 'Organize scans on Windows',
  ...zonePreviewState('tasks/organize-documents', 'Organize documents', 'platform=windows', 'Paperfold'),
};
export const MissingTask: Story = {
  tags: ['!dev'],
  ...zonePreviewState('tasks/missing', 'Page not found'),
};
export const HomeBrowsingInteraction: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await discoveryHomePlay('Software', 'On the go', 'We ♥ Games', true)({ canvasElement });
    await openPreviewCatalogue(canvasElement, softwarePreview, 'tools', m.zone_statistic_applications());
  },
};

const homeSelection = 'tab=popular&collection=emulators&tabPage=2&collectionPage=2';

export const PreviewHomeReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: () =>
    import.meta.env.DEV ? (
      <PageStory visitor="Signed Out" path={`/zones/preview/software?${homeSelection}`} />
    ) : (
      <ZonePreview kind="software" search={homeSelection} />
    ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const base = `/${getLocale()}/zones/preview/software`;
    const home = `${base}?${homeSelection}`;
    const enter = async (link: HTMLElement) => {
      link.focus();
      await userEvent.keyboard('{Enter}');
    };
    const ranked = async () => within(await canvas.findByRole('tabpanel', { name: 'Popular' }));
    const more = (await ranked()).getByRole('link', { name: 'More Popular' });
    expect(canvasElement.querySelector('[data-sample-zone] [data-slot="breadcrumb-list"]')).toBeNull();
    const toolbar = within(canvasElement.querySelector<HTMLElement>('[data-zone-masthead] [data-zone-toolbar]')!);
    await expect(await toolbar.findByRole('button', { name: m.report_more() })).toBeVisible();
    expect(more).toHaveAttribute('href', `${base}/tools/popular?${homeSelection}&shelf=entry-section-tab`);
    await enter(more);
    await canvas.findByRole('heading', { level: 1, name: 'Popular tools' });
    const back = canvas.getByRole('link', { name: 'Back to home' });
    expect(back).toHaveAttribute('href', `${home}#entry-section-tab`);
    await enter(back);
    const panel = await ranked();
    await waitFor(() => expect(panel.getByRole('link', { name: 'More Popular' })).toHaveFocus());
    expect(panel.getByRole('region', { name: 'Popular' })).toHaveAttribute('data-discovery-page', '2');
    expect(canvas.getByRole('tab', { name: 'Emulators' })).toHaveAttribute('aria-selected', 'true');

    await enter(canvas.getByRole('link', { name: 'Browse all applications' }));
    await canvas.findByRole('heading', { level: 1, name: 'All Applications' });
    const main = within(canvas.getByRole('main'));
    await userEvent.type(main.getByRole('searchbox', { name: 'Search' }), 'Framecast');
    await userEvent.click(main.getByRole('button', { name: 'Apply filters' }));
    const clear = await main.findByRole('link', { name: 'Clear filters' });
    expect(clear).toHaveAttribute('href', `${base}/tools?${homeSelection}&shelf=entry-section-catalogue`);
    expect(main.getByRole('heading', { name: 'Framecast' })).toBeVisible();
    expect(main.queryByRole('heading', { name: 'Paperfold' })).toBeNull();
    expect(main.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', `${home}#entry-section-catalogue`);
    await enter(clear);
    await waitFor(() => expect(main.getByRole('searchbox', { name: 'Search' })).toHaveValue(''));
    await followZoneHome(canvasElement, async (link) => {
      expect(link).toHaveAttribute('href', home);
      await enter(link);
    });
    await ranked();
    expect(canvas.getByRole('tab', { name: 'Emulators' })).toHaveAttribute('aria-selected', 'true');

    const utilities = within(await canvas.findByRole('tabpanel', { name: 'Emulators' }));
    await enter(await utilities.findByRole('link', { name: 'Tape Switch' }));
    await canvas.findByRole('heading', { level: 1, name: 'Emulators' });
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Tape Switch' }).closest('li')).toHaveFocus());
    await enter(canvas.getByRole('link', { name: 'Back to home' }));
    const returned = within(await canvas.findByRole('tabpanel', { name: 'Emulators' }));
    await waitFor(() => expect(returned.getByRole('link', { name: 'More Emulators' })).toHaveFocus());
    expect(returned.getByRole('region', { name: 'Emulators' })).toHaveAttribute('data-discovery-page', '2');
    await userEvent.click(canvas.getByRole('tab', { name: 'Co-op games' }));
    const games = within(await canvas.findByRole('tabpanel', { name: 'Co-op games' }));
    const pick = await games.findByRole('link', { name: 'Two Lanterns' });
    const gameHome = `/${getLocale()}/zones/preview/games`;
    expect(pick).toHaveAttribute('href', `${gameHome}/games/co-op?q=Two+Lanterns#entry-work-lanterns`);
    await enter(pick);
    await canvas.findByRole('heading', { level: 1, name: 'Play together' });
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Two Lanterns' }).closest('li')).toHaveFocus());
    expect(canvas.getByRole('link', { name: 'Back to home' })).toHaveAttribute(
      'href',
      `${gameHome}#entry-section-games--co-op`,
    );
  },
};

export const Settings: Story = {
  render: () => <EditorialZoneSettings zone={softwarePreview} />,
  parameters: {
    docs: {
      description: {
        story:
          'Edit the sample’s existing home, navigation and curated pages. Save stores changes for this Storybook visit. Preview uses the same reader and fixture as the editorial home.',
      },
    },
  },
};
