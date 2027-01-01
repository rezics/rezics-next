import { expect, mock, test } from 'bun:test';
import type {
  CatalogInstallPreview,
  CatalogRelease,
  Instance,
  InstalledPackage,
  MinecraftJarReview,
  MinecraftModFolder,
  MinecraftModStatePreview,
  ModrinthInstallPreview,
  ModrinthVersion,
} from '@rezics/launcher-contract';
import type { HTMLElement as TestElement, Window } from 'happy-dom';
import { act } from 'react';
import { withDesktop } from '../../renderer/desktop-test';
import type { PackagesApi } from '../../renderer/packages';

const island: Instance = {
  id: 'island',
  name: 'Island',
  kind: 'minecraft',
  minecraft: { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.14', prepared: true },
};
const ridge: Instance = {
  id: 'ridge',
  name: 'Ridge',
  kind: 'minecraft',
  minecraft: { version: '1.20.1', loader: 'forge', forgeVersion: '47.2.1', prepared: true },
};
const vanilla: Instance = {
  id: 'plain',
  name: 'Plain',
  kind: 'minecraft',
  minecraft: { version: '1.21.1', loader: 'vanilla', prepared: true },
};
const project = { id: 'oak', title: 'Oak tools', summary: 'Build with trees' };
const release: ModrinthVersion = { id: 'oak-2', projectId: 'oak', version: '2.0', title: 'Oak 2', channel: 'release' };
const preview: ModrinthInstallPreview = {
  revision: '1'.repeat(64),
  release,
  changes: [
    { id: 'core-3', projectId: 'core', version: '3.0', title: 'Tree core', action: 'install' },
    { ...release, action: 'replace', installedVersion: '1.0', enables: true },
  ],
};
const installed: InstalledPackage[] = [
  {
    id: 'modrinth:oak',
    title: 'Oak tools',
    source: 'modrinth',
    enabled: true,
    releaseId: 'oak-1',
    version: '1.0',
    modDetails: {
      requires: [{ id: 'modrinth:core', releaseId: 'core-3' }],
      conflicts: [],
      fileName: 'oak-managed.jar',
      jarIds: ['oak_tools'],
      integrity: { algorithm: 'sha512', digest: 'b'.repeat(128), size: 42 },
    },
  },
  { id: 'modrinth:core', title: 'Tree core', source: 'modrinth', enabled: true, releaseId: 'core-3', version: '3.0' },
  {
    id: 'local:paint',
    title: 'Paint',
    source: 'local',
    enabled: false,
    version: '5.2',
    fileIssue: 'missing',
    modDetails: {
      requires: [],
      conflicts: [],
      fileName: 'paint.jar.disabled',
      jarIds: ['paint'],
      integrity: { algorithm: 'sha256', digest: 'c'.repeat(64), size: 124 },
    },
  },
];
const folder: MinecraftModFolder = {
  exists: true,
  files: [
    {
      name: 'oak-managed.jar',
      owner: 'launcher',
      state: 'active',
      status: 'identified',
      title: 'Oak tools',
      version: '1.0',
      ids: ['oak_tools'],
    },
    {
      name: 'local.jar.disabled',
      owner: 'manual',
      state: 'disabled',
      status: 'identified',
      title: 'Summer',
      version: '1.6',
      ids: ['daytime'],
      revision: 'manual-1',
    },
    { name: 'ocean.jar', owner: 'pack', state: 'active', status: 'unknown' },
    { name: 'shortcut.jar', owner: 'manual', state: 'active', status: 'linked' },
  ],
  duplicates: [],
};
const jarReview: MinecraftJarReview = {
  token: 'native-selection',
  instanceId: island.id,
  instanceName: island.name,
  loader: 'fabric',
  loaderVersion: '0.16.14',
  gameVersion: '1.21.1',
  sourceName: 'brick.jar',
  fileName: 'rezics-brick.jar',
  title: 'Bricks',
  version: '1.1',
  jarIds: ['bricks', 'bricks_core'],
  size: 512,
  sha256: 'd'.repeat(64),
  enabled: true,
  replaced: {
    fileName: 'rezics-brick.jar.disabled',
    title: 'Bricks',
    version: '1.0',
    enabled: false,
    jarIds: ['bricks'],
    file: { size: 384, sha256: 'e'.repeat(64) },
  },
  conflicts: [],
  uncheckedFiles: ['unknown.jar'],
};

function fixture(overrides: Partial<PackagesApi> = {}) {
  const api = {
    listInstalled: mock(async (_id: string) => [] as InstalledPackage[]),
    readMinecraftModFolder: mock(async (_id: string) => ({ exists: false, files: [], duplicates: [] })),
    onModFolderChanged: () => () => {},
    onPackageInstallProgress: () => () => {},
    searchMods: mock(async (_id: string, _query: string, _cursor?: string) => ({ items: [project], nextCursor: null })),
    modVersions: mock(async (_id: string, _project: string) => [
      release,
      { ...release, id: 'beta', version: '3.0', channel: 'beta' },
    ]),
    listPackages: mock(async () => ({
      items: [{ ...project, publisher: 'Studio', kind: 'minecraft-mod' }],
      nextCursor: null,
    })),
    previewModInstall: mock(async (_id: string, _release: string) => preview),
    installMod: mock(async (_id: string, _release: string, _revision: string, _attempt: string) => true),
    cancelPackageInstall: mock(async (_attempt: string) => true),
    previewMinecraftJar: mock(async (_id: string, _requestId: string) => jarReview),
    confirmMinecraftJar: mock(async (_id: string, _token: string, _allowCode: boolean) => true),
    cancelMinecraftJar: mock(async (_requestId: string) => true),
    repairMod: mock(async (_id: string, _mod: string, _local: boolean) => true),
    applyModState: mock(async () => {}),
    setMinecraftManualModEnabled: mock(async () => ({ name: 'local.jar', enabled: true, revision: 'after' })),
    ...overrides,
  };
  return {
    api: api as unknown as PackagesApi,
    calls: api,
    openPanel: mock((_game: Instance, _panel: string, _focusId?: string) => {}),
  };
}

async function renderMods(
  root: Parameters<Parameters<typeof withDesktop>[0]>[0]['root'],
  props: ReturnType<typeof fixture>,
  instance = island,
  sessionActive = false,
  instances = [island, ridge, vanilla],
) {
  const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
  const { MinecraftMods } = await import('./mods');
  await act(async () =>
    root.render(
      <LoadingFeedbackProvider label="Loading">
        <MinecraftMods
          api={props.api}
          instance={instance}
          instances={instances}
          openPanel={props.openPanel}
          sessionActive={sessionActive}
        />
      </LoadingFeedbackProvider>,
    ),
  );
}

async function option(window: Window, label: string, value: string) {
  const field = [...window.document.querySelectorAll('label')].find((candidate) => candidate.textContent === label);
  const trigger = window.document.getElementById(field!.getAttribute('for')!) as TestElement;
  await act(async () => trigger!.click());
  const entry = [...window.document.querySelectorAll<TestElement>('[role="option"]')].find((item) =>
    item.textContent.startsWith(value),
  );
  await act(async () => entry!.click());
}

test('find a compatible release for this instance and confirm its exact dependency review', () =>
  withDesktop(async ({ root, button, text, click }) => {
    const props = fixture();
    await renderMods(root, props);
    expect(text()).toContain('Mods for Island');
    expect(text()).toContain('Fabric 0.16.14');
    expect(props.calls.searchMods).not.toHaveBeenCalled();
    await click('Find mods');
    expect(props.calls.searchMods).toHaveBeenCalledWith('island', '', undefined);
    expect(props.calls.listPackages).not.toHaveBeenCalled();
    await click('Building');
    expect(props.calls.searchMods).toHaveBeenLastCalledWith('island', 'Building', undefined);
    await click('Versions for Oak tools');
    expect(props.calls.modVersions).toHaveBeenCalledWith('island', 'oak');
    expect(button('Review release 3.0')).toBeDefined();
    await click('Stable releases only');
    expect(button('Review release 3.0')).toBeUndefined();
    await click('Review release 2.0');
    expect(props.calls.previewModInstall).toHaveBeenCalledWith('island', 'oak-2');
    expect(text()).toContain('Modrinth → Island · Minecraft 1.21.1 · Fabric 0.16.14');
    expect(text()).toContain('Required mod');
    expect(text()).toContain('Tree core');
    expect(text()).toContain('1.0 → 2.0');
    expect(props.calls.installMod).not.toHaveBeenCalled();
    await click('Confirm install');
    expect(props.calls.installMod).toHaveBeenCalledWith('island', 'oak-2', preview.revision, expect.any(String));
    expect(props.calls.listInstalled).toHaveBeenCalledTimes(2);
    await click('View installed mods');
    expect(button('Find mods')).toBeDefined();
  }));

test('identical instance names and builds remain distinct in the picker and review', () =>
  withDesktop(async ({ root, text, window, click }) => {
    const first = { ...island, id: 'first-12345678' };
    const second = { ...island, id: 'second-12345678' };
    const props = fixture();
    await renderMods(root, props, first, false, [first, second]);
    await click('Find mods');
    await click('Versions for Oak tools');
    await click('Review release 2.0');
    expect(text()).toContain('Modrinth → Island · Minecraft 1.21.1 · Fabric 0.16.14 · first-12345678');
    await option(window, 'Switch instance', 'Island · 1.21.1 · Fabric 0.16.14 · second-12345678');
    expect(props.openPanel).toHaveBeenCalledWith(second, 'mods', 'minecraft-mods-target');
  }));

test('switching targets drops an unfinished review, late results and old provider filters', () =>
  withDesktop(async ({ root, button, text, window, click }) => {
    const pending = Promise.withResolvers<ModrinthInstallPreview>();
    const props = fixture({ previewModInstall: () => pending.promise });
    await renderMods(root, props);
    await click('Find mods');
    await click('Versions for Oak tools');
    await click('Review release 2.0');
    expect(button('Confirm install')?.disabled).toBe(true);
    await option(window, 'Switch instance', 'Ridge');
    expect(props.openPanel).toHaveBeenCalledWith(ridge, 'mods', 'minecraft-mods-target');
    await renderMods(root, props, ridge);
    await act(async () => pending.resolve(preview));
    expect(text()).toContain('Forge 47.2.1');
    expect(button('Confirm install')).toBeUndefined();
    expect(props.calls.installMod).not.toHaveBeenCalled();
    await click('Find mods');
    expect(props.calls.searchMods).toHaveBeenLastCalledWith('ridge', '', undefined);
    expect(button('REZICS')).toBeUndefined();
    await renderMods(root, props, vanilla);
    expect(text()).toContain('Vanilla has no mod loader');
    expect(button('Import JAR')).toBeUndefined();
    expect(props.calls.listInstalled).not.toHaveBeenCalledWith('plain');
  }));

test('rescan reconciles a missing managed file with the folder without counting it twice', () =>
  withDesktop(async ({ root, text, button, click }) => {
    let present = false;
    const oak = installed[0]!;
    const props = fixture({
      listInstalled: async () => [present ? oak : { ...oak, fileIssue: 'missing' }],
      readMinecraftModFolder: async () => ({
        exists: present,
        files: present ? [folder.files[0]!] : [],
        duplicates: [],
      }),
    });
    await renderMods(root, props);
    expect(button('Open mods folder')?.disabled).toBe(true);
    expect(button('Repair from JAR')).toBeDefined();
    present = true;
    await click('Rescan files');
    expect(button('Open mods folder')?.disabled).toBe(false);
    expect(button('Repair from JAR')).toBeUndefined();
    expect(text()).toContain('1 of 1 shown');
    expect(text()).toContain('1 managed by Launcher');
  }));

test('offline management searches manual and managed metadata, filters ownership and uses the local file revision', () =>
  withDesktop(async ({ root, button, text, click, input, window, network }) => {
    await network(false);
    const props = fixture({ listInstalled: async () => installed, readMinecraftModFolder: async () => folder });
    await renderMods(root, props);
    expect(text()).toContain('6 of 6 shown');
    const disclosure = [...window.document.querySelectorAll('details')].find((node) =>
      node.textContent.includes('Files and dependencies'),
    )!;
    await act(async () => {
      disclosure.open = true;
      disclosure.dispatchEvent(new window.Event('toggle'));
    });
    expect(disclosure.textContent).toContain('Tree core · core-3');
    expect(text()).toContain('Expected SHA-512');
    expect(button('Browse mods online')?.disabled).toBe(true);
    expect(button('Check for updates')).toBeUndefined();
    expect(button('Disable shortcut.jar')).toBeUndefined();
    await input('modFilter', 'dayTIME');
    expect(text()).toContain('1 of 6 shown');
    expect(text()).toContain('Summer');
    expect(text()).not.toContain('Oak tools');
    await click('Enable local.jar.disabled');
    expect(props.calls.setMinecraftManualModEnabled).toHaveBeenCalledWith(
      'island',
      'local.jar.disabled',
      true,
      'manual-1',
    );
    await click('Clear filters');
    await option(window, 'Source', 'Imported JARs');
    expect(text()).toContain('1 of 6 shown');
    await click('Choose original JAR');
    expect(props.calls.repairMod).toHaveBeenCalledWith('island', 'local:paint', true);
    await click('Clear filters');
    await option(window, 'State', 'Needs attention');
    expect(text()).toContain('3 of 6 shown');
    await click('Import JAR');
    expect(props.calls.previewMinecraftJar).not.toHaveBeenCalled();
    await click('Choose JAR');
    expect(props.calls.previewMinecraftJar).toHaveBeenCalledWith('island', expect.any(String));
    expect(props.calls.confirmMinecraftJar).not.toHaveBeenCalled();
    expect(button('Install and enable')?.disabled).toBe(true);
    expect(text()).toContain('bricks, bricks_core');
    expect(text()).toContain('512 bytes');
    expect(text()).toContain(jarReview.sha256);
    expect(text()).toContain('rezics-brick.jar.disabled');
    expect(text()).toContain('Replacing this disabled mod enables the new version');
    expect(text()).toContain('unknown.jar');
    await act(async () => window.document.querySelector<TestElement>('[role="checkbox"]')!.click());
    await click('Install and enable');
    expect(props.calls.confirmMinecraftJar).toHaveBeenCalledWith('island', 'native-selection', true);
    expect(props.calls.searchMods).not.toHaveBeenCalled();
    expect(props.calls.modVersions).not.toHaveBeenCalled();
    await renderMods(root, props, island, true);
    expect(button('Import JAR')?.disabled).toBe(true);
    expect(button('Enable local.jar.disabled')?.disabled).toBe(true);
    expect(button('Disable Oak tools')?.disabled).toBe(true);
  }));

test('a conflicting or mismatched local JAR cannot be confirmed and a new choice clears permission', () =>
  withDesktop(async ({ root, window, text, button, click }) => {
    let review = jarReview;
    const props = fixture({ previewMinecraftJar: async () => review });
    await renderMods(root, props);
    await click('Import JAR');
    await click('Choose JAR');
    await act(async () => window.document.querySelector<TestElement>('[role="checkbox"]')!.click());
    expect(button('Install and enable')?.disabled).toBe(false);
    review = { ...jarReview, conflicts: ['duplicate ID in manual.jar'] };
    await click('Choose another JAR');
    expect(text()).toContain('duplicate ID in manual.jar');
    expect(button('Install and enable')?.disabled).toBe(true);
    review = { ...jarReview, loaderVersion: '0.16.12' };
    await click('Choose another JAR');
    expect(text()).toContain('instance changed');
    expect(button('Install and enable')).toBeUndefined();
    expect(props.calls.cancelMinecraftJar).toHaveBeenCalledTimes(1);
    review = jarReview;
    await click('Choose JAR');
    expect(button('Install and enable')?.disabled).toBe(true);
    await click('Cancel');
    expect(props.calls.cancelMinecraftJar).toHaveBeenCalledTimes(2);
    expect(button('Choose JAR')).toBeUndefined();
    expect(props.calls.confirmMinecraftJar).not.toHaveBeenCalled();
  }));

test('switching away while a native JAR picker is open cancels that request and discards late results', () =>
  withDesktop(async ({ root, click, button }) => {
    const pending = Promise.withResolvers<MinecraftJarReview>();
    const preview = mock((_id: string, _request: string) => pending.promise);
    const props = fixture({ previewMinecraftJar: preview });
    await renderMods(root, props);
    await click('Import JAR');
    await click('Choose JAR');
    await renderMods(root, props, ridge);
    expect(props.calls.cancelMinecraftJar).toHaveBeenCalledWith(preview.mock.calls[0]![1]);
    await act(async () => pending.resolve(jarReview));
    expect(button('Install and enable')).toBeUndefined();
    expect(props.calls.confirmMinecraftJar).not.toHaveBeenCalled();
  }));

test('switching from an instance while a mod toggle is under review never applies a late change', () =>
  withDesktop(async ({ root, click }) => {
    const pending = Promise.withResolvers<MinecraftModStatePreview>();
    const props = fixture({ listInstalled: async () => installed, previewModState: async () => pending.promise });
    await renderMods(root, props);
    await click('Disable Oak tools');
    await renderMods(root, props, ridge);
    await act(async () => pending.resolve({ enabled: false, revision: 'old', changes: [installed[0]!] }));
    expect(props.calls.applyModState).not.toHaveBeenCalled();
  }));

test('offline mode waits for a player request even when the machine has a connection', () =>
  withDesktop(async ({ root, button, click }) => {
    const { LibraryMode } = await import('../../renderer/library-mode');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const { MinecraftMods } = await import('./mods');
    const props = fixture({ listInstalled: async () => installed });
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <LibraryMode api={{ openRezicsLibrary: async () => {} }} development>
            {() => <MinecraftMods api={props.api} instance={island} sessionActive={false} />}
          </LibraryMode>
        </LoadingFeedbackProvider>,
      ),
    );
    await click('Offline mode');
    expect(button('Check for updates')).toBeUndefined();
    expect(button('Versions for Oak tools')).toBeUndefined();
    expect(props.calls.searchMods).not.toHaveBeenCalled();
    expect(props.calls.modVersions).not.toHaveBeenCalled();
    await click('Browse mods online');
    expect(props.calls.searchMods).toHaveBeenCalledWith('island', '', undefined);
    expect(props.calls.listPackages).not.toHaveBeenCalled();
  }));

