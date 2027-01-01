import { expect, mock, test } from 'bun:test';
import type {
  ExtensionReview,
  Instance,
  LoaderState,
  ModReview,
  WorkbenchContext,
  WorkbenchState,
} from '@rezics/launcher-contract';
import { act, useState, type ComponentProps } from 'react';
import { withDesktop } from './desktop-test';

const extension = 'harbor.tools';
const command = { id: extension + '/echo', title: 'Inspect game', extension };
const game: Instance = { id: 'harbor-1', name: 'Harbor', kind: 'local' };
const loader = extension + '/mods';
const context: WorkbenchContext = {
  libraries: [],
  games: [{ id: extension + '/harbor', title: 'Harbor', extension }],
  views: [{ id: extension + '/help', title: 'Guide', text: 'Keep a backup.', location: 'game', extension }],
  commands: [command],
  loaders: [
    { id: loader, title: 'Harbor loader', directory: 'Mods', strategy: 'list', stateFile: 'enabled.txt', extension },
  ],
};
const preview: ExtensionReview = {
  revision: 'reviewed',
  source: {
    kind: 'github',
    repository: 'harbor/tools',
    repositoryId: 17,
    tag: 'v1.0.0',
    releaseId: 18,
    asset: 'tools.rezext',
    assetId: 19,
    sha256: 'a'.repeat(64),
    url: 'https://github.com/harbor/tools/releases/download/v1.0.0/tools.rezext',
  },
  manifest: {
    id: extension,
    name: 'Harbor tools',
    schemaVersion: 1,
    version: '1.0.0',
    contributes: {
      games: [{ id: 'harbor', title: 'Harbor', executable: 'Harbor.exe' }],
      loaders: [
        {
          id: 'mods',
          title: 'Harbor loader',
          game: extension + '/harbor',
          directory: 'Mods',
          extensions: ['.pak'],
          strategy: 'list',
          stateFile: 'enabled.txt',
        },
      ],
      settings: [{ id: 'short', title: 'Short names', default: false }],
      commands: [{ id: 'echo', title: 'Inspect game', script: '({ argument }) => argument' }],
    },
  },
};

test('players review a pinned GitHub release before installation, manage settings and reject an unrelated update', () =>
  withDesktop(async ({ root, text, click, input, window, button }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const state: WorkbenchState = { extensions: [], safeMode: false, issues: [], favorites: [] };
    const installWorkbenchExtension = mock(async (_revision: string) => {
      state.extensions = [{ ...preview, revision: 'installed', enabled: true, settings: { short: false } }];
      return preview;
    });
    const previewGitHubExtension = mock(async (_url: string, _hash?: string) => preview);
    const api: ComponentProps<typeof WorkbenchExtensions>['api'] = {
      onExtensionActivityChanged: () => () => {},
      listExtensionActivity: async () => [],
      copyExtensionDiagnostic: async () => {},
      clearExtensionActivity: async () => {},
      listWorkbenchExtensions: async () => state,
      onExtensionsChanged: () => () => {},
      chooseWorkbenchExtension: async () => null,
      previewGitHubExtension,
      installWorkbenchExtension,
      editWorkbenchExtension: async (edit) => {
        if (edit.action === 'safe-mode') state.safeMode = edit.enabled;
        if (edit.action === 'favorites') state.favorites = edit.ids;
        if (edit.action === 'configure') state.extensions[0]!.settings[edit.key] = edit.value;
        if (edit.action === 'disable') state.extensions[0]!.enabled = false;
        return state;
      },
    };
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <WorkbenchExtensions api={api} offline />
        </LoadingFeedbackProvider>,
      ),
    );
    expect(previewGitHubExtension).not.toHaveBeenCalled();
    await input('githubUrl', 'https://github.com/harbor/tools');
    await input('sha256', 'A'.repeat(64));
    await click('Review GitHub release');
    expect(previewGitHubExtension).toHaveBeenCalledWith('https://github.com/harbor/tools', 'a'.repeat(64));
    expect(installWorkbenchExtension).not.toHaveBeenCalled();
    expect(text()).toContain('Mods/enabled.txt');
    expect(text()).toContain('a'.repeat(64));
    expect(text()).toContain('no direct access');
    await click('Install extension');
    expect(installWorkbenchExtension).toHaveBeenCalledWith('reviewed');
    await click('Favorite Harbor tools');
    expect(state.favorites).toEqual([extension]);
    await act(async () => window.document.querySelector<import('happy-dom').HTMLElement>('[role="checkbox"]')?.click());
    expect(state.extensions[0]!.settings.short).toBe(true);
    await click('Start safe mode');
    expect(text()).toContain('Paused');
    await click('Exit safe mode');
    await click('Disable');
    expect(button('Enable')).toBeDefined();
    previewGitHubExtension.mockResolvedValueOnce({ ...preview, manifest: { ...preview.manifest, id: 'another.game' } });
    await click('Check for update');
    expect(previewGitHubExtension).toHaveBeenLastCalledWith('https://github.com/harbor/tools', undefined, extension);
    expect(text()).toContain('another extension');
    expect(button('Replace extension')).toBeUndefined();
  }));

