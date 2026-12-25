import type { Meta, StoryObj } from '@storybook/react-vite';
import { ArrowRightIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Actions/Button',
  component: Button,
  tags: ['autodocs'],
  decorators: [withSurface],
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

const Counter = () => {
  const [count, setCount] = useState(0);
  return (
    <Button onClick={() => setCount(count + 1)}>
      Add to shelf <span aria-live="polite">{count}</span>
    </Button>
  );
};

export const Default: Story = {
  render: () => <Counter />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /Add to shelf/ }));
    await expect(canvas.getByRole('button', { name: 'Add to shelf 1' })).toBeVisible();
  },
};

export const Variants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      {(['default', 'outline', 'secondary', 'ghost', 'destructive', 'link'] as const).map((variant) => (
        <Button key={variant} variant={variant}>
          {variant}
        </Button>
      ))}
    </div>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    for (const name of ['default', 'outline', 'secondary', 'ghost', 'destructive', 'link'])
      await expect(canvas.getByRole('button', { name })).toBeVisible();
  },
};

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="xs">Extra small</Button>
      <Button size="sm">Small</Button>
      <Button>Default</Button>
      <Button size="lg">Large</Button>
      <Button size="icon" aria-label="Add">
        <PlusIcon />
      </Button>
    </div>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Add' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Large' }).getBoundingClientRect().height).toBeGreaterThan(
      canvas.getByRole('button', { name: 'Small' }).getBoundingClientRect().height,
    );
  },
};

export const WrappingActions: Story = {
  render: () => (
    <div className="flex max-w-48 flex-wrap items-center gap-3">
      <Button size="sm" className="ui-control-sm" variant="outline">
        Follow
      </Button>
      <a href="#preferences" className={buttonVariants({ className: 'ui-control' })}>
        Preferences
      </a>
      <Button className="ui-control" variant="outline">
        Mark all as read
      </Button>
      <Button size="lg" className="ui-control-lg">
        Publish
      </Button>
    </div>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const touch = matchMedia('(width < 48rem), (pointer: coarse)').matches;
    for (const [control, height] of [
      [canvas.getByRole('button', { name: 'Follow' }), 32],
      [canvas.getByRole('link', { name: 'Preferences' }), 36],
      [canvas.getByRole('button', { name: 'Mark all as read' }), 36],
      [canvas.getByRole('button', { name: 'Publish' }), 40],
    ] as const) {
      await expect(control.offsetHeight).toBe(touch ? 44 : height);
    }
  },
};

export const NarrowLabel: Story = {
  tags: ['!dev', '!autodocs'],
  render: () => (
    <div className="w-28">
      <Button className="ui-control" variant="outline">
        Notification settings
      </Button>
    </div>
  ),
  async play({ canvasElement }) {
    const long = within(canvasElement).getByRole('button', { name: 'Notification settings' });
    await expect(long.offsetHeight).toBeGreaterThan(44);
    await expect(long.scrollWidth).toBeLessThanOrEqual(long.clientWidth);
    await expect(long.scrollHeight).toBeLessThanOrEqual(long.clientHeight);
  },
};

export const WithIcon: Story = {
  render: () => (
    <Button>
      Continue reading
      <ArrowRightIcon data-icon="inline-end" />
    </Button>
  ),
  async play({ canvasElement }) {
    await expect(within(canvasElement).getByRole('button', { name: 'Continue reading' })).toBeVisible();
  },
};

export const Disabled: Story = {
  render: () => <Button disabled>Unavailable</Button>,
  async play({ canvasElement }) {
    const button = within(canvasElement).getByRole('button', { name: 'Unavailable' });
    await expect(button).toBeDisabled();
    const disabledOpacity = Number(getComputedStyle(button).opacity);
    // Sample synchronously so an opacity transition cannot finish before the assertion.
    button.removeAttribute('disabled');
    const enabledOpacity = Number(getComputedStyle(button).opacity);
    button.setAttribute('disabled', '');
    await expect(enabledOpacity).toBe(1);
    await expect(disabledOpacity).toBeLessThan(enabledOpacity);
  },
};
