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
          'Compare a Fabric instance with a separate copy. The release catalogue and installed mods are simulated. Preparing files requires the desktop host.',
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
