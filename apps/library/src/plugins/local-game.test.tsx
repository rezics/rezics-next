import { expect, mock, test } from 'bun:test';
import type {
  Instance,
  LocalGameSettings,
  LocalGameSettingsPatch,
  LocalSaveSuggestion,
  ProviderSaveSelection,
} from '@rezics/launcher-contract';
import { act } from 'react';
import { withDesktop } from '../renderer/desktop-test';

const game: Instance = { id: 'game-local', kind: 'local', name: 'Orbit' };
const settings: LocalGameSettings = {
  name: game.name,
  executable: '/Orbit/play.exe',
  workingDirectory: '/Orbit',
  defaultWorkingDirectory: true,
  saveDirectory: '/Orbit/saves',
  defaultSaveDirectory: true,
  launchArguments: [],
  issues: {},
  revision: 'b'.repeat(64),
};

const suggestion: LocalSaveSuggestion = {
  engine: 'RPG Maker MZ',
  evidence: ['js/rmmz_core.js', 'data/System.json'],
  fileCount: 2,
  selection: { instanceId: game.id, game: 'rezics.local', directory: 'save', evidenceRevision: 'a'.repeat(64) },
};

function desktop() {
  let current = settings;
  let notify = () => {};
  const review = {
    ...suggestion.selection,
    current: settings.saveDirectory,
    proposed: '/Orbit/save',
    revision: 'reviewed',
  };
  const api = {
    previewProviderSave: mock(async (_selection: ProviderSaveSelection) => review),
    applyProviderSave: mock(async (_revision: string) => {
      current = { ...settings, defaultSaveDirectory: false, saveDirectory: review.proposed, revision: 'd'.repeat(64) };
      return review;
    }),
    searchInstallGames: mock(async (_text: string) => ({ matches: [], next: null })),
    searchInstallPlatforms: mock(async (_text: string, _cursor?: string) => ({
      matches: [{ id: '018943aa-abcd-4abc-9abc-0123456789ad', title: 'Harbour' }],
      next: null as string | null,
    })),
    readLocalGameSettings: mock(async () => current),
    reviewLocalGameLocations: mock(async () => ({
      revision: 'reviewed-paths',
      executable: '/Moved/play.exe',
      workingDirectory: '/Moved',
      saveDirectory: '/Moved/saves',
      saveAvailable: true,
    })),
    updateLocalGameSettings: mock(
      async (_id: string, patch: LocalGameSettingsPatch, _revision: string, _locations?: string) => {
        const { installSource, subjectId, ...fields } = patch;
        current = {
          ...current,
          ...fields,
          ...(installSource && { installSource }),
          ...(subjectId && { subjectId }),
          workingDirectory: current.workingDirectory,
          saveDirectory: current.saveDirectory,
          revision: 'c'.repeat(64),
        };
        if (installSource === null) delete current.installSource;
        if (subjectId === null) delete current.subjectId;
        return game;
      },
    ),
    onInstalledChanged: (listener: () => void) => {
      notify = listener;
      return () => {
        notify = () => {};
      };
    },
    pickPath: mock(async () => '/Moved/play.exe'),
    openInstanceFolder: mock(async () => {}),
  };
  return {
    api,
    instance: game,
    running: false,
    selectPanel: mock(() => {}),
    refresh: mock(() => {}),
    resolveLaunchIssue: mock(async () => {}),
    change: (next: LocalGameSettings) => {
      current = next;
      notify();
    },
  };
}

test('Overview checks the game again, opens the saved folder by ID and leads to repair', () =>
  withDesktop(async ({ root, click, button, text }) => {
    const { localGameFrontend } = await import('./local-game');
    const Overview = localGameFrontend.panels.overview.Component;
    const props = desktop();
    props.change({ ...settings, saveSuggestion: suggestion });
    await act(async () => root.render(<Overview {...props} />));
    expect(text()).toContain('Review detected RPG Maker MZ saves in Settings.');
    expect(text()).toContain('Launch files available');
    expect(text()).toContain(settings.saveDirectory);
    await click('Open working folder');
    expect(props.api.openInstanceFolder).toHaveBeenCalledWith(game.id);
    props.api.readLocalGameSettings.mockResolvedValueOnce({
      ...settings,
      issues: { executable: 'Game missing', workingDirectory: 'Folder missing' },
    });
    await click('Check again');
    expect(text()).toContain('Game missing');
    expect(button('Open working folder')?.disabled).toBe(true);
    await click('Locate game');
    expect(props.selectPanel).toHaveBeenCalledWith('settings', 'local-settings-heading');
  }));

