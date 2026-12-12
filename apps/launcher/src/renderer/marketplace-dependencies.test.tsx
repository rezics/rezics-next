import { expect, mock, test } from 'bun:test';
import type {
  ExtensionDependencyPlan,
  ExtensionManifest,
  ExtensionReview,
  ResolvedDependency,
  WorkbenchExtension,
  WorkbenchState,
} from '@rezics/launcher-contract';
import { act, type ComponentProps } from 'react';
import { marketplaceExamples } from '../shared/marketplace';
import { withDesktop } from './desktop-test';
import type { WorkbenchExtensions } from './workbench-extensions';

const provider = marketplaceExamples.find(({ id }) => id === 'example.starlight')!;
const loader = marketplaceExamples.find(({ id }) => id === 'example.starlight-loader')!;
const file = { kind: 'file' as const, sha256: 'a'.repeat(64) };
const missing: ResolvedDependency = { id: provider.id, version: '^1.0.0', status: 'missing' };
const empty = { blocked: false, requiredBy: [], affected: [], dependencies: [] };

function installed(manifest: ExtensionManifest, dependencyPlan: ExtensionDependencyPlan = empty): WorkbenchExtension {
  return { manifest, source: file, enabled: true, settings: {}, revision: 'installed-' + manifest.id, dependencyPlan };
}

function fixture(...dependencies: ResolvedDependency[]) {
  const plan = {
    ...empty,
    blocked: dependencies.some((item) => !item.optional && item.status !== 'ready'),
    dependencies,
  };
  const state: WorkbenchState = { safeMode: false, extensions: [installed(loader, plan)], favorites: [], issues: [] };
  const example: ExtensionReview = {
    manifest: provider,
    source: file,
    revision: 'example-review',
    dependencyPlan: empty,
  };
  const api = {
    listWorkbenchExtensions: async () => state,
    onExtensionsChanged: () => () => {},
    previewMarketplaceExample: mock(async (_id: string) => example),
    chooseWorkbenchExtension: mock(async (): Promise<ExtensionReview | null> => null),
    previewGitHubExtension: mock(async (_url: string, _sha?: string, _id?: string) => example),
    installWorkbenchExtension: mock(async (_revision: string) => {
      state.extensions = [
        installed(provider, { ...empty, requiredBy: [loader.id], affected: [loader.id, 'gift.tools'] }),
        installed(loader, { ...empty, dependencies: [{ ...missing, status: 'ready', installedVersion: '1.0.0' }] }),
      ];
      return example;
    }),
    editWorkbenchExtension: mock(async () => state),
  } satisfies ComponentProps<typeof WorkbenchExtensions>['api'];
  return { state, api, example };
}

test('a blocked loader offers an exact offline example and disabling its provider needs impact confirmation', () =>
  withDesktop(async ({ root, click, network, button, window, text }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const { api } = fixture(missing);
    await network(false);
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <WorkbenchExtensions api={api} offline />
        </LoadingFeedbackProvider>,
      ),
    );
    expect(text()).toContain('Activation blocked');
    await click('Blocked extension filter');
    expect(api.previewMarketplaceExample).not.toHaveBeenCalled();
    await click('Review included Starlight');
    expect(api.previewMarketplaceExample).toHaveBeenCalledWith(provider.id);
    expect(text()).toContain('Matches the requested dependency');
    expect(api.installWorkbenchExtension).not.toHaveBeenCalled();
    await click('Install extension');
    expect(api.installWorkbenchExtension).toHaveBeenCalledWith('example-review');
    expect(button('Blocked extension filter')).toBeUndefined();
    expect(text()).not.toContain('Activation blocked');
    await click('Disable');
    const dialog = window.document.querySelector('[role="alertdialog"]');
    expect(dialog?.textContent).toContain('example.starlight-loader, gift.tools');
    expect(api.editWorkbenchExtension).not.toHaveBeenCalled();
    await click('Cancel');
    await click('Remove');
    expect(window.document.querySelector('[role="alertdialog"]')?.textContent).toContain(
      'example.starlight-loader, gift.tools',
    );
    await click('Cancel');
    expect(api.editWorkbenchExtension).not.toHaveBeenCalled();
    expect(api.previewGitHubExtension).not.toHaveBeenCalled();
  }));

