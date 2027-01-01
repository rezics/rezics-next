import { useGameText } from './game-text';
import { formatSize } from './file-size';
import { Dialog, DialogContent } from '@rezics/ui/shadcn/dialog';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import type { CatalogInstallPreview, PackageInstallSpace, PackageInstallProgress } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Progress } from '@rezics/ui/shadcn/progress';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction, useRemote } from './actions';

// Only navigation to Task Hub hands the confirmed attempt over to the host.
export const InstallHandoff = createContext<RefObject<boolean> | null>(null);
export const OpenTaskHub = createContext<(() => void) | null>(null);

type PackageReviewChange = Pick<
  CatalogInstallPreview['changes'][number],
  'title' | 'version' | 'installedVersion' | 'action' | 'enables' | 'workshop'
> & {
  key: string;
  releaseId: string;
  size?: number;
  sha256?: string;
  sourceOrigins?: string[];
  requires?: CatalogInstallPreview['changes'][number]['requires'];
};
type PackageReview = { revision: string; changes: PackageReviewChange[]; space?: PackageInstallSpace };
type ReviewControls = { locked: boolean; cancel: () => void; done: () => void; target?: string | undefined };
type InstallNotifications = Pick<DesktopApi, 'cancelPackageInstall' | 'onPackageInstallProgress'>;

const packageInstallAction: Record<PackageReviewChange['action'], string> = {
  install: 'Install',
  replace: 'Change version',
  enable: 'Enable',
  keep: 'Keep',
  reinstall: 'Reinstall',
};

function instanceTarget(id: string, label?: string) {
  return label && label !== id ? label : 'Installation ' + shortenIdentifier(id);
}

export function CatalogInstallReview({
  api,
  instanceId,
  packageId,
  releaseId,
  ...controls
}: ReviewControls & {
  api: Pick<DesktopApi, 'previewCatalogInstall' | 'installReviewedCatalogPackage'> & InstallNotifications;
  instanceId: string | undefined;
  packageId: string;
  releaseId: string;
}) {
  const load = useCallback(async (): Promise<PackageReview> => {
    const plan = await api.previewCatalogInstall({ packageId, releaseId }, instanceId);
    if (
      plan.instanceId !== instanceId ||
      plan.packageId !== packageId ||
      plan.releaseId !== releaseId ||
      !plan.changes.some((change) => change.packageId === packageId && change.releaseId === releaseId)
    ) {
      throw new Error('The review does not match this instance and release. Choose the version again.');
    }
    return {
      revision: plan.revision,
      changes: plan.changes.map((change) => ({ ...change, key: change.packageId })),
      ...(plan.space && { space: plan.space }),
    };
  }, [api, packageId, releaseId, instanceId]);
  return (
    <PackageInstallReview
      {...controls}
      target={instanceId ? instanceTarget(instanceId, controls.target) : undefined}
      title={instanceId ? 'Review mod installation' : 'Review Overlay panel installation'}
      provider="REZICS"
      root={packageId}
      load={load}
      install={(revision, attemptId) =>
        api.installReviewedCatalogPackage({ packageId, releaseId }, revision, attemptId, instanceId)
      }
      stopInstall={api.cancelPackageInstall}
      onProgress={api.onPackageInstallProgress}
    />
  );
}

export function ModrinthInstallReview({
  api,
  instanceId,
  versionId,
  projectId,
  projectTitle,
  ...controls
}: ReviewControls & {
  api: Pick<DesktopApi, 'previewModInstall' | 'installMod'> & InstallNotifications;
  instanceId: string;
  versionId: string;
  projectId: string;
  projectTitle: string;
}) {
  const load = useCallback(async (): Promise<PackageReview> => {
    const plan = await api.previewModInstall(instanceId, versionId);
    if (
      plan.release.id !== versionId ||
      plan.release.projectId !== projectId ||
      !plan.changes.some((change) => change.id === versionId && change.projectId === projectId)
    ) {
      throw new Error('Modrinth returned a different project or release. Choose the version again.');
    }
    return {
      revision: plan.revision,
      ...(plan.space && { space: plan.space }),
      changes: plan.changes.map((change) => ({
        ...change,
        key: change.projectId,
        releaseId: change.id,
        title: change.id === versionId ? projectTitle : change.title,
      })),
    };
  }, [api, instanceId, versionId, projectTitle, projectId]);
  return (
    <PackageInstallReview
      {...controls}
      target={instanceTarget(instanceId, controls.target)}
      title="Review mod installation"
      provider="Modrinth"
      root={projectId}
      load={load}
      install={(revision, attemptId) => api.installMod(instanceId, versionId, revision, attemptId)}
      stopInstall={api.cancelPackageInstall}
      onProgress={api.onPackageInstallProgress}
    />
  );
}

