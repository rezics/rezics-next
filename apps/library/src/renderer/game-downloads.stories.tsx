import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LibraryApp } from './main';
import { withDesktop } from './stories/desktop';
import { interruptedGames } from './stories/game-downloads';

const meta = {
  title: 'Library/Game downloads',
  component: LibraryApp,
  args: { development: false },
} satisfies Meta<typeof LibraryApp>;
export default meta;

export const PausedGames: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', interruptedGames),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Task Hub/ }));
    await expect(await canvas.findByRole('button', { name: /Resume Voyage.*voyage-may/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Resume Voyage.*voyage-june/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Resume repair.*voyage-april/ })).toBeVisible();
  },
};
