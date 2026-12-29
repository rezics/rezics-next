import type { Instance, LoaderState, ModReview, WorkbenchContext } from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { act, type ComponentProps } from 'react';
import { withDesktop } from './desktop-test';
import type { WorkbenchGame } from './workbench-game';

const instance: Instance = { id: 'orbit', name: 'Orbit', kind: 'local' };
const loader = 'local.orbit/packs';
const context: WorkbenchContext = {
  games: [],
  commands: [],
  views: [],
  libraries: [],
  loaders: [
    {
      id: loader,
      title: 'Packs',
      extension: 'local.orbit',
      directory: 'Mods',
      strategy: 'list',
      stateFile: 'active.txt',
    },
  ],
};
const files: LoaderState = {
  instanceId: instance.id,
  loader,
  orderable: true,
  extensions: ['.pak'],
  restore: 'missing',
  mods: [
    { name: 'stars.pak', enabled: true },
    { name: 'clouds.pak', enabled: true },
  ],
  revision: 'files',
};
const review: ModReview = {
  ...files,
  change: 'Extract 2 mods from dusk.zip to Mods',
  revision: 'reviewed',
  mods: [...files.mods, { name: 'sky.pak', enabled: false }, { name: 'snow.pak', enabled: false }],
  imports: [
    { name: 'sky.pak', bytes: 4, sha256: 'a'.repeat(64) },
    { name: 'snow.pak', bytes: 6, sha256: 'b'.repeat(64) },
  ],
};

function fixture(): ComponentProps<typeof WorkbenchGame>['api'] {
  return {
    workbenchContext: async () => context,
    onExtensionsChanged: () => () => {},
    onModFolderChanged: () => () => {},
    runWorkbenchCommand: async () => '',
    previewProviderSave: async () => {
      throw new Error('Unexpected save preview.');
    },
    applyProviderSave: async () => {
      throw new Error('Unexpected save change.');
    },
    readWorkbenchMods: async () => files,
    chooseWorkbenchMod: async () => review,
    applyWorkbenchMods: async () => review,
    previewWorkbenchMods: async () => review,
  };
}

test('review a flat ZIP, cancel without edits, then apply the exact revision and inspect disabled files', () =>
  withDesktop(async ({ root, text, click, input, button, window }) => {
    const { WorkbenchGame } = await import('./workbench-game');
    const applyWorkbenchMods = mock(async (_revision: string) => review);
    const api = { ...fixture(), applyWorkbenchMods };
    await act(async () =>
      root.render(<WorkbenchGame api={api} instance={instance} running={false} context={context} />),
    );
    await click('Manage mods');
    expect(text()).toContain('Accepts .pak');
    expect(text()).toContain('no folders');
    expect(button('Restore configuration')?.disabled).toBe(true);
    await click('Import mod');
    expect(text()).toContain('Extract 2 mods from dusk.zip to Mods');
    expect(text()).toContain('10 bytes total');
    expect(text()).toContain('Starts disabled');
    expect(text()).toContain('a'.repeat(64));
    expect(text()).toContain('b'.repeat(64));
    expect(window.document.activeElement?.textContent).toBe('Review mod import');
    await click('Cancel');
    expect(applyWorkbenchMods).not.toHaveBeenCalled();
    expect(button('Enable sky.pak')).toBeUndefined();
    await click('Import mod');
    await click('Apply changes');
    expect(applyWorkbenchMods).toHaveBeenCalledWith('reviewed');
    expect(text()).toContain('Imported 2 mods.');
    expect(text()).toContain('2 enabled · 2 disabled');
    await input('modFilter', 'SKY');
    expect(button('Enable sky.pak')).toBeDefined();
    expect(button('Enable snow.pak')).toBeUndefined();
    await input('modFilter', 'cloud');
    expect(text()).toContain('#2');
    expect(button('Move clouds.pak up')?.disabled).toBe(false);
    await input('modFilter', 'absent');
    await click('Clear filter');
    expect(button('Enable snow.pak')).toBeDefined();
  }));

test('a pending rescan preserves results and a conflict blocks restore without hiding local recovery', () =>
  withDesktop(async ({ root, text, click, button, window }) => {
    const { WorkbenchGame } = await import('./workbench-game');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const deferred = Promise.withResolvers<LoaderState>();
    const api = fixture();
    api.chooseWorkbenchMod = async () => {
      throw new Error('sky.pak already exists. Choose a new file name.');
    };
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Reading">
          <WorkbenchGame api={api} instance={instance} running={false} context={context} />
        </LoadingFeedbackProvider>,
      ),
    );
    await click('Manage mods');
    api.readWorkbenchMods = () => deferred.promise;
    await click('Rescan mods');
    expect(text()).toContain('clouds.pak');
    expect(button('Import mod')?.disabled).toBe(true);
    expect(window.document.querySelectorAll('[role="progressbar"]')).toHaveLength(1);
    await act(async () => deferred.resolve({ ...files, restore: 'changed' }));
    expect(text()).toContain('Restore is unavailable');
    expect(button('Restore configuration')?.disabled).toBe(true);
    expect(window.document.querySelectorAll('[role="progressbar"]')).toHaveLength(0);
    await click('Import mod');
    expect(text()).toContain('sky.pak already exists');
    expect(button('Apply changes')).toBeUndefined();
    expect(button('Rescan mods')?.disabled).toBe(false);
    expect(button('Disable clouds.pak')?.disabled).toBe(false);
  }));

test('a game provider alone offers save review, cancellation and explicit application', () =>
  withDesktop(async ({ root, text, click }) => {
    const { WorkbenchGame, hasGameContributions } = await import('./workbench-game');
    const target = {
      id: 'example.orchard/dawn',
      extension: 'example.orchard',
      title: 'Dawn',
      executable: 'Game.exe',
      evidence: ['Data/Dawn.dat'],
      saveDirectories: ['Player/Dawn'],
    };
    const gameOnly = { ...context, games: [target], loaders: [] };
    expect(hasGameContributions(gameOnly)).toBe(true);
    const selection = { instanceId: instance.id, game: target.id, directory: 'Player/Dawn' };
    const value = { ...selection, current: '/old', proposed: '/new/Player/Dawn', revision: 'reviewed' };
    const previewProviderSave = mock(async (_request: unknown) => value);
    const applyProviderSave = mock(async (_revision: string) => value);
    const api = { ...fixture(), previewProviderSave, applyProviderSave };
    await act(async () =>
      root.render(<WorkbenchGame api={api} instance={instance} running={false} context={gameOnly} />),
    );
    expect(text()).toContain('Data/Dawn.dat');
    await click('Review folder');
    expect(previewProviderSave).toHaveBeenCalledWith(selection);
    expect(text()).toContain('/old');
    expect(text()).toContain('/new/Player/Dawn');
    await click('Cancel');
    expect(applyProviderSave).not.toHaveBeenCalled();
    await click('Review folder');
    await click('Use save folder');
    expect(applyProviderSave).toHaveBeenCalledWith('reviewed');
    expect(text()).toContain('Now using');
  }));