test('offline local review is discarded if extensions change while the file picker is open', () =>
  withDesktop(async ({ root, click, network, button, text }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const pick = Promise.withResolvers<ExtensionReview>();
    let changed = () => {};
    const unexpected = (): never => {
      throw new Error('Unexpected extension operation.');
    };
    const api: ComponentProps<typeof WorkbenchExtensions>['api'] = {
      onExtensionActivityChanged: () => () => {},
      listExtensionActivity: async () => [],
      copyExtensionDiagnostic: async () => {},
      clearExtensionActivity: async () => {},
      listWorkbenchExtensions: async () => ({
        safeMode: false,
        issues: [],
        favorites: ['harbor.other'],
        extensions: [],
      }),
      onExtensionsChanged(listener) {
        changed = listener;
        return () => {};
      },
      chooseWorkbenchExtension: () => pick.promise,
      previewGitHubExtension: unexpected,
      installWorkbenchExtension: unexpected,
      editWorkbenchExtension: unexpected,
    };
    await network(false);
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    expect(button('Review GitHub release')?.disabled).toBe(true);
    expect(text()).toContain('harbor.other');
    await click('Open .rezext file');
    await act(async () => changed());
    await act(async () => pick.resolve({ ...preview, source: { kind: 'file', sha256: 'b'.repeat(64) } }));
    expect(button('Install extension')).toBeUndefined();
    expect(text()).toContain('Review this source again');
    await click('Open .rezext file');
    expect(text()).toContain('Local file');
    await click('Cancel');
    expect(button('Install extension')).toBeUndefined();
  }));

