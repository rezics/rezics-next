import {
  bundledSurfaces,
  reviewExtensionPermissions,
  type ExtensionManifest,
  type WorkbenchState,
} from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LauncherApp } from './main';
import { withDesktop } from './stories/desktop';
import { libraryFor } from './stories/library';

const manifest: ExtensionManifest = {
  schemaVersion: 1,
  id: 'fictional.workshop',
  name: 'Workshop view',
  version: '1.0.0',
  contributes: {
    games: [{ id: 'harbor', title: 'Harbor fleet', executable: 'Pilot.exe', collection: true }],
    surfaces: [
      {
        id: 'notes',
        title: 'Workshop notes',
        game: 'rezics.minecraft',
        slot: 'version',
        mode: 'extend',
        blocks: [{ kind: 'text', text: 'Profile 1.0.0' }],
      },
    ],
  },
};

const meta = {
  title: 'Packages/Game support',
  component: LauncherApp,
  args: { development: false },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Open the simulated local file, review Workshop view and install it. In Game support, inspect the new Harbor fleet collection and the Version page for River valley. Manage the extension and disable it. No files are touched.',
      },
    },
  },
  beforeEach: withDesktop('returning', () => {
    const library = libraryFor('returning');
    const extension = manifest.id;
    const source = { kind: 'file' as const, sha256: 'ac71'.repeat(16) };
    let state: WorkbenchState = { extensions: [], favorites: [], safeMode: false, issues: [] };
    const listeners = new Set<() => void>();
    const active = () => state.extensions[0]?.enabled && !state.safeMode;
    const change = (next: WorkbenchState) => {
      state = next;
      listeners.forEach((listener) => listener());
      return state;
    };
    function preview() {
      const current = state.extensions[0];
      return {
        manifest,
        source,
        revision: 'review',
        permissions: reviewExtensionPermissions(manifest, current?.manifest),
        ...(current && { replaces: { enabled: current.enabled, version: manifest.version, identical: true } }),
      };
    }
    return {
      onExtensionsChanged(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      listWorkbenchExtensions: async () => state,
      chooseWorkbenchExtension: async () => preview(),
      installWorkbenchExtension: async () => {
        const checked = preview();
        change({ ...state, extensions: [{ manifest, source, revision: 'installed', settings: {}, enabled: true }] });
        return checked;
      },
      editWorkbenchExtension: async (edit) => {
        if (edit.action === 'safe-mode') return change({ ...state, safeMode: edit.enabled });
        if (edit.action === 'favorites') return change({ ...state, favorites: edit.ids });
        if (edit.action === 'remove') return change({ ...state, extensions: [] });
        if (edit.action !== 'enable' && edit.action !== 'disable')
          throw new Error('This example supports enabling and disabling the file.');
        return change({
          ...state,
          extensions: state.extensions.map((e) => ({ ...e, enabled: edit.action === 'enable' })),
        });
      },
      readGameLibrary: async () => ({
        ...library,
        providers: active()
          ? [
              ...library.providers,
              { id: extension + '/harbor', extension, title: 'Harbor fleet', eligible: ['game-harbor'] },
            ]
          : library.providers,
      }),
      workbenchContext: async (id) => {
        const instance = library.instances.find((game) => game.id === id);
        const surfaces = bundledSurfaces.filter((s) => s.game === 'rezics.' + instance?.kind);
        if (active() && instance?.kind === 'minecraft')
          surfaces.push({ ...manifest.contributes.surfaces![0]!, id: extension + '/notes', extension });
        return {
          libraries: [],
          games:
            active() && id === 'game-harbor' ? [{ id: extension + '/harbor', title: 'Harbor fleet', extension }] : [],
          commands: [],
          views: [],
          loaders: [],
          surfaces,
        };
      },
    };
  }),
} satisfies Meta<typeof LauncherApp>;
export default meta;
type Story = StoryObj<typeof meta>;
export const LocalProvider: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Extensions' }));
    await expect(await canvas.findByRole('button', { name: 'Game support' })).toBeVisible();
  },
};