test('an optional public lookup sends just typed text and saves the selected platform on this installation', () =>
  withDesktop(async ({ root, click, input, text }) => {
    const { localGameFrontend } = await import('./local-game');
    const Panel = localGameFrontend.panels.settings.Component;
    const props = desktop();
    props.api.readLocalGameSettings.mockResolvedValueOnce({ ...settings, installSource: { platform: 'other' } });
    props.api.searchInstallPlatforms.mockImplementation(async (_query, cursor) =>
      cursor
        ? { matches: [{ id: '018943aa-abcd-4abc-9abc-0123456789ad', title: 'Harbour' }], next: null }
        : {
            matches: Array.from({ length: 8 }, (_, i) => ({
              id: '018943aa-abc' + i + '-4abc-9abc-0123456789ad',
              title: 'Harbour',
            })),
            next: 'later',
          },
    );
    await act(async () => root.render(<Panel {...props} />));
    await input('platform', '  Harbour  ');
    expect(props.api.searchInstallPlatforms).not.toHaveBeenCalled();
    await click('Find platform');
    expect(props.api.searchInstallPlatforms.mock.calls).toEqual([['Harbour']]);
    await click('Next page');
    await click('Previous page');
    await click('Next page');
    expect(props.api.searchInstallPlatforms.mock.calls).toEqual([
      ['Harbour'],
      ['Harbour', 'later'],
      ['Harbour'],
      ['Harbour', 'later'],
    ]);
    await click('Use Harbour');
    expect(text()).toContain('Harbour');
    expect(text()).toContain('018943aa-abcd-4abc-9abc-0123456789ad');
    expect(props.api.updateLocalGameSettings).not.toHaveBeenCalled();
    await click('Save settings');
    expect(props.api.updateLocalGameSettings).toHaveBeenCalledWith(
      game.id,
      { installSource: { platform: 'custom', platformId: '018943aa-abcd-4abc-9abc-0123456789ad', title: 'Harbour' } },
      settings.revision,
    );
  }));

test('a running game locks the form, and external edits leave the draft visible until discarded', () =>
  withDesktop(async ({ root, click, button, input, text, window }) => {
    const { localGameFrontend } = await import('./local-game');
    const Panel = localGameFrontend.panels.settings.Component;
    const props = desktop();
    await act(async () => root.render(<Panel {...props} running />));
    expect(button('Choose game executable')?.disabled).toBe(true);
    expect(button('Save settings')?.disabled).toBe(true);
    await act(async () => root.render(<Panel {...props} />));
    await input('name', 'Draft title');
    expect(button('Save settings')?.disabled).toBe(false);
    await act(async () => props.change({ ...settings, name: 'Changed elsewhere', revision: 'd'.repeat(64) }));
    expect(text()).toContain('Settings changed while you were editing');
    const title = () => window.document.querySelector('input[name="name"]')?.getAttribute('value');
    expect(title()).toBe('Draft title');
    expect(button('Save settings')?.disabled).toBe(true);
    await click('Discard draft');
    expect(title()).toBe('Changed elsewhere');
    expect(props.api.updateLocalGameSettings).not.toHaveBeenCalled();
  }));

