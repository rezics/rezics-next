import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { withSurface } from '../stories/support.tsx';
import { LayoutSelect } from './layout-select.tsx';

type Layout = 'list' | 'grid';
type LayoutProps = ComponentProps<typeof LayoutSelect<Layout>>;
const listLabel = 'Detailed reading list with titles, progress and publication notes';
const gridLabel = 'Cover grid';

function LayoutChoice(args: LayoutProps) {
  const [value, setValue] = useState(args.value);
  return (
    <div className="w-full max-w-64 min-w-0">
      <LayoutSelect
        {...args}
        value={value}
        onValueChange={(next) => {
          setValue(next);
          args.onValueChange(next);
        }}
      />
    </div>
  );
}

const meta = {
  title: 'Data Display/Shelves/Layout Select',
  component: LayoutSelect<Layout>,
  decorators: [withSurface],
  tags: ['autodocs'],
  parameters: { controls: { include: ['label', 'options', 'value'] } },
  args: {
    label: 'Collection layout',
    value: 'list',
    options: [
      { value: 'list', label: listLabel },
      { value: 'grid', label: gridLabel },
    ],
    onValueChange: fn(),
  },
  render: (args) => <LayoutChoice key={args.value} {...args} />,
} satisfies Meta<LayoutProps>;
export default meta;

export const CollectionLayout: StoryObj<typeof meta> = {
  async play({ canvasElement, args }) {
    const select = within(canvasElement).getByRole('combobox', { name: args.label });
    const value = select.querySelector<HTMLElement>('[data-slot="select-value"]')!;
    await expect(value).toHaveTextContent(listLabel);
    await expect(value.scrollWidth).toBeLessThanOrEqual(value.clientWidth);
    const lineHeight = Number.parseFloat(getComputedStyle(value).lineHeight);
    await expect(value.clientHeight).toBeGreaterThan(lineHeight);
    select.focus();
    await userEvent.keyboard('{Enter}');
    const current = await screen.findByRole('option', { name: listLabel });
    await waitFor(() => expect(current).toHaveFocus());
    await userEvent.keyboard('{End}');
    const grid = screen.getByRole('option', { name: gridLabel });
    await waitFor(() => expect(grid).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await expect(select).toHaveTextContent(gridLabel);
    await expect(args.onValueChange).toHaveBeenCalledWith('grid');
    await waitFor(() => expect(select).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const selected = await screen.findByRole('option', { name: gridLabel });
    await waitFor(() => expect(selected).toHaveFocus());
    await userEvent.keyboard('{Home}');
    await waitFor(() => expect(screen.getByRole('option', { name: listLabel })).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await expect(select).toHaveTextContent(listLabel);
  },
};
