import type { trashProjection } from '../shared/saves-cloud';
import { recoveryMessage, useGameText, type GameText } from './game-text';
import { formatSize } from './file-size';
import { identifierPreview, identityPeers } from '@rezics/ui/short-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  minecraftLoaderNames,
  installSourceLabel,
  type Instance,
  type AutomaticBackupStatus,
  type RestorePreview,
  type SaveRestoreResult,
  type Snapshot,
  type VisualNovelRestoreChoice,
  type VisualNovelSaveRoot,
} from '@rezics/launcher-contract';
import { EmptyState } from '@rezics/ui/empty-state';
import { MetaLine } from '@rezics/ui/meta-line';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Archive } from 'lucide-react';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import type { SaveUsage } from '../shared/saves-cloud';
import { Failure, Pending, useAction, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';
import { RestoreSetup, sessionSetupName } from '../plugins/visual-novel/presets';
import { Identifier } from './identifier';
import { MinecraftWorldTransfers } from './world-transfers';

type BackupReference = ReturnType<typeof identifierPreview>;
type LocalPreview = RestorePreview & { reference?: BackupReference | undefined; fromReceipt?: boolean };
type RestoreReceipt = LocalPreview & SaveRestoreResult;

const dates = new Map<string, Intl.DateTimeFormat>();
function backupDate(value: string, t: GameText) {
  const locale = t('en', 'zh-Hans', 'zh-Hant');
  let date = dates.get(locale);
  if (!date) {
    date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
    dates.set(locale, date);
  }
  return date.format(new Date(value));
}
const integers = new Intl.NumberFormat();
const allWorlds = ':all';
const leaveInBackup = ':leave-in-backup';
export function saveFolderName(id: VisualNovelSaveRoot, t: GameText) {
  return {
    game: t('Game save folder', '游戏存档文件夹', '遊戲存檔資料夾'),
    renpy: t('Ren’Py user saves', 'Ren’Py 用户存档', 'Ren’Py 使用者存檔'),
    kirikiri: t('KiriKiri save folder', 'KiriKiri 存档文件夹', 'KiriKiri 存檔資料夾'),
    selected: t('Manually selected folder', '手动指定的文件夹', '手動指定的資料夾'),
  }[id];
}

function VisualNovelRestoreFolders({
  plan,
  disabled,
  change,
}: {
  plan: NonNullable<RestorePreview['visualNovel']>;
  disabled: boolean;
  change: (choices: VisualNovelRestoreChoice[]) => void;
}) {
  const t = useGameText();
  const fields = useId();
  const items = [
    ...plan.destinations.map(({ id }) => ({ value: id, label: saveFolderName(id, t) })),
    { value: leaveInBackup, label: t('Leave in backup', '保留在备份中', '保留在備份中') },
  ];
  return (
    <FieldGroup>
      {plan.sources.map(({ id, files, bytes, changedLocation }) => {
        const current = plan.choices.find(({ sourceId }) => sourceId === id);
        const replacement = changedLocation && plan.destinations.find((target) => target.id === id);
        const field = `${fields}-${id}`;
        return (
          <Field key={id}>
            <FieldLabel htmlFor={field}>
              {saveFolderName(id, t)}
              {t(' destination', ' · 恢复位置', ' · 還原位置')}
            </FieldLabel>
            <MetaLine
              className="muted"
              items={[formatFileCount(files, t) + t(' in backup', '（备份中）', '（備份中）'), formatSize(bytes)]}
            />
            {replacement && (
              <FieldDescription id={field + '-change'} className="wrap-anywhere">
                {t(
                  'The save path has changed since this backup.',
                  '备份后存档路径发生了变化。',
                  '備份後存檔路徑已變更。',
                )}
                {current?.targetId !== id && (
                  <>
                    {' '}
                    {t('Its current location is ', '当前位置为 ', '目前位置為 ')}
                    <bdi className="font-medium text-foreground">{replacement.path}</bdi>
                    {t('.', '。', '。')}
                  </>
                )}
              </FieldDescription>
            )}
            <Select
              items={items}
              value={current ? (current.targetId ?? leaveInBackup) : null}
              disabled={disabled}
              onValueChange={(value) => {
                if (!value) return;
                const targetId = value === leaveInBackup ? null : plan.destinations.find(({ id }) => id === value)?.id;
                if (targetId === undefined) return;
                change([...plan.choices.filter(({ sourceId }) => sourceId !== id), { sourceId: id, targetId }]);
              }}
            >
              <SelectTrigger id={field} aria-describedby={replacement ? field + '-change' : undefined}>
                <SelectValue placeholder={t('Choose a destination', '选择恢复位置', '選取還原位置')} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {items.map(({ value, label }) => (
                    <SelectItem
                      key={value}
                      value={value}
                      disabled={plan.choices.some(({ sourceId, targetId }) => sourceId !== id && targetId === value)}
                    >
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        );
      })}
    </FieldGroup>
  );
}

export function useAutomaticBackup(
  api: Pick<DesktopApi, 'automaticBackupStatus' | 'onAutomaticBackup'>,
  instanceId: string,
) {
  const [observed, setObserved] = useState<AutomaticBackupStatus>();
  useEffect(
    () =>
      api.onAutomaticBackup((id, value) => {
        if (id === instanceId) setObserved(value);
      }),
    [api, instanceId],
  );
  const initial = useRemote(useCallback(() => api.automaticBackupStatus(instanceId), [api, instanceId]));
  return { status: observed ?? initial.data, error: observed ? undefined : initial.error, reload: initial.reload };
}

export async function readRestorePreview(
  api: Pick<DesktopApi, 'previewRestore'>,
  instanceId: string,
  snapshotId: string,
  choices?: VisualNovelRestoreChoice[],
) {
  const result = choices
    ? await api.previewRestore(instanceId, snapshotId, choices)
    : await api.previewRestore(instanceId, snapshotId);
  if (result.snapshot.id !== snapshotId) throw new Error('The selected backup could not be verified.');
  return result;
}

export function Saves({
  instance,
  edition,
  initialWorld,
  initialRecoveryId,
  onRecoveryOpened,
  running,
  automatic,
}: {
  instance: Instance;
  edition?: string | undefined;
  initialWorld?: string | undefined;
  initialRecoveryId?: string | undefined;
  onRecoveryOpened?(id: string): void;
  running: boolean;
  automatic: ReturnType<typeof useAutomaticBackup>;
}) {
  const { id: instanceId, name: instanceName } = instance;
  const minecraft = instance.kind === 'minecraft';
  const api = window.library;
  const labelId = useId();
  const scopeId = useId();
  const t = useGameText();
  const recoveryButtonId = useId();
  const [label, setLabel] = useState('');
  const [world, setWorld] = useState(initialWorld ?? allWorlds);
  const [preview, setPreview] = useState<LocalPreview>();
  const [deleting, setDeleting] = useState<Snapshot>();
  const [status, setStatus] = useState<string | RestoreReceipt>('');
  const [failedRestore, setFailedRestore] = useState<{ id: string; message: string }>();
  const load = useCallback(() => api.readSnapshotHistory(instanceId), [api, instanceId]);
  const history = useRemote(load);
  const issues = history.data?.issues;
  const snapshots = history.data?.snapshots;
  const references = useMemo(() => {
    const groups = identityPeers(
      snapshots ?? [],
      (row) => row.id,
      (row) => snapshotFacts(row, t),
    );
    return new Map(Array.from(groups, ([id, group]) => [id, identifierPreview(id, group)] as const));
  }, [snapshots, t]);
  const sourceReference =
    typeof status === 'string' ? undefined : (status.reference ?? references.get(status.snapshot.id));
  const recoveryId = typeof status === 'string' ? null : status.recoverySnapshotId;
  const recovery = recoveryId ? snapshots?.find(({ id }) => id === recoveryId) : undefined;
  const failedRow = snapshots?.find(({ id }) => id === failedRestore?.id);
  const worlds = useRemote(
    useCallback(
      () => (minecraft ? api.listMinecraftWorlds(instanceId) : Promise.resolve([])),
      [api, instanceId, minecraft],
    ),
  );
  const reloadHistory = history.reload;
  const reloadWorlds = worlds.reload;
  const refresh = useCallback(() => {
    reloadHistory();
    if (minecraft) reloadWorlds();
  }, [minecraft, reloadHistory, reloadWorlds]);
  useEffect(
    () =>
      api.onSaveHistoryChanged((changedInstanceId) => {
        if (changedInstanceId === instanceId) refresh();
      }),
    [api, instanceId, refresh],
  );
  const action = useAction();
  useLoadingFeedback(deleting !== undefined && action.pending, 'cover');
  const backupState = automatic.status?.state;
  const previousBackupState = useRef(backupState);
  useEffect(() => {
    if (previousBackupState.current === 'running' && backupState !== 'running') refresh();
    previousBackupState.current = backupState;
  }, [backupState, refresh]);
  const savesBusy = running || backupState === 'running';
  const worldAvailable = world === allWorlds || worlds.data?.some((entry) => entry.id === world);
  const scopeItems = [
    { value: allWorlds, label: t('All worlds', '所有世界', '所有世界') },
    ...(worlds.data ?? []).map(({ id, name }) => ({ value: id, label: name })),
  ];

  const previewMissing =
    preview && !history.pending && !history.error && !snapshots?.some(({ id }) => id === preview.snapshot.id);
  useEffect(() => {
    if (!preview || !previewMissing || action.pending) return;
    setPreview(undefined);
    setStatus('');
    setFailedRestore({
      id: preview.snapshot.id,
      message: preview.fromReceipt
        ? t(
            'The backup of your previous saves is unavailable. Choose another backup.',
            '无法使用先前的存档备份。请选择其他备份。',
            '無法使用先前的存檔備份。請選擇其他備份。',
          )
        : t(
            'This backup is no longer available. Choose another backup.',
            '此备份已不可用。请选择其他备份。',
            '此備份已無法使用。請選擇其他備份。',
          ),
    });
  }, [preview, previewMissing, action.pending]);

  const previewLabel = t('Preview restore', '预览恢复', '預覽還原');
  const exportLabel = t('Export', '导出', '匯出');
  const deleteLabel = t('Delete…', '删除…', '刪除…');
  const pinLabel = t('Pin', '置顶', '釘選');
  const unpinLabel = t('Unpin', '取消置顶', '取消釘選');
  function backupAction(label: string, id: string) {
    const reference = references.get(id);
    return reference ? label + ' · ' + reference.text : undefined;
  }

  function openPreview(snapshot: Snapshot, fromReceipt = false) {
    const reference = references.get(snapshot.id);
    setFailedRestore(undefined);
    void action.run(async () => {
      if (typeof status === 'string') setStatus('');
      try {
        const result = await readRestorePreview(api, instanceId, snapshot.id);
        setPreview({ ...result, reference, fromReceipt });
      } catch (error) {
        reloadHistory();
        throw error;
      }
    });
  }

  const openedRecovery = useRef<string | undefined>(undefined);
  useEffect(() => {
    const id = initialRecoveryId;
    if (!id || openedRecovery.current === id || !snapshots || history.pending || history.error || action.pending)
      return;
    openedRecovery.current = id;
    onRecoveryOpened?.(id);
    const original = snapshots.find((snapshot) => snapshot.id === id);
    if (original) openPreview(original, true);
    else
      setFailedRestore({
        id,
        message: t(
          'The backup of your previous saves is unavailable.',
          '无法使用先前的存档备份。',
          '無法使用先前的存檔備份。',
        ),
      });
  }, [initialRecoveryId, onRecoveryOpened, snapshots, history.pending, history.error, action.pending]);

  async function restore(from: LocalPreview) {
    if (!from.review) return;
    setStatus('');
    try {
      const result = await api.restoreSnapshot(instanceId, from.snapshot.id, from.minecraftVersionRisk, from.review);
      setStatus({ ...from, ...result });
    } catch (error) {
      setFailedRestore({
        id: from.snapshot.id,
        message:
          error instanceof Error ? error.message : 'Restore failed. Check the current saves before trying again.',
      });
    } finally {
      setPreview(undefined);
      refresh();
    }
  }

  function backup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!worldAvailable) return;
    void action.run(async () => {
      setStatus('');
      await api.createSnapshot(
        instanceId,
        label.trim() || undefined,
        minecraft && world !== allWorlds ? { kind: 'world', id: world } : undefined,
      );
      setLabel('');
      history.reload();
      setStatus(t('Backup created.', '已创建备份。', '已建立備份。'));
    });
  }

  return (
    <section className="stack" aria-labelledby="saves-heading">
      <div className="section-heading">
        <h2 id="saves-heading" tabIndex={-1}>
          {t('Save history', '存档历史', '存檔歷史')}
        </h2>
        <div className="actions">
          <Button
            variant="outline"
            disabled={action.pending}
            onClick={() =>
              void action.run(async () => {
                setStatus('');
                const imported = await api.importSnapshot(instanceId);
                if (imported) {
                  history.reload();
                  setStatus(
                    t(
                      'Backup imported. Preview it before restoring.',
                      '已导入备份。恢复前请先预览。',
                      '已匯入備份。還原前請先預覽。',
                    ),
                  );
                }
              })
            }
          >
            {t('Import backup', '导入备份', '匯入備份')}
          </Button>
          <Button variant="ghost" disabled={history.pending || (minecraft && worlds.pending)} onClick={refresh}>
            {t('Refresh', '刷新', '重新整理')}
          </Button>
        </div>
      </div>
      {running && (
        <Alert role="status">
          <AlertDescription>
            {t('Close the game before changing its saves.', '请先关闭游戏再更改存档。', '請先關閉遊戲再變更存檔。')}
          </AlertDescription>
        </Alert>
      )}
      <form onSubmit={backup}>
        <FieldGroup className="search">
          {minecraft && (
            <Field data-disabled={savesBusy || action.pending || undefined}>
              <FieldLabel className="sr-only" htmlFor={scopeId}>
                {t('Backup scope', '备份范围', '備份範圍')}
              </FieldLabel>
              <Select
                items={scopeItems}
                value={world}
                disabled={savesBusy || action.pending || (worlds.pending && !worlds.data)}
                onValueChange={(item) => setWorld(item ?? allWorlds)}
              >
                <SelectTrigger id={scopeId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {scopeItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field data-disabled={savesBusy || action.pending || undefined}>
            <FieldLabel className="sr-only" htmlFor={labelId}>
              {t('Backup label', '备份标签', '備份標籤')}
            </FieldLabel>
            <Input
              id={labelId}
              name="label"
              placeholder={t('Backup label (optional)', '备份标签（可选）', '備份標籤（選填）')}
              maxLength={120}
              value={label}
              disabled={savesBusy || action.pending}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <Button type="submit" disabled={savesBusy || action.pending || !worldAvailable}>
            <Archive aria-hidden="true" data-icon="inline-start" /> {t('Back up', '备份', '備份')}
          </Button>
        </FieldGroup>
      </form>
      {minecraft && (
        <MinecraftWorldTransfers
          api={api}
          instanceId={instanceId}
          worldId={world !== allWorlds && worldAvailable ? world : undefined}
          locked={savesBusy || action.pending}
          imported={(id) => {
            reloadWorlds();
            setWorld(id);
          }}
        />
      )}
      {minecraft && <Failure error={worlds.error} retry={worlds.reload} />}
      {minecraft && !worldAvailable && !worlds.pending && (
        <Failure
          error={t(
            'The selected world is unavailable. Choose another world or back up all worlds.',
            '无法使用所选世界。请选择其他世界或备份所有世界。',
            '無法使用所選世界。請選取其他世界或備份所有世界。',
          )}
        />
      )}
      {instance.openSource?.saves && (
        <div className="grid gap-1 wrap-anywhere" role="status">
          <strong>
            {instance.openSource.saves.directory} · {instance.openSource.saves.format}
          </strong>
          {backupState === 'idle' && snapshots && (
            <p>
              {snapshots[0]
                ? t('Last local backup', '上次本地备份', '上次本機備份') + ' · ' + backupDate(snapshots[0].createdAt, t)
                : t('No local backups yet.', '尚无本地备份。', '尚無本機備份。')}
            </p>
          )}
          <p className="muted">
            {instance.openSource.saves.portable
              ? t(
                  'Play offline or review Cloud saves before playing and after closing the game. Uploads always need your approval.',
                  '你可以离线游玩，或在启动游戏前和退出后检查云存档。每次上传都需要确认。',
                  '你可以離線遊玩，或在啟動遊戲前和結束後檢查雲端存檔。每次上傳都需要確認。',
                )
              : t('This publisher supports local saves only.', '发行商仅支持本地存档。', '發行商僅支援本機存檔。')}
          </p>
        </div>
      )}
      <Failure error={history.error} retry={history.reload} />
      <Failure error={automatic.error} retry={automatic.reload} />
      {backupState === 'running' && <Pending>{t('Backing up saves…', '正在备份存档…', '正在備份存檔…')}</Pending>}
      {automatic.status?.state === 'failed' && (
        <div className="grid gap-2">
          <Failure
            error={
              t('Automatic backup failed. ', '自动备份失败。', '自動備份失敗。') +
              recoveryMessage(automatic.status.message, t)
            }
          />
          <Button
            className="justify-self-start"
            variant="outline"
            size="sm"
            disabled={savesBusy || action.pending}
            onClick={() =>
              void action.run(async () => {
                setStatus('');
                await api.retryAutomaticBackup(instanceId);
                refresh();
                setStatus(t('Automatic backup complete.', '自动备份已完成。', '自動備份已完成。'));
              })
            }
          >
            {t('Retry automatic backup', '重试自动备份', '重試自動備份')}
          </Button>
        </div>
      )}
      {!deleting && <Failure error={action.error} />}
      {failedRestore && !failedRow && (
        <div className="rounded-lg p-1" tabIndex={-1} ref={focusResult}>
          <Failure error={failedRestore.message} />
        </div>
      )}
      {status && !preview && (
        <Alert role="status" tabIndex={-1} ref={typeof status === 'string' ? undefined : focusResult}>
          <AlertDescription className="grid gap-1 [overflow-wrap:anywhere] [&_p:not(:last-child)]:mb-0">
            {typeof status === 'string' ? (
              status
            ) : (
              <>
                <strong className="text-foreground">{t('Backup restored.', '已恢复备份。', '已還原備份。')}</strong>
                <p>
                  <bdi>{instanceName}</bdi>
                  {edition && (
                    <>
                      {' '}
                      · <bdi>{edition}</bdi>
                    </>
                  )}{' '}
                  ·{' '}
                  <bdi>
                    {status.snapshot.selection?.id ??
                      (minecraft
                        ? t('All worlds', '所有世界', '所有世界')
                        : t('Selected saves', '所选存档', '所選存檔'))}
                  </bdi>
                </p>
                <p>
                  {t('Restored from', '恢复来源', '還原來源')}{' '}
                  {status.snapshot.label && (
                    <strong>
                      <bdi>{status.snapshot.label}</bdi> ·{' '}
                    </strong>
                  )}
                  {backupDate(status.snapshot.createdAt, t)}
                  {sourceReference && (
                    <>
                      {' '}
                      <Identifier
                        value={status.snapshot.id}
                        preview={sourceReference}
                        label={t('Backup', '备份', '備份')}
                      />
                    </>
                  )}
                </p>
                {status.snapshot.visualNovelSession && (
                  <p>
                    {t('Setup at exit', '退出时的配置', '結束時的設定')} ·{' '}
                    <bdi>{sessionSetupName(status.snapshot.visualNovelSession, t)}</bdi>
                    {t('. Your launch setup is unchanged.', '。启动配置未更改。', '。啟動設定未變更。')}
                  </p>
                )}
                {status.minecraftVersionRisk ? (
                  <p>{minecraftVersionNotice(status.minecraftVersionRisk, t, 'receipt')}</p>
                ) : (
                  status.snapshot.minecraft && (
                    <p>
                      {t('Backup from Minecraft', '备份来自 Minecraft', '備份來自 Minecraft')}{' '}
                      {status.snapshot.minecraft.version}
                    </p>
                  )
                )}
                {status.targets.some((target) => target.sharedWith?.length) && (
                  <p>
                    {t(
                      'The restore also changed saves used by other installations.',
                      '此次恢复也更改了其他安装使用的存档。',
                      '此次還原也變更了其他安裝使用的存檔。',
                    )}
                  </p>
                )}
                {recoveryId &&
                  (history.pending ? (
                    <p>
                      {t(
                        'Checking the backup of your previous saves…',
                        '正在检查先前的存档备份…',
                        '正在檢查先前的存檔備份…',
                      )}
                    </p>
                  ) : history.error ? (
                    <p>
                      {t(
                        'Refresh save history to check the backup of your previous saves.',
                        '请刷新存档历史，检查先前的存档备份。',
                        '請重新整理存檔歷史，檢查先前的存檔備份。',
                      )}
                    </p>
                  ) : recovery ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Button
                        id={recoveryButtonId}
                        className="text-foreground"
                        variant="outline"
                        size="sm"
                        disabled={action.pending}
                        onClick={() => openPreview(recovery, true)}
                      >
                        {t('Preview replaced saves', '预览被替换的存档', '預覽被取代的存檔')}
                      </Button>
                      {references.has(recovery.id) && (
                        <Identifier
                          value={recovery.id}
                          preview={references.get(recovery.id)}
                          label={t('Replaced saves', '被替换的存档', '被取代的存檔')}
                        />
                      )}
                    </div>
                  ) : (
                    <p>
                      {t(
                        'The backup of your previous saves is unavailable.',
                        '无法使用先前的存档备份。',
                        '無法使用先前的存檔備份。',
                      )}
                    </p>
                  ))}
              </>
            )}
          </AlertDescription>
        </Alert>
      )}
      {action.pending && <Pending>{t('Working on saves…', '正在处理存档…', '正在處理存檔…')}</Pending>}
      {history.pending && !history.data && (
        <Pending>{t('Loading save history…', '正在加载存档历史…', '正在載入存檔歷史…')}</Pending>
      )}
      {issues && issues.length > 0 && (
        <div className="space-y-1">
          <p className="font-medium">
            {t(
              `${issues.length} ${issues.length === 1 ? 'backup record' : 'backup records'} could not be read`,
              `无法读取 ${issues.length} 条备份记录`,
              `無法讀取 ${issues.length} 筆備份紀錄`,
            )}
          </p>
          <details>
            <NativeDisclosureSummary
              moreLabel={t('Show more', '展开', '展開')}
              lessLabel={t('Show less', '收起', '收合')}
            />
            <ul className="mt-2 divide-y divide-border text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {issues.map(({ id, reason }) => (
                <li className="grid py-1.5" key={id}>
                  <Identifier value={id} full label={t('Unreadable backup', '无法读取的备份', '無法讀取的備份')} />
                  <span>
                    {reason === 'invalid-metadata'
                      ? t('Invalid metadata', '元数据无效', '中繼資料無效')
                      : t('Metadata unavailable', '无法获取元数据', '無法取得中繼資料')}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
      {history.data?.snapshots.length === 0 && issues?.length === 0 && (
        <EmptyState
          density="compact"
          headingLevel={3}
          title={t('No local backups yet.', '尚无本地备份。', '尚無本機備份。')}
        />
      )}
      {preview && (
        <RestoreReview
          api={api}
          instance={instance}
          edition={edition}
          preview={preview}
          savesBusy={savesBusy || history.pending || !!history.error || !!previewMissing}
          action={action}
          setPreview={(value) => {
            setPreview(value && { ...value, reference: preview.reference, fromReceipt: !!preview.fromReceipt });
            if (!value) {
              const trigger =
                preview.fromReceipt && recoveryId === preview.snapshot.id
                  ? recoveryButtonId
                  : labelId + preview.snapshot.id;
              requestAnimationFrame(() =>
                (document.getElementById(trigger) ?? document.getElementById('saves-heading'))?.focus(),
              );
            }
          }}
          restore={(from) => (from.minecraftVersionRisk ? action.run(() => restore(from)) : restore(from))}
        />
      )}
      {!preview && (
        <ul className="rows">
          {snapshots?.map((snapshot) => (
            <li className="row-item" key={snapshot.id}>
              {snapshot.id === failedRow?.id && (
                <div className="mt-2 rounded-lg p-1" tabIndex={-1} ref={focusResult}>
                  <Failure error={failedRestore?.message} />
                </div>
              )}
              <div className="row-content">
                <SnapshotDetails snapshot={snapshot} reference={references.get(snapshot.id)} />
                <div className="actions">
                  <Button
                    variant="outline"
                    disabled={action.pending}
                    id={labelId + snapshot.id}
                    aria-label={backupAction(previewLabel, snapshot.id)}
                    onClick={() => openPreview(snapshot)}
                  >
                    {previewLabel}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={action.pending}
                    aria-label={backupAction(snapshot.pinned ? unpinLabel : pinLabel, snapshot.id)}
                    onClick={() =>
                      void action.run(async () => {
                        setStatus('');
                        const pinned = !snapshot.pinned;
                        await api.setSnapshotPinned(instanceId, snapshot.id, pinned);
                        setStatus(
                          pinned
                            ? t('Backup pinned.', '已置顶备份。', '已釘選備份。')
                            : t('Backup unpinned.', '已取消置顶备份。', '已取消釘選備份。'),
                        );
                        history.reload();
                      })
                    }
                  >
                    {snapshot.pinned ? unpinLabel : pinLabel}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={action.pending}
                    aria-label={backupAction(exportLabel, snapshot.id)}
                    onClick={() =>
                      void action.run(async () => {
                        setStatus('');
                        const folder = await api.exportSnapshot(instanceId, snapshot.id);
                        if (folder) setStatus(t('Backup exported to ', '备份已导出至 ', '備份已匯出至 ') + folder);
                      })
                    }
                  >
                    {exportLabel}
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={backupAction(deleteLabel, snapshot.id)}
                    disabled={action.pending || snapshot.pinned}
                    onClick={() => {
                      setStatus('');
                      setDeleting(snapshot);
                    }}
                  >
                    {deleteLabel}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <AlertDialog
        open={deleting !== undefined}
        onOpenChange={(open) => {
          if (!open && !action.pending) setDeleting(undefined);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Delete this backup?', '删除此备份？', '刪除此備份？')}</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              {t('', '将从存档历史中删除“', '將從存檔歷史中刪除「')}
              <bdi>
                {deleting
                  ? [
                      backupTitle(deleting, t),
                      deleting.label && backupDate(deleting.createdAt, t),
                      references.get(deleting.id)?.text,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : t('This backup', '此备份', '此備份')}
              </bdi>
              {t(' will be removed from the save history.', '”。', '」。')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Failure error={action.error} />
          {action.pending && <Pending>{t('Deleting backup…', '正在删除备份…', '正在刪除備份…')}</Pending>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={action.pending}>{t('Keep backup', '保留备份', '保留備份')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={action.pending}
              onClick={() => {
                if (!deleting) return;
                void action.run(async () => {
                  await api.deleteSnapshot(instanceId, deleting.id);
                  setPreview((current) => (current?.snapshot.id === deleting.id ? undefined : current));
                  setDeleting(undefined);
                  setStatus(t('Backup deleted.', '已删除备份。', '已刪除備份。'));
                  history.reload();
                });
              }}
            >
              {t('Delete backup', '删除备份', '刪除備份')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function focusResult(node: HTMLElement | null) {
  node?.focus({ preventScroll: true });
  node?.scrollIntoView({ block: 'center' });
}

function minecraftVersionNotice(
  { source, backupVersion, targetVersion }: NonNullable<RestorePreview['minecraftVersionRisk']>,
  t: GameText,
  step: 'preview' | 'receipt',
) {
  const origin =
    source === 'world'
      ? t(
          `This backup includes a world saved in Minecraft ${backupVersion}.`,
          `此备份包含用 Minecraft ${backupVersion} 保存的世界。`,
          `此備份包含用 Minecraft ${backupVersion} 儲存的世界。`,
        )
      : t(
          `This backup records Minecraft ${backupVersion}.`,
          `此备份记录的版本是 Minecraft ${backupVersion}。`,
          `此備份記錄的版本是 Minecraft ${backupVersion}。`,
        );
  return (
    origin +
    (step === 'receipt'
      ? t(
          ` This instance still uses Minecraft ${targetVersion}.`,
          `此实例仍使用 Minecraft ${targetVersion}。`,
          `此實例仍使用 Minecraft ${targetVersion}。`,
        )
      : t(
          ` This instance uses Minecraft ${targetVersion}. Opening restored worlds in the older version can damage them.`,
          `此实例使用 Minecraft ${targetVersion}。用旧版本打开恢复的世界可能会损坏这些世界。`,
          `此實例使用 Minecraft ${targetVersion}。用舊版本開啟還原的世界可能會損壞這些世界。`,
        ))
  );
}

export function RestoreReview({
  api,
  instance,
  edition,
  preview,
  savesBusy,
  action,
  setPreview,
  restore,
}: {
  api: Pick<DesktopApi, 'previewRestore'>;
  instance: Instance;
  edition?: string | undefined;
  preview: LocalPreview;
  savesBusy: boolean;
  action: ReturnType<typeof useAction>;
  setPreview(value: RestorePreview | undefined): void;
  restore(preview: LocalPreview): Promise<void>;
}) {
  const { id: instanceId, name: instanceName } = instance;
  const minecraft = instance.kind === 'minecraft';
  const versionRisk = preview.minecraftVersionRisk;
  const shared = preview.targets.some((target) => target.sharedWith?.length);
  const peers = identityPeers(
    [instance, ...preview.targets.flatMap((target) => target.sharedWith ?? [])],
    (row) => row.id,
    (row) => [
      row.name,
      row.installSource && installSourceLabel(row.installSource),
      'archived' in row && row.archived === true,
    ],
  );
  const moved = preview.visualNovel?.sources.some((source) => source.changedLocation);
  const t = useGameText();
  const [confirmed, setConfirmed] = useState<RestorePreview>();
  const confirmId = useId();
  const approved = shared && confirmed === preview;
  async function submit() {
    if (savesBusy || !preview.review || (shared && !approved)) return;
    await restore(approved ? { ...preview, review: { ...preview.review, confirmShared: true } } : preview);
  }
  return (
    <div
      className="grid min-w-0 gap-3 border-t px-2 py-4 outline-offset-4 [overflow-wrap:anywhere]"
      role="region"
      aria-label={t('Restore preview', '恢复预览', '還原預覽')}
      tabIndex={-1}
      ref={focusResult}
    >
      <h3>
        {preview.fromReceipt
          ? t('Saves replaced by this restore', '本次恢复替换的存档', '本次還原取代的存檔')
          : t('Restore destinations', '恢复位置', '還原位置')}
      </h3>
      <SnapshotDetails snapshot={preview.snapshot} reference={preview.reference} />
      {preview.snapshot.visualNovelSession && <RestoreSetup session={preview.snapshot.visualNovelSession} />}
      <p className="[overflow-wrap:anywhere]">
        {t('Restore to', '恢复至', '還原至')}{' '}
        <strong>
          <bdi>{instanceName}</bdi>
        </strong>
        {edition && !peers.has(instanceId) && (
          <>
            {' '}
            · <bdi>{edition}</bdi>
          </>
        )}
        {(shared || moved) && (
          <>
            {(!edition || peers.has(instanceId)) && instance.installSource && (
              <>
                {' '}
                · <bdi>{installSourceLabel(instance.installSource)}</bdi>
              </>
            )}
            {peers.has(instanceId) && (
              <>
                {' '}
                <Identifier
                  value={instanceId}
                  peers={peers.get(instanceId)}
                  label={t('Installation', '安装', '安裝')}
                />
              </>
            )}
          </>
        )}
      </p>
      {minecraft && !preview.snapshot.minecraft && (
        <p className="[overflow-wrap:anywhere]">
          {preview.snapshot.selection ? (
            <>
              {t('World', '世界', '世界')} <bdi>{preview.snapshot.selection.id}</bdi>
            </>
          ) : (
            t('All worlds', '所有世界', '所有世界')
          )}
        </p>
      )}
      {preview.visualNovel && (
        <VisualNovelRestoreFolders
          plan={preview.visualNovel}
          disabled={savesBusy || action.pending}
          change={(choices) => {
            setConfirmed(undefined);
            void action.run(async () =>
              setPreview(await readRestorePreview(api, instanceId, preview.snapshot.id, choices)),
            );
          }}
        />
      )}
      {versionRisk && (
        <Alert variant="destructive">
          <AlertDescription className="[overflow-wrap:anywhere]">
            {minecraftVersionNotice(versionRisk, t, 'preview')}
          </AlertDescription>
        </Alert>
      )}
      <ul className="rows">
        {preview.targets.map(({ path, files, bytes, sharedWith }) => {
          const current = preview.currentSaves[path];
          return (
            <li key={path} className="target">
              <strong>{path}</strong>
              {!!sharedWith?.length && (
                <div className="grid gap-2 rounded-lg bg-muted/60 p-3 text-sm">
                  <strong>
                    {t('Other installations using these saves', '其他使用这些存档的安装', '其他使用這些存檔的安裝')}
                  </strong>
                  <ul className="grid gap-2">
                    {sharedWith.map((other) => (
                      <li key={JSON.stringify([other.id, other.path])} className="grid min-w-0 gap-1">
                        <span>
                          <bdi>{other.name}</bdi>
                          {other.installSource && (
                            <>
                              {' '}
                              · <bdi>{installSourceLabel(other.installSource)}</bdi>
                            </>
                          )}
                          {other.archived && ' · ' + t('Archived', '已归档', '已封存')}{' '}
                          {peers.has(other.id) && (
                            <Identifier
                              value={other.id}
                              peers={peers.get(other.id)}
                              label={t('Installation', '安装', '安裝')}
                            />
                          )}
                        </span>
                        {other.path !== path && (
                          <span>
                            {t('Overlapping folder', '重叠文件夹', '重疊資料夾')} · <bdi>{other.path}</bdi>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <dl className="grid gap-2 sm:grid-cols-2">
                <div>
                  <dt className="font-medium">{t('Current save', '当前存档', '目前存檔')}</dt>
                  <dd>
                    {current ? (
                      <MetaLine items={[formatFileCount(current.files, t), formatSize(current.bytes)]} />
                    ) : (
                      t('No save at this location', '此处没有存档', '此處沒有存檔')
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">{t('After restore', '恢复后', '還原後')}</dt>
                  <dd>
                    <MetaLine items={[formatFileCount(files, t), formatSize(bytes)]} />
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
      {preview.targets.some(({ path }) => preview.currentSaves[path]) && (
        <p>
          {t(
            'Launcher will keep the saves it replaces in a separate “Before restore” backup.',
            '启动器会先将被替换的存档另存为“Before restore”备份。',
            '啟動器會先將被取代的存檔另存為「Before restore」備份。',
          )}
        </p>
      )}
      {preview.visualNovel && !preview.review && (
        <p className="muted" role="status">
          {!preview.visualNovel.destinations.length
            ? t(
                'Choose a save folder in Settings, then preview this backup again.',
                '请在设置中选择存档文件夹，再重新预览此备份。',
                '請在設定中選取存檔資料夾，再重新預覽此備份。',
              )
            : preview.visualNovel.choices.length < preview.visualNovel.sources.length
              ? t(
                  'Choose a destination for each folder or leave it in the backup.',
                  '请为每个文件夹选择恢复位置，或将其保留在备份中。',
                  '請為每個資料夾選取還原位置，或將其保留在備份中。',
                )
              : t(
                  'Choose at least one destination to restore saves.',
                  '请至少选择一个恢复位置。',
                  '請至少選取一個還原位置。',
                )}
        </p>
      )}
      {shared && preview.review && (
        <Field orientation="horizontal">
          <Checkbox
            id={confirmId}
            checked={approved}
            disabled={savesBusy || action.pending}
            onCheckedChange={(value) => setConfirmed(value ? preview : undefined)}
          />
          <FieldLabel htmlFor={confirmId}>
            {t(
              'I understand this changes saves for the listed installations.',
              '我明白此操作会更改上述安装的存档。',
              '我瞭解此操作會變更上述安裝的存檔。',
            )}
          </FieldLabel>
        </Field>
      )}
      <div className="actions">
        {versionRisk ? (
          <ConfirmAction
            key={versionRisk.targetVersion}
            label={t('Restore this backup', '恢复此备份', '還原此備份')}
            title={t(
              'Restore to an older Minecraft version?',
              '恢复到较旧的 Minecraft 版本？',
              '還原至較舊的 Minecraft 版本？',
            )}
            description={
              <>
                {preview.reference && (
                  <>
                    {t('Backup', '备份', '備份')} <bdi className="wrap-anywhere">{preview.reference.text}</bdi>
                    {t('. ', '。', '。')}
                  </>
                )}
                {t(
                  `Opening worlds from Minecraft ${versionRisk.backupVersion} in ${versionRisk.targetVersion} can damage them. Launcher backs up any live saves it replaces.`,
                  `用 Minecraft ${versionRisk.targetVersion} 打开来自 ${versionRisk.backupVersion} 的世界可能会损坏这些世界。启动器会先备份被替换的存档。`,
                  `用 Minecraft ${versionRisk.targetVersion} 開啟來自 ${versionRisk.backupVersion} 的世界可能會損壞這些世界。啟動器會先備份被取代的存檔。`,
                )}
              </>
            }
            disabled={!preview.review || savesBusy || action.pending || (shared && !approved)}
            destructive
            confirm={submit}
          />
        ) : (
          <Button
            variant="destructive"
            disabled={!preview.review || savesBusy || action.pending || (shared && !approved)}
            onClick={() => void action.run(submit)}
          >
            {shared
              ? t('Restore shared saves', '恢复共享存档', '還原共用存檔')
              : preview.visualNovel?.choices.some(({ targetId }) => targetId === null)
                ? t('Restore selected folders', '恢复所选文件夹', '還原所選資料夾')
                : t('Restore this backup', '恢复此备份', '還原此備份')}
          </Button>
        )}
        <Button variant="ghost" disabled={action.pending} onClick={() => setPreview(undefined)}>
          {t('Cancel', '取消', '取消')}
        </Button>
      </div>
    </div>
  );
}

function backupTitle(snapshot: Snapshot, t: GameText) {
  const name = snapshot.label || backupDate(snapshot.createdAt, t);
  return snapshot.visualNovelSession ? name + ' · ' + sessionSetupName(snapshot.visualNovelSession, t) : name;
}

function minecraftFacts({ minecraft, selection }: Snapshot, t: GameText) {
  if (!minecraft) return [];
  return [
    selection ? t('World', '世界', '世界') + ' · ' + selection.id : t('All worlds', '所有世界', '所有世界'),
    'Minecraft ' + minecraft.version,
    [minecraftLoaderNames[minecraft.loader], minecraft.loaderVersion].filter(Boolean).join(' '),
    minecraft.mods.length > 0 && minecraft.mods.length + t(' mods', ' 个模组', ' 個模組'),
  ];
}

function snapshotFacts(snapshot: Snapshot, t: GameText) {
  return [
    backupTitle(snapshot, t),
    backupDate(snapshot.createdAt, t),
    formatFileCount(snapshot.files, t),
    formatSize(snapshot.bytes),
    ...minecraftFacts(snapshot, t),
  ];
}

export function SnapshotDetails({
  snapshot,
  reference,
}: {
  snapshot: Snapshot;
  reference?: BackupReference | undefined;
}) {
  const t = useGameText();
  const created = backupDate(snapshot.createdAt, t);
  return (
    <div className="row-text">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <strong className="wrap-anywhere">
          <bdi>{backupTitle(snapshot, t)}</bdi>
        </strong>
        {reference && <Identifier value={snapshot.id} preview={reference} label={t('Backup', '备份', '備份')} />}
        {snapshot.pinned && <Badge variant="secondary">{t('Pinned', '已置顶', '已釘選')}</Badge>}
      </div>
      <MetaLine
        className="muted"
        items={[snapshot.label && created, formatFileCount(snapshot.files, t), formatSize(snapshot.bytes)]}
      />
      {snapshot.minecraft && <MetaLine className="muted" items={minecraftFacts(snapshot, t)} />}
    </div>
  );
}

function formatFileCount(files: number, t: GameText) {
  const count = integers.format(files);
  return t(`${count} ${files === 1 ? 'file' : 'files'}`, `${count} 个文件`, `${count} 個檔案`);
}

export function trashForecast(after: ReturnType<typeof trashProjection>, bytes: number, t: GameText) {
  const amount = after.trashBytes.toLocaleString();
  const freed = bytes.toLocaleString();
  return t(
    'Occupied slots after moving · ' +
      after.slots +
      '. Backups in Trash · ' +
      after.trashFiles +
      ' (' +
      amount +
      ' bytes). Clearing ends recovery. Permanent removal releases one slot and ' +
      freed +
      ' reserved bytes.',
    '移动后仍占 ' +
      after.slots +
      ' 个名额，回收站中有 ' +
      after.trashFiles +
      ' 个备份（' +
      amount +
      ' 字节）。清空后无法恢复。永久删除完成后释放一个名额和 ' +
      freed +
      ' 字节。',
    '移動後仍佔 ' +
      after.slots +
      ' 個名額，資源回收筒中有 ' +
      after.trashFiles +
      ' 個備份（' +
      amount +
      ' 位元組）。清空後無法還原。永久刪除完成後釋出一個名額和 ' +
      freed +
      ' 位元組。',
  );
}

export function SaveUsageLine({ usage }: { usage: SaveUsage }) {
  const { usedBytes, chargedBytes, reservedBytes, quotaBytes } = usage;
  const discounted = chargedBytes !== usedBytes;
  const { usedFiles, reservedFiles, quotaFiles, trashFiles, trashBytes } = usage;
  const slots = usedFiles + reservedFiles;
  const pending = reservedFiles - trashFiles;
  const facts = [
    formatSize(chargedBytes) + (discounted ? ' counted' : ' used'),
    ...(reservedBytes ? [formatSize(reservedBytes) + ' reserved'] : []),
    ...(quotaBytes === null ? [] : [formatSize(quotaBytes) + ' limit']),
    ...(discounted ? [formatSize(usedBytes) + ' in backups'] : []),
    quotaFiles === null ? slots + ' slots used' : slots + ' of ' + quotaFiles + ' slots used',
    ...(pending ? [pending + ' pending (' + formatSize(reservedBytes - trashBytes) + ')'] : []),
    ...(trashFiles ? [trashFiles + ' in Trash (' + formatSize(trashBytes) + ')'] : []),
  ];
  return (
    <MetaLine
      items={facts.map((fact) => (
        <span key={fact} className="inline-block">
          {fact}
        </span>
      ))}
    />
  );
}
