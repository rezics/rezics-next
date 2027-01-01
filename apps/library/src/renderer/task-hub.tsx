import { GameTransferSettings, GameTransferDetails } from './game-transfer-settings';
import { useGameText, type GameText } from './game-text';
import { formatSize } from './file-size';
import type { Instance } from '@rezics/launcher-contract';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Progress } from '@rezics/ui/shadcn/progress';
import { toast } from '@rezics/ui/toaster';
import { useEffect, useState } from 'react';
import { ManualModJobs, type CollectionApi } from './manual-mod-jobs';
import type { DesktopApi } from '../shared/desktop';
import {
  activeTask,
  retryableRepair,
  taskNames,
  type LocalTask,
  type TaskHubApi,
  type TaskSnapshot,
  type TaskState,
} from '../shared/task-hub';
import { Failure, Pending, useAction } from './actions';
import { GameDownloads, type GameDownloadApi, restoreTaskFocus, useGameDownloads } from './game-downloads';

const states: Record<TaskState, string> = {
  queued: 'Queued',
  running: 'In progress',
  cancelling: 'Cancelling',
  committing: 'Finishing',
  completed: 'Completed',
  cancelled: 'Cancelled',
  failed: 'Failed',
  interrupted: 'Interrupted',
};

const names: Record<LocalTask['kind'], [string, string]> = {
  backup: ['备份存档', '備份存檔'],
  restore: ['恢复存档', '復原存檔'],
  upload: ['上传备份', '上傳備份'],
  download: ['下载备份', '下載備份'],
  sync: ['同步账号数据', '同步帳號資料'],
  repair: ['修复文件', '修復檔案'],
  'game-repair': ['修复已安装游戏', '修復已安裝遊戲'],
  'game-install': ['安装开源游戏', '安裝開源遊戲'],
  package: ['安装软件包', '安裝套件'],
  'mod-install': ['安装 Minecraft 模组', '安裝 Minecraft 模組'],
  'mod-verify': ['检查 Thunderstore 文件', '檢查 Thunderstore 檔案'],
  'mod-profile': ['创建 BepInEx 配置', '建立 BepInEx 設定檔'],
  'mod-setup': ['更改 BepInEx 设置', '變更 BepInEx 設定'],
  'mod-export': ['导出 BepInEx 配置', '匯出 BepInEx 設定檔'],
  'mod-recovery': ['恢复 BepInEx 文件', '復原 BepInEx 檔案'],
};
const status: Record<TaskState, [string, string]> = {
  queued: ['已排队', '已排隊'],
  running: ['进行中', '進行中'],
  cancelling: ['正在取消', '正在取消'],
  committing: ['即将完成', '即將完成'],
  completed: ['已完成', '已完成'],
  cancelled: ['已取消', '已取消'],
  failed: ['失败', '失敗'],
  interrupted: ['已中断', '已中斷'],
};

function taskState({ kind, state, livePhase }: LocalTask, t: GameText) {
  if (kind === 'game-install' || kind === 'game-repair') {
    if (state === 'running' && livePhase)
      return livePhase === 'staging'
        ? t('Writing files', '正在写入文件', '正在寫入檔案')
        : livePhase === 'verifying'
          ? t('Verifying', '正在验证', '正在驗證')
          : t('Downloading', '正在下载', '正在下載');
    if (state === 'cancelling') return t('Pausing', '正在暂停', '正在暫停');
    if (state === 'cancelled') return t('Stopped', '已停止', '已停止');
  }
  return t(states[state], ...status[state]);
}

function notify(title: string, open: () => void, t: GameText) {
  const id: string = toast.add({
    title,
    actionProps: {
      children: t('View tasks', '查看任务', '檢視工作'),
      onClick() {
        toast.close(id);
        open();
      },
    },
  });
  return id;
}

type TaskApi = TaskHubApi & Pick<DesktopApi, 'onMinecraftPreparation'>;

