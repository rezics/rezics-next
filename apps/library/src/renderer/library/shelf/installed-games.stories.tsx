import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { LibraryApp } from '../../main';
import { withDesktop } from '../../stories/desktop';
import { libraryFor } from '../../stories/library';

const meta = {
  title: 'Library/Installed Games',
  component: LibraryApp,
  args: { development: false },
  parameters: {
    docs: {
      description: {
        component:
          'The desktop renderer runs against a temporary local profile. Search, collections, journals, play sessions and Overlay events stay in this canvas.',
      },
    },
  },
} satisfies Meta<typeof LibraryApp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReturningPlayer: Story = { beforeEach: withDesktop('returning') };
export const DamagedRecord: Story = {
  beforeEach: withDesktop('returning', () => {
    const library = structuredClone(libraryFor('returning'));
    const missing = library.instances.splice(1, 1)[0]!;
    return {
      async readGameLibrary() {
        return library.instances.includes(missing)
          ? library
          : {
              ...library,
              damaged: [
                { id: missing.id, reason: 'invalid', recovery: { name: missing.name, revision: '1'.repeat(64) } },
              ],
            };
      },
      async restoreInstallationRecord() {
        library.instances.push(missing);
        return missing;
      },
    };
  }),
};

export const PrivateLaunchArguments: Story = {
  beforeEach: withDesktop('returning', () => ({
    readLaunchReport: async () => ({
      state: 'failed', exitCode: 2, signal: null, truncated: false, output: '', outputSuppressed: 'launch-arguments',
    }),
  })),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Harbor Pilot .*Steam/ }));
    await userEvent.click(await canvas.findByRole('tab', { name: 'Logs' }));
    await canvas.findByRole('button', { name: 'Review launch arguments' });
  },
};

export const Servers: Story = {
  beforeEach: withDesktop('returning'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Servers' }));
    await expect(await canvas.findByRole('button', { name: 'View Willow Valley' })).toBeVisible();
  },
};
export const ServerDiscovery: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: withDesktop('returning'),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const desktop = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Servers' }));
    await userEvent.type(await canvas.findByRole('searchbox', { name: 'Filter servers' }), 'private.example');
    await userEvent.click(canvas.getByRole('tab', { name: 'REZICS' }));
    await expect(await canvas.findByRole('searchbox', { name: 'Server name on REZICS' })).toHaveValue('');
    await userEvent.click(canvas.getByRole('button', { name: 'Search REZICS' }));
    await expect(await canvas.findByRole('button', { name: 'Open Juniper Club on REZICS' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'View Juniper Club' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Next page' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'View Willow Valley 18' }));
    await expect(await desktop.findByRole('checkbox', { name: /Remember this launch/ })).not.toBeChecked();
    await userEvent.click(desktop.getByRole('button', { name: 'Join with Minecraft' }));
    await canvas.findByText(/Started .+ for Willow Valley 18/);
    await userEvent.click(canvas.getByRole('tab', { name: 'Recent' }));
    await expect(await canvas.findByText(/Choose “Remember this launch”/)).toBeVisible();
  },
};
export const SteamShortcutChanged: Story = {
  beforeEach: withDesktop('steam-changed'),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const desktop = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: /^Options for Night Train .*Plan to read$/ }));
    await userEvent.click(await desktop.findByRole('menuitem', { name: 'Add to Steam' }));
    await userEvent.click(await desktop.findByRole('radio', { name: /North Pier/ }));
    await userEvent.click(await desktop.findByRole('button', { name: 'Review shortcut' }));
    await userEvent.click(await desktop.findByRole('checkbox', { name: /Steam and all shortcut editors/ }));
    await userEvent.click(await desktop.findByRole('button', { name: 'Add to Steam' }));
    await userEvent.click(await desktop.findByRole('button', { name: 'Review shortcut' }));
    await expect(await desktop.findByRole('checkbox', { name: /Steam and all shortcut editors/ })).not.toBeChecked();
    await expect(await desktop.findByRole('button', { name: 'Add to Steam' })).toBeDisabled();
  },
};
export const SameTitle: Story = { beforeEach: withDesktop('copies') };
export const FirstVisit: Story = { beforeEach: withDesktop('welcome') };
export const EmptyLibrary: Story = { beforeEach: withDesktop('empty') };
export const FirstNovel: Story = { beforeEach: withDesktop('single') };
export const ExpeditionArchive: Story = { beforeEach: withDesktop('large') };
export const OverlayShortcutBusy: Story = { beforeEach: withDesktop('playing') };
export const OverlayLinkRecovery: Story = { beforeEach: withDesktop('game-links') };

