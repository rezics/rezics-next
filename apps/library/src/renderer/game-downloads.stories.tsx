import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LibraryApp } from './main';
import { withDesktop } from './stories/desktop';
import { installedVoyage } from './stories/game-versions';
import { interruptedGames } from './stories/game-downloads';

const meta = {
  title: 'Library/Game downloads',
  component: LibraryApp,
  args: { development: false },
} satisfies Meta<typeof LibraryApp>;
export default meta;

export const QueuedGames: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', () => interruptedGames(true)),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Task Hub/ }));
    await expect(await canvas.findByRole('button', { name: /Download next.*Night Train/ })).toBeVisible();
  },
};

export const PausedGames: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', interruptedGames),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Task Hub/ }));
    await expect(await canvas.findByRole('button', { name: /Resume Voyage.*voyage-may/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Resume Voyage.*voyage-june/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Resume repair.*voyage-april/ })).toBeVisible();
  },
};

export const Storage: StoryObj<typeof meta> = {
  beforeEach: () => {
    const cleanup = withDesktop('returning', installedVoyage)();
    window.localStorage.setItem('rezics.library.mode', 'web');
    return cleanup;
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Voyage to the Outer Islands'));
    await userEvent.click(await canvas.findByRole('button', { name: 'Storage' }));
  },
};
export const InstalledVersions: StoryObj<typeof meta> = {
  beforeEach: () => {
    const cleanup = withDesktop('returning', installedVoyage)();
    window.localStorage.setItem('rezics.library.mode', 'web');
    return cleanup;
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Voyage to the Outer Islands'));
    await userEvent.click(await canvas.findByRole('button', { name: 'View release in catalogue' }));
    await expect(await canvas.findByText('Fixes dock arrivals after midnight.')).toBeVisible();
  },
};