test('dependency recovery verifies the package ID, version and repository before offering installation', () =>
  withDesktop(async ({ root, click, input, button, text, window }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { api, example } = fixture({ ...missing, version: '>=1.1.0 <2.0.0', github: 'game/project' });
    const source = {
      kind: 'github' as const,
      repository: 'game/project',
      tag: 'v1.1.0',
      asset: 'game.rezext',
      url: 'https://github.com/game/project/releases/download/v1.1.0/game.rezext',
      sha256: 'c'.repeat(64),
      repositoryId: 1,
      releaseId: 2,
      assetId: 3,
    };
    const match = { ...example, source, manifest: { ...provider, version: '1.1.0' } };
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    expect(button('Review included Starlight')).toBeUndefined();
    api.chooseWorkbenchExtension.mockResolvedValueOnce({ ...example, manifest: loader });
    await click('Choose matching file for ' + provider.id);
    expect(text()).toContain('Expected example.starlight');
    expect(button('Install extension')).toBeUndefined();
    await input('sha256', 'd'.repeat(64));
    await click('Use GitHub hint for ' + provider.id);
    expect(api.previewGitHubExtension).not.toHaveBeenCalled();
    expect(window.document.activeElement?.getAttribute('name')).toBe('githubUrl');
    expect(text()).toContain('Unverified hint');
    api.previewGitHubExtension.mockResolvedValueOnce({ ...match, source: { ...source, repository: 'other/project' } });
    await click('Review GitHub release');
    expect(api.previewGitHubExtension).toHaveBeenCalledWith('https://github.com/game/project', undefined);
    expect(text()).toContain('different repository');
    expect(button('Install extension')).toBeUndefined();
    api.previewGitHubExtension.mockResolvedValueOnce({ ...match, manifest: { ...provider, version: '2.0.0' } });
    await click('Review GitHub release');
    expect(text()).toContain('Expected example.starlight >=1.1.0 <2.0.0');
    expect(button('Install extension')).toBeUndefined();
    api.previewGitHubExtension.mockResolvedValueOnce(match);
    await click('Review GitHub release');
    expect(button('Install extension')).toBeDefined();
    expect(api.installWorkbenchExtension).not.toHaveBeenCalled();
  }));

test('cycles, transitive and optional blockers are distinguished and inspection reveals a filtered provider', () =>
  withDesktop(async ({ root, click, input, text, window, button }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { api, state } = fixture(
      { ...missing, status: 'blocked', chain: [loader.id, provider.id, 'game.runtime'] },
      { id: 'game.loop', status: 'cycle', version: '1.0.0', chain: [loader.id, 'game.loop', loader.id] },
      { id: 'game.tools', status: 'missing', version: '~2.3.1', optional: true, github: 'invalid/..' },
    );
    state.extensions.push(
      installed(provider, {
        ...empty,
        blocked: true,
        dependencies: [{ id: 'game.runtime', status: 'disabled', version: '1.0.0' }],
      }),
    );
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    await input('marketplaceQuery', 'starlight-loader');
    expect(button('Favorite Starlight')).toBeUndefined();
    expect(text()).toContain(loader.id + ' → ' + provider.id + ' → game.runtime');
    expect(text()).toContain('Dependency cycle');
    expect(text()).toContain('Optional dependencies never block activation');
    expect(button('Use GitHub hint for game.tools')).toBeUndefined();
    await click('Inspect ' + provider.id);
    expect(window.document.activeElement?.id).toBe('provider-' + provider.id);
    expect(text()).toContain('Enable the provider');
    expect(api.editWorkbenchExtension).not.toHaveBeenCalled();
  }));

test('candidate review identifies added and removed requirements, optional failures and newly affected users', () =>
  withDesktop(async ({ root, click, text, button }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const optional = { ...missing, optional: true };
    const { api, example } = fixture(optional);
    api.chooseWorkbenchExtension.mockResolvedValueOnce({
      ...example,
      manifest: loader,
      replaces: '0.9.0',
      dependencyPlan: {
        ...empty,
        dependencies: [optional],
        affected: ['team.workbench'],
        changes: { added: [optional], removed: [{ id: 'old.provider', version: '~1.2.3' }] },
      },
    });
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    await click('Open .rezext file');
    expect(text()).toContain('Removed requirements');
    expect(text()).toContain('old.provider ~1.2.3');
    expect(text()).toContain('team.workbench will stop working');
    expect(text()).not.toContain('Activation blocked');
    expect(button('Replace extension')).toBeDefined();
  }));

