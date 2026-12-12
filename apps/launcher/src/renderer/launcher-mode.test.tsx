import { expect, mock, test } from 'bun:test';
import type { Instance } from '@rezics/launcher-contract';
import { act, useState, type ComponentProps } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { withDesktop } from './desktop-test';

test('a Web handoff in offline mode contacts REZICS only after a one-link review choice', () =>
  withDesktop(async ({ root, click, text, network, button }) => {
    const { LauncherMode } = await import('./launcher-mode');
    const { ReleaseActivation } = await import('./release-activation');
    const unexpected = (): never => {
      throw new Error('Unexpected online request.');
    };
    const resolveReleaseActivation = mock(async () => {
      throw new Error('Fixture release unavailable.');
    });
    const api: ComponentProps<typeof ReleaseActivation>['api'] = {
      onReleaseActivation(listener) {
        listener({ subjectId: 'test', packageId: 'test.release', releaseId: '1', ticket: 'test' });
        return () => {};
      },
      resolveReleaseActivation,
      installReleaseActivation: unexpected,
      readInstalledOpenSourceRelease: unexpected,
      reviewOpenSourceRelease: unexpected,
      installOpenSourceRelease: unexpected,
      openOpenSourceCommit: unexpected,
      cancelPackageInstall: unexpected,
      onPackageInstallProgress: unexpected,
    };
    await network(false);
    await act(async () =>
      root.render(
        <LauncherMode api={{ openRezicsLibrary: unexpected }} development={false}>
          {() => <ReleaseActivation api={api} onInstalled={unexpected} openGame={unexpected} />}
        </LauncherMode>,
      ),
    );
    await click('Offline mode');
    expect(button('Review online')?.disabled).toBe(true);
    await network(true);
    expect(resolveReleaseActivation).not.toHaveBeenCalled();
    await click('Review online');
    expect(resolveReleaseActivation).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Fixture release unavailable');
  }));

test('offline visual novel settings retain the Subject without attempting a public lookup', () =>
  withDesktop(async ({ root, click, text }) => {
    const { LauncherMode } = await import('./launcher-mode');
    const { visualNovelFrontend } = await import('../plugins/visual-novel');
    const Panel = visualNovelFrontend.panels.settings.Component;
    const readLinkedVisualNovelSubject = mock(async () => null);
    const unexpected = (): never => {
      throw new Error('Unexpected game settings edit.');
    };
    const api: ComponentProps<typeof Panel>['api'] = {
      pickPath: unexpected,
      readVisualNovelSettings: async () => ({
        name: 'Tidepool',
        executable: 'Tidepool.exe',
        subjectId: 'existing-subject',
        revision: 'saved',
        metadata: null,
      }),
      updateVisualNovelSettings: unexpected,
      searchVisualNovelSubjects: unexpected,
      cancelVisualNovelSubjectSearch: unexpected,
      readLinkedVisualNovelSubject,
      onInstalledChanged: () => () => {},
    };
    await act(async () =>
      root.render(
        <LauncherMode api={{ openRezicsLibrary: unexpected }} development={false}>
          {() => (
            <Panel
              api={api}
              instance={{ id: 'local', name: 'Tidepool', kind: 'visual-novel' }}
              running={false}
              refresh={() => {}}
            />
          )}
        </LauncherMode>,
      ),
    );
    await click('Offline mode');
    expect(readLinkedVisualNovelSubject).not.toHaveBeenCalled();
    expect(text()).toContain('existing-subject');
    expect(text()).toContain('Save settings');
  }));

