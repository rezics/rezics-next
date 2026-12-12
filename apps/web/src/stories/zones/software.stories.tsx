import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageStory } from '../page';
import { followZoneHome } from '../zone-navigation';
import { softwarePreview } from '../../zones/previews/software';
import { EditorialZoneSettings } from './editorial-settings';
import { discoveryHomePlay, zonePreviewState, ZonePreview } from './preview';

const meta = {
  title: 'Zones/Software',
  id: 'zones-software',
  component: ZonePreview,
  args: { kind: 'software' },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = zonePreviewState('', 'Software');
export const Categories: Story = { ...zonePreviewState('topics', 'Tasks') };
export const Catalogue: Story = { ...zonePreviewState('tools', 'All Tools') };
export const IOSAndAndroid: Story = {
  name: 'iOS and Android',
  ...zonePreviewState('tools', 'All Tools', 'platform=mobile', 'Pocket Scene'),
};
export const WindowsMacOSAndLinux: Story = {
  name: 'Windows, macOS and Linux',
  ...zonePreviewState('tools', 'All Tools', 'platform=desktop', 'Framecast'),
};
export const CataloguePageTwo: Story = { ...zonePreviewState('tools', 'All Tools', 'sort=title&page=2') };
export const RecordingOnLinux: Story = {
  ...zonePreviewState('tasks/record-and-stream', 'Record & stream', 'platform=linux&mode=stream'),
};
export const AudioEditingOnLinux: Story = { ...zonePreviewState('tasks/edit-audio', 'Edit audio', 'platform=linux') };
export const ImageEditing: Story = { ...zonePreviewState('tasks/edit-images', 'Edit images') };
export const TaskAutomation: Story = { ...zonePreviewState('tasks/automate-tasks', 'Automate tasks') };
export const NoMatches: Story = {
  ...zonePreviewState('tasks/edit-images', 'Edit images', 'mode=stream', 'No works match these filters.'),
};
export const RecordingEssentials: Story = {
  ...zonePreviewState('collections/recording-starter', 'Recording essentials', '', 'Framecast'),
};
export const ToolsForComputers: Story = { ...zonePreviewState('tools/recent', 'Desktop picks', '', 'Batch Trail') };
export const DocumentGuide: Story = { ...zonePreviewState('guides/local-documents', 'Organize local documents') };
export const DocumentToolsOnWindows: Story = {
  ...zonePreviewState('tasks/organize-documents', 'Organize documents', 'platform=windows'),
};
export const MissingTask: Story = { ...zonePreviewState('tasks/missing', 'Page not found') };
export const HomeBrowsingInteraction: Story = {
  tags: ['!dev', 'interaction'],
  play: discoveryHomePlay('Software', 'On the go', 'We ♥ Games', true),
};

export const PreviewHomeReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: () => {
    const search = 'tab=popular&collection=emulators&tabPage=2';
    return import.meta.env.DEV ? (
      <PageStory visitor="Signed Out" path={`/zones/preview/software?${search}`} />
    ) : (
      <ZonePreview kind="software" search={search} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const base = `/${getLocale()}/zones/preview/software`;
    const selection = 'tab=popular&collection=emulators&tabPage=2';
    const home = `${base}?${selection}`;
    const enter = async (link: HTMLElement) => {
      link.focus();
      await userEvent.keyboard('{Enter}');
    };
    const ranked = async () => within(await canvas.findByRole('tabpanel', { name: 'Popular' }));
    const more = (await ranked()).getByRole('link', { name: 'More Popular' });
    const exits = within(canvas.getByRole('navigation', { name: m.rw_zones_exits() }));
    await expect(exits.getByText(m.rw_zones_preview())).toBeVisible();
    expect(more).toHaveAttribute('href', `${base}/tools/popular?${selection}&shelf=entry-section-tab`);
    await enter(more);
    await canvas.findByRole('heading', { level: 1, name: 'Popular tools' });
    const back = canvas.getByRole('link', { name: 'Back to home' });
    expect(back).toHaveAttribute('href', `${home}#entry-section-tab`);
    await enter(back);
    const panel = await ranked();
    await waitFor(() => expect(panel.getByRole('link', { name: 'More Popular' })).toHaveFocus());
    expect(panel.getByRole('region', { name: 'Popular' })).toHaveAttribute('data-discovery-page', '2');
    expect(canvas.getByRole('tab', { name: 'Emulators' })).toHaveAttribute('aria-selected', 'true');

    await enter(canvas.getByRole('link', { name: 'Browse all tools' }));
    await canvas.findByRole('heading', { level: 1, name: 'All Tools' });
    const main = within(canvas.getByRole('main'));
    await userEvent.type(main.getByRole('searchbox', { name: 'Search' }), 'Framecast');
    await userEvent.click(main.getByRole('button', { name: 'Apply filters' }));
    const clear = await main.findByRole('link', { name: 'Clear filters' });
    expect(clear).toHaveAttribute('href', `${base}/tools?${selection}&shelf=entry-section-catalogue`);
    expect(main.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', `${home}#entry-section-catalogue`);
    await enter(clear);
    await waitFor(() => expect(main.getByRole('searchbox', { name: 'Search' })).toHaveValue(''));
    await followZoneHome(canvasElement, async (link) => {
      expect(link).toHaveAttribute('href', home);
      await enter(link);
    });
    await ranked();
    expect(canvas.getByRole('tab', { name: 'Emulators' })).toHaveAttribute('aria-selected', 'true');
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
