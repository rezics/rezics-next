import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { DocumentSpoiler } from './document-spoiler.tsx';

const answer = 'The answer is 42.';

const meta = {
  title: 'Editor/Reading/Document Spoiler',
  component: DocumentSpoiler,
  tags: ['autodocs'],
  args: {
    children: answer,
    label: 'Reveal spoiler',
    initialRevealed: false,
    onReveal: fn<() => void>().mockName('onReveal'),
  },
  argTypes: {
    children: { control: 'text', description: 'Inline passage to conceal until the reader reveals it.' },
    label: { control: 'text', description: 'Localized accessible name for the reveal control.' },
    initialRevealed: {
      control: false,
      description: 'Initial state for a caller restoring an already-revealed passage.',
    },
    onReveal: { control: false, description: 'Called when the reader reveals the passage.' },
  },
  parameters: {
    controls: { include: ['children', 'label'] },
    docs: {
      description: {
        component: [
          'Use the inline spoiler in a reading paragraph so a reader can choose when to reveal a passage.',
          '',
          '| State | Reader interaction |',
          '| --- | --- |',
          '| Concealed | Focus the named reveal control and press Enter or Space. |',
          '| Revealed | Focus stays in the reading flow at the passage. |',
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

export const RevealWithKeyboard: Story = {
  ...HiddenUntilRevealed,
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvas, args }) => {
    const button = canvas.getByRole('button', { name: args.label });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByText(answer)).not.toBeVisible();
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await userEvent.keyboard('{Space}');
    const passage = canvas.getByText(answer);
    await expect(passage).toBeVisible();
    await expect(passage).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: args.label })).not.toBeInTheDocument();
    await expect(args.onReveal).toHaveBeenCalledTimes(1);
    await expect(args.onReveal).toHaveBeenCalledWith();
  },
};

export const RevealWithPointer: Story = {
  ...HiddenUntilRevealed,
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: args.label }));
    await expect(canvas.getByText(answer)).toBeVisible();
    await expect(args.onReveal).toHaveBeenCalledTimes(1);
    await expect(args.onReveal).toHaveBeenCalledWith();
  },
};