test('recovery range checks compare numeric versions with stable caret, tilde and comparator semantics', async () => {
  const { checkDependency } = await import('./marketplace-dependencies');
  for (const [range, yes, no] of [
    ['1.2.3', '1.2.3', '1.2.4'],
    ['^1.2.0', '1.10.0', '2.0.0'],
    ['^0.2.1', '0.2.5', '0.3.0'],
    ['^0.0.1', '0.0.1', '0.0.2'],
    ['~1.2.3', '1.2.10', '1.3.0'],
    ['>1.2.1 <=1.3.0', '1.3.0', '1.2.1'],
  ] as const) {
    const check = (version: string) =>
      checkDependency(
        { source: file, manifest: { ...provider, version }, revision: 'preview' },
        { id: provider.id, version: range },
      );
    expect(() => check(yes)).not.toThrow();
    expect(() => check(no)).toThrow('Expected');
  }
});

test('a rollback that would block a dependent shows the affected IDs beside the restore action', () =>
  withDesktop(async ({ root, text, window }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { api, state } = fixture();
    state.extensions = [
      {
        ...installed(provider),
        rollback: {
          version: '0.8.0',
          source: file,
          permissions: { version: 1, added: [], retained: [], removed: [] },
          dependencyPlan: { ...empty, affected: [loader.id] },
        },
      },
    ];
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    expect(text()).toContain('Dependencies after rollback to 0.8.0');
    expect(window.document.querySelector('details[open]')?.textContent).toContain(loader.id + ' will stop working');
    expect(api.editWorkbenchExtension).not.toHaveBeenCalled();
  }));

test('players can find a resource provider by mod, target, ZIP format and configuration folder', () =>
  withDesktop(async ({ root, input, click, button }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { api, state } = fixture();
    state.extensions.push(
      installed({
        id: 'example.models',
        version: '1.0.0',
        schemaVersion: 1,
        name: 'Wardrobe',
        contributes: {
          resources: [
            {
              id: 'models',
              title: 'Model browser',
              game: 'rezics.minecraft',
              modId: 'outfits',
              folder: 'config/outfits/models',
              format: 'zip',
            },
          ],
        },
      }),
    );
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    await click('Resources extension filter');
    await input('marketplaceQuery', 'outfits config/outfits/models .zip rezics.minecraft');
    expect(button('Favorite Wardrobe')).toBeDefined();
    expect(button('Favorite Starlight Loader')).toBeUndefined();
    expect(api.previewGitHubExtension).not.toHaveBeenCalled();
  }));

test('incompatible GitHub providers keep their original source and check the requested range again', () =>
  withDesktop(async ({ root, click, button, text, network }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { api, state, example } = fixture({
      ...missing,
      status: 'incompatible',
      installedVersion: '0.8.0',
      github: 'stranger/unrelated',
    });
    const source = {
      kind: 'github' as const,
      repository: 'studio/original',
      repositoryId: 1,
      assetId: 2,
      releaseId: 3,
      asset: 'game.rezext',
      tag: 'v0.8.0',
      sha256: '9'.repeat(64),
      url: 'https://github.com/studio/original/releases/download/v0.8.0/game.rezext',
    };
    state.extensions.push({ ...installed({ ...provider, version: '0.8.0' }), source });
    await network(false);
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    const check = 'Check for a compatible release of ' + provider.id;
    expect(button(check)?.disabled).toBe(true);
    expect(button('Use GitHub hint for ' + provider.id)).toBeUndefined();
    expect(button('Review included Starlight')).toBeUndefined();
    await network(true);
    api.previewGitHubExtension.mockResolvedValueOnce({
      ...example,
      source,
      manifest: { ...provider, version: '2.0.0' },
    });
    await click(check);
    expect(api.previewGitHubExtension).toHaveBeenCalledWith(
      'https://github.com/studio/original',
      undefined,
      provider.id,
    );
    expect(text()).toContain('Expected example.starlight ^1.0.0');
    expect(button('Replace extension')).toBeUndefined();
    expect(api.installWorkbenchExtension).not.toHaveBeenCalled();
  }));
