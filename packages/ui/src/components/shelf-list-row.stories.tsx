import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, within } from 'storybook/test';
import { dismissed, settled, withSurface } from '../stories/support.tsx';
import { ShelfRowFixture, shelfEntries } from '../stories/shelf-row-fixture.tsx';
import { waitForFocus } from '../test/focus.ts';
import { ShelfList, ShelfListRow } from './shelf-list.tsx';

const entry = shelfEntries[0]!;
const meta = {
  title: 'Data Display/Shelves/Shelf List Row',
  id: 'data-display-shelves-list-row',
  component: ShelfListRow,
  tags: ['autodocs'],
  decorators: [withSurface],
  parameters: {
    docs: {
      description: {
        component:
          'A single shelf entry with its own progress, status and selection. Place each entry in a Shelf List.',
      },
    },
  },
} satisfies Meta<typeof ShelfListRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const IndependentControls: Story = {
  args: {
    href: '#book',
    cover: { subject: { id: entry.id, title: entry.title, types: [entry.type] }, cover: null, src: () => '' },
    title: entry.title,
    labels: { select: 'Select book', menu: 'More actions' },
  },
  render: () => (
    <ShelfList>
      <ShelfRowFixture entry={entry} />
    </ShelfList>
  ),
  async play({ canvasElement }) {
    const row = within(canvasElement).getByRole('listitem');
    const canvas = within(row);
    const checkbox = canvas.getByRole('checkbox', { name: 'Select book' });
    const increment = canvas.getByRole('button', { name: 'Increase progress' });
    const touch = matchMedia('(width < 768px), (pointer: coarse)').matches;
    const decrement = canvas.getByRole('button', { name: 'Decrease progress' });
    for (const action of [decrement, increment, canvas.getByRole('button', { name: 'Reading' })]) {
      const { height, width } = action.getBoundingClientRect();
      await expect(height).toBeGreaterThanOrEqual(touch ? 44 : 32);
      await expect(width).toBeGreaterThanOrEqual(touch ? 44 : 32);
    }
    increment.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByText('Ch 4/12')).toBeVisible();
    await expect(checkbox).not.toBeChecked();
    for (const slot of ['state', 'status', 'progress', 'stepper', 'date']) {
      await expect(row.querySelectorAll(`[data-slot="shelf-list-row-${slot}"]`)).toHaveLength(1);
    }
    await userEvent.click(canvas.getByRole('button', { name: 'Reading' }));
    const sheet = matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const menu = await settled(await screen.findByRole(sheet ? 'dialog' : 'menu'));
    await userEvent.click(within(menu).getByRole(sheet ? 'radio' : 'menuitemradio', { name: 'Completed' }));
    await dismissed(menu);
    await waitForFocus(canvas.getByRole('button', { name: 'Completed' }));
    await expect(checkbox).not.toBeChecked();
  },
};
