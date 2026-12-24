import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { DocumentSpoiler } from './document-spoiler.tsx';
import { Prose } from './prose.tsx';

const meta = {
  title: 'Editor/Reading/Document Spoiler',
  component: DocumentSpoiler,
  tags: ['autodocs'],
  args: {
    children: 'The return address is her own.',
    label: 'Reveal spoiler',
    hideLabel: 'Hide spoiler',
    initialRevealed: false,
    onReveal: fn<() => void>().mockName('onReveal'),
    onHide: fn<() => void>().mockName('onHide'),
  },
  argTypes: {
    children: { control: 'text', description: 'Inline passage to conceal until the reader reveals it.' },
    label: { control: 'text', description: 'Localized reveal action.' },
    hideLabel: { control: 'text', description: 'Localized hide action.' },
    allowRehide: { control: 'boolean', description: 'Offer Hide spoiler and Escape inside the passage.' },
    initialRevealed: { control: false, description: 'Restore a previously revealed passage for this visit.' },
    onReveal: { control: false },
    onHide: { control: false },
  },
  parameters: {
    controls: { include: ['children', 'label', 'allowRehide', 'hideLabel'] },
    docs: {
      description: {
        component:
          'Only the named button appears before disclosure. Enter or Space reveals the passage and moves focus there. With allowRehide, use the trailing button or press Escape in the passage to return to the same place. Web enables this for reading.',
      },
    },
  },
  render: (args) => (
    <Prose>
      <h2>The last letter</h2>
      <p>Why does Mara keep the envelope? The answer is in the final chapter.</p>
      <p>
        She turns it over by the window. <DocumentSpoiler {...args} /> I went back to the first page to check.
      </p>
    </Prose>
  ),
} satisfies Meta<typeof DocumentSpoiler>;
export default meta;
type Story = StoryObj<typeof meta>;

export const HiddenUntilRevealed: Story = { args: { allowRehide: true } };

export const LongPassage: Story = {
  args: {
    allowRehide: true,
    children:
      'The stamp is from her island and the handwriting is her own. She wrote the letter to herself just before the bridge came down. On the back she has drawn a plan of the streets that led to the landing, with a cross for each tree and a little circle where a bench stood in the shade. At first I thought she had made a map for the postman. Then I noticed the date on the stamp. It was the day the new bridge opened, forty years later. She must have walked down to the crossing every morning that week, checking the streets against her drawing and waiting for the letter to catch up with her.',
  },
  render: (args) => (
    <Prose className="max-h-72 overflow-auto">
      <h2>The last letter</h2>
      <p>Why does Mara keep the envelope?</p>
      <p>
        She turns it over by the window. <DocumentSpoiler {...args} />
      </p>
      <p>The opening chapter reads differently now.</p>
    </Prose>
  ),
};

export const WithHideButton: Story = {
  args: { allowRehide: true },
  async play({ canvasElement, args }) {
    const view = within(canvasElement);
    const reveal = () => view.getByRole('button', { name: args.label });
    reveal().focus();
    await userEvent.keyboard('{Enter}');
    await expect(view.getByText(String(args.children))).toHaveFocus();
    await userEvent.tab();
    await expect(view.getByRole('button', { name: args.hideLabel })).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(reveal()).toHaveFocus();
    await expect(canvasElement).not.toHaveTextContent(String(args.children));
  },
};
