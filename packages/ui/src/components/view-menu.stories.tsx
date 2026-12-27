import type { Meta, StoryObj } from '@storybook/react-vite';
import { LayoutGridIcon, ListIcon } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { withSurface } from '../stories/support.tsx';
import { ViewPair } from './view-menu.tsx';

type Layout = 'list' | 'grid';
type PairProps = ComponentProps<typeof ViewPair<Layout>>;
const listLabel = 'Detailed reading list with titles, progress and publication notes';
const gridLabel = 'Cover grid';

function LayoutChoice(args: PairProps) {
  const [value, setValue] = useState(args.value);
  return (
    <ViewPair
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
  title: 'Data Display/Shelves/View Pair',
  component: ViewPair<Layout>,
  decorators: [withSurface],
  tags: ['autodocs'],
  parameters: { controls: { include: ['label', 'value', 'disabled'] } },
  args: {
    label: 'Collection layout',
    value: 'list',
    options: [
      { value: 'list', label: listLabel, icon: <ListIcon /> },
      { value: 'grid', label: gridLabel, icon: <LayoutGridIcon /> },
    ],
    onValueChange: fn(),
  },
  render: (args) => <LayoutChoice key={args.value} {...args} />,
} satisfies Meta<PairProps>;
export default meta;

export const CollectionLayout: StoryObj<typeof meta> = {
  async play({ canvasElement, args }) {
    const pair = within(within(canvasElement).getByRole('group', { name: args.label }));
    const list = pair.getByRole('button', { name: listLabel });
    const grid = pair.getByRole('button', { name: gridLabel });
    await expect(list).toHaveAttribute('aria-pressed', 'true');
    list.focus();
    await userEvent.tab();
    await expect(grid).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(grid).toHaveAttribute('aria-pressed', 'true');
    await expect(list).toHaveAttribute('aria-pressed', 'false');
    await expect(args.onValueChange).toHaveBeenCalledWith('grid');
    await userEvent.click(grid);
    await expect(args.onValueChange).toHaveBeenCalledTimes(1);
    await userEvent.click(list);
    await expect(list).toHaveAttribute('aria-pressed', 'true');
    await expect(grid).toHaveAttribute('aria-pressed', 'false');
  },
};

export const ExternalView: StoryObj<typeof meta> = {
  args: { value: undefined },
  async play({ canvasElement }) {
    const buttons = within(canvasElement).getAllByRole('button');
    for (const button of buttons) await expect(button).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(buttons[0]!);
    await expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
  },
};
