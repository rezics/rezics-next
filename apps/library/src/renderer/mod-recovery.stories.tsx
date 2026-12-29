import type { LoaderState, ModReview } from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LauncherApp } from './main';
import { withDesktop } from './stories/desktop';

const meta = {
  title: 'Packages/Mod recovery',
  component: LauncherApp,
  args: { development: false },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A fictional recognition extension and an independent skin loader both match Harbor Pilot. The in-memory host simulates a stop while disabling Snow.skin. Review the recovered state, disable the skin and enable it again.',
      },
    },
  },
} satisfies Meta<typeof LauncherApp>;
export default meta;
type Story = StoryObj<typeof meta>;

function profile(blocked: boolean) {
  return withDesktop('returning', () => {
    const name = 'Snow.skin';
    const loader = 'fictional.skins/files';
    let enabled = true;
    let interrupted = true;
    let revision = 0;
    let preview: ModReview | undefined;
    function state(active: boolean): LoaderState {
      return {
        loader,
        instanceId: 'game-harbor',
        extensions: ['.skin'],
        orderable: false,
        revision: String(revision),
        mods: [{ name, enabled: active }],
      };
    }
    return {
      workbenchContext: async (id) => ({
        commands: [],
        views: [],
        libraries: [],
        games:
          id === 'game-harbor'
            ? [{ id: 'fictional.harbor/game', title: 'Harbor Pilot', extension: 'fictional.harbor' }]
            : [],
        loaders:
          id === 'game-harbor'
            ? [
                {
                  id: loader,
                  title: 'Ship skins',
                  extension: 'fictional.skins',
                  directory: 'Skins',
                  strategy: 'rename',
                },
              ]
            : [],
      }),
      readWorkbenchMods: async () => {
        if (blocked) {
          blocked = false;
          throw new Error(
            'Mod toggle recovery stopped. Keep both file names and the mod-toggle receipt in the profile workbench folder. Check Snow.skin and its .disabled name for external edits or links. Then reopen this loader.',
          );
        }
        const files = state(enabled);
        if (interrupted) files.recovery = { kind: 'toggle', completed: false, name, enabled };
        interrupted = false;
        return files;
      },
      previewWorkbenchMods: async (change) => {
        if (change.action !== 'toggle' || change.name !== name || change.enabled === enabled)
          throw new Error('Review this skin again.');
        preview = {
          ...state(change.enabled),
          rename: {
            directory: 'Skins',
            from: name + (enabled ? '' : '.disabled'),
            to: name + (enabled ? '.disabled' : ''),
            sha256: 'ac71'.repeat(16),
          },
          change:
            'Rename Skins/' +
            name +
            (enabled ? '' : '.disabled') +
            ' to ' +
            name +
            (enabled ? '.disabled' : '') +
            ' (SHA-256 ' +
            'ac71'.repeat(16) +
            ')',
        };
        return preview;
      },
      applyWorkbenchMods: async (id) => {
        if (!preview || preview.revision !== id) throw new Error('Review this skin again.');
        enabled = preview.mods[0]!.enabled;
        preview = undefined;
        revision++;
        return state(enabled);
      },
    };
  });
}

const open: NonNullable<Story['play']> = async ({ canvas, userEvent }) => {
  await userEvent.click((await canvas.findAllByRole('button', { name: /^Harbor Pilot/ }))[0]!);
  await userEvent.click(await canvas.findByRole('tab', { name: 'Game extensions' }));
  await userEvent.click(await canvas.findByRole('button', { name: 'Manage mods with Ship skins' }));
};
export const InterruptedToggle: Story = {
  beforeEach: profile(false),
  play: async (context) => {
    await open(context);
    await expect(await context.canvas.findByRole('button', { name: 'Disable Snow.skin' })).toBeEnabled();
  },
};
export const ChangedPair: Story = {
  beforeEach: profile(true),
  play: async (context) => {
    await open(context);
    await expect(await context.canvas.findByText(/Mod toggle recovery stopped/)).toBeVisible();
  },
};
