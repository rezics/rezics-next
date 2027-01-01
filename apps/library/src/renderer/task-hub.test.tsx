import { defaultTransfers } from '../shared/task-hub';
import { LocaleProvider } from '@rezics/ui/locale';
import { manualModFixture } from './stories/manual-mods';
import { voyage } from './stories/game-downloads';
import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { TaskHubApi, TaskSnapshot } from '../shared/task-hub';
import { withDesktop } from './desktop-test';

test('live activity beats a stale read and cancelled work keeps its game destination', () =>
  withDesktop(async ({ root, click, text, button }) => {
    const { TaskHubPanel, useTaskHub } = await import('./task-hub');
    const initial = Promise.withResolvers<TaskSnapshot>();
    let publish!: Parameters<TaskHubApi['onTasksChanged']>[0];
    const cancelTask = mock(async (_id: string) => true);
    const openGame = mock(() => {});
    const open = () => {};
    let saved = true;
    const listOpenSourceDownloads = mock(async () => ({ items: saved ? [voyage] : [], nextCursor: null }));
    const unexpected = (): never => {
      throw new Error('Unexpected game download request.');
    };
    const api = {
      ...manualModFixture([]),
      listOpenSourceDownloads,
      discardOpenSourceDownload: unexpected,
      reviewOpenSourceRelease: unexpected,
      installOpenSourceRelease: unexpected,
      repairOpenSourceGame: unexpected,
      openOpenSourceCommit: unexpected,
      cancelPackageInstall: unexpected,
      onPackageInstallProgress: unexpected,
      reviewPortableModList: async () => null,
      applyPortableModList: async () => null,
      workbenchContext: async () => ({ libraries: [], games: [], loaders: [], commands: [], views: [] }),
      readTasks: () => initial.promise,
      onTasksChanged(listener: typeof publish) {
        publish = listener;
        return () => {};
      },
      onMinecraftPreparation: () => () => {},
      setGameTransferPlan: unexpected,
      prioritizeGameDownload: unexpected,
      cancelTask,
      retryTask: mock(async () => {}),
      dismissTask: mock(async () => {}),
    };
    const game = { id: 'game-1', name: 'Journey', kind: 'local' } as const;
    function Panel() {
      const hub = useTaskHub(api, open);
      return (
        <TaskHubPanel
          api={api}
          instances={[game]}
          openGame={openGame}
          openExtensions={open}
          openOnline={undefined}
          openCatalogue={undefined}
          hub={hub}
          hasPreparations={false}
        />
      );
    }
    const renderLanguage = (locale: string) =>
      act(async () =>
        root.render(
          <LocaleProvider locale={locale}>
            <Panel />
          </LocaleProvider>,
        ),
      );
    await renderLanguage('en');
    const backup = { id: 'first', instanceId: game.id, kind: 'backup', updatedAt: 10 } as const;
    await act(async () => {
      publish({
        revision: 3,
        transfers: defaultTransfers,
        gameDownloadsRevision: 0,
        persistent: true,
        tasks: [{ ...backup, state: 'running' }],
      });
      initial.resolve({
        revision: 1,
        transfers: defaultTransfers,
        gameDownloadsRevision: 0,
        persistent: true,
        tasks: [],
      });
    });
    expect(text()).toContain('Journey');
    expect(text()).toContain(voyage.title);
    await renderLanguage('zh-Hans');
    expect(text()).toContain('已暂停的游戏下载');
    expect(text()).toContain(voyage.releaseId);
    await renderLanguage('zh-TW');
    expect(text()).toContain('已暫停的遊戲下載');
    expect(text()).toContain(voyage.releaseId);
    await renderLanguage('en');
    expect(text()).toContain('7 GiB');
    expect(text()).toContain(voyage.releaseId);
    expect(listOpenSourceDownloads).toHaveBeenCalledTimes(1);
    saved = false;
    await act(async () =>
      publish({
        revision: 4,
        transfers: defaultTransfers,
        gameDownloadsRevision: 1,
        persistent: true,
        tasks: [{ ...backup, state: 'running' }],
      }),
    );
    expect(text()).not.toContain(voyage.title);
    await click('Cancel');
    expect(cancelTask).toHaveBeenCalledWith('first');
    await act(async () =>
      publish({
        revision: 5,
        transfers: defaultTransfers,
        gameDownloadsRevision: 1,
        persistent: true,
        tasks: [
          { ...backup, state: 'cancelled' },
          { id: 'second', kind: 'upload', updatedAt: 12, state: 'interrupted' },
        ],
      }),
    );
    expect(button('Cancel')).toBeUndefined();
    expect(listOpenSourceDownloads).toHaveBeenCalledTimes(2);
    expect(button('Retry repair')).toBeUndefined();
    expect(text()).toContain('Sign in to review online activity');
    await click('Save history');
    expect(openGame).toHaveBeenCalledWith(game, 'saves', 'saves-heading');
  }));