const phaseLabel: Record<PackageInstallProgress['phase'], string> = {
  checking: 'Checking reviewed releases…',
  downloading: 'Downloading',
  verifying: 'Verifying',
  staging: 'Preparing package changes…',
  publishing: 'Finishing installation…',
};
const number = new Intl.NumberFormat();

function InstallSpace({ space, refresh, game }: { space: PackageInstallSpace; refresh: () => void; game: boolean }) {
  const t = useGameText();
  if ('requiredBytes' in space) {
    const amount = (bytes: string) =>
      game ? formatSize(Number(bytes)) : number.format(BigInt(bytes)) + t(' bytes', ' 字节', ' 位元組');
    if (game && space.status === 'insufficient') {
      const shortage = (drive: { requiredBytes: string; availableBytes: string }, name: string) => {
        const bytes = BigInt(drive.requiredBytes) - BigInt(drive.availableBytes);
        if (bytes <= 0n) return '';
        const missing = formatSize(Number(bytes));
        return t(
          `Free about ${missing} on ${name}. ${amount(drive.requiredBytes)} needed, ${amount(drive.availableBytes)} available.`,
          `${name}还差约 ${missing}。需要 ${amount(drive.requiredBytes)}，可用 ${amount(drive.availableBytes)}。`,
          `${name}還差約 ${missing}。需要 ${amount(drive.requiredBytes)}，可用 ${amount(drive.availableBytes)}。`,
        );
      };
      const message = [
        shortage(
          space,
          space.destination ? t('the staging drive', '暂存盘', '暫存磁碟') : t('the game drive', '安装盘', '安裝磁碟'),
        ),
        space.destination && shortage(space.destination, t('the original game drive', '原安装盘', '原安裝磁碟')),
      ]
        .filter(Boolean)
        .join(' ');
      return <Failure error={message} retry={refresh} />;
    }
    const amounts =
      game && space.destination
        ? t(
            `Staging needs ${amount(space.requiredBytes)} with ${amount(space.availableBytes)} available. The original game drive needs ${amount(space.destination.requiredBytes)} with ${amount(space.destination.availableBytes)} available.`,
            `暂存盘需要 ${amount(space.requiredBytes)}，可用 ${amount(space.availableBytes)}。原安装盘需要 ${amount(space.destination.requiredBytes)}，可用 ${amount(space.destination.availableBytes)}。`,
            `暫存磁碟需要 ${amount(space.requiredBytes)}，可用 ${amount(space.availableBytes)}。原安裝磁碟需要 ${amount(space.destination.requiredBytes)}，可用 ${amount(space.destination.availableBytes)}。`,
          )
        : game
          ? t(
              `The game and recovery copy need ${amount(space.requiredBytes)} of free space. ${amount(space.availableBytes)} available.`,
              `游戏和恢复副本需要 ${amount(space.requiredBytes)} 可用空间。目前可用 ${amount(space.availableBytes)}。`,
              `遊戲和復原副本需要 ${amount(space.requiredBytes)} 可用空間。目前可用 ${amount(space.availableBytes)}。`,
            )
          : `Staging needs ${amount(space.requiredBytes)}. The target volume has ${amount(space.availableBytes)} available.`;
    return space.status === 'insufficient' ? (
      <Failure error={t('There is not enough space. ', '空间不足。', '空間不足。') + amounts} retry={refresh} />
    ) : (
      <p className="text-sm text-muted-foreground">{amounts}</p>
    );
  }
  if (space.status === 'disconnected')
    return (
      <Failure
        error={t(
          'Reconnect the original game drive to reinstall.',
          '请接入原安装盘后重装。',
          '請連接原安裝磁碟後再重新安裝。',
        )}
        retry={refresh}
      />
    );
  return space.status === 'different-volume' ? (
    <Failure
      error={
        game
          ? t(
              'The game folder and Launcher staging are on different volumes.',
              '游戏目录和启动器暂存目录位于不同磁盘。',
              '遊戲資料夾和啟動器暫存資料夾位於不同磁碟。',
            )
          : t(
              'The mod folder and Launcher staging are on different volumes.',
              '模组目录和启动器暂存目录位于不同磁盘。',
              '模組資料夾和啟動器暫存資料夾位於不同磁碟。',
            )
      }
      retry={refresh}
    />
  ) : (
    <p className="text-sm text-muted-foreground">
      {t(
        'Launcher could not read free space on this volume.',
        '无法读取此磁盘的可用空间。',
        '無法讀取此磁碟的可用空間。',
      )}
    </p>
  );
}

