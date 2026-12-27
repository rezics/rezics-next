import { expect, mock, test } from 'bun:test';
import {
  bundledSurfaces,
  type Instance,
  type WorkbenchContext,
  type WorkbenchSurface,
} from '@rezics/launcher-contract';
import { act } from 'react';
import { withDesktop } from './desktop-test';
import type { composeGameSurfaces } from './surface-host';

type Host = Parameters<typeof composeGameSurfaces>[1];

const local: Instance = { id: 'local', name: 'Test', kind: 'local' };
const minecraft: Instance = {
  id: 'mc',
  name: 'Game',
  kind: 'minecraft',
  minecraft: { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.14', prepared: true },
};
const novel: Instance = { id: 'vn', name: 'Story', kind: 'visual-novel' };
const base = [
  { id: 'overview', label: 'Overview', content: <p>Old overview</p> },
  { id: 'mods', label: 'Mods', content: <p>Complete manager</p> },
  { id: 'saves', label: 'Saves', content: <p>Save controls</p> },
  { id: 'settings', label: 'Settings', content: <p>Settings</p> },
];

function host(instance: Instance, surfaces: WorkbenchSurface[], overrides: Partial<Host['api']> = {}): Host {
  const context: WorkbenchContext = {
    commands: [{ extension: 'test.one', id: 'test.one/help', title: 'Check installation' }],
    games: [],
    views: [],
    loaders: [],
    libraries: [],
    surfaces: [...bundledSurfaces.filter((item) => item.game === 'rezics.' + instance.kind), ...surfaces],
  };
  const api = {
    workbenchContext: async () => context,
    onExtensionsChanged: () => () => {},
    ...overrides,
  } as Host['api'];
  return {
    instance,
    context,
    api,
    running: false,
    sessionActive: false,
    preparation: undefined,
    selectPanel: mock(() => {}),
  };
}

const first: WorkbenchSurface = {
  slot: 'saves',
  mode: 'replace',
  title: 'History',
  id: 'test.one/view',
  extension: 'test.one',
  game: 'rezics.local',
  blocks: [
    { kind: 'text', text: '<button>Note</button>' },
    { kind: 'command', command: 'help' },
    { kind: 'open', slot: 'settings' },
  ],
};
const second: WorkbenchSurface = {
  ...first,
  extension: 'test.two',
  id: 'test.two/view',
  blocks: [{ kind: 'default' }, { kind: 'text', text: 'Extra controls' }],
};
const tip: WorkbenchSurface = {
  ...first,
  mode: 'extend',
  id: 'test.one/tip',
  blocks: [{ kind: 'text', text: 'Save tip' }],
};

test('identical view titles stay distinct, scope to one game and safely recover during use', () =>
  withDesktop(async ({ root, text, window, click, button }) => {
    const { composeGameSurfaces } = await import('./surface-host');
    const runWorkbenchCommand = mock(async () => '<b>Checked</b>');
    const original = host(local, [second, first, tip], { runWorkbenchCommand });
    const render = (options: Host) =>
      act(async () =>
        root.render(composeGameSurfaces(base, options).find((section) => section.id === 'saves')!.content),
      );
    async function choose(id: string) {
      await click('Saves view');
      const options = [...window.document.querySelectorAll<import('happy-dom').HTMLElement>('[role="option"]')];
      const choice = options.find((option) => option.textContent.includes(id));
      expect(choice).toBeDefined();
      await act(async () => choice!.click());
    }
    await render(original);
    expect(text()).toContain('Save controls');
    expect(text()).toContain('Save tip');
    await choose(second.id);
    expect(text()).toContain('Save controls');
    expect(text()).toContain('Extra controls');
    await choose(first.id);
    expect(text()).not.toContain('Save controls');
    expect(text()).toContain('<button>Note</button>');
    expect(button('Note')).toBeUndefined();
    expect(text()).toContain('Save tip');
    expect(runWorkbenchCommand).not.toHaveBeenCalled();
    await click('Run command');
    expect(runWorkbenchCommand).toHaveBeenCalledWith({ command: 'test.one/help', instanceId: 'local', argument: '' });
    expect(text()).toContain('<b>Checked</b>');
    await click('Edit settings');
    expect(original.selectPanel).toHaveBeenCalledWith('settings', 'game-panel-settings');
    await render({ ...original, focusId: 'saves-heading' });
    expect(text()).toContain('Save controls');
    await render({ ...original, instance: { ...local, id: 'another' } });
    expect(text()).toContain('Save controls');
    await render(original);
    expect(text()).toContain('<button>Note</button>');
    await render(host(local, []));
    expect(text()).toContain('Selected view unavailable');
    expect(text()).toContain('Save controls');
    expect(text()).not.toContain('Save tip');
    expect(button('Run command')).toBeUndefined();
    await click('Restore default');
    await render(original);
    expect(text()).toContain('Save controls');
    expect(text()).not.toContain('<button>Note</button>');
  }));

test('public Minecraft and novel overview widgets invoke the host and keep game locks', () =>
  withDesktop(async ({ root, text, button, click }) => {
    const { composeGameSurfaces } = await import('./surface-host');
    const start = mock(async () => {
      throw new Error('Waiting for game');
    });
    const mc = host(minecraft, [], {
      minecraftAccounts: async () => ({ profiles: [], activeId: null, persistent: false }),
      readMinecraftSignIn: async () => ({ state: 'idle' }),
      onMinecraftSignInChanged: () => () => {},
      startMinecraftPreparation: start,
      readMinecraftPreparation: async () => null,
      readMinecraftDownloadSource: async () => 'official',
      onMinecraftDownloadSourceChanged: () => () => {},
      readMinecraftLaunchProfiles: async () => ({ state: 'ready' }),
      onLaunchReportChanged: () => () => {},
    });
    const render = (options: Host) => act(async () => root.render(composeGameSurfaces(base, options)[0]!.content));
    await render({ ...mc, running: true });
    expect(button('Verify and repair')?.disabled).toBe(true);
    expect(text()).toContain('Minecraft accounts');
    expect(text()).not.toContain('Old overview');
    await render(mc);
    await click('Verify and repair');
    expect(start).toHaveBeenCalledWith('mc', 'repair');
    expect(text()).toContain('Waiting for game');
    const vn = host(novel, [], {
      readVisualNovelSettings: async () => ({
        name: 'Story',
        revision: '1',
        executable: 'Game.exe',
        metadata: { engine: 'renpy', title: 'Story' },
      }),
      onInstalledChanged: () => () => {},
    });
    await render(vn);
    expect(text()).toContain('Ren’Py detected');
    await click('Edit settings');
    expect(vn.selectPanel).toHaveBeenCalledWith('settings', 'game-panel-settings');
    expect(text()).not.toContain('Minecraft accounts');
  }));

test('a chosen local mod widget reuses the host revision, lock and manual file action', () =>
  withDesktop(async ({ root, click, button, window, text }) => {
    const { composeGameSurfaces } = await import('./surface-host');
    const files: WorkbenchSurface = {
      ...first,
      slot: 'mods',
      game: 'rezics.minecraft',
      title: 'Files',
      blocks: [{ kind: 'widget', id: 'minecraft.mod-files' }],
    };
    const update = mock(async () => ({ name: 'local.jar.disabled', enabled: false, revision: 'after' }));
    const options = host(minecraft, [files], {
      readMinecraftModFolder: async () => ({
        exists: true,
        duplicates: [],
        files: [{ name: 'local.jar', revision: 'digest', status: 'unknown', owner: 'manual', state: 'active' }],
      }),
      onModFolderChanged: () => () => {},
      setMinecraftManualModEnabled: update,
    });
    const render = (sessionActive: boolean) =>
      act(async () => root.render(composeGameSurfaces(base, { ...options, sessionActive })[1]!.content));
    await render(true);
    await click('Mods view');
    const choices = window.document.querySelectorAll<import('happy-dom').HTMLElement>('[role="option"]');
    await act(async () => choices[1]!.click());
    expect(text()).toContain('Mods folder');
    expect(button('Disable local.jar')?.disabled).toBe(true);
    await render(false);
    await click('Disable local.jar');
    expect(update).toHaveBeenCalledWith('mc', 'local.jar', false, 'digest');
    await click('Restore default Mods view');
    expect(window.document.activeElement).toBe(button('Mods view')!);
    expect(text()).toContain('Complete manager');
  }));

test('downloads combine a chosen replacement and an extension, then recover when the extension disappears', () =>
  withDesktop(async ({ root, text, click, window }) => {
    const { DownloadsSurface } = await import('./surface-host');
    let reload = () => {};
    let active = true;
    const banner: WorkbenchSurface = {
      id: 'example.downloads/help',
      title: 'Offline',
      extension: 'example.downloads',
      mode: 'extend',
      slot: 'downloads',
      blocks: [{ kind: 'text', text: 'Finish before disconnecting.' }],
    };
    const view: WorkbenchSurface = {
      ...banner,
      id: 'example.downloads/view',
      mode: 'replace',
      blocks: [{ kind: 'text', text: 'On the road' }],
    };
    const api = {
      workbenchContext: async () => host(local, active ? [banner, view] : []).context!,
      onExtensionsChanged: (callback: () => void) => {
        reload = callback;
        return () => {};
      },
      runWorkbenchCommand: async () => '',
    };
    await act(async () => root.render(<DownloadsSurface api={api}>Active downloads</DownloadsSurface>));
    expect(text()).toContain('Active downloads');
    expect(text()).toContain('Finish before disconnecting.');
    await click('Downloads view');
    const choices = window.document.querySelectorAll<import('happy-dom').HTMLElement>('[role="option"]');
    await act(async () => choices[1]!.click());
    expect(text()).not.toContain('Active downloads');
    expect(text()).toContain('On the road');
    expect(text()).toContain('Finish before disconnecting.');
    active = false;
    await act(async () => reload());
    expect(text()).not.toContain('On the road');
    expect(text()).toContain('Active downloads');
    expect(text()).not.toContain('Finish before disconnecting.');
  }));

test('online layout changes preserve a single host challenge, and global commands never receive shelf data', () =>
  withDesktop(async ({ root, text, click, window, button }) => {
    const { OnlineSurface } = await import('./surface-host');
    const { RezicsShelf } = await import('./rezics-shelf');
    let active = true;
    let reload = () => {};
    const view: WorkbenchSurface = {
      extension: 'test.one',
      id: 'test.one/travel',
      slot: 'online',
      title: 'Travel',
      mode: 'replace',
      blocks: [
        { kind: 'text', text: 'First, check your installations.' },
        { kind: 'default' },
        { kind: 'command', command: 'help' },
      ],
    };
    const extra: WorkbenchSurface = {
      ...view,
      id: 'test.one/after',
      title: 'Reminder',
      mode: 'extend',
      blocks: [{ kind: 'text', text: 'Travel light.' }],
    };
    const download: WorkbenchSurface = {
      ...extra,
      id: 'test.one/queue',
      slot: 'downloads',
      blocks: [{ kind: 'text', text: 'Downloads only.' }],
    };
    const runWorkbenchCommand = mock<Host['api']['runWorkbenchCommand']>(async () => 'Ready');
    const api = {
      workbenchContext: mock(async () => host(local, active ? [view, extra, download] : []).context!),
      onExtensionsChanged: (callback: () => void) => {
        reload = callback;
        return () => {};
      },
      runWorkbenchCommand,
    };
    const page = Promise.withResolvers<import('../shared/rezics-shelf').ShelfPage>();
    const shelf = {
      beginRezicsShelf: mock(async (_id: string) => ({
        status: 'waiting' as const,
        userCode: 'TEST-1234',
        verificationUri: 'https://auth.rezics.com/device',
      })),
      finishRezicsShelf: mock(async () => page.promise),
      openRezicsShelfVerification: mock(async () => {}),
      cancelRezicsShelf: mock(async (_id: string) => {}),
    };
    const onlineKey = 'rezics.launcher.surface.' + JSON.stringify([null, 'online']);
    const downloadsKey = 'rezics.launcher.surface.' + JSON.stringify([null, 'downloads']);
    window.localStorage.setItem(downloadsKey, 'test.downloads/view');
    await act(async () =>
      root.render(
        <OnlineSurface api={api}>
          <RezicsShelf api={shelf} instances={[]} openGame={() => {}} />
        </OnlineSurface>,
      ),
    );
    expect(api.workbenchContext).toHaveBeenCalledWith();
    expect(text()).toContain('Travel light.');
    expect(text()).not.toContain('Downloads only.');
    expect(text()).not.toContain('First, check');
    expect(shelf.beginRezicsShelf).not.toHaveBeenCalled();
    await click('Request access');
    const challenge = window.document.querySelector('code');
    expect(challenge?.textContent).toBe('TEST-1234');
    await click('REZICS online view');
    const options = window.document.querySelectorAll<import('happy-dom').HTMLElement>('[role="option"]');
    await act(async () => options[1]!.click());
    expect(window.localStorage.getItem(onlineKey)).toBe(view.id);
    expect(window.document.querySelector('code') === challenge).toBe(true);
    expect(window.document.querySelectorAll('[aria-label="Verify shelf access"]')).toHaveLength(1);
    expect(text().indexOf('First, check')).toBeLessThan(text().indexOf('TEST-1234'));
    expect(text()).toContain('First, check');
    expect(text().indexOf('Check installation')).toBeGreaterThan(text().indexOf('TEST-1234'));
    expect(runWorkbenchCommand).not.toHaveBeenCalled();
    await click('Run command');
    expect(runWorkbenchCommand).toHaveBeenCalledWith({ command: 'test.one/help', argument: '' });
    active = false;
    await act(async () => reload());
    expect(text()).toContain('Selected view unavailable');
    expect(text()).not.toContain('Travel light.');
    expect(button('Run command')).toBeUndefined();
    expect(window.document.querySelector('code') === challenge).toBe(true);
    expect(shelf.cancelRezicsShelf).not.toHaveBeenCalled();
    expect(shelf.openRezicsShelfVerification).not.toHaveBeenCalled();
    active = true;
    await act(async () => reload());
    expect(text()).toContain('First, check');
    await act(async () =>
      page.resolve({
        status: 'ready',
        entries: [{ subjectId: 'local', title: 'Private title', installationIds: [] }],
        hasNext: false,
      }),
    );
    expect(text()).toContain('Private title');
    await click('Run command');
    expect(runWorkbenchCommand.mock.calls).toEqual([
      [{ command: 'test.one/help', argument: '' }],
      [{ command: 'test.one/help', argument: '' }],
    ]);
    await click('Restore default');
    expect(text()).toContain('Private title');
    expect(text()).not.toContain('First, check');
    expect(text()).toContain('Travel light.');
    expect(window.localStorage.getItem(downloadsKey)).toBe('test.downloads/view');
    expect(window.localStorage.getItem(onlineKey)).toBeNull();
    expect(shelf.beginRezicsShelf).toHaveBeenCalledTimes(1);
    expect(shelf.cancelRezicsShelf).not.toHaveBeenCalled();
    await act(async () => root.render(null));
    expect(shelf.cancelRezicsShelf).toHaveBeenCalledWith(shelf.beginRezicsShelf.mock.calls[0]![0]);
  }));

test('replacing an imported game’s loaders leaves its other contributions accessible', () =>
  withDesktop(async ({ root, click, text, window, button }) => {
    const { composeGameSurfaces } = await import('./surface-host');
    const options = host(local, [{ ...first, slot: 'mods', blocks: [{ kind: 'open', slot: 'saves' }] }], {
      onModFolderChanged: () => () => {},
    });
    const context = options.context!;
    context.loaders = [
      { id: 'game.tools/files', title: 'Game loader', extension: 'game.tools', directory: 'Mods', strategy: 'rename' },
    ];
    context.views = [
      { id: 'game.tools/guide', extension: 'game.tools', title: 'Walkthrough', location: 'game', text: 'Chapter 1' },
    ];
    const section = { id: 'workbench', label: 'Game extensions', content: null };
    await act(async () => root.render(composeGameSurfaces([section, base[2]!], options)[0]!.content));
    expect(button('Manage mods with Game loader')).toBeDefined();
    await click('Mods view');
    const choices = window.document.querySelectorAll<import('happy-dom').HTMLElement>('[role="option"]');
    await act(async () => choices[1]!.click());
    expect(button('Manage mods with Game loader')).toBeUndefined();
    expect(text()).toContain('Chapter 1');
    expect(text()).toContain('Check installation');
    await click('Open Saves');
    expect(options.selectPanel).toHaveBeenCalledWith('saves', 'game-panel-saves');
    await click('Restore default');
    expect(button('Manage mods with Game loader')).toBeDefined();
  }));

test('compact backup history follows only the selected installation and can return to full recovery', () =>
  withDesktop(async ({ root, click, text, window }) => {
    const { composeGameSurfaces } = await import('./surface-host');
    let notify = (_id: string) => {};
    const history = mock(async (_id: string) => ({
      issues: [],
      snapshots: [
        { id: '1', label: 'Chapter 1', pinned: true, createdAt: '2025-06-01T12:00:00Z', files: 3, bytes: 42 },
      ],
    }));
    const options = host(
      novel,
      [{ ...first, game: 'rezics.visual-novel', blocks: [{ kind: 'widget', id: 'saves.history' }] }],
      {
        readSnapshotHistory: history,
        onSaveHistoryChanged: (callback) => {
          notify = callback;
          return () => {};
        },
      },
    );
    await act(async () => root.render(composeGameSurfaces(base, options)[2]!.content));
    expect(history).not.toHaveBeenCalled();
    await click('Saves view');
    const choices = window.document.querySelectorAll<import('happy-dom').HTMLElement>('[role="option"]');
    await act(async () => choices[1]!.click());
    expect(history).toHaveBeenCalledWith('vn');
    expect(text()).toContain('Chapter 1');
    expect(text()).toContain('Pinned');
    await act(async () => notify('other'));
    expect(history).toHaveBeenCalledTimes(1);
    history.mockResolvedValueOnce({ issues: [], snapshots: [] });
    await act(async () => notify('vn'));
    expect(text()).toContain('No readable backups yet.');
    await click('Restore default');
    expect(text()).toContain('Save controls');
  }));
