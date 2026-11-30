import type { Meta, StoryObj } from '@storybook/react-vite';
import { EditorStoryHost } from './editor-story-host';

const meta = {
  id: 'editor-presets-review',
  title: 'Editor/Writing/Presets',
  component: EditorStoryHost,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Ordinary manual review of Writing, Knowledge, Compact and Read-only presets on the actual RichTextEditor. The examples use synthetic document snapshots. Each entry opens in its named state and keeps edits on this visit. Width and theme stay on the Storybook toolbar.',
      },
    },
  },
} satisfies Meta<typeof EditorStoryHost>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Writing: Story = {
  args: { preset: 'writing' },
};

export const Knowledge: Story = {
  args: { preset: 'knowledge' },
};

export const Compact: Story = {
  args: { preset: 'compact' },
};

export const ReadOnly: Story = {
  name: 'Read-only',
  args: { preset: 'writing', readOnly: true },
};