test('dependency state changes wait for confirmation and closed games', () =>
  withDesktop(async ({ root, button, click, text }) => {
    const change: MinecraftModStatePreview = { enabled: false, revision: 'r', changes: installed.slice(0, 2) };
    const props = fixture({ listInstalled: async () => installed, previewModState: async () => change });
    await renderMods(root, props);
    await click('Disable Tree core');
    expect(text()).toContain('Review disabling dependent mods');
    expect(props.calls.applyModState).not.toHaveBeenCalled();
    await renderMods(root, props, island, true);
    expect(button('Disable 2 mods')?.disabled).toBe(true);
    await renderMods(root, props);
    await click('Disable 2 mods');
    expect(props.calls.applyModState).toHaveBeenCalledWith('island', 'modrinth:core', false, 'r');
  }));

test('a mismatched provider review cannot submit, and changing instance cancels the exact active attempt', () =>
  withDesktop(async ({ root, button, click, text }) => {
    const pending = Promise.withResolvers<boolean>();
    const installMod = mock(
      async (_id: string, _version: string, _revision: string, _attempt: string) => pending.promise,
    );
    let mismatch = true;
    const props = fixture({
      installMod,
      previewModInstall: async () => (mismatch ? { ...preview, release: { ...release, projectId: 'other' } } : preview),
    });
    await renderMods(root, props);
    await click('Find mods');
    await click('Versions for Oak tools');
    await click('Review release 2.0');
    expect(text()).toContain('different project or release');
    expect(button('Confirm install')?.disabled).toBe(true);
    mismatch = false;
    await click('Retry');
    await click('Confirm install');
    expect(installMod).toHaveBeenCalledTimes(1);
    await renderMods(root, props, ridge);
    expect(props.calls.cancelPackageInstall).toHaveBeenCalledWith(installMod.mock.calls[0]![3]);
    await act(async () => pending.resolve(false));
    expect(button('Confirm install')).toBeUndefined();
  }));

