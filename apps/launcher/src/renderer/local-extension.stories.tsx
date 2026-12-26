import {
  reviewExtensionPermissions,
  type ExtensionManifest,
  type ExtensionActivity,
  type WorkbenchExtension,
  type WorkbenchState,
} from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect } from 'storybook/test';
import { WorkbenchExtensions } from './workbench-extensions';
import { marketplaceExamples } from '../shared/marketplace';

const views = [{ id: 'recent', title: 'Recently opened', location: 'library' as const, text: 'Recent games' }];
const original: WorkbenchExtension = {
  manifest: {
    schemaVersion: 1,
    id: 'northstar.library-tools',
    name: 'Library tools',
    version: '1.8.0',
    contributes: {
      views,
      games: [{ id: 'night', title: 'Night train', executable: 'NightTrain.exe', collection: true }],
    },
  },
  source: { kind: 'file', sha256: 'de39'.repeat(16) },
  revision: 'original',
  settings: {},
  enabled: true,
};
const manifest: ExtensionManifest = {
  ...original.manifest,
  version: '2.0.0',
  contributes: { views, commands: [{ id: 'notes', title: 'Format reading notes', script: '() => ""' }] },
};

function localHost(failOnce: boolean, diagnostics = false): ComponentProps<typeof WorkbenchExtensions>['api'] {
  let state: WorkbenchState = { safeMode: false, extensions: [original], favorites: [], issues: [] };
  let history: ExtensionActivity[] = diagnostics
    ? [
        { at: 1778217300000, target: 'example.fabric-check/check', action: 'command', outcome: 'completed' },
        { at: 1778217240000, target: 'example.fabric-check', action: 'install', outcome: 'completed' },
        { at: 1778217120000, target: null, action: 'review', outcome: 'wasm' },
        { at: 1778217010000, target: 'northstar.library-tools/notes', action: 'command', outcome: 'json' },
        {
          at: 1778216920000,
          target: 'example.starlight-loader/load-order',
          action: 'preview-mods',
          outcome: 'timeout',
        },
      ]
    : [];
  let token = 0;
  function preview() {
    const installed = state.extensions[0];
    const source = { kind: 'file' as const, sha256: 'b741'.repeat(16) };
    return {
      manifest,
      source,
      revision: String(token),
      permissions: reviewExtensionPermissions(manifest, installed?.manifest),
      ...(installed && {
        replaces: {
          version: installed.manifest.version,
          enabled: installed.enabled,
          identical: installed.source.sha256 === source.sha256,
        },
      }),
    };
  }
  return {
    listWorkbenchExtensions: async () => state,
    onExtensionsChanged: () => () => {},
    listExtensionActivity: async () => history,
    copyExtensionDiagnostic: async () => {},
    clearExtensionActivity: async () => {
      history = [];
    },
    previewGitHubExtension: async () => {
      throw new Error('GitHub is unavailable in this local example.');
    },
    chooseWorkbenchExtension: async () => {
      token++;
      return preview();
    },
    installWorkbenchExtension: async (revision) => {
      if (failOnce || revision !== String(token)) {
        failOnce = false;
        throw new Error('The file changed after review. Open the file again to check the new copy.');
      }
      const installed = state.extensions[0];
      const review = preview();
      if (review.replaces?.identical) return review;
      state = {
        ...state,
        extensions: [
          {
            manifest: review.manifest,
            revision: review.revision,
            source: review.source,
            enabled: installed?.enabled ?? true,
            settings: {},
            ...(installed && {
              rollback: {
                version: installed.manifest.version,
                source: installed.source,
                permissions: reviewExtensionPermissions(installed.manifest, manifest),
              },
            }),
          },
        ],
      };
      return review;
    },
    editWorkbenchExtension: async (edit) => {
      const current = state.extensions[0];
      if (edit.action === 'safe-mode') state = { ...state, safeMode: edit.enabled };
      else if (edit.action === 'favorites') state = { ...state, favorites: edit.ids };
      else if (current && edit.revision === current.revision && edit.id === current.manifest.id) {
        state = {
          ...state,
          extensions:
            edit.action === 'remove'
              ? []
              : edit.action === 'rollback'
                ? [{ ...original, enabled: current.enabled }]
                : [{ ...current, enabled: edit.action === 'enable' }],
        };
      }
      return state;
    },
  };
}

function LocalExtension({
  failOnce,
  diagnostics = false,
  wasm = false,
}: {
  failOnce: boolean;
  diagnostics?: boolean;
  wasm?: boolean;
}) {
  const [api] = useState(() => {
    const host = localHost(failOnce, diagnostics);
    if (wasm) {
      const guide = marketplaceExamples.find((example) => example.id === 'example.fabric-check')!;
      host.listWorkbenchExtensions = async () => ({
        safeMode: false,
        favorites: [],
        issues: [],
        extensions: [
          {
            manifest: guide,
            source: { kind: 'file', sha256: 'ee34'.repeat(16) },
            enabled: true,
            revision: 'guide',
            settings: {},
          },
        ],
      });
    }
    return host;
  });
  return (
    <main className="content">
      <h1>Extensions</h1>
      <WorkbenchExtensions api={api} offline />
    </main>
  );
}
const meta = {
  title: 'Packages/Local extension',
  id: 'hosts-launcher-local-extension',
  component: LocalExtension,
  args: { failOnce: false },
  render: (args) => <LocalExtension key={JSON.stringify(args)} {...args} />,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Open .rezext file previews an in-memory Library tools update. Compare access, replace it and review rollback. Enable failOnce to expire the first approval. No files or network are used.',
      },
    },
  },
} satisfies Meta<typeof LocalExtension>;
export default meta;
type Story = StoryObj<typeof meta>;
const openUpdate: NonNullable<Story['play']> = async ({ canvas, userEvent }) => {
  const open = await canvas.findByRole('button', { name: 'Open .rezext file' });
  await expect(open).toBeEnabled();
  await userEvent.click(open);
  await expect(await canvas.findByRole('heading', { name: /Review Library tools/ })).toHaveFocus();
};
export const UpdateAndRollback: Story = { play: openUpdate };

export const ChangedAfterReview: Story = {
  args: { failOnce: true },
  play: async (context) => {
    await openUpdate(context);
    const { canvas, userEvent } = context;
    await userEvent.click(canvas.getByRole('button', { name: 'Replace extension' }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent('The file changed after review.');
    await expect(canvas.queryByRole('button', { name: 'Replace extension' })).toBeNull();
  },
};

export const DisabledUpdate: Story = {
  play: async (context) => {
    const { canvas, userEvent } = context;
    await userEvent.click(await canvas.findByRole('button', { name: 'Disable' }));
    await openUpdate(context);
    await expect(canvas.getByRole('region', { name: 'Review extension' })).toHaveTextContent('stay disabled');
    await userEvent.click(canvas.getByRole('button', { name: 'Replace extension' }));
    await expect(await canvas.findByText(/Installed Library tools 2.0.0/)).toHaveTextContent('Still disabled');
    await openUpdate(context);
    await expect(canvas.queryByRole('button', { name: 'Replace extension' })).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Done' })).toBeEnabled();
  },
};

export const ProviderActivity: Story = {
  args: { diagnostics: true, wasm: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Extension activity'));
  },
};