test('a workspace keeps its visible items when a custom layout is disabled and restored', () =>
  withDesktop(async ({ root, click, window, text }) => {
    const { WorkbenchLibrary } = await import('./workbench-library');
    const { WorkspaceShelf } = await import('./library/shelf/workspace-shelf');
    const { newWorkspace } = await import('./workspace-model');
    const { shelfEntries } = await import('./library/model/shelf');
    const { defaultGameSort } = await import('./library/model/library-model');
    const instances: Instance[] = [
      { id: 'z', kind: 'local', name: 'Zinnia' },
      { id: 'a', kind: 'visual-novel', name: 'Azalea' },
      { id: 'b', kind: 'local', name: 'Birch' },
    ];
    const compact: WorkbenchContext['libraries'][number] = {
      id: extension + '/compact',
      title: 'Alphabetical',
      layout: 'compact',
      sort: 'name',
      groupBy: 'kind',
      extension,
    };
    let changed = () => {};
    let disabled = false;
    const api: ComponentProps<typeof WorkbenchLibrary>['api'] = {
      workbenchContext: async () => ({
        libraries: disabled ? [] : [compact],
        loaders: [],
        games: [],
        commands: [],
        views: [],
      }),
      runWorkbenchCommand: async () => '',
      onExtensionsChanged(listener) {
        changed = listener;
        return () => {};
      },
    };
    const workspace = { ...newWorkspace('test'), layout: 'grid' as const };
    function Library({ visible = instances }: { visible?: Instance[] }) {
      const [sort, setSort] = useState(defaultGameSort);
      return (
        <WorkbenchLibrary api={api}>
          {(libraries) => (
            <WorkspaceShelf
              workspace={workspace}
              onLayoutChange={() => {}}
              entries={shelfEntries(visible, {}, [], [])}
              libraries={libraries}
              sort={sort}
              setSort={setSort}
              heading={null}
              actions={null}
              introduction={null}
              empty={null}
            >
              {(item) => <li data-entry={item.id}>{item.name}</li>}
            </WorkspaceShelf>
          )}
        </WorkbenchLibrary>
      );
    }
    const order = () =>
      [...window.document.querySelectorAll('[data-entry]')].map((card) => card.getAttribute('data-entry'));
    const layout = () => window.document.querySelector('.library-grid')?.getAttribute('data-layout');
    await act(async () => root.render(<Library key="first" />));
    expect(order()).toEqual(['installed-a', 'installed-b', 'installed-z']);
    await click('Library layout');
    const choices = window.document.querySelectorAll<import('happy-dom').HTMLElement>('[role="option"]');
    const choice = [...choices].find((option) => option.textContent.includes('Alphabetical'));
    expect(choice).toBeDefined();
    await act(async () => choice!.click());
    expect(layout()).toBe('compact');
    expect(order()).toEqual(['installed-b', 'installed-z', 'installed-a']);
    expect(text()).toContain('Visual novels');
    await act(async () => root.render(<Library key="reload" />));
    expect(layout()).toBe('compact');
    await act(async () => root.render(<Library key="reload" visible={[instances[2]!]} />));
    expect(order()).toEqual(['installed-b']);
    disabled = true;
    await act(async () => changed());
    expect(layout()).toBe('grid');
    expect(order()).toEqual(['installed-b']);
    disabled = false;
    await act(async () => changed());
    expect(layout()).toBe('compact');
  }));

test('Library contributions render plain text and run only explicitly selected commands', () =>
  withDesktop(async ({ root, click, text, input, window }) => {
    const { WorkbenchLibrary } = await import('./workbench-library');
    let disabled = false;
    let changed = () => {};
    const runWorkbenchCommand = mock(async (_request: unknown) => '<button>Guest result</button>');
    const api: ComponentProps<typeof WorkbenchLibrary>['api'] = {
      workbenchContext: async () => ({
        libraries: [],
        loaders: [],
        games: [],
        commands: disabled ? [] : [command],
        views: disabled
          ? []
          : [{ id: extension + '/tip', title: 'Harbor tip', text: 'Open a game.', location: 'library', extension }],
      }),
      runWorkbenchCommand,
      onExtensionsChanged(listener) {
        changed = listener;
        return () => {};
      },
    };
    await act(async () => root.render(<WorkbenchLibrary api={api} />));
    expect(text()).toContain('Open a game.');
    expect(runWorkbenchCommand).not.toHaveBeenCalled();
    await input('commandArgument', 'alpha');
    await click('Run command');
    expect(runWorkbenchCommand).toHaveBeenCalledWith({ command: command.id, argument: 'alpha' });
    expect(text()).toContain('<button>Guest result</button>');
    expect(window.document.querySelector('output button')).toBeNull();
    disabled = true;
    await act(async () => changed());
    expect(text()).not.toContain('Guest result');
    expect(text()).not.toContain('Harbor tip');
  }));

test('game extensions appear for a recognized game, game view, scoped command or loader', async () => {
  const { hasGameContributions } = await import('./workbench-game');
  const empty: WorkbenchContext = { ...context, games: [], commands: [], views: [], loaders: [] };
  expect(hasGameContributions(empty)).toBe(false);
  expect(hasGameContributions({ ...empty, games: context.games })).toBe(true);
  expect(hasGameContributions({ ...empty, views: [{ ...context.views[0]!, location: 'overlay' }] })).toBe(false);
  expect(hasGameContributions({ ...empty, views: context.views })).toBe(true);
  expect(hasGameContributions({ ...empty, commands: context.commands })).toBe(true);
  expect(hasGameContributions({ ...empty, loaders: context.loaders })).toBe(true);
});