test('update suggestions exclude previews and unrelated projects and always open a pinned review', () =>
  withDesktop(async ({ root, click, text }) => {
    const props = fixture({
      listInstalled: async () => installed.slice(0, 1),
      modVersions: async () => [
        { ...release, version: '9.0', id: 'oak-test', channel: 'beta' },
        { ...release, version: '12.0', projectId: 'other', id: 'wrong' },
        { ...release, version: 'vNext', id: 'unknown' },
        release,
      ],
    });
    await renderMods(root, props);
    await click('Check for updates');
    expect(text()).toContain('1.0 → 2.0');
    expect(text()).not.toContain('oak-test');
    await click('Review update for Oak tools');
    expect(props.calls.previewModInstall).toHaveBeenCalledWith('island', 'oak-2');
    expect(props.calls.installMod).not.toHaveBeenCalled();
  }));

test('an offline pinned setup verifies exact requirements, enabled state and bytes before recovery', async () => {
  const { setIdentity } = await import('./workshop');
  const game = island.minecraft!;
  const oak = installed[0]!;
  const core: InstalledPackage = {
    ...installed[1]!,
    modDetails: { ...oak.modDetails!, fileName: 'core.jar', jarIds: ['tree_core'], requires: [] },
  };
  const files: MinecraftModFolder = {
    exists: true,
    duplicates: [],
    files: [
      folder.files[0]!,
      {
        name: 'core.jar',
        owner: 'launcher',
        state: 'active',
        status: 'identified',
        title: core.title,
        version: core.version,
        ids: ['tree_core'],
      },
    ],
  };
  const expected = setIdentity(game, [oak, core], files);
  expect(setIdentity(game, [core, oak], files)).toEqual(expected);
  expect(() => setIdentity(game, [oak, { ...core, enabled: false }], files)).toThrow('Missing dependency');
  expect(() => setIdentity(game, [oak, { ...core, releaseId: 'core-4' }], files)).toThrow('Missing dependency');
  expect(() => setIdentity(game, [oak, { ...core, fileIssue: 'damaged' }], files)).toThrow('Repair');
  expect(setIdentity(game, [{ ...oak, enabled: false }, core], files)).not.toBe(expected);
  expect(
    setIdentity(
      game,
      [
        oak,
        {
          ...core,
          modDetails: { ...core.modDetails!, integrity: { ...core.modDetails!.integrity, digest: 'a'.repeat(128) } },
        },
      ],
      files,
    ),
  ).not.toBe(expected);
});

