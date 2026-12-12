import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { settled, withSurface } from '../stories/support.tsx';
import { ShelfToolbar } from './shelf-toolbar.tsx';
import { Toggle } from '../shadcn/toggle.tsx';
import { choiceToggleClass } from '../patterns/choice-controls.tsx';

type ToolbarProps = ComponentProps<typeof ShelfToolbar>;

const labels: ToolbarProps['labels'] = {
  sort: 'Sort',
  direction: 'Direction',
  ascending: 'Ascending',
  descending: 'Descending',
  filter: 'Filter',
  clearFilters: 'Clear filters',
  removeFilter: 'Remove filter',
  layout: 'Layout',
  grid: 'Grid',
  list: 'List',
  table: 'Table',
  display: 'Display',
  density: 'Density',
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  select: 'Select items',
  view: 'View',
  items: 'items',
};
const reading = { key: 'reading', label: 'In progress' };

function ToolbarExample(args: ToolbarProps) {
  const [sort, setSort] = useState(args.sort);
  const [direction, setDirection] = useState(args.direction);
  const [active, setActive] = useState(args.active);
  const [layout, setLayout] = useState(args.layout);
  const [density, setDensity] = useState(args.density);

  return (
    <ShelfToolbar
      {...args}
      sort={sort}
      direction={direction}
      onSortChange={(sort, direction) => {
        setSort(sort);
        setDirection(direction);
        args.onSortChange(sort, direction);
      }}
      filters={
        <Toggle
          variant="outline"
          className={choiceToggleClass}
          pressed={active.some((filter) => filter.key === reading.key)}
          onPressedChange={(pressed) =>
            setActive((current) =>
              pressed ? [...current, reading] : current.filter((filter) => filter.key !== reading.key),
            )
          }
        >
          {reading.label}
        </Toggle>
      }
      active={active}
      onRemoveFilter={(key) => {
        setActive((current) => current.filter((filter) => filter.key !== key));
        args.onRemoveFilter(key);
      }}
      onClearFilters={() => {
        setActive([]);
        args.onClearFilters();
      }}
      layout={layout}
      onLayoutChange={(value) => {
        setLayout(value);
        args.onLayoutChange(value);
      }}
      density={density}
      onDensityChange={(value) => {
        setDensity(value);
        args.onDensityChange(value);
      }}
    />
  );
}

const meta = {
  title: 'Data Display/Shelves/Shelf Toolbar',
  id: 'data-display-shelf-page',
  component: ShelfToolbar,
  decorators: [withSurface],
  parameters: {
    controls: { include: ['count', 'labels', 'sorts'] },
    docs: {
      description: {
        component:
          'Controlled sorting, filters, layout, display density, and selection. The phone View button opens the same actions in a sheet.',
      },
    },
  },
  tags: ['autodocs'],
  args: {
    labels,
    sorts: [
      { value: 'recent', label: 'Recently updated' },
      { value: 'title', label: 'Title' },
    ],
    sort: 'recent',
    direction: 'desc',
    onSortChange: fn(),
    filters: null,
    active: [reading],
    onRemoveFilter: fn(),
    onClearFilters: fn(),
    layout: 'grid',
    onLayoutChange: fn(),
    density: 'medium',
    onDensityChange: fn(),
    onSelect: fn(),
    count: 12,
  },
  render: (args) => <ToolbarExample {...args} />,
} satisfies Meta<typeof ShelfToolbar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Configurable: Story = {};

export const LongLabels: Story = {
  args: {
    labels: { ...labels, view: 'Sort, filter and change the shelf layout', select: 'Select multiple shelf entries' },
    active: [{ key: 'series', label: 'TheUnabridgedChroniclesOfTheCityBeyondTheNorthernMountains' }],
  },
  decorators: [
    (Story) => (
      <div className="max-w-72">
        <Story />
      </div>
    ),
  ],
};

export const MenuOpen: Story = {
  name: 'Sort controls open',
  async play({ canvasElement, args }) {
    const canvas = within(canvasElement);
    const { sort, view, direction } = args.labels;
    const viewButton = canvas.queryByRole('button', {
      name: (name) => name === view || name.startsWith(`${view} `),
    });
    await userEvent.click(viewButton ?? canvas.getByRole('button', { name: sort }));
    const dialog = await settled(await screen.findByRole('dialog', { name: viewButton ? view : sort }));
    const sortControls = within(viewButton ? within(dialog).getByRole('tabpanel', { name: sort }) : dialog);
    await expect(sortControls.getByRole('combobox', { name: sort })).toBeVisible();
    await expect(sortControls.getByRole('combobox', { name: direction })).toBeVisible();
  },
};
