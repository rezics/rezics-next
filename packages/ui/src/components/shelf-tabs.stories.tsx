import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { withSurface } from '../stories/support.tsx';
import { ShelfTabs } from './shelf-toolbar.tsx';

function StatusTabs(args: ComponentProps<typeof ShelfTabs>) {
  const [value, setValue] = useState(args.value);
  return (
    <div className="min-w-0">
      <ShelfTabs
        {...args}
        value={value}
        onValueChange={(next) => {
          setValue(next);
          args.onValueChange(next);
        }}
      />
      {args.tabs.map((tab) => (
        <span key={tab.value} id={tab.href.slice(1)} />
      ))}
    </div>
  );
}

const meta = {
  title: 'Data Display/Shelves/Status Tabs',
  component: ShelfTabs,
  decorators: [withSurface],
  tags: ['autodocs'],
  parameters: { controls: { include: ['tabs'] } },
  args: {
    tabs: [
      { value: 'all', label: 'All', count: 24, shown: 12, href: '#all-items' },
      { value: 'progress', label: 'In progress', count: 4, href: '#in-progress' },
      { value: 'planned', label: 'Planned', count: 6, href: '#planned-items' },
      { value: 'finished', label: 'Completed', count: 14, href: '#completed-items' },
      { value: 'paused', label: 'On hold', count: 0, href: '#on-hold' },
      { value: 'dropped', label: 'Dropped', count: 0, href: '#dropped' },
    ],
    value: 'all',
    onValueChange: fn(),
  },
  render: (args) => <StatusTabs {...args} />,
} satisfies Meta<typeof ShelfTabs>;
export default meta;

export const Destinations: StoryObj<typeof meta> = {
  name: 'Links and counts',
  async play({ canvasElement, args }) {
    const canvas = within(canvasElement);
    for (const link of canvasElement.querySelectorAll<HTMLAnchorElement>('nav a')) link.target = '_self';
    const all = canvas.getByRole('link', { name: 'All 12 / 24' });
    const progress = canvas.getByRole('link', { name: 'In progress 4' });
    await expect(all).toHaveAttribute('aria-current', 'page');
    await expect(progress).toHaveAttribute('href', '#in-progress');
    progress.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(progress).toHaveAttribute('aria-current', 'page'));
    await expect(args.onValueChange).toHaveBeenCalledWith('progress');
    await userEvent.click(all);
    await waitFor(() => expect(all).toHaveAttribute('aria-current', 'page'));
  },
};
