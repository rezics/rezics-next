import { expect, mock, test } from 'bun:test';
import { minecraftDownloadSummary } from '@rezics/launcher-contract';
import type {
  Instance,
  MinecraftContentDesktopApi,
  MinecraftContentListing,
  MinecraftContentOnlinePreview,
  MinecraftContentPreview,
} from '@rezics/launcher-contract';
import { act } from 'react';
import { minecraftContentDesktop } from '../../main/plugins/minecraft-content';
import { withDesktop } from '../../renderer/desktop-test';

const instance: Instance = {
  id: 'ocean',
  name: 'Ocean',
  kind: 'minecraft',
  minecraft: { version: '1.21.1', loader: 'vanilla', prepared: false },
};
const preview: MinecraftContentPreview = {
  name: 'Daylight.zip',
  kind: 'resourcepacks',
  bytes: 430,
  files: 2,
  format: '34',
  sha256: '2'.repeat(64),
};

const online: MinecraftContentOnlinePreview = {
  instanceId: 'ocean',
  kind: 'resourcepacks',
  gameVersion: '1.21.1',
  loader: 'vanilla',
  destination: 'instances/ocean/game/resourcepacks/Daylight.zip',
  projectId: 'Sun',
  projectTitle: 'Daylight',
  publisher: { username: 'Sam', id: 'Artist' },
  sha512: 'b'.repeat(128),
  release: {
    id: 'Morning',
    title: 'Morning light',
    channel: 'beta',
    version: '2.5',
    publishedAt: '2026-01-01T00:00:00Z',
    loaders: ['minecraft'],
    bytes: 430,
    name: 'Daylight.zip',
  },
  dependencies: [
    { type: 'required', projectId: 'Textures', versionId: 'High', fileName: null },
    { type: 'incompatible', projectId: 'Night', versionId: null, fileName: null },
  ],
};
const project = { id: 'Sun', title: 'Daylight', author: 'Studio', downloads: 100, summary: 'Sunny skies' };

function fixture() {
  const listing: MinecraftContentListing = { exists: false, files: [] };
  const readMinecraftContent = mock(async () => listing);
  const importMinecraftContent = mock(async () => {
    listing.exists = true;
    listing.files = [
      { name: preview.name, bytes: 430, enabled: true, owner: 'local', revision: 'current' },
      { name: 'Forest.zip', bytes: 40, enabled: true, owner: 'pack' },
      { name: 'Link.zip', bytes: 10, enabled: true, owner: 'blocked', reason: 'Linked file' },
    ];
    return true;
  });
  const api = {
    searchMinecraftContent: mock(async () => ({ items: [project], nextCursor: null })),
    listMinecraftContentVersions: mock(async () => ({ items: [online.release], nextCursor: null })),
    previewOnlineMinecraftContent: mock(async () => ({ ...online, token: 'download' })),
    readMinecraftContent,
    previewMinecraftContent: mock(async () => ({ ...preview, token: 'review' })),
    importMinecraftContent,
    cancelMinecraftContent: mock(async (_request: string) => {}),
    setMinecraftContentEnabled: mock(async () => {}),
    openMinecraftContentFolder: mock(async () => {}),
  } satisfies MinecraftContentDesktopApi;
  return { api, instance, running: false, preparation: undefined };
}

test('the panel reviews a ZIP before importing and only offers changes for local files', () =>
  withDesktop(async ({ root, network, text, button, click }) => {
    await network(false);
    const { MinecraftContentPanel } = await import('./content');
    const props = fixture();
    const { api } = props;
    await act(async () => root.render(<MinecraftContentPanel {...props} />));
    expect(text()).toContain('Options → Resource Packs');
    expect(button('Open folder')?.disabled).toBe(true);
    expect(api.readMinecraftContent).toHaveBeenCalledTimes(1);
    await click('Choose resource pack ZIP');
    expect(text()).toContain('Daylight.zip');
    expect(text()).toContain('Pack format 34');
    expect(api.importMinecraftContent).not.toHaveBeenCalled();
    await click('Add resource pack');
    expect(api.importMinecraftContent).toHaveBeenCalledWith('review');
    expect(text()).toContain('Managed by modpack');
    expect(text()).toContain('Linked file');
    expect(button('Disable Forest.zip')).toBeUndefined();
    expect(button('Disable Link.zip')).toBeUndefined();
    await click('Open folder');
    expect(api.openMinecraftContentFolder).toHaveBeenCalledWith('ocean', 'resourcepacks');
    await click('Disable Daylight.zip');
    expect(api.setMinecraftContentEnabled).toHaveBeenCalledWith(
      'ocean',
      'resourcepacks',
      'Daylight.zip',
      false,
      'current',
    );
  }));

