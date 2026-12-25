import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, within } from 'storybook/test';
import { dismissed, settled, withSurface } from '../stories/support.tsx';
import { ShelfRowFixture, shelfEntries } from '../stories/shelf-row-fixture.tsx';
import { waitForFocus } from '../test/focus.ts';
import { ShelfList } from './shelf-list.tsx';

const meta = {
  title: 'Data Display/Shelves/List',
  id: 'data-display-shelf-list',
  component: ShelfList,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: { component: 'List semantics for supplied shelf rows with their own cover, progress, and actions.' },
    },
  },
  decorators: [withSurface],
  args: { children: shelfEntries.map((entry) => <ShelfRowFixture key={entry.id} entry={entry} />) },
} satisfies Meta<typeof ShelfList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Entries: Story = {
  async play({ canvasElement }) {
    const list = within(canvasElement).getByRole('list');
    const [book, game, unknown] = within(list).getAllByRole('listitem');
    await expect(within(book!).getByText('Iris Park · Book')).toBeVisible();
    await expect(within(game!).getByText('Haru Works · Video game')).toBeVisible();
    await expect(within(unknown!).getByText('Nadia Quinn · Book')).toBeVisible();
    await expect(within(unknown!).getByText('Progress unknown')).toBeVisible();
    await expect(within(unknown!).queryByRole('progressbar')).toBeNull();
    await userEvent.click(within(book!).getByRole('button', { name: 'Increase progress' }));
    await expect(within(book!).getByText('Ch 4/12')).toBeVisible();
    await expect(within(game!).getByText('Stage 2/8')).toBeVisible();
    await userEvent.click(within(book!).getByRole('link', { name: shelfEntries[0]!.title }));
    await expect(within(book!).getByRole('checkbox')).toBeChecked();
    await expect(within(game!).getByRole('checkbox')).not.toBeChecked();
    await expect(within(unknown!).getByRole('checkbox')).not.toBeChecked();
  },
};

export const MenusOpen: Story = {
  name: 'Entry status open',
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const status = canvas.getByRole('button', { name: 'Reading' });
    const sheet = matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const layer = sheet ? 'dialog' : 'menu';
    const option = sheet ? 'radio' : 'menuitemradio';
    await userEvent.click(status);
    const menu = await settled(await screen.findByRole(layer));
    await expect(within(menu).getByRole(option, { name: 'Completed' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await dismissed(menu);
    const restoredStatus = canvas.getByRole('button', { name: 'Reading' });
    await waitForFocus(restoredStatus);
    await userEvent.click(restoredStatus);
    await expect(
      within(await settled(await screen.findByRole(layer))).getByRole(option, { name: 'Reading' }),
    ).toHaveAttribute('aria-checked', 'true');
  },
};
