import { expect, mock, test } from 'bun:test';
import type { Instance, MinecraftFolderChoice, MinecraftFolderPreview } from '@rezics/launcher-contract';
import type { HTMLElement as TestElement } from 'happy-dom';
import { act } from 'react';
import { withDesktop } from '../renderer/desktop-test';

const selection = { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.14' } as const;
const instance: Instance = { id: 'game-folder', kind: 'minecraft', name: 'Harbor' };
const review: MinecraftFolderPreview = {
  layout: 'prism',
  name: 'Workshop',
  selection,
  skipped: 3,
  revision: 'a'.repeat(64),
  items: [
    {
      kind: 'world',
      name: 'Island',
      worldVersion: '1.21.5',
      files: [{ path: 'saves/Island/level.dat', bytes: 12, sha256: 'b'.repeat(64) }],
    },
    { kind: 'mod', name: 'alpha.jar', files: [{ path: 'mods/alpha.jar', bytes: 15, sha256: 'c'.repeat(64) }] },
  ],
};
const choice: MinecraftFolderChoice = {
  name: 'Harbor',
  selection,
  items: [0],
  confirmNewerWorlds: true,
  allowCatalogue: false,
};

function fixture(preview = review) {
  const api = {
    previewMinecraftFolder: mock(async (_id: string) => ({ ...preview, token: 'approved' })),
    importMinecraftFolder: mock(async (_token: string, _choice: MinecraftFolderChoice) => instance),
    cancelMinecraftFolder: mock(async (_id: string) => {}),
    listMinecraftVersions: mock(async () => []),
    listFabricVersions: async () => [],
    listForgeVersions: async () => [],
    listNeoForgeVersions: async () => [],
  };
  return { api, done: mock((_instance: Instance) => {}), cancel: mock(() => {}) };
}

test('offline folder review starts empty and asks before copying newer worlds, never enabling mods', () =>
  withDesktop(async ({ root, window, text, network, button, click, input }) => {
    const { MinecraftFolderImport } = await import('./minecraft-folder');
    await network(false);
    const props = fixture();
    await act(async () => root.render(<MinecraftFolderImport {...props} />));
    expect(props.api.previewMinecraftFolder).not.toHaveBeenCalled();
    await click('Choose instance folder');
    expect(text()).toContain('Fabric 0.16.14');
    expect(text()).toContain('JARs start disabled');
    expect(button('Import as new instance')?.disabled).toBe(true);
    await click('Select all mods');
    expect(button('Import as new instance')?.disabled).toBe(false);
    await click('Select all worlds');
    expect(button('Import as new instance')?.disabled).toBe(true);
    await act(async () => window.document.querySelector<TestElement>('[aria-label="Confirm newer worlds"]')!.click());
    await input('name', ' Harbor ');
    await click('Import as new instance');
    expect(props.api.listMinecraftVersions).not.toHaveBeenCalled();
    expect(props.api.importMinecraftFolder).toHaveBeenCalledWith('approved', { ...choice, items: [1, 0] });
    expect(props.done).toHaveBeenCalledWith(instance);
  }));

test('a manual match requires explicit confirmation and changing folders releases the previous request', () =>
  withDesktop(async ({ root, window, network, click, button }) => {
    const { MinecraftFolderImport } = await import('./minecraft-folder');
    await network(false);
    const { selection: _, ...manual } = review;
    const props = fixture({
      ...manual,
      layout: 'manual',
      items: [
        {
          kind: 'resourcepack',
          name: 'Clouds.zip',
          files: [{ path: 'resourcepacks/Clouds.zip', bytes: 12, sha256: 'f'.repeat(64) }],
        },
      ],
    });
    await act(async () => root.render(<MinecraftFolderImport {...props} />));
    await click('Choose instance folder');
    await click('Select all resource packs');
    expect(button('Import as new instance')?.disabled).toBe(true);
    await act(async () =>
      window.document.querySelector<TestElement>('[aria-label="Confirm matching version"]')!.click(),
    );
    expect(button('Import as new instance')?.disabled).toBe(false);
    await click('Choose another folder');
    expect(props.api.cancelMinecraftFolder).toHaveBeenCalledWith(props.api.previewMinecraftFolder.mock.calls[0]?.[0]);
    expect(props.api.importMinecraftFolder).not.toHaveBeenCalled();
    await click('Cancel');
    expect(props.cancel).toHaveBeenCalled();
  }));

test('only the current picker review can commit and successful tokens are consumed once', async () => {
  const { minecraftFolderDesktop } = await import('../main/plugins/minecraft-folder');
  const apply = mock(
    async (_source: string, _preview: MinecraftFolderPreview, _choice: MinecraftFolderChoice, _signal: AbortSignal) =>
      instance,
  );
  const inspect = mock(async (_source: string, _signal: AbortSignal) => review);
  const pick = mock(async () => 'private-picker-source');
  const api = minecraftFolderDesktop({ minecraftFolders: { inspect, import: apply } }, pick);
  const first = await api.previewMinecraftFolder('first');
  expect(JSON.stringify(first)).not.toContain('private-picker-source');
  const next = await api.previewMinecraftFolder('next');
  await expect(api.importMinecraftFolder(first!.token, choice)).rejects.toThrow('review');
  await api.cancelMinecraftFolder('first');
  await expect(api.importMinecraftFolder(next!.token, { ...choice, items: ['../outside'] })).rejects.toThrow('Choose');
  expect(apply).not.toHaveBeenCalled();
  const current = api.importMinecraftFolder(next!.token, { ...choice, source: 'ignored', java: 'ignored' });
  await expect(api.importMinecraftFolder(next!.token, choice)).rejects.toThrow('review');
  expect(await current).toEqual(instance);
  expect(apply.mock.calls[0]?.slice(0, 3)).toEqual(['private-picker-source', review, choice]);
  await expect(api.importMinecraftFolder(next!.token, choice)).rejects.toThrow('review');
  expect(apply).toHaveBeenCalledTimes(1);
});

test('cancel during inspection invalidates the request even when the folder inspection finishes late', async () => {
  const { minecraftFolderDesktop } = await import('../main/plugins/minecraft-folder');
  const started = Promise.withResolvers<AbortSignal>();
  const pending = Promise.withResolvers<MinecraftFolderPreview>();
  const api = minecraftFolderDesktop(
    {
      minecraftFolders: {
        inspect: (_path, signal) => {
          started.resolve(signal);
          return pending.promise;
        },
        import: async () => instance,
      },
    },
    async () => 'fixture',
  );
  const preview = api.previewMinecraftFolder('cancel-me');
  const signal = await started.promise;
  await api.cancelMinecraftFolder('cancel-me');
  expect(signal.aborted).toBe(true);
  pending.resolve(review);
  expect(await preview).toBeNull();
});