export function DownloadOrigins({ origins }: { origins: string[] }) {
  const t = useGameText();
  return (
    <div className="grid gap-0.5 text-xs wrap-anywhere">
      {origins.map((origin, index) => (
        <div key={index}>
          {index ? t('Mirror ', '镜像 ', '鏡像 ') + index : t('Download', '下载', '下載')} ·{' '}
          <bdi className="select-text">{origin}</bdi>
        </div>
      ))}
    </div>
  );
}

function InstallProgress({ progress, game }: { progress: PackageInstallProgress | undefined; game: boolean }) {
  const t = useGameText();
  const status: typeof phaseLabel = {
    checking: t(phaseLabel.checking, '正在核对已选版本…', '正在核對所選版本…'),
    downloading: t(phaseLabel.downloading, '正在下载', '正在下載'),
    verifying: t(phaseLabel.verifying, '正在验证', '正在驗證'),
    staging: t(phaseLabel.staging, '正在准备安装文件…', '正在準備安裝檔案…'),
    publishing: t(phaseLabel.publishing, '正在完成安装…', '正在完成安裝…'),
  };
  if (progress?.phase !== 'downloading' && progress?.phase !== 'verifying') {
    return (
      <Pending>
        {progress
          ? status[progress.phase]
          : t('Waiting to check reviewed releases…', '正在排队，等待核对版本…', '正在排隊，等待核對版本…')}
      </Pending>
    );
  }
  const { phase, title, position, total, bytes, totalBytes } = progress;
  const count = game
    ? t(
        `${formatSize(bytes)} of ${formatSize(totalBytes)} saved`,
        `已保存 ${formatSize(bytes)} / ${formatSize(totalBytes)}`,
        `已儲存 ${formatSize(bytes)} / ${formatSize(totalBytes)}`,
      )
    : `${number.format(bytes)} of ${number.format(totalBytes)} bytes received`;
  return (
    <div className="grid min-w-0 gap-2">
      <Pending>
        <span className="min-w-0 wrap-anywhere">
          {status[phase]} <bdi>{title}</bdi>
          {game &&
            total === 2 &&
            ' · ' +
              (position === 1 ? t('File index', '文件索引', '檔案索引') : t('Game files', '游戏文件', '遊戲檔案'))}
          {game &&
            !!progress.reusedBytes &&
            ' · ' + formatSize(progress.reusedBytes) + ' ' + t('reused', '已复用', '已重用')}
          {!game && ` (${position} of ${total})`}
          {progress.sourceOrigin && (
            <>
              {' '}
              · <bdi>{progress.sourceOrigin}</bdi>
            </>
          )}
        </span>
      </Pending>
      <Progress
        aria-label={t('Package download progress', '下载进度', '下載進度')}
        aria-valuetext={count}
        value={bytes}
        max={totalBytes}
        className="gap-1"
      >
        <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      </Progress>
    </div>
  );
}

