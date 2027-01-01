import { expect, mock, test } from 'bun:test';
import type { Instance } from '@rezics/launcher-contract';
import { act, useState, type ComponentProps } from 'react';
import type { DeviceState, RezicsDeviceApi } from '../shared/rezics-device';
import type { DesktopApi } from '../shared/desktop';
import { withDesktop } from './desktop-test';

test('a Web handoff in offline mode contacts REZICS only after a one-link review choice', () =>
  withDesktop(async ({ root, click, text, network, button }) => {
    const { LibraryMode } = await import('./library-mode');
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
        <LibraryMode api={{ openRezicsLibrary: unexpected }} development={false}>
          {() => <ReleaseActivation api={api} onInstalled={unexpected} openGame={unexpected} />}
        </LibraryMode>,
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

test('a catalogue handoff lets the player choose a second exact local copy without online review', () =>
  withDesktop(async ({ root, window, text, network }) => {
    const { ReleaseActivation } = await import('./release-activation');
    const subjectId = '781f9d29-d3f0-4e52-8555-b7f3c9b48c65';
    const instances: Instance[] = [
      { id: 'store-a', name: 'Harbour', kind: 'local', subjectId },
      { id: 'store-b', name: 'Harbour', kind: 'local', subjectId },
      { id: 'other-release', name: 'Harbour', kind: 'local', subjectId: '781f9d29-d3f0-4e52-8555-b7f3c9b48c66' },
    ];
    const unexpected = (): never => {
      throw new Error('Unexpected release request.');
    };
    const api: ComponentProps<typeof ReleaseActivation>['api'] = {
      onReleaseActivation(listener) {
        listener({ kind: 'copies', subjectId });
        return () => {};
      },
      resolveReleaseActivation: unexpected,
      installReleaseActivation: unexpected,
      readInstalledOpenSourceRelease: unexpected,
      reviewOpenSourceRelease: unexpected,
      installOpenSourceRelease: unexpected,
      openOpenSourceCommit: unexpected,
      cancelPackageInstall: unexpected,
      onPackageInstallProgress: unexpected,
    };
    const openGame = mock((_game: Instance) => {});
    await network(false);
    await act(async () =>
      root.render(<ReleaseActivation api={api} instances={instances} openGame={openGame} onInstalled={unexpected} />),
    );
    expect(openGame).not.toHaveBeenCalled();
    expect(text()).toContain('store-a');
    expect(text()).not.toContain('other-release');
    const second = [...window.document.querySelectorAll('button')].find((node) =>
      node.textContent?.includes('store-b'),
    );
    if (!second) throw new Error('Missing second local copy.');
    await act(async () => second.click());
    expect(openGame).toHaveBeenCalledWith(instances[1]!);
  }));

test('offline visual novel settings retain the Subject without attempting a public lookup', () =>
  withDesktop(async ({ root, click, text }) => {
    const { LibraryMode } = await import('./library-mode');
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
        installSource: { platform: 'custom', platformId: '018943aa-abcd-4abc-9abc-0123456789ad', title: 'Harbour' },
        executable: 'Tidepool.exe',
        subjectId: 'existing-subject',
        revision: 'saved',
        metadata: null,
      }),
      updateVisualNovelSettings: unexpected,
      searchInstallGames: unexpected,
      searchInstallPlatforms: unexpected,
      searchVisualNovelSubjects: unexpected,
      cancelVisualNovelSubjectSearch: unexpected,
      readLinkedVisualNovelSubject,
      onInstalledChanged: () => () => {},
    };
    await act(async () =>
      root.render(
        <LibraryMode api={{ openRezicsLibrary: unexpected }} development={false}>
          {() => (
            <Panel
              api={api}
              instance={{ id: 'local', name: 'Tidepool', kind: 'visual-novel' }}
              running={false}
              refresh={() => {}}
            />
          )}
        </LibraryMode>,
      ),
    );
    await click('Offline mode');
    expect(readLinkedVisualNovelSubject).not.toHaveBeenCalled();
    expect(text()).toContain('existing-subject');
    expect(text()).toContain('Harbour');
    await click('Clear platform');
    expect(text()).toContain('Go online to choose a platform by name.');
    expect(text()).not.toContain('Find platform');
    expect(text()).toContain('Save settings');
  }));

