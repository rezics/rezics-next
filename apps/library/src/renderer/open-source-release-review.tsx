import { useGameText } from './game-text';
import { formatSize } from './file-size';
import { artifactSources } from '@rezics/distribution/artifacts';
import { sameNativeBuild } from '@rezics/launcher-contract';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import type {
  Instance,
  OpenSourceArtifact,
  OpenSourceDownload,
  OpenSourceReleaseReview as ReviewedOpenSourceRelease,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction, useRemote } from './actions';
import { DownloadOrigins, InstallReviewDialog, PackageInstallControls } from './package-install-review';

export type OpenSourceReviewApi = Pick<
  DesktopApi,
  | 'reviewOpenSourceRelease'
  | 'installOpenSourceRelease'
  | 'openOpenSourceCommit'
  | 'cancelPackageInstall'
  | 'onPackageInstallProgress'
>;

export function openSourceTarget({ platform, arch }: Pick<OpenSourceArtifact, 'platform' | 'arch'>) {
  return `${platform === 'win32' ? 'Windows' : 'Linux'} ${arch}`;
}

function ReviewDetail({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`grid min-w-0 content-start gap-0.5 ${wide ? 'col-span-full' : ''}`}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}

export function OpenSourceReleaseReview({
  api,
  packageId,
  releaseId,
  download,
  ...controls
}: {
  api: OpenSourceReviewApi;
  packageId: string;
  releaseId: string;
  download?: OpenSourceDownload;
  cancel: () => void;
  done: (instance: Instance) => void;
}) {
  const t = useGameText();
  const load = useCallback(async () => {
    const review = await api.reviewOpenSourceRelease({ packageId, releaseId });
    const { release, artifact } = review;
    if (
      review.package.id !== packageId ||
      release.packageId !== packageId ||
      release.id !== releaseId ||
      (download && (release.version !== download.version || !sameNativeBuild(artifact, download.artifact)))
    ) {
      throw new Error('This release has changed. Choose a build from Open-source games or discard the saved download.');
    }
    return review;
  }, [api, packageId, releaseId, download]);
  const review = useRemote(load);
  return (
    <InstallReviewDialog title={t('Review game installation', '确认游戏安装', '確認遊戲安裝')} cancel={controls.cancel}>
      {review.error && download && (
        <p className="text-sm wrap-anywhere">
          <bdi>{download.title}</bdi> · {download.version} · <bdi>{download.releaseId}</bdi>.{' '}
          {t(
            'You can still discard this download in Task Hub.',
            '仍可在任务中心丢弃此下载。',
            '仍可在工作中心捨棄此下載。',
          )}
        </p>
      )}
      <OpenSourceReleaseReviewView
        api={api}
        review={review}
        install={(revision, attemptId, transfer) =>
          api.installOpenSourceRelease({ packageId, releaseId, revision }, attemptId, transfer)
        }
        {...controls}
      />
    </InstallReviewDialog>
  );
}

