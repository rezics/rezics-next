import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { withSurface } from '../stories/support.tsx';
import { ShelfTypeChips } from './shelf-toolbar.tsx';

function Choices(args: ComponentProps<typeof ShelfTypeChips>) {
  const [value, setValue] = useState(args.value);
  return (
    <ShelfTypeChips
      {...args}
      value={value}
      onValueChange={(next) => {
        setValue(next);
        args.onValueChange(next);
      }}
    />
  );
}

const meta = {
  title: 'Data Display/Shelves/Type Chips',
  id: 'actions-shelf-toolbar',
  component: ShelfTypeChips,
  decorators: [withSurface],
  tags: ['autodocs'],
  parameters: { controls: { include: ['label', 'options'] } },
  args: {
    label: 'Type',
    options: [
      { value: 'all', label: 'All types' },
      { value: 'books', label: 'Books' },
      { value: 'films', label: 'Films' },
      { value: 'music', label: 'Music' },
      { value: 'games', label: 'Video games' },
    ],
    value: 'all',
    onValueChange: fn(),
  },
  render: (args) => <Choices {...args} />,
} satisfies Meta<typeof ShelfTypeChips>;
export default meta;

export const Types: StoryObj<typeof meta> = {
  name: 'Single selection',
  async play({ canvasElement, args }) {
    const chips = within(canvasElement);
    const all = chips.getByRole('button', { name: 'All types' });
    const books = chips.getByRole('button', { name: 'Books' });
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    books.focus();
    await userEvent.keyboard('{Enter}');
    await expect(books).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toHaveAttribute('aria-pressed', 'false');
    await expect(args.onValueChange).toHaveBeenCalledWith('books');
    await userEvent.click(all);
  },
};
