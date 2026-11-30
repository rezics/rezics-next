import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { withSurface } from '../stories/support.tsx';
import { ShelfColumnPicker, type ShelfColumn } from './shelf-table.tsx';

type ColumnPickerProps = ComponentProps<typeof ShelfColumnPicker>;
const columns: ShelfColumn[] = [
  { id: 'cover', label: 'Cover', visible: true },
  { id: 'title', label: 'Title', visible: true },
  { id: 'creator', label: 'Creator', visible: false },
  { id: 'progress', label: 'Progress', visible: false },
];

function TableColumns(args: ColumnPickerProps) {
  const [current, setCurrent] = useState(args.columns);
  return (
    <div className="w-full max-w-md min-w-0">
      <ShelfColumnPicker
        {...args}
        columns={current}
        onColumnsChange={(next) => {
          setCurrent(next);
          args.onColumnsChange(next);
        }}
      />
    </div>
  );
}

const meta = {
  title: 'Data Display/Shelves/Table Columns',
  component: ShelfColumnPicker,
  decorators: [withSurface],
  tags: ['autodocs'],
  parameters: { controls: { include: ['labels'] } },
  args: {
    columns,
    labels: {
      visible: 'Visible columns',
      hidden: 'Hidden columns',
      show: 'Show',
      hide: 'Hide',
      moveUp: 'Move up',
      moveDown: 'Move down',
    },
    onColumnsChange: fn(),
  },
  render: (args) => <TableColumns {...args} />,
} satisfies Meta<typeof ShelfColumnPicker>;
export default meta;

export const ReorderAndShow: StoryObj<typeof meta> = {
  name: 'Show and reorder columns',
  async play({ canvasElement, args }) {
    const canvas = within(canvasElement);
    const creator = canvasElement.querySelector<HTMLElement>('[data-column-id="creator"]')!;
    await userEvent.click(within(creator).getByRole('button', { name: 'Show' }));
    await expect(canvas.getAllByRole('button', { name: 'Hide' })).toHaveLength(3);
    canvas.getByRole('button', { name: 'Move up Creator' }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onColumnsChange).toHaveBeenCalledTimes(2);
    const order = [...canvasElement.querySelectorAll<HTMLElement>('[data-column-id]')].map(
      (column) => column.dataset.columnId,
    );
    await expect(order).toEqual(['cover', 'creator', 'title', 'progress']);
  },
};