export function useTaskHub(api: TaskApi, open: () => void) {
  const t = useGameText();
  const [snapshot, setSnapshot] = useState<TaskSnapshot>();
  const [error, setError] = useState<string>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let subscribed = true;
    let received = false;
    function receive(next: TaskSnapshot, finished?: LocalTask) {
      if (!subscribed) return;
      received = true;
      setSnapshot((current) => (current && current.revision > next.revision ? current : next));
      setError(undefined);
      if (finished)
        notify(t(taskNames[finished.kind], ...names[finished.kind]) + ' · ' + taskState(finished, t), open, t);
    }
    const stop = api.onTasksChanged(receive);
    const notices = new Map<string, string>();
    const stopPreparation = api.onMinecraftPreparation(({ instanceId, state }) => {
      const previous = notices.get(instanceId);
      if (previous) {
        toast.close(previous);
        notices.delete(instanceId);
      }
      if (state === 'ready' || state === 'failed' || state === 'cancelled') {
        notices.set(
          instanceId,
          notify(
            t('Minecraft preparation · ', 'Minecraft 准备 · ', 'Minecraft 準備 · ') +
              (state === 'ready' ? t('Ready', '就绪', '就緒') : t(states[state], ...status[state])),
            open,
            t,
          ),
        );
      }
    });
    void api.readTasks().then(receive, () => {
      if (subscribed && !received)
        setError(t('Could not read task history.', '无法读取任务历史。', '無法讀取工作紀錄。'));
    });
    return () => {
      subscribed = false;
      stop();
      stopPreparation();
      for (const id of notices.values()) toast.close(id);
    };
  }, [api, open, attempt, t]);

  const tasks = snapshot?.tasks ?? [];
  return {
    snapshot,
    error,
    reload: () => retry((value) => value + 1),
    count: tasks.filter(activeTask).length,
    needsAttention: tasks.some(({ state }) => state === 'failed' || state === 'interrupted'),
  };
}

type Destinations = {
  api: TaskHubApi;
  instances: Instance[];
  openGame(instance: Instance, panel: string, focusId?: string, recoveryId?: string): void;
  openExtensions(): void;
  openOnline: (() => void) | undefined;
  openCatalogue: (() => void) | undefined;
};