function PackageDetails({ change }: { change: PackageReviewChange }) {
  return (
    <div className="grid w-full gap-1 text-xs text-muted-foreground wrap-anywhere">
      {change.size !== undefined && <div>{number.format(change.size)} bytes</div>}
      {change.workshop && (
        <div className="grid gap-1 text-sm wrap-anywhere">
          <p>
            Licence · <bdi>{change.workshop.license}</bdi>
          </p>
          <p>
            Changes · <bdi>{change.workshop.changes}</bdi>
          </p>
        </div>
      )}
      {!!change.requires?.length && (
        <p>
          {change.requires.length} required {change.requires.length === 1 ? 'release' : 'releases'}
        </p>
      )}
      {!!change.sourceOrigins?.length && <DownloadOrigins origins={change.sourceOrigins} />}
      <NativeDisclosure label={change.sha256 ? 'Verify release and SHA-256' : 'Verify release'}>
        <div className="grid min-w-0 gap-1 text-xs">
          <p>
            Package <Identifier full value={change.key} label="Package" /> · Release{' '}
            <Identifier full value={change.releaseId} label="Release" />
          </p>
          {change.requires?.map((dependency) => (
            <p key={dependency.packageId}>
              Requires <Identifier full value={dependency.packageId} label="Required package" /> ·{' '}
              <Identifier full value={dependency.releaseId} label="Required release" />
            </p>
          ))}
          {change.sha256 && (
            <p>
              SHA-256 <Identifier full value={change.sha256} label="SHA-256" />
            </p>
          )}
        </div>
      </NativeDisclosure>
    </div>
  );
}

function PanelChange({ change, required }: { change: PackageReviewChange; required: boolean }) {
  const { action, installedVersion, version, releaseId, enables } = change;
  const next =
    version === installedVersion && action === 'replace' ? `release ${shortenIdentifier(releaseId)}` : version;
  const effect = {
    install: `Install ${next}`,
    replace: `Replace ${installedVersion ?? 'the installed copy'} with ${next}${enables ? ' and enable it' : ''}`,
    enable: `Enable installed version ${next}`,
    keep: `Keep installed version ${next}`,
    reinstall: `Reinstall ${next}`,
  };
  return (
    <li className="grid min-w-0 gap-1 py-3 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2">
        <strong>
          <bdi>{change.title}</bdi>
        </strong>
        {required && <Badge variant="outline">Required panel</Badge>}
      </div>
      <p>{effect[action]}</p>
      <PackageDetails change={change} />
    </li>
  );
}

// Keep an in-flight installation attached to its progress and explicit cancellation controls.
const ReviewAttempt = createContext<RefObject<string | undefined> | null>(null);

export function InstallReviewDialog({
  title,
  cancel,
  children,
}: {
  title: string;
  cancel: () => void;
  children: ReactNode;
}) {
  const attempt = useRef<string | undefined>(undefined);
  const panel = useRef<HTMLDivElement>(null);
  return (
    <Dialog
      open
      disablePointerDismissal
      onOpenChange={(open, event) => {
        if (open) return;
        if (attempt.current) event.cancel();
        else cancel();
      }}
    >
      <DialogContent
        aria-label={title}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain sm:max-w-2xl"
        showCloseButton={false}
        ref={panel}
        initialFocus={panel}
      >
        <ReviewAttempt.Provider value={attempt}>{children}</ReviewAttempt.Provider>
      </DialogContent>
    </Dialog>
  );
}

