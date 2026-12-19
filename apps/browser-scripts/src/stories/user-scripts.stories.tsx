import type { Meta, StoryObj } from '@storybook/react-vite';
import { UserScriptPage } from './user-script-page';

const meta = {
  title: 'Website integration/User scripts',
  component: UserScriptPage,
  tags: ['api-owner'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The SDK renders its page controls inside local articles. The examples use fixed callbacks with local page fixtures. No user script runs or receives page access.',
      },
    },
  },
} satisfies Meta<typeof UserScriptPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReadingAssistant: Story = {
  args: { script: 'reading' },
  parameters: {
    docs: {
      description: {
        story: 'Open Reading time and select 300 words per minute to update the estimate on this Tides article.',
      },
    },
  },
};

export const PageControls: Story = {
  name: 'Book finder button and notice',
  args: { script: 'finder' },
};
