import type { Meta, StoryObj } from '@storybook/react-vite';
import { SidePanel } from './side-panel';

const meta = {
  title: 'Connect/Side panel',
  component: SidePanel,
  tags: ['api-owner'],
  args: { entry: 'library' },
  argTypes: { entry: { control: 'radio', options: ['library', 'selection', 'help'] } },
  parameters: {
    docs: {
      description: {
        component:
          'Expand opens a separate workspace on the same fictional device. Return to find the side panel as you left it.',
      },
    },
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SavedConversations: Story = { name: 'Saved conversations' };
export const SelectionRequested: Story = { args: { entry: 'selection' } };
export const HelpAndPermissions: Story = { args: { entry: 'help' } };