function PackageInstallReview({
  title,
  provider,
  root,
  target,
  load,
  install,
  stopInstall,
  onProgress,
  locked,
  cancel,
  done,
}: ReviewControls & {
  title: string;
  provider: string;
  root: string;
  load: () => Promise<PackageReview>;
  install: (revision: string, attemptId: string) => Promise<boolean>;
  stopInstall: (attemptId: string) => Promise<boolean>;
  onProgress: DesktopApi['onPackageInstallProgress'];
}) {
  const heading = useId();
  const preview = useRemote(load);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  function refresh() {
    reviewHeading.current?.focus();
    preview.reload();
  }
  const reviewed = preview.pending || preview.error ? undefined : preview.data;
  return (
    <InstallReviewDialog title={title} cancel={cancel}>
      <section className="grid min-w-0 gap-3" aria-labelledby={heading}>
        <h4 ref={reviewHeading} tabIndex={-1} className="text-sm font-semibold" id={heading}>
          {title}
        </h4>
        {target ? (
          <div className="grid gap-1 rounded-md bg-muted/60 p-3 text-sm wrap-anywhere">
            <strong>
              {provider} → <bdi>{target}</bdi>
            </strong>
            <p>Check the exact releases before installing. Mods run code when you play.</p>
          </div>
        ) : (
          <p className="text-sm">{provider} · Changes on this device</p>
        )}
        {preview.pending && <Pending>Checking required packages…</Pending>}
        <Failure error={preview.error} retry={refresh} />
        {reviewed && (
          <ul className="divide-y divide-border text-sm" aria-label="Package changes">
            {reviewed.changes
              .toSorted((a, b) => Number(b.key === root) - Number(a.key === root))
              .map((change) => {
                if (!target) return <PanelChange key={change.key} change={change} required={change.key !== root} />;
                const version =
                  change.action === 'replace' && change.installedVersion
                    ? change.installedVersion === change.version
                      ? `${change.version} · ${shortenIdentifier(change.releaseId)}`
                      : `${change.installedVersion} → ${change.version}`
                    : change.title.endsWith(change.version)
                      ? null
                      : change.version;
                return (
                  <li key={change.key} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-3">
                    <strong className="wrap-anywhere">
                      <bdi>{change.title}</bdi>
                    </strong>
                    {version && <span className="text-muted-foreground wrap-anywhere">{version}</span>}
                    <Badge variant="secondary">{packageInstallAction[change.action]}</Badge>
                    {change.key !== root && <span className="text-muted-foreground">Required mod</span>}
                    {change.enables && <span className="text-muted-foreground">Enables this package</span>}
                    <PackageDetails change={change} />
                  </li>
                );
              })}
          </ul>
        )}
        <PackageInstallControls
          revision={reviewed?.revision}
          {...(reviewed?.space ? { space: reviewed.space } : {})}
          install={install}
          stopInstall={stopInstall}
          onProgress={onProgress}
          locked={locked}
          retryReview={refresh}
          cancel={cancel}
          done={done}
        />
      </section>
    </InstallReviewDialog>
  );
}