test('an explicit loader read permits reviewed import, ordering, restore and stale review cancellation', () =>
  withDesktop(async ({ root, text, click, button }) => {
    const { WorkbenchGame } = await import('./workbench-game');
    const selection = { instanceId: game.id, loader };
    const files: LoaderState = {
      ...selection,
      revision: 'files',
      orderable: true,
      mods: [
        { name: 'a.pak', enabled: true },
        { name: 'b.pak', enabled: true },
      ],
    };
    const review: ModReview = {
      ...files,
      revision: 'review',
      change: 'Update enabled.txt',
      before: 'a.pak\nb.pak',
      after: 'b.pak\na.pak',
      mods: files.mods.toReversed(),
    };
    let changed = (_id: string) => {};
    const readWorkbenchMods = mock(async (_selection: unknown) => files);
    const previewWorkbenchMods = mock(async (_request: unknown) => review);
    const applyWorkbenchMods = mock(async (_revision: string) => {
      changed(game.id);
      return { ...files, mods: review.mods };
    });
    const runWorkbenchCommand = mock(async (_request: unknown) => 'Harbor game');
    const api: ComponentProps<typeof WorkbenchGame>['api'] = {
      workbenchContext: async () => context,
      onExtensionsChanged: () => () => {},
      onModFolderChanged(listener) {
        changed = listener;
        return () => {};
      },
      runWorkbenchCommand,
      previewProviderSave: async () => {
        throw new Error('Unexpected save preview.');
      },
      applyProviderSave: async () => {
        throw new Error('Unexpected save change.');
      },
      readWorkbenchMods,
      previewWorkbenchMods,
      applyWorkbenchMods,
      chooseWorkbenchMod: async () => ({ ...review, change: 'Copy c.pak to Mods' }),
    };
    const render = (running: boolean) =>
      act(async () => root.render(<WorkbenchGame instance={game} api={api} running={running} context={context} />));
    await render(false);
    expect(text()).toContain('Keep a backup.');
    expect(readWorkbenchMods).not.toHaveBeenCalled();
    await click('Run command');
    expect(runWorkbenchCommand).toHaveBeenCalledWith({ command: command.id, instanceId: game.id, argument: '' });
    await click('Manage mods');
    expect(readWorkbenchMods).toHaveBeenCalledWith(selection);
    expect(button('Move a.pak up')?.disabled).toBe(true);
    await click('Move b.pak up');
    expect(previewWorkbenchMods).toHaveBeenCalledWith({ ...selection, action: 'move', direction: 'up', name: 'b.pak' });
    expect(applyWorkbenchMods).not.toHaveBeenCalled();
    expect(text()).toContain('a.pak\nb.pak');
    expect(text()).toContain('b.pak\na.pak');
    await click('Apply changes');
    expect(applyWorkbenchMods).toHaveBeenCalledWith('review');
    expect(button('Move b.pak up')?.disabled).toBe(true);
    await click('Import mod');
    expect(text()).toContain('Copy c.pak to Mods');
    await click('Cancel');
    await click('Restore configuration');
    expect(previewWorkbenchMods).toHaveBeenCalledWith({ ...selection, action: 'restore' });
    await click('Cancel');
    await click('Disable a.pak');
    expect(previewWorkbenchMods).toHaveBeenCalledWith({
      ...selection,
      action: 'toggle',
      name: 'a.pak',
      enabled: false,
    });
    await act(async () => changed('other'));
    expect(button('Apply changes')).toBeDefined();
    await act(async () => changed(game.id));
    expect(button('Apply changes')).toBeUndefined();
    expect(readWorkbenchMods).toHaveBeenCalledTimes(1);
    expect(applyWorkbenchMods).toHaveBeenCalledTimes(1);
    await render(true);
    expect(button('Manage mods')).toBeUndefined();
    expect(text()).toContain('Close the game');
  }));
