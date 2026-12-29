import {
  minecraftDownloadSummary,
  type Instance,
  type MinecraftLaunchProfiles,
  type MinecraftPreparation,
  type Session,
  type VisualNovelPresets,
} from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import { presetFixture } from '../../../plugins/visual-novel/presets.fixture';
import type { DesktopApi } from '../../../shared/desktop';
import { withDesktop } from '../../desktop-test';
import { journalsFor, libraryFor, nightTrain } from '../../stories/library';

type Desktop = Parameters<Parameters<typeof withDesktop>[0]>[0];
const session: Session = {
  sessionId: 'active',
  instanceId: 'game-harbor',
  title: 'Harbor Pilot',
  startedAt: 1,
  pid: 12,
  destinations: [],
};

async function mount({ root }: Desktop, overrides: Partial<DesktopApi>) {
  const { useQuickPlay } = await import('./quick-play');
  const { useLibraryState } = await import('../model/library-state');
  const data = libraryFor('copies');
  const subscribe = () => () => {};
  const launch = mock<DesktopApi['launch']>(async (instanceId) => ({ ...session, instanceId }));
  const api = {
    readGameLibrary: async () => structuredClone(data),
    ...journalsFor(data, false),
    onExtensionsChanged: subscribe,
    onSession: subscribe,
    onAutomaticBackup: subscribe,
    onLaunchReportChanged: subscribe,
    onMinecraftSignInChanged: subscribe,
    automaticBackupStatus: async () => ({ state: 'idle' }),
    launch,
    ...overrides,
  } as DesktopApi;
  const open = mock((_game: Instance) => {});
  const openPanel = mock((_game: Instance, _panel: string, _focusId?: string) => {});
  const onLaunched = mock((_game: Instance) => {});
  function Shelf({
    current,
    preparations,
  }: {
    current: Session | null;
    preparations: Map<string, MinecraftPreparation>;
  }) {
    const library = useLibraryState(
      api,
      () => {},
      'games',
      () => true,
      'games',
      true,
    );
    const { action, feedback } = useQuickPlay({
      active: true,
      api,
      library,
      session: current,
      preparations,
      open,
      openPanel,
      onLaunched,
    });
    return (
      <>
        {feedback}
        {library.visible.map((game) => {
          const { label, disabled, run } = action(game);
          return (
            <button key={game.id} disabled={disabled} onClick={run}>
              {label} {game.id}
            </button>
          );
        })}
      </>
    );
  }
  const render = (current: Session | null = null, preparations = new Map<string, MinecraftPreparation>()) =>
    act(async () => root.render(<Shelf current={current} preparations={preparations} />));
  await render();
  return { launch, onLaunched, open, openPanel, render };
}

test('Continue reads only the chosen translation and never falls back to a namesake or an unchecked launch', () =>
  withDesktop(async (desktop) => {
    const pending = Promise.withResolvers<VisualNovelPresets>();
    const read = mock((id: string) =>
      id === nightTrain.id ? pending.promise : Promise.reject(new Error('Unreadable')),
    );
    const backup = mock(async (_id: string) => ({ state: 'idle' as const }));
    const { launch, onLaunched, open } = await mount(desktop, {
      readVisualNovelPresets: read,
      automaticBackupStatus: backup,
    });
    expect(read).not.toHaveBeenCalled();
    expect(backup).not.toHaveBeenCalled();
    await desktop.click('Continue game-night-train');
    expect(desktop.button('Play game-night-train-archive')?.disabled).toBe(true);
    expect(launch).not.toHaveBeenCalled();
    const preset = await presetFixture().readVisualNovelPresets(nightTrain.id);
    await act(async () => pending.resolve({ ...preset, revision: 'translation' }));
    expect(read.mock.calls).toEqual([[nightTrain.id]]);
    expect(backup.mock.calls).toEqual([[nightTrain.id]]);
    expect(launch.mock.calls).toEqual([[nightTrain.id, undefined, 'translation']]);
    expect(onLaunched).toHaveBeenCalledWith(nightTrain);
    await desktop.click('Play game-night-train-archive');
    expect(open.mock.calls[0]?.[0].id).toBe('game-night-train-archive');
    expect(launch).toHaveBeenCalledTimes(1);
  }));

test('a session arriving during setup cancels the click even if tracking finishes before the read', () =>
  withDesktop(async (desktop) => {
    const pending = Promise.withResolvers<VisualNovelPresets>();
    const { launch, render } = await mount(desktop, { readVisualNovelPresets: () => pending.promise });
    await desktop.click('Continue game-night-train');
    await render({ ...session, pid: 0, lifetime: 'interrupted' });
    expect(desktop.button('Check game game-harbor')?.disabled).toBe(true);
    expect(desktop.button('Continue game-night-train')?.disabled).toBe(true);
    await render();
    await act(async () => pending.resolve(await presetFixture().readVisualNovelPresets(nightTrain.id)));
    expect(launch).not.toHaveBeenCalled();
  }));

