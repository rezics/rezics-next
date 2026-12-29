import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LauncherApp } from '../../renderer/main';
import { minecraftPlayers, withDesktop } from '../../renderer/stories/desktop';
import { libraryFor } from '../../renderer/stories/library';
import type { DesktopApi } from '../../shared/desktop';

const meta = {
  title: 'Minecraft Java/Player',
  component: LauncherApp,
  args: { development: false },
} satisfies Meta<typeof LauncherApp>;

export default meta;
type Story = StoryObj<typeof meta>;

function playerFixture(state: 'no-default' | 'removed' | 'removed-no-default'): Partial<DesktopApi> {
  const library = structuredClone(libraryFor('returning'));
  const river = library.instances.find(({ id }) => id === 'game-river')!;
  if (state !== 'no-default') river.minecraft!.settings = { java: { kind: 'managed' }, accountId: 'removed' };
  return {
    readGameLibrary: async () => structuredClone(library),
    ...minecraftPlayers(state === 'removed'),
    setMinecraftSettings: async (id, { accountId }) => {
      if (id !== river.id || accountId === undefined) throw new Error('Choose a River valley player.');
      river.minecraft!.settings = { java: { kind: 'managed' }, ...(accountId && { accountId }) };
      return structuredClone(river);
    },
  };
}

export const NoDefault: Story = {
  beforeEach: withDesktop('returning', () => playerFixture('no-default')),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose player' }));
    await expect(canvas.getByRole('heading', { name: 'Minecraft accounts' })).toHaveFocus();
  },
};

export const RemovedOverride: Story = {
  beforeEach: withDesktop('returning', () => playerFixture('removed')),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await expect(await canvas.findByRole('button', { name: 'Choose player' })).toBeVisible();
  },
};

export const RemovedWithoutDefault: Story = {
  beforeEach: withDesktop('returning', () => playerFixture('removed-no-default')),
  play: async (context) => RemovedOverride.play!(context),
};