test('Settings selects a replacement file and preserves spaces in individual arguments', () =>
  withDesktop(async ({ root, click, button, input, window, text }) => {
    const { localGameFrontend } = await import('./local-game');
    const Panel = localGameFrontend.panels.settings.Component;
    const props = desktop();
    await act(async () => root.render(<Panel {...props} />));
    await input('name', 'Updated name');
    await click('Choose game executable');
    expect(props.api.pickPath).toHaveBeenCalledWith('executable');
    const field = window.document.querySelector('textarea');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!;
    const type = (value: string) =>
      act(async () => {
        setter.call(field, value);
        field!.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    await type('a'.repeat(1025));
    expect(button('Review locations')?.disabled).toBe(true);
    expect(text()).toContain('1024 characters');
    await type('--profile\nPlayer One\n');
    await click('Review locations');
    expect(text()).toContain(settings.saveDirectory);
    expect(text()).toContain('/Moved/saves');
    await click('Back to settings');
    expect(props.api.updateLocalGameSettings).not.toHaveBeenCalled();
    await click('Review locations');
    await click('Save settings');
    expect(props.api.updateLocalGameSettings).toHaveBeenCalledWith(
      game.id,
      {
        name: 'Updated name',
        executable: '/Moved/play.exe',
        launchArguments: ['--profile', 'Player One'],
      },
      settings.revision,
      'reviewed-paths',
    );
    expect(props.refresh).toHaveBeenCalledTimes(1);
    expect(props.resolveLaunchIssue).toHaveBeenCalledWith('executable');
    expect(text()).toContain('Locations saved.');
    await click('Open save history');
    expect(props.selectPanel).toHaveBeenCalledWith('saves', 'saves-heading');
    await click('Clear arguments');
    await click('Save settings');
    expect(props.api.updateLocalGameSettings).toHaveBeenLastCalledWith(
      game.id,
      { launchArguments: [] },
      'c'.repeat(64),
    );
  }));

test('the managed release overview and a direct settings mount never offer edits', () =>
  withDesktop(async ({ root, text, button, window }) => {
    const { localGameFrontend } = await import('./local-game');
    const props = desktop();
    const openSource = { packageId: 'sample', releaseId: 'stable', version: '1.2.3' };
    props.change({ ...settings, openSource });
    const instance = { ...game, openSource };
    for (const { Component } of Object.values(localGameFrontend.panels)) {
      await act(async () => root.render(<Component {...props} instance={instance} />));
      expect(text()).toContain('1.2.3');
      expect(text()).toContain('stable');
      expect(button('Edit settings')).toBeUndefined();
      expect(button('Save settings')).toBeUndefined();
      expect(window.document.querySelector('form')).toBeNull();
    }
  }));

test('a failed edit keeps the name and selected folders for correction and retry', () =>
  withDesktop(async ({ root, click, input, text }) => {
    const { localGameFrontend } = await import('./local-game');
    const Panel = localGameFrontend.panels.settings.Component;
    const props = desktop();
    props.api.updateLocalGameSettings.mockRejectedValueOnce(new Error('Choose a dedicated save folder.'));
    await act(async () => root.render(<Panel {...props} />));
    await input('name', 'Renamed');
    props.api.pickPath.mockResolvedValueOnce('/Moved');
    await click('Choose working folder');
    props.api.pickPath.mockResolvedValueOnce('/Moved');
    await click('Choose save folder');
    expect(text()).toContain('Protected play requires the saves folder beside the game executable.');
    await click('Review locations');
    await click('Save settings');
    expect(text()).toContain('Choose a dedicated save folder.');
    expect(props.refresh).not.toHaveBeenCalled();
    expect(text()).toContain('/Moved');
    await click('Clear save folder');
    await click('Review locations');
    await click('Save settings');
    expect(props.api.updateLocalGameSettings).toHaveBeenLastCalledWith(
      game.id,
      {
        name: 'Renamed',
        workingDirectory: '/Moved',
        saveDirectory: null,
      },
      settings.revision,
      'reviewed-paths',
    );
    expect(text()).toContain('Locations saved.');
  }));

test('only imported games register editable local settings, and managed games retain Overview and Logs', async () => {
  const { bundledGamePanels } = await import('./builtin-plugins');
  const managed: Instance = { ...game, openSource: { packageId: 'sample', releaseId: 'stable', version: '1.0' } };
  const ids = (instance: Instance) => bundledGamePanels(instance).map((panel) => panel.id);
  expect(ids(game)).toContain('overview');
  expect(ids(game)).toContain('settings');
  expect(ids(managed)).toContain('overview');
  expect(ids(managed)).toContain('logs');
  expect(ids(managed)).not.toContain('settings');
});

test('Settings offers offline discovery, ignore, review and explicit approval through the Host', () =>
  withDesktop(async ({ root, click, button, input, text }) => {
    const { localGameFrontend } = await import('./local-game');
    const Panel = localGameFrontend.panels.settings.Component;
    const props = desktop();
    props.change({ ...settings, saveSuggestion: suggestion });
    await act(async () => root.render(<Panel {...props} running />));
    expect(button('Review folder')?.disabled).toBe(true);
    await act(async () => root.render(<Panel {...props} />));
    expect(text()).toContain('RPG Maker MZ');
    expect(text()).toContain('js/rmmz_core.js');
    await click('Ignore for now');
    expect(button('Review folder')).toBeUndefined();
    expect(props.api.previewProviderSave).not.toHaveBeenCalled();
    await click('Check for saves again');
    await click('Review folder');
    expect(props.api.previewProviderSave).toHaveBeenCalledWith(suggestion.selection);
    expect(text()).toContain('Current · /Orbit/saves');
    expect(text()).toContain('Suggested · /Orbit/save');
    expect(text()).toContain('Using this folder prevents protected play');
    expect(text()).toContain('Changing this setting does not move your progress.');
    await input('name', 'Draft');
    expect(button('Use save folder')).toBeUndefined();
    await click('Discard draft');
    expect(props.api.applyProviderSave).not.toHaveBeenCalled();
    await click('Review folder');
    await click('Use save folder');
    expect(props.api.applyProviderSave).toHaveBeenCalledWith('reviewed');
    expect(props.api.updateLocalGameSettings).not.toHaveBeenCalled();
    expect(props.refresh).toHaveBeenCalledTimes(1);
    expect(button('Review folder')).toBeUndefined();
    expect(button('Clear save folder')).toBeDefined();
    expect(text()).toContain('Protected play requires the saves folder beside the game executable.');
    expect(text()).toContain('Changing this setting does not move your progress.');
    expect(text()).toContain('Settings saved.');
  }));

test('a failed save review refreshes the suggestion without hiding the manual picker', () =>
  withDesktop(async ({ root, click, button, text }) => {
    const { localGameFrontend } = await import('./local-game');
    const Panel = localGameFrontend.panels.settings.Component;
    const props = desktop();
    props.change({ ...settings, saveSuggestion: suggestion });
    await act(async () => root.render(<Panel {...props} />));
    await click('Review folder');
    props.api.applyProviderSave.mockRejectedValueOnce(new Error('The detected save folder changed.'));
    props.api.readLocalGameSettings.mockResolvedValueOnce(settings);
    await click('Use save folder');
    expect(text()).toContain('The detected save folder changed.');
    expect(button('Use save folder')).toBeUndefined();
    expect(button('Choose save folder')?.disabled).toBe(false);
    expect(props.refresh).not.toHaveBeenCalled();
  }));