export const FindAndFavorite: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: withDesktop('returning'),
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('navigation', { name: 'REZICS Library' });
    const sidebar = canvas.queryByRole('button', { name: 'Library sidebar' });
    if (sidebar) await userEvent.click(sidebar);
    const search = await canvas.findByRole('searchbox', { name: 'Search workspace' });
    await userEvent.type(search, 'Orchard');
    await userEvent.hover(await canvas.findByRole('button', { name: /^Apricot Orchard Local game/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Favorite Apricot Orchard' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Open Favorites collection' }));
    await expect(await canvas.findByRole('heading', { name: 'Favorites 4' })).toBeVisible();
    await expect(search).toHaveValue('');
    await expect(canvas.getByRole('button', { name: 'Unfavorite Apricot Orchard' })).toBeEnabled();
  },
};

export const SharedGameInTwoCollections: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: withDesktop('large'),
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('heading', { name: 'All games 68' });
    const sidebar = canvas.queryByRole('button', { name: 'Library sidebar' });
    if (sidebar) await userEvent.click(sidebar);
    const rail = within(canvas.getByRole('navigation', { name: 'Library shortcuts' }));
    const group = rail.getByRole('button', { name: 'Open Visual novels collection' });
    await userEvent.click(group);
    if (sidebar) await userEvent.click(sidebar);
    await userEvent.click(rail.getByRole('button', { name: 'Expand Visual novels' }));
    const [favorite, novel] = rail.getAllByRole('button', { name: 'Night Train' });
    await userEvent.click(novel!);
    if (sidebar) await userEvent.click(sidebar);
    await expect(rail.getByRole('button', { current: 'page' })).toBe(novel);
    await userEvent.click(rail.getByRole('button', { name: 'Collapse Visual novels' }));
    await expect(favorite).toBeVisible();
    await expect(favorite).not.toHaveAttribute('aria-current');
  },
};

export const ReturnFromLastPage: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: withDesktop('large'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Show more games (8)' }));
    const last = await canvas.findByRole('button', { name: /^Summit Express Local game/ });
    await userEvent.click(last);
    await userEvent.click(await canvas.findByRole('button', { name: 'All games', exact: true }));
    await expect(await canvas.findByRole('button', { name: /^Summit Express Local game/ })).toHaveFocus();
    await expect(canvas.getByRole('button', { name: 'Show previous games (60)' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'List view' }));
    await expect(canvas.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('button', { name: /^Summit Express Local game/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Show previous games (60)' })).toBeVisible();
  },
};

export const BrowseCollectionInPlace: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: withDesktop('large'),
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('heading', { name: 'All games 68' });
    const sidebar = canvas.queryByRole('button', { name: 'Library sidebar' });
    if (sidebar) await userEvent.click(sidebar);
    const list = canvas.getByRole('navigation', { name: 'Library shortcuts' });
    const rail = within(list);
    const favorites = rail.getByRole('button', { name: 'Collapse Favorites' });
    const collection = rail.getByRole('button', { name: 'Expand Minecraft' });
    await userEvent.click(collection);
    await expect(favorites).toHaveAttribute('aria-expanded', 'true');
    await expect(collection).toHaveFocus();
    await expect(rail.queryByRole('dialog')).toBeNull();
    const first = rail.getByRole('button', { name: 'Cabin build' });
    await expect(first.getBoundingClientRect().bottom).toBeLessThanOrEqual(list.getBoundingClientRect().bottom + 1);
    await userEvent.keyboard('{Enter}');
    await expect(rail.queryByRole('button', { name: 'Cabin build' })).toBeNull();
    await expect(rail.getByRole('button', { name: 'Harbor Pilot' })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('heading', { name: 'All games 68' })).toBeVisible();
    await userEvent.click(rail.getByRole('button', { name: 'Show more (50)' }));
    const ninth = rail.getByRole('button', { name: 'Expedition · Canyon · Day 8' });
    await userEvent.click(favorites);
    await expect(favorites).toHaveFocus();
    await expect(rail.queryByRole('button', { name: 'Harbor Pilot' })).toBeNull();
    await expect(ninth).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Show more games (8)' })).toBeVisible();
    await userEvent.click(rail.getByRole('button', { name: 'Open Minecraft collection' }));
    await expect(await canvas.findByRole('heading', { name: 'Minecraft 58' })).toBeVisible();
    if (sidebar) await expect(sidebar).toHaveAttribute('aria-expanded', 'false');
  },
};