test('changing pack type discards the review, and the panel stays closed during play or preparation', () =>
  withDesktop(async ({ root, text, button, click }) => {
    const { MinecraftContentPanel } = await import('./content');
    const props = fixture();
    await act(async () => root.render(<MinecraftContentPanel {...props} />));
    await click('Choose resource pack ZIP');
    await click('Shader packs');
    expect(text()).toContain('Iris');
    expect(props.api.readMinecraftContent).toHaveBeenLastCalledWith('ocean', 'shaderpacks');
    expect(props.api.cancelMinecraftContent).toHaveBeenCalledTimes(1);
    expect(button('Add resource pack')).toBeUndefined();
    await act(async () => root.render(<MinecraftContentPanel {...props} running />));
    expect(text()).toContain('Close Minecraft');
    expect(button('Choose shader pack ZIP')).toBeUndefined();
    await act(async () =>
      root.render(
        <MinecraftContentPanel
          {...props}
          preparation={{
            id: 'job',
            mode: 'install',
            instanceId: 'ocean',
            state: 'running',
            phase: 'assets',
            downloads: minecraftDownloadSummary('official'),
            updatedAt: 1,
            cancellable: true,
          }}
        />,
      ),
    );
    expect(text()).toContain('Wait for preparation');
    expect(props.api.readMinecraftContent).toHaveBeenCalledTimes(2);
  }));

test('the desktop picker binds one review to a native source and consumes it once', async () => {
  const inspect = mock(async () => ({ preview, revision: 'original' }));
  const install = mock(async () => {});
  const pick = mock(async () => 'chosen-path');
  const minecraftContent = {
    search: async () => ({ items: [], nextCursor: null }),
    versions: async () => ({ items: [], nextCursor: null }),
    inspectOnline: async () => ({ preview: online, revision: 'bound' }),
    installOnline: mock(async () => {}),
    inspect,
    install,
    read: async () => ({ exists: false, files: [] }),
    setEnabled: async () => {},
    openFolder: async () => {},
  };
  const api = minecraftContentDesktop({ minecraftContent }, pick, async () => '');
  await expect(api.previewMinecraftContent('ocean', '../mods', 'bad')).rejects.toThrow();
  expect(pick).not.toHaveBeenCalled();
  const first = await api.previewMinecraftContent('ocean', 'resourcepacks', 'one');
  expect(JSON.stringify(first)).not.toContain('chosen-path');
  const next = await api.previewMinecraftContent('ocean', 'resourcepacks', 'two');
  await expect(api.importMinecraftContent(first!.token)).rejects.toThrow('review');
  await api.cancelMinecraftContent('one');
  await api.importMinecraftContent(next!.token);
  await expect(api.importMinecraftContent(next!.token)).rejects.toThrow('review');
  expect(install).toHaveBeenCalledTimes(1);
  expect(install).toHaveBeenCalledWith('ocean', 'resourcepacks', 'chosen-path', 'original', expect.any(AbortSignal));
  const remote = await api.previewOnlineMinecraftContent('ocean', 'resourcepacks', 'Sun', 'Morning', 'remote');
  expect(JSON.stringify(remote)).not.toContain('bound');
  await expect(api.importMinecraftContent('forged')).rejects.toThrow('review');
  await api.importMinecraftContent(remote!.token);
  expect(minecraftContent.installOnline).toHaveBeenCalledWith(
    'ocean',
    'resourcepacks',
    'Sun',
    'Morning',
    'bound',
    expect.any(AbortSignal),
  );
  await expect(api.importMinecraftContent(remote!.token)).rejects.toThrow('review');
  const discarded = await api.previewOnlineMinecraftContent('ocean', 'resourcepacks', 'Sun', 'Morning', 'again');
  await api.searchMinecraftContent('ocean', 'resourcepacks', '', 'another');
  await expect(api.importMinecraftContent(discarded!.token)).rejects.toThrow('review');
  await expect(api.setMinecraftContentEnabled('ocean', 'shaderpacks', 'a.zip', 'false', 'stale')).rejects.toThrow();
});