test('first launch remembers local play, switches to a mock account and survives disconnect and expiry', () =>
  withDesktop(async ({ root, window, button, click, network, text }) => {
    const { LibraryMode, useOfflineMode } = await import('./library-mode');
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
          <LibraryMode api={{ openRezicsLibrary }} development={development} key={key}>
            {(account) => (
              <>
                {account}
                <Library />
              </>
            )}
          </LibraryMode>,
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

function deviceFixture() {
  const approval = Promise.withResolvers<void>();
  let state: DeviceState = { connected: false };
  let changed = () => {};
  const api = {
    async readRezicsDevice() {
      return state;
    },
    onRezicsDeviceChanged(listener: () => void) {
      changed = listener;
      return () => {
        changed = () => {};
      };
    },
    async setRezicsConnected(value: boolean) {
      state = { ...state, connected: value && !!state.account };
      changed();
    },
    signInRezicsDevice: mock<RezicsDeviceApi['signInRezicsDevice']>(async (_id, request) => {
      state = { connected: false, offer: { userCode: 'TEST-1234', verificationUri: 'https://auth.rezics.com/device' } };
      changed();
      await approval.promise;
      if (!state.offer) return;
      state = {
        connected: false,
        account: { id: 'player', name: request.name, remembered: request.remember, scopes: request.scopes },
      };
      changed();
    }),
    openRezicsVerification: mock(async (_id: string) => {}),
    cancelRezicsSignIn: mock(async (_id: string) => {
      state = { connected: false };
      changed();
    }),
    signOutRezicsDevice: mock(async (_revoke: boolean) => {
      state = { connected: false };
      changed();
    }),
  } satisfies RezicsDeviceApi;
  return { api, approval };
}

test('named device consent defaults to a temporary shelf read, and offline mode detaches the account', () =>
  withDesktop(async ({ root, click, text, input, network }) => {
    const { LibraryMode, useDeviceAccount } = await import('./library-mode');
    const { api, approval } = deviceFixture();
    function Identity() {
      return <span>{useDeviceAccount() ?? 'Local games'}</span>;
    }
    await act(async () =>
      root.render(
        <LibraryMode api={{ openRezicsLibrary: async () => {} }} device={api} development={false}>
          {(account) => (
            <>
              {account}
              <Identity />
            </>
          )}
        </LibraryMode>,
      ),
    );
    await click('Sign in to REZICS');
    expect(api.signInRezicsDevice).not.toHaveBeenCalled();
    await input('device-name', 'Living room');
    await click('Request sign-in code');
    const id = api.signInRezicsDevice.mock.calls[0]![0];
    expect(api.signInRezicsDevice).toHaveBeenCalledWith(id, {
      name: 'Living room',
      remember: false,
      scopes: ['library_entry:list', 'progress_session:list'],
    });
    expect(text()).toContain('TEST-1234');
    await click('Open verification page');
    expect(api.openRezicsVerification).toHaveBeenCalledWith(id);
    await act(async () => approval.resolve());
    expect(text()).toContain('player');
    await network(false);
    expect(text()).toContain('Local games');
    await network(true);
    expect(text()).toContain('player');
    await click('Manage device');
    expect(text()).toContain('Living room');
    await click('Sign out and revoke');
    expect(api.signOutRezicsDevice).toHaveBeenCalledWith(true);
    expect(text()).toContain('Local games');
  }));

test('resource edits and team discovery request separate access and cancelled approvals stay disconnected', () =>
  withDesktop(async ({ root, window, click, button, text }) => {
    const { LibraryMode } = await import('./library-mode');
    const { api, approval } = deviceFixture();
    await act(async () =>
      root.render(
        <LibraryMode api={{ openRezicsLibrary: async () => {} }} device={api} development={false}>
          {(account) => <>{account}Local games</>}
        </LibraryMode>,
      ),
    );
    await click('Sign in to REZICS');
    const toggle = (label: string) => {
      const row = [...window.document.querySelectorAll('label')].find((item) => item.textContent.trim() === label);
      return act(async () => row!.querySelector<import('happy-dom').HTMLElement>('[role="checkbox"]')!.click());
    };
    await toggle('Read Library shelves and progress');
    await toggle('Create, edit or delete personal and team resources');
    expect(button('Request sign-in code')?.disabled).toBe(true);
    expect(text()).toContain(
      'Also select the permissions needed to review these changes: Read personal and team resources',
    );
    await toggle('Read personal and team resources');
    await click('Request sign-in code');
    expect(api.signInRezicsDevice.mock.calls[0]![1].scopes.toSorted()).toEqual([
      'library_resource:read',
      'library_resource:write',
    ]);
    await click('Cancel sign-in');
    expect(api.cancelRezicsSignIn).toHaveBeenCalledWith(api.signInRezicsDevice.mock.calls[0]![0]);
    await click('Sign in to REZICS');
    await toggle('Read Library shelves and progress');
    await toggle('Read account information to list my teams');
    await click('Request sign-in code');
    expect(api.signInRezicsDevice.mock.calls[1]![1].scopes).toEqual(['account:read']);
    await click('Cancel sign-in');
    await click('Offline mode');
    await act(async () => approval.resolve());
    expect(text()).toContain('Local games');
    expect(text()).not.toContain('TEST-1234');
    expect(text()).not.toContain('REZICS device');
  }));

test('production Web access survives reload without asserting a desktop session or locking out offline play', () =>
  withDesktop(async ({ root, window, click, text }) => {
    const { LibraryMode } = await import('./library-mode');
    const { api } = deviceFixture();
    const openRezicsLibrary = mock(async () => {});
    openRezicsLibrary.mockRejectedValueOnce(new Error('Browser unavailable'));
    const launch = (key: number) =>
      act(async () =>
        root.render(
          <LibraryMode api={{ openRezicsLibrary }} device={api} development={false} key={key}>
            {(account) => <>{account}Local games</>}
          </LibraryMode>,
        ),
      );
    window.localStorage.setItem('rezics.library.mode', 'invalid');
    await launch(1);
    await click('Sign in to REZICS');
    await click('Use browser only');
    expect(text()).toContain('Browser unavailable');
    await click('Close');
    await click('Offline mode');
    expect(text()).toContain('Local games');
    await click('Sign in to REZICS');
    await click('Use browser only');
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
    const { LibraryMode } = await import('./library-mode');
    const { bundledGamePanels } = await import('../plugins/builtin-plugins');
    const { OverlayControls, OverlayPreferencePanel, useOverlayStatus } = await import('./overlay-controls');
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
      readMinecraftDownloadSource: async () => 'official',
      onMinecraftDownloadSourceChanged: () => () => {},
      readMinecraftLaunchProfiles: async () => ({ state: 'ready' }),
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
    function ActiveOverlay() {
      return <OverlayControls api={api} sessionId="session" status={useOverlayStatus(api, 'session')} />;
    }
    const panels = bundledGamePanels(instance);
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <LibraryMode api={api} development>
            {() => (
              <>
                <OverlayPreferencePanel api={api} />
                <ActiveOverlay />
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
          </LibraryMode>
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
    const { LibraryMode } = await import('./library-mode');
    const { MinecraftSelectionFields } = await import('../plugins/minecraft/versions');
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
          <LibraryMode api={api} development>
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
          </LibraryMode>
        </LoadingFeedbackProvider>,
      ),
    );
    await click('Offline mode');
    expect(listOverlayExtensions).toHaveBeenCalledTimes(1);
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