export const RecoverOverlay: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: withDesktop('playing'),
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('navigation', { name: 'REZICS Library' });
    const sidebar = canvas.queryByRole('button', { name: 'Library sidebar' });
    if (sidebar) await userEvent.click(sidebar);
    await userEvent.click(await canvas.findByRole('button', { name: 'Retry Overlay' }));
    await expect(await canvas.findByRole('button', { name: 'Restart Overlay' })).toBeEnabled();
    await expect(canvas.getByRole('region', { name: 'Active game' })).toHaveTextContent('Harbor Pilot');
  },
};

export const ProtectedPlay: Story = {
  beforeEach: withDesktop('returning'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Apricot Orchard Local game/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Protected play' }));
  },
};

function onlineImport() {
  const close = withDesktop('empty')();
  window.localStorage.setItem('rezics.library.mode', 'web');
  return close;
}

export const VisualNovelGameLink: Story = {
  name: 'Link any game in the visual novel importer',
  beforeEach: onlineImport,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const desktop = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Import a game' }));
    await userEvent.click(await canvas.findByRole('combobox', { name: 'Game type' }));
    await userEvent.click(await desktop.findByRole('option', { name: 'Visual novel' }));
    const input = await canvas.findByRole('combobox', { name: 'REZICS game (optional)' });
    await userEvent.type(input, 'Harbor Pilot');
    await canvas.findByText(/Nothing matches .*Harbor Pilot/);
    await userEvent.clear(input);
    await userEvent.type(input, '018943aa-abcd-4abc-9abc-0123456789ab');
    await userEvent.click(await canvas.findByRole('option', { name: 'Harbor Pilot Video game' }));
    await userEvent.clear(input);
    await userEvent.type(input, 'Night Train');
    await userEvent.click(await canvas.findByRole('button', { name: 'Next page' }));
    await canvas.findByRole('option', { name: /Night Train 2018 · North Pier Video game/ });
    await expect(canvas.getByText('Harbor Pilot')).toBeVisible();
  },
};

export const CatalogueNamesakes: Story = {
  name: 'Choose a game beyond the first eight matches',
  beforeEach: onlineImport,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Import a game' }));
    const input = await canvas.findByRole('searchbox', { name: 'REZICS game (optional)' });
    await userEvent.type(input, 'Night Train{Enter}');
    await canvas.findByRole('button', { name: 'Next page' });
    await expect(input).toHaveFocus();
    await userEvent.keyboard('{PageDown}');
    const last = /Link game Night Train 018943aa-abc9-/;
    await canvas.findByRole('button', { name: last });
    await userEvent.keyboard('{PageUp}');
    await userEvent.click(await canvas.findByRole('button', { name: 'Next page' }));
    await userEvent.click(await canvas.findByRole('button', { name: last }));
    await expect(await canvas.findByText('018943aa-abc9-4abc-9abc-0123456789ab')).toBeVisible();
    await expect(input).toHaveValue('');
  },
};

export const FirstImport: Story = {
  name: 'Add a game and find another in the same folder',
  beforeEach: withDesktop('empty'),
  play: async ({ canvas, userEvent }) => {
    const click = async (name: string) => userEvent.click(await canvas.findByRole('button', { name }));
    await click('Import a game');
    await click('Choose game executable');
    await userEvent.click(await within(canvas.getByRole('main')).findByRole('button', { name: 'Import game' }));
    await canvas.findByRole('heading', { name: 'Lantern Crossing' });
    await click('Library');
    await click('Import a game');
    await click('Scan a folder');
    await click('Choose games folder');
    await expect(await canvas.findByRole('checkbox', { name: /Lantern Crossing.exe/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.click(await canvas.findByRole('checkbox', { name: /Tidal Letters.exe/ }));
    await click('Review selection (1)');
    await click('Add to library (1)');
    await click('Done');
    await canvas.findByRole('button', { name: /^Tidal Letters/ });
  },
};