test('unsubscribing from a withdrawn release leaves installed creations alone', () =>
  withDesktop(async ({ root, click, text }) => {
    const { Subscribe, WorkshopProvider, Workshop } = await import('./workshop');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const uninstallPackage = mock(async () => {});
    const previewCatalogInstall = mock(async () => {
      throw new Error('The required release studio.core (v4) is unavailable.');
    });
    const props = fixture({ uninstallPackage, previewCatalogInstall });
    const release: CatalogRelease = {
      packageId: 'studio.oak',
      id: 'oak-1',
      version: '1.0',
      compatibility: { kind: 'minecraft-mod', loader: 'fabric', gameVersion: '1.21.1' },
      artifact: { url: 'https://example.invalid/oak.jar', sha256: 'a'.repeat(64), size: 13 },
      requires: [{ packageId: 'studio.core', releaseId: 'v4' }],
    };
    const render = () =>
      act(async () =>
        root.render(
          <LoadingFeedbackProvider label="Loading">
            <WorkshopProvider instanceId={island.id}>
              <Subscribe title="Oak tools" release={release} />
              <Workshop
                api={props.api}
                instanceId={island.id}
                name={island.name}
                game={island.minecraft!}
                items={installed}
                folder={folder}
                locked={false}
                online
                done={() => {}}
              />
            </WorkshopProvider>
          </LoadingFeedbackProvider>,
        ),
      );
    await render();
    await click('Subscribe');
    await act(async () => root.render(null));
    await render();
    expect(text()).toContain('Subscriptions · 1');
    await click('Review subscribed release');
    expect(text()).toContain('studio.core (v4) is unavailable');
    await click('Cancel');
    await click('Unsubscribe');
    expect(text()).toContain('Subscriptions · 0');
    expect(uninstallPackage).not.toHaveBeenCalled();
  }));

