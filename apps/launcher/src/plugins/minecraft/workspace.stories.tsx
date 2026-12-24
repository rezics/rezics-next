import { expect, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { LauncherApp } from '../../renderer/main';
import { withDesktop } from '../../renderer/stories/desktop';

const meta = {
  title: 'Minecraft Java/Instance',
  component: LauncherApp,
  args: { development: false },
  beforeEach: withDesktop('returning', () => ({
    listMinecraftVersions: async () => [{ id: '1.21.4', latest: true }, { id: '1.21.1' }],
    listFabricVersions: async () => [
      { id: '0.16.14', stable: true },
      { id: '0.16.10', stable: true },
    ],
    listForgeVersions: async () => [],
    listNeoForgeVersions: async () => [],
    readMinecraftInPlaceUpgradeBlocker: async () => 'mods',
    previewMinecraftWorldCopy: async () => null,
  })),
  parameters: {
    docs: {
      description: {
        component:
          'Review versions and installed files for a Fabric instance. The release catalogue, mod manifests and file changes are simulated.',
      },
    },
  },
} satisfies Meta<typeof LauncherApp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const VersionAndLoader: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await userEvent.click(await canvas.findByRole('tab', { name: 'Version' }));
  },
};

export const KeepInstalledMods: Story = {
  play: async (context) => {
    await VersionAndLoader.play!(context);
    const { canvas, canvasElement, userEvent } = context;
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Load online versions' }));
    await userEvent.click(await canvas.findByRole('combobox', { name: 'Minecraft version' }));
    await userEvent.click(await page.findByRole('option', { name: /1\.21\.4/ }));
    await userEvent.click(await canvas.findByRole('combobox', { name: 'Fabric loader version' }));
    await userEvent.click(await page.findByRole('option', { name: /0\.16\.14/ }));
    await expect(await canvas.findByText(/This instance has mods/)).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Apply to this instance' })).toBeDisabled();
  },
};

export const LocalRequirements: Story = {
  beforeEach: withDesktop('returning', () => {
    let enabled = false;
    let revision = 1;
    return {
      listInstalled: async () => [],
      readMinecraftModFolder: async () => ({
        exists: true,
        duplicates: [],
        files: [
          {
            name: 'atlas.jar',
            title: 'Trail atlas',
            ids: ['atlas'],
            owner: 'pack',
            state: 'active',
            status: 'identified',
            version: '1.3',
            fabric: {
              requires: [
                {
                  id: 'map_core',
                  match: { name: 'bridge.jar' + (enabled ? '' : '.disabled'), version: '2.1', enabled },
                  versions: ['>=2.0', '1.9.3'],
                },
                { id: 'waypoints', versions: ['*'] },
              ],
              provides: [],
            },
          },
          {
            name: 'bridge.jar' + (enabled ? '' : '.disabled'),
            title: 'Map bridge',
            ids: ['map_bridge'],
            owner: 'manual',
            state: enabled ? 'active' : 'disabled',
            status: 'identified',
            version: '2.1',
            revision: String(revision),
            fabric: { requires: [], provides: ['map_core'], requiredBy: ['atlas.jar'] },
          },
        ],
      }),
      async setMinecraftManualModEnabled(_id, _name, next, reviewed) {
        if (String(revision) !== reviewed) throw new Error('Rescan before changing this file.');
        revision++;
        enabled = next;
        return { name: 'bridge.jar' + (enabled ? '' : '.disabled'), enabled };
      },
    };
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await userEvent.click(await canvas.findByRole('tab', { name: 'Mods' }));
    await expect(await canvas.findByText('Trail atlas')).toBeVisible();
  },
};
