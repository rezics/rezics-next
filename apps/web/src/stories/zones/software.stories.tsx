import type { Meta, StoryObj } from '@storybook/react-vite';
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