test('a compatible REZICS release after page one survives a partial update check', () =>
  withDesktop(async ({ root, click, text }) => {
    const item: InstalledPackage = {
      id: 'studio.oak',
      title: 'Oak tools',
      version: '1.0',
      source: 'rezics',
      releaseId: 'oak-1',
      enabled: false,
    };
    const release = (id: string, version: string, gameVersion: string): CatalogRelease => ({
      packageId: item.id,
      id,
      version,
      compatibility: { kind: 'minecraft-mod', loader: 'fabric', gameVersion },
      artifact: { url: 'https://example.invalid/mod.jar', size: 8, sha256: 'f'.repeat(64) },
      requires: [],
    });
    const listReleases = mock(async (_id: string, cursor?: string) => {
      const page = Number(cursor ?? 1);
      const items =
        page === 1
          ? Array.from({ length: 25 }, (_, i) => release('unrelated-' + i, '99.0', '1.18'))
          : [release('oak-' + page, page === 2 ? '3.0' : '2.0', '1.21.1')];
      return { items, nextCursor: page < 21 ? String(page + 1) : null };
    });
    const props = fixture({ listInstalled: async () => [item], listReleases });
    await renderMods(root, props);
    await click('Check for updates');
    expect(text()).toContain('Partially checked');
    expect(text()).not.toContain('1.0 →');
    await click('Continue checking');
    expect(listReleases).toHaveBeenLastCalledWith(item.id, '21');
    expect(text()).toContain('1.0 → 3.0');
    expect(text()).toContain('1 checked');
  }));

