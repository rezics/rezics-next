import { useGameText, type GameText } from './game-text';
import { formatSize } from './file-size';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { StorageInventory } from './save-inventory';
import { Identifier } from './identifier';
import { editionNames } from './library/model/library-model';
import { isVisualNovelSaveRoot, type Instance, type RestorePreview, type Snapshot } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  privateSaveKind,
  saveKindNames,
  type SaveAction,
  type SaveReview,
  type StoredSave,
} from '../shared/saves-cloud';
import { Failure, Pending, useAction, useRemote } from './actions';
import type { CloudProps } from './cloud-props';
import {
  trashForecast,
  readRestorePreview,
  RestoreReview,
  saveFolderName,
  SaveUsageLine,
  SnapshotDetails,
} from './saves';

function details(save: StoredSave, t: GameText) {
  const scope = save.worldId
    ? 'World ' + (save.worldName ?? shortenIdentifier(save.worldId))
    : saveKindNames[save.kind];
  return [
    scope,
    t('Backup made ', '备份时间 ', '備份時間 ') + new Date(save.savedAt).toLocaleString(),
    t('Upload started ', '开始上传 ', '開始上傳 ') + new Date(save.createdAt).toLocaleString(),
    t('Device ', '设备 ', '裝置 ') + save.sourceDevice,
    save.gameVersion ? t('Game ', '游戏 ', '遊戲 ') + save.gameVersion : t('Version unknown', '版本未知', '版本未知'),
    save.diverged &&
      (save.commonGeneration
        ? t('Shared ancestor #', '共同来源 #', '共同來源 #') + save.commonGeneration
        : t('No shared backup visible', '未找到共同来源', '未找到共同來源')),
    <span key="bytes" className="inline-block">
      {formatSize(save.bytes)}
    </span>,
  ];
}

