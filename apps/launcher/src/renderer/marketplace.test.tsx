import { expect, mock, test } from 'bun:test';
import type { ExtensionReview, WorkbenchState } from '@rezics/launcher-contract';
import { act, type ComponentProps } from 'react';
import { marketplaceExamples, type MarketplaceApi, type MarketplacePage } from '../shared/marketplace';
import { withDesktop } from './desktop-test';
import type { WorkbenchExtensions } from './workbench-extensions';

const project = { id: 13, repository: 'community/tools', description: 'Tools for your local library' };
const result: MarketplacePage = { items: [project], incomplete: false, more: false };
const url = 'https://github.com/community/tools';
const source = {
  kind: 'github' as const,
  repository: project.repository,
  repositoryId: project.id,
  releaseId: 14,
  assetId: 15,
  sha256: 'b'.repeat(64),
  tag: 'v2.0.0',
  asset: 'tools.rezext',
  url: url + '/releases/download/v2.0.0/tools.rezext',
};

function fixture() {
  const state: WorkbenchState = { safeMode: false, issues: [], favorites: [], extensions: [] };
  const remote: ExtensionReview = {
    source,
    revision: 'reviewed-release',
    manifest: { ...marketplaceExamples[0]!, id: 'community.tools', name: 'Community tools', version: '2.0.0' },
  };
  let current = remote;
  const api = {
    listExtensionActivity: async () => [],
    clearExtensionActivity: async () => {},
    listWorkbenchExtensions: async () => state,
    onExtensionsChanged: () => () => {},
    chooseWorkbenchExtension: async () => null,
    previewGitHubExtension: mock(async (_url: string) => (current = remote)),
    previewMarketplaceExample: mock(async (id: string) => {
      current = {
        manifest: marketplaceExamples.find((item) => item.id === id)!,
        revision: 'reviewed-example',
        source: { kind: 'file', sha256: 'a'.repeat(64) },
      };
      return current;
    }),
    searchMarketplace: mock(async (_query: string, _page: number) => result),
    copyMarketplaceLink: mock(async (_value: string) => {}),
    installWorkbenchExtension: mock(async (_revision: string) => {
      state.extensions = [{ ...current, settings: {}, enabled: true }];
      return current;
    }),
    editWorkbenchExtension: async () => state,
  } satisfies ComponentProps<typeof WorkbenchExtensions>['api'] & MarketplaceApi;
  return { api, remote, state };
}

test('an offline player finds a loader by target, reviews its file access and installs only the selected revision', () =>
  withDesktop(async ({ root, input, network, click, button, text }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { api } = fixture();
    await network(false);
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    expect(button('Search GitHub')?.disabled).toBe(true);
    await click('Mod loaders');
    await input('marketplaceQuery', 'EXAMPLE.starlight/game .pak');
    expect(button('Review Local shelves')).toBeUndefined();
    expect(text()).toContain('Install or enable the game provider');
    await click('Review Starlight Loader');
    expect(api.previewMarketplaceExample).toHaveBeenCalledWith('example.starlight-loader');
    expect(text()).toContain('Mods/loader.json');
    expect(button('Copy release link')).toBeUndefined();
    expect(api.installWorkbenchExtension).not.toHaveBeenCalled();
    await click('Cancel');
    await click('Review Starlight Loader');
    await click('Install extension');
    expect(api.installWorkbenchExtension).toHaveBeenCalledWith('reviewed-example');
    expect(button('Favorite Starlight Loader')).toBeDefined();
    await click('Surfaces');
    expect(button('Favorite Starlight Loader')).toBeUndefined();
    await input('marketplaceQuery', 'collection downloads');
    await click('Review Starlight travel kit');
    expect(text()).toContain('Add a collection');
    expect(text()).toContain('Extend the downloads');
    expect(api.searchMarketplace).not.toHaveBeenCalled();
    expect(api.previewGitHubExtension).not.toHaveBeenCalled();
  }));

test('explicit GitHub discovery separates repository links from exact release links, digests and install confirmation', () =>
  withDesktop(async ({ root, input, network, click, button, text }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { api, remote } = fixture();
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    await input('marketplaceQuery', 'tools');
    expect(api.searchMarketplace).not.toHaveBeenCalled();
    await click('Search GitHub');
    expect(api.searchMarketplace).toHaveBeenCalledWith('tools', 1);
    expect(text()).toContain('Unverified');
    expect(api.previewGitHubExtension).not.toHaveBeenCalled();
    await click('Copy repository link');
    expect(api.copyMarketplaceLink).toHaveBeenLastCalledWith(url);
    api.previewGitHubExtension.mockResolvedValueOnce({ ...remote, source: { ...source, repositoryId: 80 } });
    await click('Review latest release of ' + project.repository);
    expect(text()).toContain('repository changed');
    expect(button('Install extension')).toBeUndefined();
    await click('Review latest release of ' + project.repository);
    expect(api.previewGitHubExtension).toHaveBeenLastCalledWith(url);
    await click('Copy release link');
    expect(api.copyMarketplaceLink).toHaveBeenLastCalledWith(source.url);
    await click('Copy SHA-256');
    expect(api.copyMarketplaceLink).toHaveBeenLastCalledWith(source.sha256);
    expect(api.installWorkbenchExtension).not.toHaveBeenCalled();
    await network(false);
    expect(button('Install extension')?.disabled).toBe(true);
    await network(true);
    await click('Install extension');
    expect(api.installWorkbenchExtension).toHaveBeenCalledWith('reviewed-release');
    await input('marketplaceQuery', 'github community/tools');
    expect(button('Favorite Community tools')).toBeDefined();
    expect(api.searchMarketplace).toHaveBeenCalledTimes(1);
  }));

test('stale keywords discard GitHub results, paging is explicit and failures keep the local catalogue usable', () =>
  withDesktop(async ({ root, input, click, button, text }) => {
    const { WorkbenchExtensions } = await import('./workbench-extensions');
    const { api } = fixture();
    const first = Promise.withResolvers<MarketplacePage>();
    api.searchMarketplace.mockReturnValueOnce(first.promise);
    await act(async () => root.render(<WorkbenchExtensions api={api} offline />));
    await input('marketplaceQuery', 'old');
    await click('Search GitHub');
    await input('marketplaceQuery', 'shelves');
    await act(async () => first.resolve(result));
    expect(text()).not.toContain(project.repository);
    api.searchMarketplace.mockResolvedValueOnce({ ...result, more: true });
    await click('Search GitHub');
    api.searchMarketplace.mockRejectedValueOnce(new Error('GitHub is rate limiting searches.'));
    await click('Next repositories');
    expect(api.searchMarketplace).toHaveBeenLastCalledWith('shelves', 2);
    expect(text()).toContain('rate limiting');
    expect(text()).toContain(project.repository);
    await click('Review Local shelves');
    expect(button('Install extension')).toBeDefined();
  }));
