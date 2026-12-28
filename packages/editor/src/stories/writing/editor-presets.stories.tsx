import type { Meta, StoryObj } from '@storybook/react-vite';
import { fromPlainText } from '@rezics/document';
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

export const NarrowNotes: Story = {
  args: { preset: 'knowledge', initialPreferences: { pinnedCommands: ['find', 'bold'] } },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-xs">
        <Story />
      </div>
    ),
  ],
};

export const NewReply: Story = {
  args: { preset: 'compact', initialDocument: fromPlainText('', 'blocks') },
};

export const CustomShortcuts: Story = {
  name: 'Custom bold shortcut',
  args: { preset: 'writing', initialPreferences: { keyboardBindings: { bold: 'Mod-Shift-9', italic: '' } } },
};

export const ReadOnly: Story = {
  name: 'Read-only',
  args: { preset: 'writing', readOnly: true },
};

const survey = fromPlainText(
  [
    'First report. The beacon marked the eastern edge of the channel.',
    ...Array.from(
      { length: 26 },
      (_, reading) =>
        `14 May, ${String(6 + Math.floor(reading / 2)).padStart(2, '0')}:${reading % 2 ? '30' : '00'} · ` +
        `Water level ${(2 + Math.cos(reading / 4)).toFixed(2)} m above chart datum. Read at the north pier.`,
    ),
    'Correction. The beacon stood on the western bank.',
    'The keeper drew its position on the survey map.',
    'The map shows a second beacon beyond the breakwater.',
  ].join('\n\n'),
  'blocks',
);

export const FindInSurvey: Story = {
  name: 'Find in a long survey',
  args: { preset: 'writing', initialDocument: survey },
};

export const FindInReadOnlySurvey: Story = {
  name: 'Find in a read-only survey',
  args: { preset: 'writing', initialDocument: survey, readOnly: true },
};