function TransferReview({
  review,
  instance,
  edition,
  disabled,
  apply,
  cancel,
}: {
  review: SaveReview;
  instance: Instance;
  edition: string | undefined;
  disabled: boolean;
  apply(parentId: string | null, confirmedFolder: boolean): void;
  cancel(): void;
}) {
  const t = useGameText();
  const [parent, setParent] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const remove = review.action === 'delete';
  const upload = review.action === 'upload' ? review : undefined;
  const chooseBase = upload && !upload.matching && upload.parents.length > 0;
  const options = [
    { value: 'separate', label: t('Keep as a separate variant', '保留为独立分支', '保留為獨立分支') },
    ...(upload?.parents ?? []).map((s) => ({
      value: s.snapshotId,
      label: 'Continue #' + s.generation + ' · ' + new Date(s.savedAt).toLocaleString() + ' · ' + s.sourceDevice,
    })),
  ];
  return (
    <div className="version-list stack wrap-anywhere" aria-label="Cloud backup review">
      <h3>
        {remove
          ? t('Move this cloud copy to Trash?', '将此云端副本移到回收站？', '將此雲端副本移到資源回收筒？')
          : upload
            ? 'Review upload'
            : 'Review download'}
      </h3>
      <bdi>{[instance.name, edition].filter(Boolean).join(' · ')}</bdi>
      <NativeDisclosure label="Verify backup">
        <p>
          Profile <Identifier value={review.profileId} label="Profile" full />
        </p>
        {review.action !== 'upload' && (
          <p>
            Backup <Identifier value={review.remote.snapshotId} full label="Backup" />
          </p>
        )}
        <p>
          SHA-256{' '}
          <Identifier value={review.action === 'upload' ? review.sha256 : review.remote.sha256} full label="SHA-256" />
        </p>
      </NativeDisclosure>
      {review.folder && (
        <div className="grid gap-2">
          <strong>{upload ? 'Backed up from' : 'Save folder on this computer'}</strong>
          <code className="select-all">
            <bdi>{review.folder}</bdi>
          </code>
          {upload?.files && (
            <>
              <ul className="max-h-48 overflow-auto" aria-label="Files in this backup">
                {upload.files.map((file) => (
                  <li key={file.name}>
                    <bdi>{file.name}</bdi> · {file.name.endsWith('/') ? 'Folder' : formatSize(file.bytes)}
                  </li>
                ))}
              </ul>
              <p>Check every file. Saves can contain private data even when Launcher recognizes their names.</p>
            </>
          )}
        </div>
      )}
      {review.action === 'upload' ? (
        <>
          <SnapshotDetails snapshot={review.local} />
          <ul>
            {review.roots.map((root) => (
              <li key={root.id}>
                {isVisualNovelSaveRoot(root.id)
                  ? saveFolderName(root.id, t)
                  : t('World ', '世界 ', '世界 ') + review.local.selection?.id}
                {' · '}
                {root.files} files · {formatSize(root.bytes)}
              </li>
            ))}
          </ul>
          <MetaLine items={[formatSize(review.bytes) + ' to transfer']} />
          <p>All files in these backup folders go to your private storage. Labels, pins and mod lists stay here.</p>
          {review.matching?.state === 'complete' && <p>Already saved as #{review.matching.generation}.</p>}
          {review.matching?.state === 'uploading' && (
            <p>
              Resume #{review.matching.generation} with {review.matching.nextChunk} chunks already received.
            </p>
          )}
          {chooseBase && (
            <>
              <p>
                {t(
                  'Choose the copy you continued playing, or keep this save separate. All previous copies stay available.',
                  '选择继续游玩的副本，或单独保存此次进度。所有先前副本都会保留。',
                  '選擇繼續遊玩的副本，或單獨儲存此次進度。所有先前副本都會保留。',
                )}
              </p>
              <Select items={options} value={parent} onValueChange={setParent} disabled={disabled}>
                <SelectTrigger aria-label="Earlier cloud backup">
                  <SelectValue placeholder="Choose earlier copy or separate variant" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {options.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </>
          )}
        </>
      ) : (
        <>
          <MetaLine items={['#' + review.remote.generation, ...details(review.remote, t)]} />
          <p>
            {remove
              ? t(
                  'You can restore this generation from account Trash for 30 days unless you clear it sooner. Other generations and local saves stay in place. ',
                  '本备份可在回收站中保留 30 天，提前清空后无法恢复。其他备份和本地存档会保留。',
                  '本備份可在資源回收筒中保留 30 天，提前清空後無法還原。其他備份和本機存檔會保留。',
                ) + trashForecast(review.after, review.remote.bytes, t)
              : t(
                  'Verify this copy and add it to local Save history. Preview the destinations separately before replacing live saves.',
                  '验证副本并添加到本地存档历史。替换当前存档前需另行预览目标位置。',
                  '驗證副本並新增至本機存檔歷史。取代目前存檔前需另行預覽目的地。',
                )}
          </p>
        </>
      )}
      {review.folder && upload?.matching?.state !== 'complete' && (
        <label className="flex items-center gap-2">
          <Checkbox checked={confirmed} disabled={disabled} onCheckedChange={setConfirmed} />
          {upload
            ? 'I checked these files. They contain only this game’s saves.'
            : 'This folder is dedicated to this game’s saves.'}
        </label>
      )}
      <div className="actions">
        {upload?.matching?.state !== 'complete' && (
          <Button
            variant={remove ? 'destructive' : 'default'}
            disabled={disabled || Boolean(chooseBase && !parent) || Boolean(review.folder && !confirmed)}
            onClick={() => apply(parent === 'separate' ? null : parent, confirmed)}
          >
            {remove
              ? t('Move to Trash', '移到回收站', '移到資源回收筒')
              : upload
                ? upload.matching
                  ? 'Resume upload'
                  : 'Upload backup'
                : t('Download to Save history', '下载到存档历史', '下載至存檔歷史')}
          </Button>
        )}
        <Button variant="outline" disabled={disabled} onClick={cancel}>
          Close
        </Button>
      </div>
    </div>
  );
}

function Backups({
  api,
  instance,
  instances,
  openGame,
  refresh,
  stop,
}: CloudProps & { instance: Instance; stop?: () => void }) {
  const t = useGameText();
  const instanceId = instance.id;
  const edition = useMemo(() => editionNames(instances).get(instanceId), [instances, instanceId]);
  const inventory = useRemote(useCallback(() => api.listCloudSaves(instanceId), [api, instanceId]));
  const data = inventory.data;
  const [review, setReview] = useState<SaveReview>();
  const [status, setStatus] = useState('');
  const [account, setAccount] = useState(false);
  const [imported, setImported] = useState<Snapshot>();
  const [preview, setPreview] = useState<RestorePreview & { fromReceipt?: boolean }>();
  const [recoveryId, setRecoveryId] = useState<string>();
  const [chosenWorld, setWorld] = useState<string | null>(null);
  const [limit, setLimit] = useState(10);
  const action = useAction();
  const disabled = action.pending || inventory.pending;
  const minecraft = instance.kind === 'minecraft';
  const localGame = instance.kind === 'local';
  const needsFolder = localGame && !data?.folder;
  const worlds = (data?.worlds ?? []).map((w) => ({ value: w.id, label: w.name }));

  const world = chosenWorld ?? (worlds.length === 1 ? worlds[0]!.value : null);
  useEffect(() => {
    if (account || action.pending) return;
    return api.onSaveHistoryChanged?.((changed) => {
      if (changed === instanceId) inventory.reload();
    });
  }, [account, action.pending, api, instanceId, inventory.reload]);

  function begin(kind: SaveAction, id: string) {
    if (!data) return;
    void action.run(async () => {
      setStatus('');
      setPreview(undefined);
      setRecoveryId(undefined);
      try {
        setReview(await api.previewCloudSave(instanceId, data.profileId, kind, id));
      } catch (error) {
        inventory.reload();
        throw error;
      }
    });
  }

  function apply(parentId: string | null, confirmedFolder: boolean) {
    if (!review) return;
    void action.run(async () => {
      try {
        const result = await api.applyCloudSave(review.ticket, parentId, confirmedFolder);
        if (result) {
          setImported(result);
          setStatus('Added to Save history. Live saves are unchanged.');
          refresh();
        } else setStatus(review.action === 'delete' ? 'Cloud copy moved to Trash.' : 'Backup uploaded.');
      } finally {
        setReview(undefined);
        inventory.reload();
      }
    });
  }

  async function restore(from: RestorePreview) {
    if (!from.review) return;
    const receipt = await api.restoreSnapshot(instanceId, from.snapshot.id, from.minecraftVersionRisk, from.review);
    setRecoveryId(receipt.recoverySnapshotId ?? undefined);
    setImported(undefined);
    setPreview(undefined);
    setStatus(
      t(
        'Backup restored. Any replaced saves are in Save history.',
        '已恢复备份。被替换的存档已保留在存档历史中。',
        '已還原備份。已將被取代的存檔保留在存檔歷史中。',
      ),
    );
    inventory.reload();
    refresh();
  }

  const all = (
    <Button variant="outline" className="justify-self-start" disabled={disabled} onClick={() => setAccount(true)}>
      All account backups
    </Button>
  );
  if (account)
    return (
      <StorageInventory
        api={api}
        back={() => {
          setAccount(false);
          setStatus('');
          inventory.reload();
        }}
      />
    );
  return (
    <>
      {stop && (
        <Button variant="outline" className="justify-self-start" disabled={disabled} onClick={stop}>
          {t('Use local saves only', '仅使用本地存档', '僅使用本機存檔')}
        </Button>
      )}
      {inventory.error && !review && !preview && all}
      {inventory.pending && <Pending>Checking backups…</Pending>}
      <Failure error={inventory.error} retry={inventory.reload} />
      <Failure error={action.error} />
      {action.pending && <Pending>Working on this backup… Check Tasks for transfer progress.</Pending>}
      {status && <p role="status">{status}</p>}
      {recoveryId && !preview && !review && (
        <div className="actions">
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() =>
              void action.run(async () => {
                const { snapshots } = await api.readSnapshotHistory(instanceId);
                if (!snapshots.some((row) => row.id === recoveryId)) {
                  setRecoveryId(undefined);
                  throw new Error(
                    t(
                      'The backup of your previous saves is unavailable.',
                      '无法使用先前的存档备份。',
                      '無法使用先前的存檔備份。',
                    ),
                  );
                }
                const original = await readRestorePreview(api, instanceId, recoveryId);
                setImported(original.snapshot);
                setPreview({ ...original, fromReceipt: true });
              })
            }
          >
            {t('Preview replaced saves', '预览被替换的存档', '預覽被取代的存檔')}
          </Button>
          <Identifier value={recoveryId} label={t('Replaced saves', '被替换的存档', '被取代的存檔')} />
        </div>
      )}
      {review ? (
        <TransferReview
          key={review.ticket}
          review={review}
          instance={instance}
          edition={edition}
          disabled={disabled}
          apply={apply}
          cancel={() => setReview(undefined)}
        />
      ) : (
        imported && (
          <div className="stack">
            {!preview && <SnapshotDetails snapshot={imported} />}
            {preview ? (
              <RestoreReview
                api={api}
                instance={instance}
                edition={edition}
                preview={preview}
                savesBusy={false}
                action={action}
                setPreview={(next) => {
                  if (!next && preview.fromReceipt) setImported(undefined);
                  setPreview(next && { ...next, fromReceipt: !!preview.fromReceipt });
                }}
                restore={restore}
              />
            ) : (
              <div className="actions">
                <Button
                  disabled={disabled}
                  onClick={() =>
                    void action.run(async () => setPreview(await readRestorePreview(api, instanceId, imported.id)))
                  }
                >
                  {t('Preview restore', '预览恢复', '預覽還原')}
                </Button>
                <Button
                  variant="outline"
                  disabled={disabled}
                  onClick={() =>
                    void action.run(async () => {
                      const folder = await api.exportSnapshot(instanceId, imported.id);
                      if (folder) setStatus('Backup exported to ' + folder);
                    })
                  }
                >
                  Export
                </Button>
                <Button variant="ghost" disabled={disabled} onClick={() => setImported(undefined)}>
                  {t('Keep in history', '保留在历史中', '保留在歷史中')}
                </Button>
              </div>
            )}
          </div>
        )
      )}
      {data && !review && !preview && !inventory.error && (
        <>
          <div className="section-heading">
            <div className="min-w-0 flex-1">
              <h3>Account save storage</h3>
              <p className="muted text-balance">
                <SaveUsageLine usage={data} />
              </p>
            </div>
            {all}
          </div>
          {((data.quotaFiles !== null && data.usedFiles + data.reservedFiles >= data.quotaFiles) ||
            (data.quotaBytes !== null && data.chargedBytes + data.reservedBytes >= data.quotaBytes)) && (
            <p role="status">
              {data.quotaFiles !== null && data.usedFiles + data.reservedFiles >= data.quotaFiles
                ? 'All backup slots are occupied. '
                : 'No space for new uploads. '}
              {data.reservedFiles > data.trashFiles && 'You can still resume a partial upload. '}
            </p>
          )}
          {localGame && (
            <div className="grid gap-2 wrap-anywhere">
              {data.folder ? (
                <p>
                  {instance.openSource ? 'Publisher save folder' : 'Selected save folder'} ·{' '}
                  <bdi className="select-all">{data.folder}</bdi>
                </p>
              ) : instance.openSource ? (
                <p role="status">
                  The publisher’s save folder is unavailable. Keep playing locally or check the installation.
                </p>
              ) : (
                <p role="status">
                  In game Settings, select a dedicated Save folder even if you already use <code>saves</code> or{' '}
                  <code>game/saves</code> for ordinary or protected play. Check that no other installation uses it.
                </p>
              )}
              <p className="muted">
                {instance.openSource
                  ? 'Review the files in the declared folder.'
                  : 'Choose a folder with only this game’s saves, such as .sav and .dat files.'}{' '}
                Programs, links, suspected credentials and unsupported files block transfer. The archive must fit in 2
                GiB.
              </p>
              {!!data.excluded && (
                <p className="muted">
                  {data.excluded} {data.excluded === 1 ? 'backup stays' : 'backups stay'} in local Save history. Only
                  eligible backups from this installation’s selected folder appear here.
                </p>
              )}
            </div>
          )}
          <p>
            Completed backups stay until deleted. To resume an upload, review the same backup within seven days of
            starting it.
          </p>
          {data.remote.length === 0 && <p className="muted">No cloud backups for this profile yet.</p>}
          {data.remote.some((s) => s.diverged) && (
            <p role="status">
              {t(
                'A later upload can contain older progress. Compare the devices and backup times. Download both variants to keep them before restoring.',
                '存档出现分支。请比较备份时间和设备，后上传的进度可能更早。先分别下载再恢复。',
                '存檔出現分支。請比較備份時間和裝置，後上傳的進度可能更早。先分別下載再還原。',
              )}
            </p>
          )}
          <ul className="rows">
            {data.remote.map((save) => {
              const parent = data.remote.find((s) => s.snapshotId === save.parentId);
              return (
                <li className="row-item py-2" key={save.snapshotId}>
                  <div className="section-heading">
                    <div className="row-text wrap-anywhere">
                      <strong>#{save.generation}</strong> {save.diverged && <Badge variant="secondary">Variant</Badge>}
                      {save.incompatible && (
                        <p role="status">
                          {t(
                            'Different release or save format. Both copies are retained.',
                            '发行版本或存档格式不同。已保留两份存档。',
                            '發行版本或存檔格式不同。已保留兩份存檔。',
                          )}
                        </p>
                      )}
                      {save.state !== 'complete' && <Badge variant="secondary">Partial upload</Badge>}
                      <MetaLine
                        className="muted"
                        items={[
                          ...details(save, t),
                          parent && parent.generation !== save.commonGeneration && 'From #' + parent.generation,
                        ]}
                      />
                    </div>
                    <div className="actions">
                      {save.state === 'complete' && !save.incompatible && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={disabled || needsFolder}
                          onClick={() => begin('download', save.snapshotId)}
                        >
                          Review download
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        onClick={() => begin('delete', save.snapshotId)}
                      >
                        Move to Trash…
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <h3>Local backups</h3>
          <div className="actions">
            {minecraft && (
              <Select
                items={worlds}
                value={world}
                onValueChange={setWorld}
                disabled={disabled || !worlds.length || (worlds.length === 1 && world === worlds[0]!.value)}
              >
                <SelectTrigger aria-label="World to back up">
                  <SelectValue placeholder={worlds.length ? 'Choose a world' : 'No worlds available'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {worlds.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
            <Button
              variant="outline"
              disabled={disabled || needsFolder || (minecraft && !worlds.some((w) => w.value === world))}
              onClick={() =>
                void action.run(async () => {
                  if (minecraft && !world) return;
                  const created = await api.createSnapshot(
                    instanceId,
                    undefined,
                    minecraft && world ? { kind: 'world', id: world } : undefined,
                  );
                  if (localGame) {
                    setStatus('Local backup created in Save history.');
                    const updated = await api.listCloudSaves(instanceId);
                    inventory.accept(updated);
                    setStatus(
                      updated.local.some((row) => row.id === created.id)
                        ? 'Local backup created. Review the files before uploading.'
                        : 'Backup kept in local Save history. Check for unsupported files or a changed save folder.',
                    );
                  } else {
                    setStatus('Local backup created. Choose Review upload to send it to private storage.');
                    inventory.reload();
                  }
                })
              }
            >
              Create local backup
            </Button>
            <Button variant="ghost" disabled={disabled} onClick={() => openGame(instanceId)}>
              Open game details
            </Button>
          </div>
          {minecraft && <p className="muted">Only single-world backups can be uploaded.</p>}
          {!data.local.length && !needsFolder && (
            <p>No eligible backups yet. Close the game and create one to upload.</p>
          )}
          <ul className="rows">
            {data.local.slice(0, limit).map((s) => (
              <li className="row-item" key={s.id}>
                <div className="section-heading">
                  <SnapshotDetails snapshot={s} />
                  <Button variant="outline" size="sm" disabled={disabled} onClick={() => begin('upload', s.id)}>
                    Review upload
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {data.local.length > limit && (
            <Button variant="ghost" onClick={() => setLimit(limit + 20)}>
              Show more backups
            </Button>
          )}
        </>
      )}
    </>
  );
}

function ManagedBackups(props: CloudProps & { instance: Instance }) {
  const [enabled, enable] = useState(false);
  const t = useGameText();
  const saves = props.instance.openSource?.saves;
  const [account, setAccount] = useState(false);
  if (account) return <StorageInventory api={props.api} back={() => setAccount(false)} />;
  const all = (
    <Button variant="outline" className="justify-self-start" onClick={() => setAccount(true)}>
      All account backups
    </Button>
  );
  if (!saves?.portable)
    return (
      <>
        <p>
          {t(
            'This release keeps saves on this computer. Open Save history to back up or restore.',
            '此版本使用本地存档。打开存档历史以备份或恢复。',
            '此版本使用本機存檔。開啟存檔歷史以備份或還原。',
          )}
        </p>
        {all}
      </>
    );
  return (
    <>
      <h3>
        {props.instance.name} · {props.instance.openSource?.version}
      </h3>
      <p>
        {t('Save folder', '存档文件夹', '存檔資料夾')} · <code>{saves.directory}</code> · {t('Format', '格式', '格式')}{' '}
        · <code>{saves.format}</code>.{' '}
        {t(
          'Only this folder can travel between builds of the same release and format. Link both installations to the same game profile.',
          '仅此文件夹可在相同发行版本及存档格式的构建之间迁移。请将两个安装关联至同一个游戏档案。',
          '僅此資料夾可在相同發行版本及存檔格式的組建之間移轉。請將兩個安裝連結至同一個遊戲設定檔。',
        )}
      </p>
      {enabled ? (
        <Backups {...props} stop={() => enable(false)} />
      ) : (
        <>
          <p>
            {t(
              'Play offline or check this game’s private backups before play and after exit. Each transfer requires a separate review.',
              '可以离线游玩，或在游戏开始前和退出后检查私有备份。每次传输都要单独确认。',
              '可以離線遊玩，或在遊戲開始前和結束後檢查私人備份。每次傳輸都要單獨確認。',
            )}
          </p>
          <Button variant="outline" className="justify-self-start" onClick={() => enable(true)}>
            {t('Check private backups', '检查私有备份', '檢查私人備份')}
          </Button>
          {all}
        </>
      )}
    </>
  );
}

export function CloudPanel(props: CloudProps) {
  const { instance } = props;
  const t = useGameText();
  return (
    <section className="stack" aria-label={t('Cloud saves', '云存档', '雲端存檔')}>
      <h2>{t('Cloud saves', '云存档', '雲端存檔')}</h2>
      {instance?.openSource ? (
        <ManagedBackups key={props.accountId + '-' + instance.id} {...props} instance={instance} />
      ) : instance && privateSaveKind(instance) ? (
        <Backups key={instance.id} {...props} instance={instance} />
      ) : (
        <StorageInventory api={props.api} />
      )}
    </section>
  );
}