function TaskRow({
  task,
  allowed,
  tasks,
  api,
  instances,
  openGame,
  openExtensions,
  openOnline,
  openCatalogue,
}: Destinations & {
  task: LocalTask;
  allowed: boolean;
  tasks: LocalTask[];
}) {
  const action = useAction();
  const t = useGameText();
  const instance = instances.find((item) => item.id === task.instanceId);
  const active = activeTask(task);
  const save = task.kind === 'backup' || task.kind === 'restore';
  const online = task.kind === 'sync' || task.kind === 'upload' || task.kind === 'download';
  const catalogue = task.kind === 'game-install';
  const game = catalogue || task.kind === 'game-repair';
  const stopLabel = game
    ? catalogue
      ? t('Pause download', '暂停下载', '暫停下載')
      : t('Pause repair', '暂停修复', '暫停修復')
    : t('Cancel', '取消', '取消');
  const target = task.liveTitle ?? instance?.name;
  const profiles =
    task.kind === 'mod-setup' ||
    task.kind === 'mod-verify' ||
    task.kind === 'mod-profile' ||
    task.kind === 'mod-export' ||
    task.kind === 'mod-recovery';
  const date = new Date(task.updatedAt);
  const review = !active && task.state !== 'completed';
  const progress = task.progress;
  const bytes = task.kind === 'mod-install' || task.kind === 'package';

  return (
    <li className="grid min-w-0 gap-2 rounded-md border bg-card p-3">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <strong className="text-sm wrap-anywhere">
          {t(taskNames[task.kind], ...names[task.kind])}
          {target && (
            <>
              {' '}
              · <bdi>{target}</bdi>
            </>
          )}
        </strong>
        <Badge variant={task.state === 'failed' ? 'destructive' : 'secondary'}>{taskState(task, t)}</Badge>
        {!active && (
          <time className="text-xs text-muted-foreground" dateTime={date.toISOString()}>
            {date.toLocaleString()}
          </time>
        )}
      </div>
      {active && progress && (
        <Progress
          value={progress.completed}
          max={progress.total}
          aria-label={task.liveTitle ?? t(taskNames[task.kind], ...names[task.kind])}
        >
          <span className="text-xs tabular-nums">
            {game
              ? formatSize(progress.completed) + t(' of ', ' / ', ' / ') + formatSize(progress.total)
              : progress.completed.toLocaleString() + t(' of ', ' / ', ' / ') + progress.total.toLocaleString()}
            {bytes && t(' bytes', ' 字节', ' 位元組')}
            {profiles && t(' files', ' 个文件', ' 個檔案')}
          </span>
        </Progress>
      )}
      {game && <GameTransferDetails task={task} allowed={allowed} />}
      {review && (
        <p className="muted">
          {task.state === 'interrupted' &&
            t(
              'REZICS Library closed before recording the result. ',
              'REZICS 游戏库在记录结果前已关闭。',
              'REZICS 遊戲庫在記錄結果前已關閉。',
            )}
          {catalogue
            ? t(
                'If any files were saved, resume from Paused game downloads. Otherwise, review the release again.',
                '若进度已保存，请从已暂停的游戏下载中继续。否则请重新核对版本。',
                '若已儲存進度，請從已暫停的遊戲下載中繼續。否則請重新核對版本。',
              )
            : online
              ? t(
                  'Review the current online state before trying again.',
                  '请检查当前在线状态再重试。',
                  '請檢查目前的線上狀態再重試。',
                )
              : save
                ? task.kind === 'restore' && task.state === 'interrupted'
                  ? t(
                      'Preview a backup to compare it with current saves. A “Before restore” backup alone does not prove the restore finished.',
                      '请预览备份并和当前存档比较。有“Before restore”备份也可能尚未完成恢复。',
                      '請預覽備份並與目前的存檔比較。即使有「Before restore」備份也可能尚未完成還原。',
                    )
                  : t('Check save history before trying again.', '请查看存档历史再重试。', '請檢視存檔紀錄再重試。')
                : task.kind === 'game-repair'
                  ? t(
                      'Repair verifies the installed release and may download files.',
                      '修复将验证已安装的版本，可能需要下载文件。',
                      '修復將驗證已安裝的版本，可能需要下載檔案。',
                    )
                  : t(
                      'Review the current installation before trying again.',
                      '请检查当前安装再重试。',
                      '請檢查目前的安裝再重試。',
                    )}
        </p>
      )}
      <div className="actions">
        {game &&
          task.state === 'queued' &&
          tasks.find((item) => item.state === 'queued' && (item.kind === 'game-install' || item.kind === 'game-repair'))
            ?.id !== task.id && (
            <Button
              size="sm"
              disabled={action.pending}
              aria-label={t('Download next', '优先下载', '優先下載') + ' · ' + (target ?? task.id)}
              onClick={() =>
                void action.run(async () => {
                  await api.prioritizeGameDownload(task.id);
                  restoreTaskFocus();
                })
              }
            >
              {t('Download next', '优先下载', '優先下載')}
            </Button>
          )}
        {(task.state === 'queued' || task.state === 'running') && (
          <Button
            size="sm"
            variant="outline"
            aria-label={game && target ? stopLabel + t(' for ', ' ', ' ') + target : undefined}
            disabled={action.pending}
            onClick={() =>
              void action.run(async () => {
                if (!(await api.cancelTask(task.id))) {
                  throw new Error(
                    game
                      ? t('This task can no longer be paused.', '此任务已无法暂停。', '此工作已無法暫停。')
                      : t('This task can no longer be cancelled.', '此任务已无法取消。', '此工作已無法取消。'),
                  );
                }
                if (game) restoreTaskFocus();
              })
            }
          >
            {stopLabel}
          </Button>
        )}
        {instance && task.recoverySnapshotId && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => openGame(instance, 'saves', 'saves-heading', task.recoverySnapshotId)}
          >
            {t('Preview replaced saves', '预览被替换的存档', '預覽被取代的存檔')}
          </Button>
        )}
        {instance && retryableRepair(task, tasks) && (
          <Button size="sm" disabled={action.pending} onClick={() => void action.run(() => api.retryTask(task.id))}>
            {t('Retry repair', '重试修复', '重試修復')}
          </Button>
        )}
        {instance && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              save
                ? openGame(instance, 'saves', 'saves-heading')
                : profiles
                  ? openGame(instance, 'thunderstore', 'mod-profiles')
                  : openGame(instance, task.kind === 'mod-install' ? 'mods' : 'overview')
            }
          >
            {save
              ? t('Save history', '存档历史', '存檔紀錄')
              : profiles
                ? t('Mod profiles', '模组配置', '模組設定檔')
                : t('Open game', '打开游戏', '開啟遊戲')}
          </Button>
        )}
        {task.kind === 'package' && (
          <Button size="sm" variant="outline" onClick={openExtensions}>
            {t('Extensions', '扩展', '擴充功能')}
          </Button>
        )}
        {catalogue && openCatalogue && !active && (
          <Button size="sm" variant="outline" onClick={openCatalogue}>
            {t('Open-source games', '开源游戏', '開源遊戲')}
          </Button>
        )}
        {online &&
          (openOnline ? (
            <Button size="sm" variant="outline" onClick={openOnline}>
              {t('REZICS online', 'REZICS 在线', 'REZICS 線上')}
            </Button>
          ) : (
            <span className="muted">
              {t('Sign in to review online activity.', '请登录以查看在线活动。', '請登入以檢視線上活動。')}
            </span>
          ))}
        {!active && (
          <Button
            size="sm"
            variant="ghost"
            disabled={action.pending}
            onClick={() => void action.run(() => api.dismissTask(task.id))}
          >
            {t('Dismiss', '忽略', '略過')}
          </Button>
        )}
      </div>
      <Failure error={action.error} />
    </li>
  );
}

