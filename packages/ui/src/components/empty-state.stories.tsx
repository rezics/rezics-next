import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { BookOpenIcon, SearchIcon, TriangleAlertIcon } from 'lucide-react';
import { Button } from '../shadcn/button';
import { EmptyState } from './empty-state';

const meta = {
  title: 'Feedback/Empty State',
  component: EmptyState,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    title: 'No results',
    description: 'Try another title or clear your filters.',
    icon: <SearchIcon />,
    role: 'status',
  },
} satisfies Meta<typeof EmptyState>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { name: 'No results' };

export const Loading: Story = {
  args: {
    title: 'Loading books',
    description: undefined,
    icon: <BookOpenIcon />,
    busy: true,
    density: 'compact',
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveAttribute('aria-busy', 'true');
  },
};

export const Recovery: Story = {
  name: 'Retry unavailable results',
  args: {
    title: 'Results are temporarily unavailable',
    description: 'Try again to refresh this list.',
    icon: <TriangleAlertIcon />,
    role: 'alert',
    tone: 'attention',
    actions: <Button variant="outline">Try again</Button>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent('Results are temporarily unavailable');
    await expect(canvas.getByRole('button', { name: 'Try again' })).toBeEnabled();
  },
};
