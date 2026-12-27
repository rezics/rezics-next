import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Research table',
  id: 'pages-knowledge-table',
  parameters: {
    layout: 'fullscreen',
    admitted: [],
    docs: {
      description: {
        component:
          'Private file visit. Add two sources with the same title, change one status on the board and reopen a downloaded table.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Start: Story = {
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
};
