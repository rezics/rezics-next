import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, fn, screen, userEvent, within } from 'storybook/test';
import { useSelection } from '../hooks/use-selection.tsx';
import { Button } from '../shadcn/button.tsx';
import { SelectionBar, type SelectionBarProps } from './selection-bar.tsx';

function Example(args: SelectionBarProps) {
  const selection = useSelection({ ids: ['One', 'Two', 'Three'] });
  return (
    <div>
      <Button className="ui-control" onClick={() => selection.enter()}>
        Select
      </Button>
      {['One', 'Two', 'Three'].map((id) => (
        <div key={id}>
          <a href="#item" {...selection.bind(id)}>
            {id}
          </a>
          <button className="ui-touch-target" aria-label={`Select ${id}`} onClick={() => selection.toggle(id)}>
            □
          </button>
          {selection.isSelected(id) && ' selected'}
        </div>
      ))}
      {selection.active && (
        <SelectionBar
          {...args}
          count={selection.selected.size}
          actions={
            <Button className="ui-control" onClick={selection.selectAll}>
              All
            </Button>
          }
          onCancel={() => {
            selection.exit();
            args.onCancel();
          }}
        />
      )}
    </div>
  );
}
const meta = {
  title: 'Data Display/Shelves/Selection Bar',
  id: 'actions-shelf-selection',
  component: SelectionBar,
  tags: ['autodocs'],
  args: {
    count: 0,
    label: (count) => `${count} selected`,
    actions: null,
    onCancel: fn(),
    cancelLabel: 'Cancel',
    moreLabel: 'More',
    ariaLabel: 'Shelf selection',
  },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof SelectionBar>;
export default meta;
type Story = StoryObj<typeof meta>;
function enterSelection(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  return userEvent.click(canvas.getByRole('button', { name: 'Select' }));
}
async function selectAllControl(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  if (window.matchMedia('(max-width: 767px)').matches) {
    const before = window.history.state;
    await userEvent.click(canvas.getByRole('button', { name: 'More' }));
    const more = await screen.findByRole('dialog', { name: 'More' });
    await expect(window.history.state).toEqual(before);
    return within(more).getByRole('button', { name: 'All' });
  }
  return canvas.getByRole('button', { name: 'All' });
}
export const Selection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await enterSelection(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'One' }));
    await fireEvent.click(canvas.getByRole('link', { name: 'Three' }), { shiftKey: true });
    await expect(canvas.getByText('3 selected')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByText('3 selected')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Select Two' }));
    await expect(canvas.getByText('1 selected')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await enterSelection(canvasElement);
    const all = await selectAllControl(canvasElement);
    all.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByText('3 selected')).toBeInTheDocument();
  },
};
export const CompactSelection: Story = {
  name: 'Touch selection and actions',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: 'One' });
    await fireEvent.pointerDown(link, { pointerType: 'touch', clientX: 10, clientY: 10 });
    await new Promise((resolve) => setTimeout(resolve, 550));
    await fireEvent.pointerUp(link, { pointerType: 'touch' });
    await fireEvent.contextMenu(link);
    await fireEvent.click(link);
    await expect(canvas.getByText('1 selected')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await enterSelection(canvasElement);
    await userEvent.click(await selectAllControl(canvasElement));
    await expect(canvas.getByText('3 selected')).toBeInTheDocument();
  },
};

const reviewSelection = fn();
const manageSelection = fn();

export const PrimaryActionOnly: Story = {
  args: {
    floating: true,
    count: 2,
    label: (count) => (
      <Button variant="ghost" className="ui-control px-1" onClick={manageSelection}>
        {count} selected
      </Button>
    ),
    primaryAction: (
      <Button className="ui-control" onClick={reviewSelection}>
        Review selection
      </Button>
    ),
  },
  render: (args) => <SelectionBar {...args} />,
  async play({ canvasElement }) {
    const bar = within(within(canvasElement).getByRole('region', { name: 'Shelf selection' }));
    await userEvent.click(bar.getByRole('button', { name: '2 selected' }));
    await expect(manageSelection).toHaveBeenCalled();
    await expect(bar.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expect(bar.queryByRole('button', { name: 'More' })).toBeNull();
    await userEvent.click(bar.getByRole('button', { name: 'Review selection' }));
    await expect(reviewSelection).toHaveBeenCalled();
  },
};
