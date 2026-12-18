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

export const RevealWithKeyboard: Story = {
  ...HiddenUntilRevealed,
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvas, args }) => {
    const button = canvas.getByRole('button', { name: args.label });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toHaveAttribute('title', args.label);
    await expect(canvas.getByText(answer)).toHaveAttribute('inert');
    await expect(getComputedStyle(canvas.getByText(answer)).filter).toContain('blur(');
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await userEvent.keyboard(' ');
    const passage = canvas.getByText(answer);
    await expect(passage).toBeVisible();
    await expect(passage).toHaveFocus();
    await expect(canvas.queryByRole('button')).not.toBeInTheDocument();
    await expect(args.onReveal).toHaveBeenCalledTimes(1);
    await expect(args.onReveal).toHaveBeenCalledWith();
    await expect(args.onHide).not.toHaveBeenCalled();
  },
};

export const WithHideButton: Story = {
  args: { allowRehide: true },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: args.label }));
    const passage = canvas.getByText(answer);
    await expect(passage).toHaveFocus();
    await userEvent.tab();
    const hide = canvas.getByRole('button', { name: args.hideLabel });
    await expect(passage.nextElementSibling).toBe(hide);
    await expect(hide).toHaveAttribute('title', args.hideLabel);
    await expect(hide).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('button', { name: args.label })).toHaveFocus();
    await expect(args.onHide).toHaveBeenCalledTimes(1);
  },
};

export const RevealWithPointer: Story = {
  ...HiddenUntilRevealed,
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: args.label }));
    await userEvent.click(canvas.getByText(answer));
    await expect(canvas.getByText(answer)).toBeVisible();
    await expect(canvas.queryByRole('button')).not.toBeInTheDocument();
    await expect(args.onReveal).toHaveBeenCalledTimes(1);
    await expect(args.onHide).not.toHaveBeenCalled();
    await expect(args.onReveal).toHaveBeenCalledWith();
  },
};
