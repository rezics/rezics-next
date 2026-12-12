import { expect, mock, test } from 'bun:test';
import type {
  Instance,
  MinecraftModelPreview,
  MinecraftModelsDesktopApi,
  MinecraftModelsListing,
} from '@rezics/launcher-contract';
import { act } from 'react';
import { minecraftModelsDesktop } from '../main/plugins/minecraft-models';
import { withDesktop } from '../renderer/desktop-test';

const instance: Instance = {
  id: 'sky',
  name: 'Sky',
  kind: 'minecraft',
  minecraft: { loader: 'fabric', version: '1.21.1', fabricVersion: '0.16.10', prepared: false },
};
const provider = {
  id: 'ysm',
  title: 'Yes Steve Model',
  modId: 'yes_steve_model',
  format: 'ysm',
  folder: 'config/yes_steve_model/custom',
} as const;
const mod = { name: 'installed.jar', version: '2.6.5', enabled: true };
const review: MinecraftModelPreview = {
  provider,
  mod,
  action: 'import',
  name: 'Sky.ysm',
  modelId: 'Sky',
  format: 'ysm',
  bytes: 42,
  sha256: 'a'.repeat(64),
};
function fixture() {
  const listing: MinecraftModelsListing = {
    provider,
    exists: true,
    mods: [mod],
    files: [
      {
        name: 'Water.ysm',
        modelId: 'Water',
        format: 'ysm',
        bytes: 25,
        enabled: true,
        owner: 'local',
        revision: 'original',
      },
      { name: 'Pack.zip', modelId: 'Pack', format: 'zip', bytes: 100, enabled: true, owner: 'pack' },
      { name: 'Projects/Snow', modelId: 'Snow', format: 'folder', enabled: true, owner: 'folder' },
    ],
  };
  const api = {
    readMinecraftModels: mock(async () => listing),
    previewMinecraftModel: mock(
      async (_id: string, _provider: string, _request: string, change?: { name: string }) => ({
        ...review,
        ...(change && { action: 'disable' as const, modelId: 'Water', name: 'Water.ysm.disabled' }),
        token: 'reviewed',
      }),
    ),
    cancelMinecraftModel: mock(async () => {}),
    importMinecraftModel: mock(async () => true),
    setMinecraftModelEnabled: mock(async () => true),
    openMinecraftModelsFolder: mock(async () => {}),
  } satisfies MinecraftModelsDesktopApi;
  return { listing, api, props: { instance, api, preparation: undefined, running: false } };
}

test('offline model management filters local resources and confirms both imports and toggles', () =>
  withDesktop(async ({ root, text, input, click, button, network }) => {
    await network(false);
    const { MinecraftModelsPanel } = await import('./minecraft-models');
    const { api, props } = fixture();
    await act(async () => root.render(<MinecraftModelsPanel {...props} />));
    expect(text()).toContain('Yes Steve Model');
    expect(text()).toContain('installed.jar');
    expect(text()).toContain('2.6.5');
    expect(text()).toContain('Managed by modpack');
    expect(button('Disable Pack.zip')).toBeUndefined();
    expect(button('Disable Projects/Snow')).toBeUndefined();
    await input('modelFilter', 'snow');
    expect(text()).toContain('Projects/Snow');
    expect(button('Disable Water.ysm')).toBeUndefined();
    await input('modelFilter', '');
    await click('Choose model');
    expect(text()).toContain('config/yes_steve_model/custom/Sky.ysm');
    expect(text()).toContain(review.sha256);
    expect(text()).toContain('permission');
    expect(api.importMinecraftModel).not.toHaveBeenCalled();
    await click('Cancel');
    expect(api.cancelMinecraftModel).toHaveBeenCalledTimes(1);
    await click('Choose model');
    await click('Import model');
    expect(api.importMinecraftModel).toHaveBeenCalledWith('reviewed');
    await click('Disable Water.ysm');
    expect(text()).toContain('Water.ysm.disabled');
    expect(api.setMinecraftModelEnabled).not.toHaveBeenCalled();
    await click('Disable model');
    expect(api.setMinecraftModelEnabled).toHaveBeenCalledWith('reviewed');
    await click('Open folder');
    expect(api.openMinecraftModelsFolder).toHaveBeenCalledWith('sky', 'ysm');
  }));

test('unavailable mods stay read-only and running games cancel the active review', () =>
  withDesktop(async ({ root, text, click, button }) => {
    const { MinecraftModelsPanel } = await import('./minecraft-models');
    const { api, listing, props } = fixture();
    listing.mods = [];
    const selectPanel = mock(() => {});
    await act(async () => root.render(<MinecraftModelsPanel {...props} selectPanel={selectPanel} />));
    expect(button('Choose model')?.disabled).toBe(true);
    expect(button('Disable Water.ysm')?.disabled).toBe(true);
    expect(text()).toContain('No compatible');
    await click('Open Mods');
    expect(selectPanel).toHaveBeenCalledWith('mods', 'browse-packages');
    listing.mods = [mod];
    await click('Refresh');
    await click('Choose model');
    await act(async () => root.render(<MinecraftModelsPanel {...props} running />));
    expect(api.cancelMinecraftModel).toHaveBeenCalledTimes(1);
    expect(button('Import model')).toBeUndefined();
    expect(text()).toContain('Close Minecraft');
  }));

test('main keeps paths private, refuses cross-action tokens and consumes approvals once', async () => {
  const native = '/outside/user/collection/Sky.ysm';
  const inspect = mock(async () => ({ preview: review, revision: 'approved' }));
  const apply = mock(async () => {});
  const { listing } = fixture();
  const service = { inspect, apply, read: async () => listing, openFolder: async () => {} };
  const pick = mock(async () => native);
  const desktop = minecraftModelsDesktop({ minecraftModels: service }, pick, async () => '');
  const first = await desktop.previewMinecraftModel('sky', 'ysm', 'first');
  expect(JSON.stringify(first)).not.toContain(native);
  await desktop.cancelMinecraftModel('first');
  await expect(desktop.importMinecraftModel(first!.token)).rejects.toThrow('Review');
  const second = await desktop.previewMinecraftModel('sky', 'ysm', 'second');
  await expect(desktop.setMinecraftModelEnabled(second!.token)).rejects.toThrow('Review');
  expect(apply).not.toHaveBeenCalled();
  await desktop.importMinecraftModel(second!.token);
  expect(apply).toHaveBeenCalledWith('sky', 'ysm', native, 'approved', expect.any(AbortSignal));
  await expect(desktop.importMinecraftModel(second!.token)).rejects.toThrow('Review');
  const toggle = { name: 'Sky.ysm', revision: 'listed', enabled: false };
  const last = await desktop.previewMinecraftModel('sky', 'ysm', 'third', toggle);
  await expect(desktop.importMinecraftModel(last!.token)).rejects.toThrow('Review');
  await desktop.setMinecraftModelEnabled(last!.token);
  expect(apply).toHaveBeenCalledWith('sky', 'ysm', toggle, 'approved', expect.any(AbortSignal));
  expect(pick).toHaveBeenCalledTimes(2);
});