test('update checks are bounded, stop between calls and continue where the player left off', () =>
  withDesktop(async ({ root, click, text }) => {
    const pending = Promise.withResolvers<ModrinthVersion[]>();
    const mods = Array.from({ length: 22 }, (_, index) => ({
      ...installed[1]!,
      id: 'modrinth:tree' + index,
      title: 'Tree ' + index,
    }));
    const versions = mock(async (_id: string, project: string) => (project === 'tree1' ? pending.promise : []));
    const props = fixture({ listInstalled: async () => mods, modVersions: versions });
    await renderMods(root, props);
    await click('Check for updates');
    expect(versions).toHaveBeenCalledTimes(2);
    await click('Stop checking');
    await act(async () => pending.resolve([]));
    expect(versions).toHaveBeenCalledTimes(2);
    expect(text()).toContain('1 checked');
    await click('Continue checking');
    expect(versions).toHaveBeenCalledTimes(22);
    expect(versions).toHaveBeenLastCalledWith('island', 'tree20');
    await click('Continue checking');
    expect(versions).toHaveBeenLastCalledWith('island', 'tree21');
    expect(text()).toContain('22 checked');
    expect(props.calls.installMod).not.toHaveBeenCalled();
  }));

test('REZICS shows the Fabric game requirement and verifies the review identity before applying', () =>
  withDesktop(async ({ root, click, text, button }) => {
    const artifact = { url: 'https://example.invalid', size: 20, sha256: 'f'.repeat(64) };
    const current: CatalogRelease = {
      id: 'right',
      packageId: 'oak',
      version: '1.0',
      requires: [],
      artifact,
      compatibility: { kind: 'minecraft-mod', loader: 'fabric', gameVersion: '1.21.1' },
    };
    const other: CatalogRelease = {
      ...current,
      id: 'wrong',
      compatibility: { kind: 'minecraft-mod', loader: 'fabric', gameVersion: '1.18' },
    };
    const plan: CatalogInstallPreview = {
      packageId: 'oak',
      instanceId: 'island',
      releaseId: 'right',
      revision: 'rev',
      changes: [
        {
          packageId: 'oak',
          releaseId: 'right',
          title: 'Oak',
          version: '1.0',
          action: 'install',
          requires: [],
          size: artifact.size,
          sha256: artifact.sha256,
          sourceOrigins: [new URL(artifact.url).origin, 'https://github.com'],
        },
      ],
    };
    const installReviewedCatalogPackage = mock(async () => true);
    const props = fixture({
      listReleases: async () => ({ items: [current, other], nextCursor: null }),
      previewCatalogInstall: async () => plan,
      installReviewedCatalogPackage,
    });
    await renderMods(root, props);
    await click('Find mods');
    await click('REZICS');
    await click('Versions for Oak tools');
    expect(button('Incompatible')?.disabled).toBe(true);
    await click('Review release 1.0');
    expect(text()).toContain(artifact.sha256);
    expect(text()).toContain('Mirror 1 · https://github.com');
    await click('Confirm install');
    expect(installReviewedCatalogPackage).toHaveBeenCalledWith(
      { packageId: 'oak', releaseId: 'right' },
      'rev',
      expect.any(String),
      'island',
    );
  }));

test('opening Task Hub keeps the confirmed install bound to its original instance', () =>
  withDesktop(async ({ root, click }) => {
    const { InstallHandoff } = await import('../../renderer/package-install-review');
    const { MinecraftMods } = await import('./mods');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const handoff = { current: false };
    const pending = Promise.withResolvers<boolean>();
    const installMod = mock(
      async (_id: string, _release: string, _revision: string, _attempt: string) => pending.promise,
    );
    const props = fixture({ installMod });
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <InstallHandoff.Provider value={handoff}>
            <MinecraftMods api={props.api} instance={island} sessionActive={false} />
          </InstallHandoff.Provider>
        </LoadingFeedbackProvider>,
      ),
    );
    await click('Find mods');
    await click('Versions for Oak tools');
    await click('Review release 2.0');
    await click('Confirm install');
    expect(installMod.mock.calls[0]?.[0]).toBe(island.id);
    handoff.current = true;
    await act(async () => root.render(<h1>Task Hub</h1>));
    expect(props.calls.cancelPackageInstall).not.toHaveBeenCalled();
    await act(async () => pending.resolve(true));
    expect(installMod).toHaveBeenCalledTimes(1);
  }));