test('a pending BepInEx recovery takes precedence over the active revision and never launches the original game', () =>
  withDesktop(async (desktop) => {
    const data = structuredClone(libraryFor('copies'));
    const game = data.instances.find(({ id }) => id === 'game-harbor-north')!;
    game.modProfile = { community: 'harbor', profile: 'night', enabled: 2, roots: [], revision: 'night-2' };
    const recovery = Promise.withResolvers<boolean>();
    const read = mock(async (_id: string) => false).mockReturnValueOnce(recovery.promise);
    const { launch, openPanel } = await mount(desktop, {
      readGameLibrary: async () => data,
      hasThunderstoreRecovery: read,
    });
    expect(read).not.toHaveBeenCalled();
    await desktop.click('Play game-harbor-north');
    expect(launch).not.toHaveBeenCalled();
    await act(async () => recovery.resolve(true));
    expect(openPanel).toHaveBeenCalledWith(game, 'thunderstore', 'mod-profiles');
    await desktop.click('Play game-harbor-north');
    await desktop.click('Play game-harbor');
    expect(launch.mock.calls).toEqual([
      [game.id, undefined, 'night-2'],
      ['game-harbor', undefined, null],
    ]);
  }));

test('Minecraft checks shared preparation, installation and player choices before direct play', () =>
  withDesktop(async (desktop) => {
    const profiles = Promise.withResolvers<MinecraftLaunchProfiles>();
    const read = mock<DesktopApi['readMinecraftLaunchProfiles']>(async () => ({ state: 'ready' })).mockReturnValueOnce(
      profiles.promise,
    );
    const player = { kind: 'microsoft', id: 'river', name: 'River', state: 'ready' } as const;
    let activeId: string | null = null;
    const { launch, openPanel, render } = await mount(desktop, {
      readMinecraftLaunchProfiles: read,
      minecraftAccounts: async () => ({ profiles: [player], activeId, persistent: true }),
    });
    const cabin = 'game-cabin';
    const river = 'game-river';
    await desktop.click('Install ' + cabin);
    expect(openPanel).toHaveBeenCalledWith(
      expect.objectContaining({ id: cabin }),
      'overview',
      'minecraft-preparation-heading',
    );
    const preparing: MinecraftPreparation = {
      id: 'install',
      instanceId: cabin,
      mode: 'install',
      state: 'running',
      phase: 'assets',
      downloads: minecraftDownloadSummary('official'),
      updatedAt: 1,
      cancellable: true,
    };
    await render(null, new Map([[cabin, preparing]]));
    expect(desktop.button('Play ' + river)?.disabled).toBe(true);
    expect(desktop.button('Play game-harbor')?.disabled).toBe(false);
    await render();
    await desktop.click('Play ' + river);
    expect(openPanel).toHaveBeenCalledTimes(1);
    await act(async () => profiles.resolve({ state: 'unavailable', reason: 'storage' }));
    expect(openPanel).toHaveBeenCalledWith(
      expect.objectContaining({ id: river }),
      'overview',
      'minecraft-recheck-profiles',
    );
    await desktop.click('Play ' + river);
    expect(openPanel).toHaveBeenCalledWith(expect.objectContaining({ id: river }), 'overview', 'minecraft-account');
    activeId = player.id;
    await desktop.click('Play ' + river);
    expect(launch.mock.calls).toEqual([[river]]);
  }));

test('a running backup opens saves, and a failed start keeps recovery on that installation', () =>
  withDesktop(async (desktop) => {
    const backup = mock<DesktopApi['automaticBackupStatus']>(async () => ({ state: 'idle' })).mockResolvedValueOnce({
      state: 'running',
    });
    const { launch, onLaunched, openPanel } = await mount(desktop, { automaticBackupStatus: backup });
    const copy = expect.objectContaining({ id: 'game-harbor-south' });
    await desktop.click('Play game-harbor-south');
    expect(launch).not.toHaveBeenCalled();
    expect(openPanel).toHaveBeenCalledWith(copy, 'saves', 'saves-heading');
    launch.mockRejectedValueOnce(new Error('Game executable moved.'));
    await desktop.click('Play game-harbor-south');
    expect(onLaunched).not.toHaveBeenCalled();
    expect(desktop.text()).toContain('Game executable moved.');
    expect(desktop.button('Set up game-harbor-south')).toBeDefined();
    await desktop.click('View launch log');
    expect(openPanel).toHaveBeenCalledWith(copy, 'logs', 'launch-log-heading');
  }));