export function TaskHubPanel({
  hub,
  hasPreparations,
  ...destinations
}: Destinations & {
  api: TaskHubApi & CollectionApi & GameDownloadApi;
  hub: ReturnType<typeof useTaskHub>;
  hasPreparations: boolean;
}) {
  const t = useGameText();
  const tasks = hub.snapshot?.tasks ?? [];
  const running = tasks.filter(activeTask);
  const downloads = useGameDownloads(destinations.api, hub.snapshot);
  const recent = tasks.filter((task) => !activeTask(task));
  function group(label: string, entries: LocalTask[]) {
    if (!entries.length) return null;
    return (
      <section className="grid gap-2" aria-label={label}>
        <h2>{label}</h2>
        <ul className="grid gap-2">
          {entries.map((task) => (
            <TaskRow
              allowed={hub.snapshot?.transfers.allowed ?? true}
              key={task.id}
              task={task}
              tasks={tasks}
              {...destinations}
            />
          ))}
        </ul>
      </section>
    );
  }
  return (
    <div className="grid gap-4">
      <Failure error={hub.error} retry={hub.reload} />
      {!hub.snapshot && !hub.error && <Pending>{t('Loading tasks…', '正在加载任务…', '正在載入工作…')}</Pending>}
      {hub.snapshot && !hub.snapshot.persistent && (
        <Failure
          error={t(
            'Could not save task history. New activity is available only until REZICS Library closes.',
            '无法保存任务历史。新活动仅保留到游戏库关闭。',
            '無法儲存工作紀錄。新活動僅保留到遊戲庫關閉。',
          )}
        />
      )}
      {hub.snapshot && <GameTransferSettings api={destinations.api} status={hub.snapshot.transfers} />}
      {group(t('In progress', '进行中', '進行中'), running)}
      <GameDownloads api={destinations.api} downloads={downloads} openGame={destinations.openGame} />
      <ManualModJobs
        api={destinations.api}
        games={destinations.instances}
        openGame={destinations.openGame}
        empty={downloads.empty && !!hub.snapshot && !tasks.length && !hasPreparations}
      />
      {group(t('Recent tasks', '最近的任务', '最近的工作'), recent)}
    </div>
  );
}
