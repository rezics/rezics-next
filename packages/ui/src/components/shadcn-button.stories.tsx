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
    const focused = canvas.getByRole('button', { name: 'Add to shelf 1' });
    await expect(focused).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('button', { name: 'Add to shelf 2' })).toBeVisible();
    await userEvent.keyboard(' ');
    await expect(canvas.getByRole('button', { name: 'Add to shelf 3' })).toHaveFocus();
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

const sizes = [
  { label: 'Extra small', size: 'xs', icon: 'icon-xs', height: 24 },
  { label: 'Small', size: 'sm', icon: 'icon-sm', height: 32 },
  { label: 'Default', size: 'default', icon: 'icon', height: 36 },
  { label: 'Large', size: 'lg', icon: 'icon-lg', height: 40 },
] as const;

export const Sizes: Story = {
  render: () => (
    <div className="grid gap-5">
      {sizes.map(({ label, size, icon }) => (
        <div key={size} role="group" aria-label={label} className="grid gap-2">
          <span className="text-sm text-muted-foreground">{label}</span>
          <div className="flex flex-wrap items-center gap-3">
            <Button size={size}>Save book</Button>
            <a href="#library" className={buttonVariants({ variant: 'outline', size })}>
              Open library
            </a>
            <Button variant="ghost" size={icon} aria-label="Add a book">
              <PlusIcon />
            </Button>
          </div>
        </div>
      ))}
    </div>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    for (const { label, height } of sizes) {
      const row = within(canvas.getByRole('group', { name: label }));
      const button = row.getByRole('button', { name: 'Save book' });
      for (const control of [button, row.getByRole('link')]) {
        await expect(control.getBoundingClientRect().height).toBe(height);
      }
      const icon = row.getByRole('button', { name: 'Add a book' }).getBoundingClientRect();
      await expect(icon.height).toBe(height);
      await expect(icon.width).toBe(height);
    }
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
    await expect(within(canvasElement).getByRole('button', { name: 'Unavailable' })).toBeDisabled();
  },
};
