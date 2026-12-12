import { expect, mock, test } from 'bun:test';
import type { Instance, MinecraftInstanceInput } from '@rezics/launcher-contract';
import type { HTMLElement as TestElement, HTMLInputElement as TestInput, Window } from 'happy-dom';
import { act } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { withDesktop } from './desktop-test';

const instance: Instance = { id: 'local', name: 'Workshop', kind: 'minecraft' };

function fixture(overrides: Partial<DesktopApi> = {}) {
  const createMinecraft = mock(async (input: MinecraftInstanceInput) => ({ ...instance, name: input.name }));
  const listMinecraftVersions = mock(async () => [{ id: '1.21.4', latest: true as const }, { id: '1.20.1' }]);
  const listFabricVersions = mock(async (_version: string) => [{ id: '0.17.2', stable: true }]);
  const api = {
    createMinecraft,
    listMinecraftVersions,
    listFabricVersions,
    listForgeVersions: async () => [],
    listNeoForgeVersions: async () => [],
    chooseMinecraftJava: async () => null,
    cancelModrinthPackPreview: async () => {},
    ...overrides,
  } as DesktopApi;
  return {
    api,
    createMinecraft,
    listMinecraftVersions,
    listFabricVersions,
    done: mock((_value: Instance) => {}),
    cancel: mock(() => {}),
  };
}

async function select(window: Window, field: 'loader' | 'runtime', option: string) {
  const trigger = window.document.querySelector<TestElement>(`[id$="-${field}"]`);
  if (!trigger) throw new Error(`Missing field ${field}.`);
  await act(async () => trigger.click());
  await choose(window, option);
}

// Base UI's search results live region uses the DOM's text-node filter.
function withVersionSearch(run: Parameters<typeof withDesktop>[0]) {
  return withDesktop(async (desktop) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'NodeFilter');
    Object.defineProperty(globalThis, 'NodeFilter', { configurable: true, value: desktop.window.NodeFilter });
    try {
      await run(desktop);
    } finally {
      if (previous) Object.defineProperty(globalThis, 'NodeFilter', previous);
      else Reflect.deleteProperty(globalThis, 'NodeFilter');
    }
  });
}

async function choose(window: Window, label: string) {
  const option = [...window.document.querySelectorAll<TestElement>('[role="option"]')].find((node) =>
    node.textContent.startsWith(label),
  );
  if (!option) throw new Error(`Missing option ${label}.`);
  await act(async () => option.click());
}

test('a disconnected player can create Vanilla without a catalogue, and keep their draft after leaving pack import', () =>
  withDesktop(async ({ root, window, click, input, network, button }) => {
    const { minecraftFrontend } = await import('../plugins/minecraft');
    const Creator = minecraftFrontend.create.Component;
    const props = fixture();
    await network(false);
    await act(async () => root.render(<Creator {...props} />));
    const name = () => window.document.querySelector<TestInput>('input[name="name"]')?.value;
    expect(name()).toBe('Minecraft 1.21.1 · Fabric');
    await input('name', '  Island  ');
    await click('Import Modrinth pack');
    expect(button('Browse Modrinth')?.disabled).toBe(true);
    expect(button('Choose .mrpack file')?.disabled).toBe(false);
    await click('Cancel');
    expect(props.cancel).not.toHaveBeenCalled();
    await select(window, 'loader', 'Vanilla');
    expect(name()).toBe('  Island  ');
    await click('Create instance');
    expect(props.createMinecraft).toHaveBeenCalledWith({ name: 'Island', loader: 'vanilla', version: '1.21.1' });
    expect(props.listMinecraftVersions).not.toHaveBeenCalled();
    expect(props.listFabricVersions).not.toHaveBeenCalled();
    expect(props.done).toHaveBeenCalledWith({ ...instance, name: 'Island' });
  }));

