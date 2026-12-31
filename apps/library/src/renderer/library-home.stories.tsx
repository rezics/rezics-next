import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { LibraryApp } from './main';
import { gamePickerFixture } from './library/unified/game-picker.fixture';
import { withDesktop } from './stories/desktop';
import type { CreativeTool } from '@rezics/launcher-contract';
import { resourceFixture as sharedLibrary, teamSource } from './resources/resources.fixture';
import { bridgeFor, project, resourceFixture, worlds } from './stories/resources';
import { readProfile, resourceKey, withPin } from './workspace-model';

const meta = {
  title: 'Library/Home',
  tags: ['api-owner'],
  component: LibraryApp,
  args: { development: false },
  parameters: {
    docs: {
      description: {
        component:
          'Games, tools and projects share one shelf. Two devices use the same personal and team definitions with separate folders. The accounts, desktop, files and installations are simulated.',
      },
    },
  },
} satisfies Meta<typeof LibraryApp>;
export default meta;

function library() {
  const close = withDesktop(
    'returning',
    () => ({
      ...resourceFixture(true),
      listMinecraftWorlds: async (instanceId) => (instanceId === 'game-river' ? worlds : []),
    }),
    'all',
  )();
  const profile = readProfile(null);
  const all = profile.all.map((space) =>
    space.id === 'all' || space.id === 'work' ? withPin(space, resourceKey(project, null), true) : space,
  );
  window.localStorage.setItem('rezics.library.workspaces', JSON.stringify({ ...profile, all }));
  return close;
}

function connected(device: 'workstation' | 'laptop') {
  return () => {
    const account = { id: '019e0d80-7b00-7225-b9b0-000000000903', name: 'Olivia', remembered: true, scopes: [] };
    let blender: CreativeTool = {
      id: 'blender',
      revision: '1',
      name: 'Blender',
      path: '/opt/blender/blender',
      running: false,
    };
    const close = withDesktop(
      'mixed',
      () => ({
        ...gamePickerFixture(),
        ...bridgeFor(sharedLibrary('studio', () => {}, device)),
        readRezicsDevice: async () => ({ connected: true, account }),
        setRezicsConnected: async () => {},
        listCreativeTools: async () => [blender],
        startCreativeTool: async (revision) => {
          if (revision !== blender.revision) throw new Error('Review this installation again.');
          blender = { ...blender, last: { at: new Date().toISOString(), outcome: 'opened' } };
          return blender;
        },
      }),
      'all',
    )();
    const profile = readProfile(null);
    const all = profile.all.map((space) =>
      space.id === 'all' || space.id === 'work' ? withPin(space, resourceKey(teamSource, account.id), true) : space,
    );
    window.localStorage.setItem('rezics.library.workspaces', JSON.stringify({ ...profile, all }));
    window.localStorage.setItem('rezics.library.mode', 'device');
    return close;
  };
}

export const Workstation: StoryObj<typeof meta> = { beforeEach: connected('workstation') };
export const Laptop: StoryObj<typeof meta> = { beforeEach: connected('laptop') };

export const Offline: StoryObj<typeof meta> = { beforeEach: library };

export const FilterWorkspaceSearch: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  beforeEach: connected('workstation'),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const main = within(await canvas.findByRole('main'));
    const sidebar = canvas.queryByRole('button', { name: 'Library sidebar' });
    if (sidebar) await userEvent.click(sidebar);
    await userEvent.type(await canvas.findByRole('searchbox', { name: 'Search workspace' }), 'o');
    const shortcuts = within(await canvas.findByRole('navigation', { name: 'Library shortcuts' }));
    await shortcuts.findByText('Radio scripts');
    await main.findByText('Harbor Pilot');
    const filters = canvas.getByRole('button', { name: 'Library filters' });
    await userEvent.click(filters);
    await userEvent.click(await page.findByRole('combobox', { name: 'Device status' }));
    await userEvent.click(await page.findByRole('option', { name: 'Web links' }));
    await userEvent.keyboard('{Escape}');
    await expect(filters).toHaveAttribute('aria-description', '1');
    if (sidebar?.getAttribute('aria-expanded') === 'false') await userEvent.click(sidebar);
    await expect(await shortcuts.findByText('Roblox evening')).toBeVisible();
    await expect(shortcuts.queryByText('Radio scripts')).toBeNull();
    await expect(shortcuts.queryByText('Harbor Pilot')).toBeNull();
    if (sidebar) await userEvent.click(sidebar);
    await expect(await main.findByRole('button', { name: /^Open Roblox / })).toBeVisible();
    await expect(main.queryByText('Harbor Pilot')).toBeNull();
    await expect(main.queryByText('Radio scripts')).toBeNull();
    await userEvent.click(main.getByRole('button', { name: 'Clear filters' }));
    await expect(await main.findByRole('button', { name: 'Clear search' })).toBeVisible();
    await expect(await main.findByText('Harbor Pilot')).toBeVisible();
  },
};

export const FindTeamComponent: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  beforeEach: connected('laptop'),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const main = within(await canvas.findByRole('main'));
    await userEvent.click(await main.findByRole('button', { name: 'Choose target REZICS Next' }));
    await userEvent.click(await main.findByRole('button', { name: /^Web Folder/ }));
    await userEvent.click(await main.findByRole('button', { name: 'Choose folder' }));
    const review = within(await page.findByRole('dialog', { name: 'Link this device' }));
    await expect(review.getByText('REZICS Next / Web')).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: 'Save link' }));
    await expect(await main.findByRole('button', { name: 'Open folder' })).toBeVisible();
    await userEvent.click(main.getByRole('button', { name: 'All targets' }));
    await expect(await main.findByRole('button', { name: /^Web Folder.*Linked here/ })).toBeVisible();
    await userEvent.click(await main.findByRole('button', { name: /^Kernel Folder/ }));
    await expect(await main.findByRole('button', { name: 'Choose folder' })).toBeVisible();
    await userEvent.click(main.getByRole('button', { name: 'Back' }));
    await userEvent.click(await main.findByRole('button', { name: 'Find by' }));
    await userEvent.click(await page.findByRole('menuitem', { name: 'Folder' }));
    const component = await main.findByRole('button', { name: /^REZICS Next Web Project/ });
    await userEvent.click(component);
    await expect(await main.findByText('/home/olivia/projects/next/apps/web')).toBeVisible();
    await userEvent.click(main.getByRole('button', { name: 'Back' }));
    await expect(await main.findByRole('button', { name: /^REZICS Next Web Project/ })).toHaveFocus();
  },
};

export const InspectWorld: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  beforeEach: library,
  play: async ({ canvas, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    await userEvent.click(await main.findByRole('button', { name: /^River Valley Minecraft/ }));
    await userEvent.click(await main.findByRole('button', { name: /^Salt Marsh Minecraft world/ }));
    await userEvent.click(await main.findByRole('button', { name: 'View world' }));
    const scope = await main.findByRole('combobox', { name: 'Backup scope' });
    await waitFor(() => expect(scope).toHaveTextContent('Salt Marsh'));
    await userEvent.click(main.getByRole('button', { name: 'Back to Library' }));
    const detail = within(await main.findByRole('article', { name: 'Resource details' }));
    await expect(await detail.findByText('Salt Marsh')).toBeVisible();
  },
};
