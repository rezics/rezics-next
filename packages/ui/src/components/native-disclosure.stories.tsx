import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { NativeDisclosure, NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Layout/Inline disclosure',
  component: NativeTextDisclosure,
  decorators: [withSurface],
} satisfies Meta<typeof NativeTextDisclosure>;
export default meta;
type Story = StoryObj<typeof meta>;

const excerpt = 'The library reopened late that summer…';
const fullText =
  'The library reopened late that summer, just before the first letters arrived. ' +
  'They came from readers along the coast who had kept the books dry through a season of storms. ' +
  'Mira logged each return beside a note about the person who brought it home. ' +
  'By the time the school reopened, the ledger held as many stories as the shelves.';

export const ReadingPreview: Story = {
  args: {
    moreLabel: 'Read more',
    lessLabel: 'Show less',
    preview: <p>{excerpt}</p>,
    children: <p>{fullText}</p>,
  },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const summary = canvas.getByText('Read more').closest('summary')!;
    const details = summary.parentElement!;
    const preview = canvas.getByText(excerpt);
    const full = canvas.getByText(fullText);

    await expect(preview).toBeVisible();
    await expect(full).not.toBeVisible();
    await userEvent.click(preview);
    await expect(details).not.toHaveAttribute('open');

    await userEvent.tab();
    await expect(summary).toHaveFocus();
    await expect(summary).toHaveAccessibleName('Read more');
    await userEvent.click(summary);
    await expect(details).toHaveAttribute('open');
    await expect(preview).not.toBeVisible();
    await expect(full).toBeVisible();
    await expect(summary).toHaveAccessibleName('Show less');
    await expect(summary).toHaveFocus();

    await userEvent.click(summary);
    await expect(details).not.toHaveAttribute('open');
    await expect(summary).toHaveFocus();
    await expect(preview).toBeVisible();
    await expect(full).not.toBeVisible();
  },
};

export const NestedPanel: Story = {
  args: {
    moreLabel: 'Show more',
    lessLabel: 'Show less',
    children: <p>The receipt was recorded in the settlement currency.</p>,
  },
  render: (args) => (
    <NativeDisclosure label="Order technical details" open>
      <NativeTextDisclosure {...args} />
    </NativeDisclosure>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const outer = canvas.getByText('Order technical details').closest('summary')!;
    const inner = canvas.getByText('Show more').closest('summary')!;
    await expect(outer.parentElement).toHaveAttribute('open');
    await expect(inner).toHaveAccessibleName('Show more');
    await userEvent.click(inner);
    await expect(inner).toHaveAccessibleName('Show less');
    await expect(outer).toHaveAccessibleName('Order technical details');
    await expect(outer.parentElement).toHaveAttribute('open');
  },
};