test('first launch remembers local play, switches to a mock account and survives disconnect and expiry', () =>
  withDesktop(async ({ root, window, button, click, network, text }) => {
    const { LauncherMode, useOfflineMode } = await import('./launcher-mode');
    const openRezicsLibrary = mock(async () => {});
    function Library() {
      const offline = useOfflineMode();
      const [draft, setDraft] = useState('');
      return (
        <>
          {offline ? 'Local games' : 'Online available'}
          <button onClick={() => setDraft('Unsaved draft')}>Edit</button>
          {draft}
        </>
      );
    }
    const launch = (key: number, development = true) =>
      act(async () =>
        root.render(
          <LauncherMode api={{ openRezicsLibrary }} development={development} key={key}>
            {(account) => (
              <>
                {account}
                <Library />
              </>
            )}
          </LauncherMode>,
        ),
      );

    await network(false);
    await launch(1);
    expect([...window.document.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
      'Sign in to REZICS',
      'Offline mode',
    ]);
    expect(text()).toContain('mock account');
    await click('Offline mode');
    expect(text()).toContain('Local games');
    await network(true);
    await launch(2);
    expect(text()).toContain('Local games');
    await click('Edit');
    await click('Sign in to REZICS');
    expect(text()).toContain('Mock account');
    expect(text()).toContain('Online available');
    await network(false);
    expect(text()).toContain('Local games');
    await network(true);
    expect(text()).toContain('Online available');
    await click('Expire session');
    expect(text()).toContain('Mock session expired');
    expect(text()).toContain('Local games');
    expect(text()).toContain('Unsaved draft');
    await click('Sign in to REZICS');
    await launch(3);
    await click('Sign out');
    expect(text()).toContain('Local games');
    await click('Sign in to REZICS');
    await launch(4, false);
    expect(button('Offline mode')).toBeDefined();
    expect(text()).not.toContain('mock account');
    expect(openRezicsLibrary).not.toHaveBeenCalled();
  }));

test('choosing offline immediately wins over a delayed external browser response', () =>
  withDesktop(async ({ root, click, text }) => {
    const { LauncherMode } = await import('./launcher-mode');
    const launch = Promise.withResolvers<void>();
    await act(async () =>
      root.render(
        <LauncherMode api={{ openRezicsLibrary: () => launch.promise }} development={false}>
          {(account) => <>{account}Local games</>}
        </LauncherMode>,
      ),
    );
    await click('Sign in to REZICS');
    await click('Offline mode');
    expect(text()).toContain('Local games');
    await act(async () => launch.resolve());
    expect(text()).toContain('Offline mode');
    expect(text()).not.toContain('REZICS web');
  }));

test('production Web access survives reload without asserting a desktop session or locking out offline play', () =>
  withDesktop(async ({ root, window, click, text }) => {
    const { LauncherMode } = await import('./launcher-mode');
    const openRezicsLibrary = mock(async () => {});
    openRezicsLibrary.mockRejectedValueOnce(new Error('Browser unavailable'));
    const launch = (key: number) =>
      act(async () =>
        root.render(
          <LauncherMode api={{ openRezicsLibrary }} development={false} key={key}>
            {(account) => <>{account}Local games</>}
          </LauncherMode>,
        ),
      );
    window.localStorage.setItem('rezics.launcher.mode', 'invalid');
    await launch(1);
    await click('Sign in to REZICS');
    expect(text()).toContain('Browser unavailable');
    await click('Offline mode');
    expect(text()).toContain('Local games');
    await click('Sign in to REZICS');
    expect(text()).toContain('REZICS web');
    await launch(2);
    expect(text()).toContain('REZICS web');
    expect(openRezicsLibrary).toHaveBeenCalledTimes(2);
    await click('Use offline mode');
    expect(text()).toContain('Local games');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('Unavailable');
      },
    });
    await launch(3);
    await click('Offline mode');
    expect(text()).toContain('Could not save this choice');
    expect(text()).toContain('Local games');
  }));

