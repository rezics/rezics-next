import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { DocumentSpoiler } from './document-spoiler.tsx';

const answer = 'The answer is 42.';

const meta = {
  title: 'Editor/Reading/Document Spoiler',
  component: DocumentSpoiler,
  tags: ['autodocs'],
  args: {
    children: answer,
    label: 'Reveal spoiler',
    hideLabel: 'Hide spoiler',
    initialRevealed: false,
    onReveal: fn<() => void>().mockName('onReveal'),
    onHide: fn<() => void>().mockName('onHide'),
  },
  argTypes: {
    children: { control: 'text', description: 'Inline passage to conceal until the reader reveals it.' },
    label: { control: 'text', description: 'Localized accessible name for the reveal control.' },
    hideLabel: { control: 'text', description: 'Localized accessible name for the hide control.' },
    allowRehide: { control: 'boolean', description: 'Add a compact hide button after the revealed passage.' },
    initialRevealed: {
      control: false,
      description: 'Initial state for a caller restoring an already-revealed passage.',
    },
    onReveal: { control: false, description: 'Called when the reader reveals the passage.' },
    onHide: { control: false, description: 'Called when the reader hides the passage again.' },
  },
  parameters: {
    controls: { include: ['children', 'label', 'allowRehide', 'hideLabel'] },
    docs: {
      description: {
        component: [
          'Use the inline spoiler in a reading paragraph so a reader can choose when to reveal a passage.',
          '',
          '| State | Reader interaction |',
          '| --- | --- |',
          '| Concealed | Focus the named reveal control and press Enter or Space. |',
          '| Revealed | Focus moves to the passage. It stays open for the current reading. |',
          '| Revealed with `allowRehide` | Activate the trailing eye to hide the passage again. |',
          '',
          'Supply text safe to send to the browser. Concealed text still occupies its inline space.',
        ].join('\n'),
      },
    },
  },
} satisfies Meta<typeof DocumentSpoiler>;
export default meta;
type Story = StoryObj<typeof meta>;

export const HiddenUntilRevealed: Story = {};

export const WithHideButton: Story = {
  args: { allowRehide: true },
};
