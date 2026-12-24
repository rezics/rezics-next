import {
  reviewExtensionPermissions,
  type ExtensionManifest,
  type WorkbenchExtension,
  type WorkbenchState,
} from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect } from 'storybook/test';
import { WorkbenchExtensions } from './workbench-extensions';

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

function localHost(failOnce: boolean): ComponentProps<typeof WorkbenchExtensions>['api'] {
  let state: WorkbenchState = { safeMode: false, extensions: [original], favorites: [], issues: [] };
  let token = 0;
  function preview() {
    const installed = state.extensions[0];
    return {
      manifest,
      source: { kind: 'file' as const, sha256: 'b741'.repeat(16) },
      revision: String(token),
      permissions: reviewExtensionPermissions(manifest, installed?.manifest),
      ...(installed && { replaces: installed.manifest.version }),
    };
  }
  return {
    listWorkbenchExtensions: async () => state,
    onExtensionsChanged: () => () => {},
    listExtensionActivity: async () => [],
    clearExtensionActivity: async () => {},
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
      state = {
        ...state,
        extensions: [
          {
            manifest: review.manifest,
            revision: review.revision,
            source: review.source,
            enabled: installed?.enabled ?? true,
            settings: {},
            ...(installed && installed.source.sha256 !== review.source.sha256
              ? {
                  rollback: {
                    version: installed.manifest.version,
                    source: installed.source,
                    permissions: reviewExtensionPermissions(installed.manifest, manifest),
                  },
                }
              : installed?.rollback && { rollback: installed.rollback }),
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

function LocalExtension({ failOnce }: { failOnce: boolean }) {
  const [api] = useState(() => localHost(failOnce));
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
  render: (args) => <LocalExtension key={String(args.failOnce)} {...args} />,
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