test('a prepared Minecraft installation opens its game panels and Overlay controls without background downloads', () =>
  withDesktop(async ({ root, click, text }) => {
    const { LauncherMode } = await import('./launcher-mode');
    const { bundledGamePanels } = await import('../plugins/builtin-plugins');
    const { OverlayControls, OverlayPreferencePanel } = await import('./overlay-controls');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const instance: Instance = {
      id: 'fabric',
      kind: 'minecraft',
      name: 'Sandbox',
      minecraft: { prepared: true, version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.14' },
    };
    const local: Partial<DesktopApi> = {
      minecraftAccounts: async () => ({ activeId: null, profiles: [], persistent: false }),
      readMinecraftSignIn: async () => ({ state: 'idle' }),
      onMinecraftSignInChanged: () => () => {},
      readMinecraftPreparation: async () => null,
      currentModrinthPack: async () => null,
      listInstalled: async () => [],
      readMinecraftModFolder: async () => ({ exists: true, files: [], duplicates: [] }),
      readMinecraftContent: async () => ({ exists: false, files: [] }),
      readMinecraftModels: async () => ({
        provider: {
          id: 'ysm',
          title: 'Yes Steve Model',
          modId: 'yes_steve_model',
          folder: 'config/yes_steve_model/custom',
          format: 'ysm',
        },
        exists: false,
        files: [],
        mods: [],
      }),
      onModFolderChanged: () => () => {},
      readLaunchReport: async () => null,
      onLaunchReportChanged: () => () => {},
      overlayPreferences: async () => ({ enabled: false, shortcut: 'ctrl-shift-space' }),
      onOverlayPreferences: () => () => {},
      overlayStatus: async () => ({ state: 'disabled', sessionId: 'session', shortcut: 'ctrl-shift-space' }),
      onOverlayStatus: () => () => {},
    };
    const unexpected = mock((name: string): never => {
      throw new Error('Unexpected background call to ' + name);
    });
    const api = new Proxy(local as DesktopApi, {
      get: (target, key) => Reflect.get(target, key) ?? (() => unexpected(String(key))),
    });
    const panels = bundledGamePanels(instance);
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <LauncherMode api={api} development>
            {() => (
              <>
                <OverlayPreferencePanel api={api} />
                <OverlayControls api={api} sessionId="session" />
                {panels.map(({ id, Component }) => (
                  <Component
                    key={id}
                    api={api}
                    instance={instance}
                    running={false}
                    sessionActive={false}
                    preparation={undefined}
                    openInstance={() => {}}
                    openArchive={() => {}}
                    refresh={() => {}}
                    selectPanel={() => {}}
                    resolveLaunchIssue={async () => {}}
                  />
                ))}
              </>
            )}
          </LauncherMode>
        </LoadingFeedbackProvider>,
      ),
    );
    await click('Offline mode');
    expect(text()).toContain('Start Overlay with games');
    expect(text()).toContain('Overlay is off');
    expect(text()).toContain('Installed mods');
    expect(text()).toContain('Import JAR');
    expect(text()).toContain('Instance settings');
    expect(unexpected).not.toHaveBeenCalled();
  }));

test('local Overlay management and Minecraft defaults work offline without querying a provider', () =>
  withDesktop(async ({ root, click, text, network }) => {
    const { LauncherMode } = await import('./launcher-mode');
    const { MinecraftSelectionFields } = await import('./minecraft-versions');
    const { Packages } = await import('./packages');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const readVersions = mock(async () => []);
    const listPackages = mock(async () => ({ items: [], nextCursor: null }));
    const listOverlayExtensions = mock(async () => []);
    const packages = {
      listOverlayExtensions,
      listPackages,
      onExtensionsChanged: () => () => {},
    } as unknown as ComponentProps<typeof Packages>['api'];
    const api = {
      openRezicsLibrary: async () => {},
      listMinecraftVersions: readVersions,
      listForgeVersions: readVersions,
      listFabricVersions: readVersions,
      listNeoForgeVersions: readVersions,
    };
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <LauncherMode api={api} development>
            {() => (
              <>
                <Packages api={packages} />
                <MinecraftSelectionFields
                  api={api}
                  id="test"
                  value={{ version: '1.21.1', loader: 'fabric', loaderVersion: '0.16.14' }}
                  disabled={false}
                  change={() => {}}
                />
              </>
            )}
          </LauncherMode>
        </LoadingFeedbackProvider>,
      ),
    );
    await click('Offline mode');
    expect(listOverlayExtensions).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Installed Overlay panels');
    expect(text()).toContain('No Overlay panels installed yet.');
    expect(readVersions).not.toHaveBeenCalled();
    expect(listPackages).not.toHaveBeenCalled();
    expect(text()).toContain('1.21.1');
    expect(text()).toContain('0.16.14');
    await click('Load online versions');
    expect(readVersions).toHaveBeenCalledTimes(2);
    expect(listPackages).not.toHaveBeenCalled();
    await click('Browse Overlay panels online');
    expect(listPackages).toHaveBeenCalledTimes(1);
    await network(false);
    await network(true);
    expect(readVersions).toHaveBeenCalledTimes(2);
    expect(listPackages).toHaveBeenCalledTimes(1);
  }));