test('selecting the latest release invalidates the previous loader and pins a specific stable build', () =>
  withDesktop(async ({ root, window, click, button, network }) => {
    const { minecraftFrontend } = await import('../plugins/minecraft');
    const Creator = minecraftFrontend.create.Component;
    const props = fixture();
    await act(async () => root.render(<Creator {...props} />));
    await click('Latest release · 1.21.4');
    expect(props.listFabricVersions).toHaveBeenLastCalledWith('1.21.4');
    expect(button('Create instance')?.disabled).toBe(true);
    expect(window.document.querySelector<TestInput>('input[name="name"]')?.value).toBe('Minecraft 1.21.4 · Fabric');
    await click('Latest stable · 0.17.2');
    await network(false);
    expect(button('Create instance')?.disabled).toBe(true);
    await network(true);
    await click('Create instance');
    expect(props.createMinecraft).toHaveBeenCalledWith({
      name: 'Minecraft 1.21.4 · Fabric',
      version: '1.21.4',
      loader: 'fabric',
      fabricVersion: '0.17.2',
    });
  }));

test('the version search only commits a listed release, and NeoForge distinguishes preview builds', () =>
  withVersionSearch(async ({ root, window, click, button, text }) => {
    const { minecraftFrontend } = await import('../plugins/minecraft');
    const Creator = minecraftFrontend.create.Component;
    const listNeoForgeVersions = mock(async (_version: string) => [
      { id: '21.1.9-beta', stable: false },
      { id: '21.1.8', stable: true },
    ]);
    const props = fixture({ listNeoForgeVersions });
    await act(async () => root.render(<Creator {...props} />));
    await click('1.21.1');
    const search = window.document.querySelector('input[aria-label="Filter versions"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setter!.call(search, '1.20');
      search!.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    expect(window.document.querySelectorAll('[role="option"]')).toHaveLength(1);
    await choose(window, '1.20.1');
    await select(window, 'loader', 'Forge');
    expect(text()).toContain('Forge is unavailable');
    expect(button('Create instance')?.disabled).toBe(true);
    await click('1.20.1');
    await choose(window, '1.21.1');
    await select(window, 'loader', 'NeoForge');
    expect(listNeoForgeVersions).toHaveBeenCalledWith('1.21.1');
    await click('Select a version');
    await choose(window, '21.1.9-beta');
    expect(text()).toContain('Pre-release build');
    await click('Create instance');
    expect(props.createMinecraft).toHaveBeenCalledWith({
      name: 'Minecraft 1.21.1 · NeoForge',
      version: '1.21.1',
      loader: 'neoforge',
      neoForgeVersion: '21.1.9-beta',
    });
  }));

test('local Java cancellation and verification failures retry the saved instance without creating another', () =>
  withDesktop(async ({ root, window, click, text }) => {
    const { minecraftFrontend } = await import('../plugins/minecraft');
    const Creator = minecraftFrontend.create.Component;
    let attempt = 0;
    const chooseMinecraftJava = mock(async (_id: string) => {
      attempt++;
      if (attempt === 1) return null;
      if (attempt === 2) throw new Error('Choose Java 21.');
      return instance;
    });
    const props = fixture({ chooseMinecraftJava });
    await act(async () => root.render(<Creator {...props} />));
    await select(window, 'runtime', 'Choose local Java');
    await click('Create and choose Java');
    expect(text()).toContain('Instance saved');
    expect(props.done).not.toHaveBeenCalled();
    await click('Choose Java executable');
    expect(text()).toContain('Choose Java 21.');
    await click('Choose Java executable');
    expect(chooseMinecraftJava.mock.calls).toEqual([['local'], ['local'], ['local']]);
    expect(props.createMinecraft).toHaveBeenCalledTimes(1);
    expect(props.done).toHaveBeenCalledWith(instance);
  }));

test('direct pack import previews local dependencies before creating a separate instance', () =>
  withDesktop(async ({ root, click, text, network }) => {
    const { minecraftFrontend } = await import('../plugins/minecraft');
    const Import = minecraftFrontend.collectionActions.find((entry) => entry.id === 'pack')!.Component;
    const importModrinthPack = mock(async () => instance);
    const props = fixture({
      previewModrinthPack: async () => ({
        token: 'preview',
        preview: {
          name: 'Valley',
          versionId: 'v2',
          selection: { version: '1.20.1', loader: 'forge', forgeVersion: '47.4.10' },
          files: [
            { path: 'mods/map.jar', bytes: 500, client: 'required' },
            { path: 'mods/radio.jar', bytes: 300, client: 'optional' },
          ],
          overrides: [],
        },
      }),
      importModrinthPack,
    });
    await network(false);
    await act(async () => root.render(<Import {...props} />));
    await click('Choose .mrpack file');
    expect(text()).toContain('Minecraft 1.20.1');
    expect(text()).toContain('Forge 47.4.10');
    expect(text()).toContain('1 required · 500 bytes');
    expect(text()).toContain('1 skipped');
    expect(importModrinthPack).not.toHaveBeenCalled();
    await click('Import as new instance');
    expect(importModrinthPack).toHaveBeenCalledWith('preview', 'new-instance', expect.any(String), false);
    expect(props.done).toHaveBeenCalledWith(instance);
    expect(props.createMinecraft).not.toHaveBeenCalled();
  }));

test('a failed loader read can retry and pin Forge without erasing the edited name or Subject', () =>
  withDesktop(async ({ root, window, click, input, text, button }) => {
    const { minecraftFrontend } = await import('../plugins/minecraft');
    const Creator = minecraftFrontend.create.Component;
    let tries = 0;
    const props = fixture({
      listForgeVersions: async () => {
        if (++tries === 1) throw new Error('Provider unavailable.');
        return [
          { id: '52.1.21', stable: true },
          { id: '52.1.20', stable: true, recommended: true },
        ];
      },
    });
    await act(async () => root.render(<Creator {...props} />));
    await input('name', 'Redstone');
    const subjectId = '2b21b103-0cd6-4623-b04e-f1b6b90087c2';
    await act(async () => window.document.querySelector<TestElement>('summary')!.click());
    await input('subjectId', subjectId);
    await select(window, 'loader', 'Forge');
    expect(text()).toContain('Provider unavailable.');
    expect(button('Create instance')?.disabled).toBe(true);
    await click('Retry');
    expect(props.createMinecraft).not.toHaveBeenCalled();
    await click('Latest build · 52.1.21');
    await click('Recommended · 52.1.20');
    expect(text()).toContain('Recommended by Forge');
    await click('Create instance');
    expect(props.createMinecraft).toHaveBeenCalledWith({
      name: 'Redstone',
      subjectId,
      version: '1.21.1',
      loader: 'forge',
      forgeVersion: '52.1.20',
    });
  }));

test('online pack browsing is explicit, previews an exact release and releases it on cancel', () =>
  withDesktop(async ({ root, click, text, network, button }) => {
    const { minecraftFrontend } = await import('../plugins/minecraft');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const Import = minecraftFrontend.collectionActions.find((entry) => entry.id === 'pack')!.Component;
    const searchModrinthPacks = mock(async () => ({
      items: [{ id: 'forest', title: 'Forest', summary: 'Adventure' }],
      nextCursor: null,
    }));
    const previewOnlineModrinthPack = mock(async () => ({
      token: 'catalogue',
      preview: {
        name: 'Forest',
        versionId: 'spring',
        selection: { version: '1.21.1', loader: 'vanilla' as const },
        files: [],
        overrides: [],
      },
    }));
    const cancelModrinthPackPreview = mock(async () => {});
    const props = fixture({
      searchModrinthPacks,
      previewOnlineModrinthPack,
      cancelModrinthPackPreview,
      listModrinthPackVersions: async () => ({
        items: [
          {
            id: 'spring',
            projectId: 'forest',
            title: 'Spring',
            version: '2',
            channel: 'release',
            gameVersions: ['1.21.1'],
            loaders: [],
            publishedAt: '2026-04-01',
          },
        ],
        nextCursor: null,
      }),
    });
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <Import {...props} />
        </LoadingFeedbackProvider>,
      ),
    );
    expect(searchModrinthPacks).not.toHaveBeenCalled();
    await click('Browse Modrinth');
    await network(false);
    expect(button('Browse Modrinth')?.disabled).toBe(true);
    await network(true);
    expect(searchModrinthPacks).toHaveBeenCalledTimes(1);
    await click('Browse Modrinth');
    await click('Versions for Forest');
    await click('Preview Spring');
    expect(previewOnlineModrinthPack).toHaveBeenCalledWith('forest', 'spring', undefined);
    expect(text()).toContain('Minecraft 1.21.1');
    await click('Cancel');
    expect(cancelModrinthPackPreview).toHaveBeenCalledTimes(1);
    expect(props.done).not.toHaveBeenCalled();
    expect(props.cancel).toHaveBeenCalledTimes(1);
  }));