export function OpenSourceReleaseReviewView({
  api,
  review,
  install,
  cancel,
  done,
  focusHeading = true,
}: {
  api: Pick<OpenSourceReviewApi, 'openOpenSourceCommit' | 'cancelPackageInstall' | 'onPackageInstallProgress'>;
  review: { data?: ReviewedOpenSourceRelease; error?: string; pending: boolean; reload: () => void };
  install: (revision: string, attemptId: string, fromTransfer?: boolean) => Promise<Instance | false>;
  cancel: () => void;
  done: (instance: Instance) => void;
  focusHeading?: boolean;
}) {
  const heading = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
  }, [focusHeading]);
  const source = useAction();
  const reviewed = review.pending || review.error ? undefined : review.data;
  const t = useGameText();
  const retained = reviewed?.retainedBytes ?? 0;
  const [transferRevision, setTransferRevision] = useState<string>();
  const [installing, setInstalling] = useState(false);

  return (
    <section className="my-2 grid min-w-0 gap-3 border-t border-border pt-3" aria-labelledby={heading}>
      <h4 className="text-sm font-semibold" id={heading} ref={headingRef} tabIndex={-1}>
        {t('Review game installation', '确认游戏安装', '確認遊戲安裝')}
      </h4>
      {review.pending && (
        <Pending>
          {t('Checking this release for your platform…', '正在核对适用于此平台的版本…', '正在核對適用於此平台的版本…')}
        </Pending>
      )}
      <Failure error={review.error} retry={review.reload} />
      {reviewed && (
        <dl className="grid min-w-0 grid-cols-2 gap-3 text-sm lg:grid-cols-4">
          {focusHeading && (
            <ReviewDetail label={t('Game', '游戏', '遊戲')} wide>
              <strong>
                <bdi>{reviewed.package.title}</bdi>
              </strong>
            </ReviewDetail>
          )}
          <ReviewDetail label={t('Publisher', '发布者', '發行者')}>{reviewed.package.publisher}</ReviewDetail>
          <ReviewDetail label={t('Release', '版本', '版本')}>
            {reviewed.release.version} ·{' '}
            {reviewed.release.channel === 'test'
              ? t('test', '测试', '測試')
              : reviewed.release.channel === 'preview'
                ? t('preview', '预览', '預覽')
                : t('stable', '稳定', '穩定')}{' '}
            · <bdi>{reviewed.release.id}</bdi>
          </ReviewDetail>
          <ReviewDetail label={t('Compatible build', '适用平台和大小', '適用平台和大小')}>
            {openSourceTarget(reviewed.artifact)} · {formatSize(reviewed.artifact.size)}
          </ReviewDetail>
          <ReviewDetail label={t('Declared source licence', '声明的源码许可证', '聲明的原始碼授權條款')}>
            {reviewed.release.provenance.license}
          </ReviewDetail>
          <ReviewDetail label={t('Saves', '存档', '存檔')} wide>
            {reviewed.artifact.saves ? (
              <>
                {reviewed.artifact.saves.directory} · {reviewed.artifact.saves.format} ·{' '}
                {reviewed.artifact.saves.portable
                  ? t(
                      'Optional private backups for matching builds',
                      '可选择为匹配的版本备份私人存档',
                      '可選擇為相符的版本備份私人存檔',
                    )
                  : t('Local only', '仅保存在本机', '僅儲存在本機')}
              </>
            ) : (
              t('Local only', '仅保存在本机', '僅儲存在本機')
            )}
          </ReviewDetail>
          {reviewed.release.changes && (
            <ReviewDetail label={t('Release notes', '更新说明', '更新說明')} wide>
              {reviewed.release.changes}
            </ReviewDetail>
          )}
          <ReviewDetail label={t('Source repository', '源码仓库', '原始碼儲存庫')} wide>
            {reviewed.release.provenance.repository}
          </ReviewDetail>
          <ReviewDetail label={t('Source commit', '源码提交', '原始碼提交')} wide>
            <code>{reviewed.release.provenance.commit}</code>
            <Button
              className="ml-2 inline-flex h-auto px-0"
              size="sm"
              variant="link"
              disabled={source.pending}
              onClick={() =>
                void source.run(() =>
                  api.openOpenSourceCommit({
                    packageId: reviewed.release.packageId,
                    releaseId: reviewed.release.id,
                    revision: reviewed.revision,
                  }),
                )
              }
            >
              {t('Open source commit', '查看源码提交', '檢視原始碼提交')}{' '}
              <ExternalLink aria-hidden="true" data-icon="inline-end" />
            </Button>
          </ReviewDetail>
          <ReviewDetail label={t('Download locations', '下载来源', '下載來源')} wide>
            <DownloadOrigins origins={artifactSources(reviewed.artifact).map((source) => new URL(source.url).origin)} />
          </ReviewDetail>
          <ReviewDetail
            label={
              t('Artifact SHA-256 · ', '安装文件 SHA-256 · ', '安裝檔案 SHA-256 · ') +
              reviewed.artifact.size.toLocaleString() +
              t(' bytes', ' 字节', ' 位元組')
            }
            wide
          >
            <code>{reviewed.artifact.sha256}</code>
          </ReviewDetail>
          {reviewed.artifact.payload && (
            <ReviewDetail
              wide
              label={
                t('ZIP file index', 'ZIP 文件索引', 'ZIP 檔案索引') + ' · ' + formatSize(reviewed.artifact.payload.size)
              }
            >
              <DownloadOrigins
                origins={artifactSources(reviewed.artifact.payload).map((source) => new URL(source.url).origin)}
              />
              <code>SHA-256 · {reviewed.artifact.payload.sha256}</code>
              {!!reviewed.retainedIndexBytes && (
                <div>
                  {t('Saved on this device', '已保存在本机', '已儲存在本機')} ·{' '}
                  {formatSize(reviewed.retainedIndexBytes)}
                </div>
              )}
            </ReviewDetail>
          )}
        </dl>
      )}
      <Failure error={source.error} />
      {reviewed?.restoreDirectory && (
        <p className="min-w-0 text-sm wrap-anywhere">
          {t('Original installation', '原安装位置', '原安裝位置')} ·{' '}
          <bdi className="select-text">{reviewed.restoreDirectory}</bdi>
        </p>
      )}
      {reviewed?.local && (
        <p role="status">
          {reviewed.local === 'archived'
            ? t(
                'This game is archived. Open Archived instances to restore it without downloading.',
                '游戏已归档，请打开归档列表恢复，无需下载。',
                '遊戲已封存，請開啟封存清單復原，無需下載。',
              )
            : reviewed.local === 'cleanup'
              ? t(
                  'Finish cleanup in Archived instances before reinstalling.',
                  '请在归档列表完成清理再重新安装。',
                  '請先在封存清單完成清理再重新安裝。',
                )
              : t(
                  'Reinstall this release alongside the saved files. Existing files will not be replaced.',
                  '重新安装此版本并保留存档。已有文件不会被替换。',
                  '重新安裝此版本並保留存檔。已有檔案不會被取代。',
                )}
        </p>
      )}
      {reviewed &&
        !installing &&
        reviewed.local !== 'archived' &&
        reviewed.local !== 'cleanup' &&
        retained < reviewed.artifact.size && (
          <label className="flex min-h-11 items-start gap-2 text-sm">
            <Checkbox
              checked={transferRevision === reviewed.revision}
              onCheckedChange={(selected) => setTransferRevision(selected ? reviewed.revision : undefined)}
            />
            <span>
              <strong>{t('Use a copy from another device', '使用另一台设备的副本', '使用另一台裝置的副本')}</strong>
              <span className="block text-muted-foreground">
                {t(
                  'After confirming, select the matching game folder in REZICS Transfers. Missing or damaged content downloads from the listed sources.',
                  '确认后，选择 REZICS Transfers 内对应的游戏目录。缺失或损坏的内容会从上方来源下载。',
                  '確認後，選取 REZICS Transfers 內對應的遊戲資料夾。缺少或損壞的內容會從上方來源下載。',
                )}
              </span>
            </span>
          </label>
        )}
      <PackageInstallControls
        revision={reviewed?.local === 'archived' || reviewed?.local === 'cleanup' ? undefined : reviewed?.revision}
        {...(reviewed && { space: reviewed.space })}
        gameDownload={{ retainedBytes: retained, complete: retained > 0 && retained === reviewed?.artifact.size }}
        install={async (revision, attempt) => {
          setInstalling(true);
          try {
            return await install(
              revision,
              attempt,
              revision === transferRevision && !!reviewed && retained < reviewed.artifact.size,
            );
          } finally {
            setInstalling(false);
          }
        }}
        stopInstall={api.cancelPackageInstall}
        onProgress={api.onPackageInstallProgress}
        retryReview={review.reload}
        cancel={cancel}
        done={done}
      />
    </section>
  );
}