export function PackageInstallControls<T>({
  revision,
  space,
  gameDownload,
  install,
  stopInstall,
  onProgress,
  locked,
  retryReview,
  cancel,
  done,
}: {
  revision: string | undefined;
  space?: PackageInstallSpace;
  gameDownload?: { retainedBytes: number; complete: boolean };
  install: (revision: string, attemptId: string) => Promise<T | false>;
  stopInstall: (attemptId: string) => Promise<boolean>;
  onProgress: DesktopApi['onPackageInstallProgress'];
  locked?: boolean;
  retryReview: () => void;
  cancel: () => void;
  done: (result: T) => void;
}) {
  const action = useAction();
  const stop = useAction();
  const t = useGameText();
  const handoff = useContext(InstallHandoff);
  const openTasks = useContext(OpenTaskHub);
  const background = useRef(false);
  const local = useRef<string | undefined>(undefined);
  const attempt = useContext(ReviewAttempt) ?? local;
  const active = useRef(false);
  const confirm = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const failure = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (action.error) failure.current?.focus();
  }, [action.error]);
  const [status, setStatus] = useState<'cancelling' | 'finishing' | 'cancelled'>();
  const [progress, setProgress] = useState<PackageInstallProgress>();
  const finishing = status === 'finishing' || progress?.phase === 'publishing';
  const blockedBySpace =
    space?.status === 'insufficient' || space?.status === 'different-volume' || space?.status === 'disconnected';

  useEffect(
    () =>
      onProgress((id, value) => {
        if (attempt.current === id) setProgress(value);
      }),
    [onProgress],
  );
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (attempt.current && !background.current && !handoff?.current)
        void stopInstall(attempt.current).catch(() => {});
    };
  }, [stopInstall, handoff, attempt]);
  useEffect(() => {
    if (status === 'cancelled' && !action.pending && revision) confirm.current?.focus();
  }, [status, action.pending, revision]);

  function cancelInstallation() {
    const id = attempt.current;
    if (!id) return;
    void stop.run(async () => {
      const accepted = await stopInstall(id);
      if (attempt.current === id) setStatus(accepted ? 'cancelling' : 'finishing');
    });
  }

  return (
    <>
      {gameDownload && gameDownload.retainedBytes > 0 && !action.pending && !action.error && (
        <p className="text-sm">
          <strong>
            {formatSize(gameDownload.retainedBytes)}
            {t(' saved.', ' 已保存。', ' 已儲存。')}
          </strong>{' '}
          {gameDownload.complete
            ? t(
                'Library will verify this file before installing. If the check fails, it may download the file again.',
                '安装前将验证此文件。验证失败时可能会重新下载。',
                '安裝前將驗證此檔案。驗證失敗時可能會重新下載。',
              )
            : t(
                'If the server cannot resume, Library downloads the whole file again.',
                '如果服务器不支持续传，将重新下载整个文件。',
                '如果伺服器不支援續傳，將重新下載整個檔案。',
              )}
        </p>
      )}
      {space && !action.pending && <InstallSpace space={space} refresh={retryReview} game={!!gameDownload} />}
      {action.pending &&
        (status === 'cancelling' ? (
          <Pending>
            {gameDownload
              ? t('Pausing download…', '正在暂停下载…', '正在暫停下載…')
              : t('Cancelling installation…', '正在取消安装…', '正在取消安裝…')}
          </Pending>
        ) : status === 'finishing' ? (
          <Pending>{t('Finishing installation…', '正在完成安装…', '正在完成安裝…')}</Pending>
        ) : (
          <InstallProgress progress={progress} game={!!gameDownload} />
        ))}
      {status === 'cancelled' && !action.pending && (
        <p className="text-sm text-muted-foreground" role="status">
          {gameDownload
            ? t(
                'Download stopped. Any saved progress is available in Task Hub.',
                '下载已停止。已保存的进度可在任务中心查看。',
                '下載已停止。已儲存的進度可在工作中心查看。',
              )
            : t(
                'Installation cancelled. You can retry from this review.',
                '已取消安装，可从本页重试。',
                '已取消安裝，可從本頁重試。',
              )}
        </p>
      )}
      {action.error && (
        <div tabIndex={-1} ref={failure}>
          <Failure error={action.error} retry={() => void action.run(async () => retryReview())} />
        </div>
      )}
      {action.pending && <Failure error={stop.error} />}
      <div className="actions">
        <Button
          ref={cancelButton}
          variant="ghost"
          disabled={action.pending && (stop.pending || status === 'cancelling' || finishing)}
          focusableWhenDisabled={action.pending}
          onClick={action.pending ? cancelInstallation : cancel}
        >
          {action.pending
            ? gameDownload
              ? t('Pause download', '暂停下载', '暫停下載')
              : t('Cancel installation', '取消安装', '取消安裝')
            : t('Cancel', '取消', '取消')}
        </Button>
        {gameDownload && openTasks && (action.pending || status === 'cancelled' || action.error) && (
          <Button
            variant="outline"
            disabled={stop.pending || (action.pending && status === 'cancelling')}
            onClick={() => {
              background.current = true;
              cancel();
              openTasks();
            }}
          >
            {action.pending
              ? t('Continue in Task Hub', '在任务中心继续', '在工作中心繼續')
              : t('Open Task Hub', '打开任务中心', '開啟工作中心')}
          </Button>
        )}
        <Button
          ref={confirm}
          hidden={!!gameDownload && (action.pending || !revision)}
          disabled={locked || !revision || blockedBySpace || action.pending || Boolean(action.error)}
          onClick={() => {
            if (!revision || blockedBySpace) return;
            if (document.activeElement === confirm.current) cancelButton.current?.focus();
            void action.run(async () => {
              const id = crypto.randomUUID();
              attempt.current = id;
              setStatus(undefined);
              setProgress(undefined);
              try {
                const result = await install(revision, id);
                if (!active.current || background.current) return;
                if (result === false) {
                  setStatus('cancelled');
                  if (gameDownload) retryReview();
                } else done(result);
              } finally {
                attempt.current = undefined;
              }
            });
          }}
        >
          {gameDownload?.complete
            ? t('Verify and install', '验证并安装', '驗證並安裝')
            : gameDownload?.retainedBytes
              ? t('Resume download', '继续下载', '繼續下載')
              : t('Confirm install', '确认安装', '確認安裝')}
        </Button>
      </div>
    </>
  );
}
