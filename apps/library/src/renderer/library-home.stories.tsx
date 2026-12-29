import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { LauncherApp } from './main';
import { withDesktop } from './stories/desktop';
import { project, resourceFixture, worlds } from './stories/resources';
import { readProfile, resourceKey, withPin } from './workspace-model';

const meta = {
  title: 'Library/Home',
  component: LauncherApp,
  args: { development: false },
  parameters: {
    docs: {
      description: {
        component:
          'A local project and Minecraft environment share an offline profile. The desktop, files and installations are simulated.',
      },
    },
  },
} satisfies Meta<typeof LauncherApp>;
export default meta;

function library() {
  const close = withDesktop(
    'returning',
    () => ({
      ...resourceFixture(true),
      listMinecraftWorlds: async (instanceId) => (instanceId === 'game-river' ? worlds : []),
    }),
    'resources',
  )();
  const profile = readProfile(null);
  const all = profile.all.map((space) =>
    space.id === 'all' || space.id === 'work' ? withPin(space, resourceKey(project, null), true) : space,
  );
  window.localStorage.setItem('rezics.launcher.workspaces', JSON.stringify({ ...profile, all }));
  return close;
}

export const Offline: StoryObj<typeof meta> = { beforeEach: library };

export const InspectWorld: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  beforeEach: library,
  play: async ({ canvas, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    await userEvent.click(await main.findByRole('button', { name: /^River Valley Game/ }));
    await userEvent.click(await main.findByRole('button', { name: 'Salt Marsh Minecraft world' }));
    await userEvent.click(await main.findByRole('button', { name: 'View in Launcher' }));
    const scope = await main.findByRole('combobox', { name: 'Backup scope' });
    await waitFor(() => expect(scope).toHaveTextContent('Salt Marsh'));
    await userEvent.click(main.getByRole('button', { name: 'Back to Library' }));
    const detail = within(await main.findByRole('article', { name: 'Resource details' }));
    await expect(await detail.findByText('Salt Marsh')).toBeVisible();
  },
};
