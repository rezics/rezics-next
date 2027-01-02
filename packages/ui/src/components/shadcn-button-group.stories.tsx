import type { Meta, StoryObj } from '@storybook/react-vite';
import { MinusIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { ButtonGroup, ButtonGroupSeparator, ButtonGroupText } from '@rezics/ui/shadcn/button-group';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Actions/Button Group',
  component: ButtonGroup,
  tags: ['autodocs'],
  decorators: [withSurface],
} satisfies Meta<typeof ButtonGroup>;
export default meta;
type Story = StoryObj<typeof meta>;

const Zoom = () => {
  const [zoom, setZoom] = useState(100);
  return (
    <ButtonGroup aria-label="Zoom">
      <Button
        variant="outline"
        size="icon"
        aria-label="Zoom out"
        disabled={zoom === 75}
        onClick={() => setZoom(zoom - 25)}
      >
        <MinusIcon />
      </Button>
      <ButtonGroupText aria-live="polite">{zoom}%</ButtonGroupText>
      <Button
        variant="outline"
        size="icon"
        aria-label="Zoom in"
        disabled={zoom === 125}
        onClick={() => setZoom(zoom + 25)}
      >
        <PlusIcon />
      </Button>
    </ButtonGroup>
  );
};

export const Default: Story = {
  render: () => <Zoom />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('group', { name: 'Zoom' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Zoom in' }));
    await expect(await canvas.findByText('125%')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
  },
};

export const Vertical: Story = {
  render: () => (
    <ButtonGroup orientation="vertical" aria-label="Shelf actions">
      <Button variant="outline">Rename</Button>
      <Button variant="outline">Share</Button>
      <Button variant="outline" disabled>
        Archive
      </Button>
    </ButtonGroup>
  ),
  async play({ canvasElement }) {
    const group = within(canvasElement).getByRole('group', { name: 'Shelf actions' });
    await expect(group).toHaveAttribute('data-orientation', 'vertical');
    await expect(within(group).getByRole('button', { name: 'Archive' })).toBeDisabled();
  },
};

export const WithSeparator: Story = {
  render: () => (
    <ButtonGroup aria-label="Reading status">
      <Button variant="secondary">Want to read</Button>
      <ButtonGroupSeparator />
      <Button variant="secondary">Reading</Button>
      <ButtonGroupSeparator />
      <Button variant="secondary">Finished</Button>
    </ButtonGroup>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'Want to read' })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'Reading' })).toHaveFocus();
  },
};

export const LongAndCjkText: Story = {
  render: () => (
    <ButtonGroup aria-label="Edition" orientation="vertical" className="max-w-full">
      <ButtonGroupText>版本</ButtonGroupText>
      <Button variant="outline" className="ui-control">
        三體：地球往事（精裝版）
      </Button>
      <Button variant="outline" className="ui-control">
        The Three-Body Problem, anniversary hardcover
      </Button>
    </ButtonGroup>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: '三體：地球往事（精裝版）' })).toBeVisible();
    await expect(canvas.getByText('版本')).toBeVisible();
  },
};