test('online discovery is explicit, review includes origin and target, and confirm returns to local files', () =>
  withDesktop(async ({ root, text, click, input, network, button }) => {
    const { MinecraftContentPanel } = await import('./content');
    const props = fixture();
    const { api } = props;
    await network(false);
    await act(async () => root.render(<MinecraftContentPanel {...props} />));
    expect(button('Find on Modrinth')?.disabled).toBe(true);
    await network(true);
    await click('Find on Modrinth');
    await input('content-search', 'day');
    expect(api.searchMinecraftContent).not.toHaveBeenCalled();
    await click('Search Modrinth');
    expect(api.searchMinecraftContent).toHaveBeenCalledWith(
      'ocean',
      'resourcepacks',
      'day',
      expect.any(String),
      undefined,
    );
    expect(text()).toContain('Studio');
    expect(api.listMinecraftContentVersions).not.toHaveBeenCalled();
    await click('Releases for Daylight');
    expect(api.listMinecraftContentVersions).toHaveBeenCalledWith(
      'ocean',
      'resourcepacks',
      'Sun',
      expect.any(String),
      undefined,
    );
    expect(text()).toContain('beta');
    await click('Review Morning light');
    expect(api.previewOnlineMinecraftContent).toHaveBeenCalledWith(
      'ocean',
      'resourcepacks',
      'Sun',
      'Morning',
      expect.any(String),
    );
    expect(api.importMinecraftContent).not.toHaveBeenCalled();
    for (const value of [
      'Sam',
      'Artist',
      'instances/ocean/game/resourcepacks/Daylight.zip',
      'Textures',
      'High',
      'incompatible',
      'Night',
      'SHA-512',
      'cdn.modrinth.com',
    ])
      expect(text()).toContain(value);
    await click('Cancel');
    expect(api.cancelMinecraftContent).toHaveBeenCalledTimes(1);
    expect(api.importMinecraftContent).not.toHaveBeenCalled();
    await click('Review Morning light');
    await click('Download and add');
    expect(api.importMinecraftContent).toHaveBeenCalledWith('download');
    expect(text()).toContain('ZIP added');
    expect(button('Disable Daylight.zip')).toBeDefined();
    expect(api.previewMinecraftContent).not.toHaveBeenCalled();
  }));

test('disconnect or switch tabs cancels a review and never starts a new network request', () =>
  withDesktop(async ({ root, network, text, click, button }) => {
    const { MinecraftContentPanel } = await import('./content');
    const props = fixture();
    const { api } = props;
    await act(async () => root.render(<MinecraftContentPanel {...props} />));
    await click('Find on Modrinth');
    await click('Search Modrinth');
    await click('Releases');
    await click('Review');
    await network(false);
    expect(button('Download and add')).toBeUndefined();
    expect(api.cancelMinecraftContent).toHaveBeenCalledTimes(1);
    await network(true);
    await click('Shader packs');
    await click('Find on Modrinth');
    expect(text()).toContain('shader runtime');
    expect(api.searchMinecraftContent).toHaveBeenCalledTimes(1);
    await click('Search Modrinth');
    expect(api.searchMinecraftContent).toHaveBeenLastCalledWith(
      'ocean',
      'shaderpacks',
      '',
      expect.any(String),
      undefined,
    );
    await click('Releases');
    await click('Review');
    expect(text()).toContain('target or release changed');
    expect(button('Download and add')).toBeUndefined();
    expect(api.importMinecraftContent).not.toHaveBeenCalled();
  }));

test('cancelling a pending search ignores its late response and errors keep local packs accessible', () =>
  withDesktop(async ({ root, text, click, button }) => {
    const { MinecraftContentPanel } = await import('./content');
    const props = fixture();
    const pending = Promise.withResolvers<{ items: (typeof project)[]; nextCursor: null }>();
    props.api.searchMinecraftContent
      .mockImplementationOnce(() => pending.promise)
      .mockRejectedValueOnce(new Error('Retry in 30s.'));
    await act(async () => root.render(<MinecraftContentPanel {...props} />));
    await click('Find on Modrinth');
    await click('Search Modrinth');
    await click('Cancel');
    await act(async () => pending.resolve({ items: [project], nextCursor: null }));
    expect(button('Releases')).toBeUndefined();
    await click('Search Modrinth');
    expect(text()).toContain('Retry in 30s.');
    await click('Local packs');
    expect(button('Choose resource pack ZIP')).toBeDefined();
  }));
