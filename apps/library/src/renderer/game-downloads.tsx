import { useGameText } from './game-text';
import { formatSize } from './file-size';
import type { Instance, OpenSourceDownload } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Progress } from '@rezics/ui/shadcn/progress';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { activeTask, type TaskSnapshot } from '../shared/task-hub';
import { Failure, Pager, Pending, usePaging, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';
import { useConnection, useOfflineMode } from './library-mode';
import { OpenSourceReleaseReview, openSourceTarget, type OpenSourceReviewApi } from './open-source-release-review';

export type GameDownloadApi = OpenSourceReviewApi &
  Pick<DesktopApi, 'listOpenSourceDownloads' | 'discardOpenSourceDownload' | 'repairOpenSourceGame'>;

// A completed pause or discard removes its trigger. Respect any new keyboard destination.
export function restoreTaskFocus() {
  const heading = document.getElementById('task-hub-heading');
  if (!heading) return;
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) heading.focus();
  });
}

export function useGameDownloads(api: GameDownloadApi, snapshot?: TaskSnapshot) {
  const paging = usePaging();
  const { cursor } = paging;
  const revision = snapshot?.gameDownloadsRevision ?? 0;
  const scope = useMemo(() => ({ cursor, revision }), [cursor, revision]);
  const read = useRemote(
    useCallback(() => api.listOpenSourceDownloads(cursor), [api, cursor]),
    scope,
  );
  const repairing = new Set(
    snapshot?.tasks.filter((task) => task.kind === 'game-repair' && activeTask(task)).map((task) => task.instanceId),
  );
  const items = read.error
    ? []
    : (read.data?.items ?? []).filter((item) =>
        item.repairInstanceId
          ? !repairing.has(item.repairInstanceId)
          : !snapshot?.tasks.some(
              (task) =>
                activeTask(task) &&
                task.release?.packageId === item.packageId &&
                task.release.releaseId === item.releaseId,
            ),
      );
  const empty = !cursor && !read.pending && !!read.data && !read.error && !items.length && !read.data.nextCursor;
  return { paging, read, items, empty };
}

export function GameDownloads({
  api,
  downloads: { paging, read, items, empty },
  openGame,
}: {
  api: GameDownloadApi;
  downloads: ReturnType<typeof useGameDownloads>;
  openGame(instance: Instance, panel: string): void;
}) {
  // The host removes the row from this list while the review owns an active attempt.
  const [selected, select] = useState<OpenSourceDownload>();
  const returnFocus = useRef<HTMLButtonElement>(null);
  const online = useConnection();
  const t = useGameText();
  const offlineMode = useOfflineMode();
  const next = read.data?.nextCursor;
  if (empty && !selected) return null;

  return (
    <>
      {!empty && (
        <section
          className="grid min-w-0 gap-2"
          aria-label={t('Paused game downloads', '已暂停的游戏下载', '已暫停的遊戲下載')}
        >
          <div className="section-heading">
            <h2>{t('Paused game downloads', '已暂停的游戏下载', '已暫停的遊戲下載')}</h2>
            <Button size="sm" variant="outline" disabled={read.pending} onClick={read.reload}>
              {t('Refresh', '刷新', '重新整理')}
            </Button>
          </div>
          {read.pending && (
            <Pending>{t('Checking saved downloads…', '正在检查已保存的下载…', '正在檢查已儲存的下載…')}</Pending>
          )}
          <Failure error={read.error} retry={read.reload} />
          {!read.pending && !read.error && !items.length && (
            <p className="muted">
              {t('No saved files on this page.', '本页没有已保存的文件。', '本頁沒有已儲存的檔案。')}
            </p>
          )}
          {!!items.length && (
            <>
              <p className="muted">
                {!online
                  ? t(
                      'Connect to resume. You can discard saved files offline.',
                      '联网后可继续下载。离线时仍可丢弃已下载的文件。',
                      '連線後可繼續下載。離線時仍可捨棄已下載的檔案。',
                    )
                  : offlineMode
                    ? t(
                        'Resuming contacts REZICS. Library stays in offline mode.',
                        '继续下载将连接 REZICS，游戏库仍处于离线模式。',
                        '繼續下載將連線至 REZICS，遊戲庫仍處於離線模式。',
                      )
                    : t(
                        'Review the release online before resuming.',
                        '继续下载前请在线核对版本。',
                        '繼續下載前請連線核對版本。',
                      )}
              </p>
              <ul className="grid min-w-0 divide-y">
                {items.map((download) => {
                  const { key, revision, title, version, artifact, bytes, repairInstanceId } = download;
                  const reference = download.packageId + ' / ' + download.releaseId;
                  const target = [title, version, openSourceTarget(artifact), reference].join(' · ');
                  const saved =
                    bytes === artifact.size
                      ? formatSize(bytes) +
                        t(' saved · Awaiting verification', ' 已保存 · 等待验证', ' 已儲存 · 等待驗證')
                      : formatSize(bytes) +
                        t(' of ', ' / ', ' / ') +
                        formatSize(artifact.size) +
                        t(' saved', ' 已保存', ' 已儲存');
                  return (
                    <li className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3 py-3" key={key}>
                      <div className="grid min-w-0 flex-[1_1_16rem] gap-1 text-sm wrap-anywhere">
                        <strong>
                          <bdi>{title}</bdi>
                        </strong>
                        <span className="muted">
                          {version} · {openSourceTarget(artifact)} · <bdi>{reference}</bdi>
                        </span>
                        {repairInstanceId && (
                          <span className="muted">
                            {t('Repair installation ·', '修复安装 ·', '修復安裝 ·')} {repairInstanceId}
                          </span>
                        )}
                        <Progress value={bytes} max={artifact.size} aria-label={target} aria-valuetext={saved}>
                          <span className="text-xs tabular-nums">{saved}</span>
                        </Progress>
                        {!!download.indexBytes && artifact.payload && (
                          <span className="muted text-xs tabular-nums">
                            {t('File index', '文件索引', '檔案索引')} · {formatSize(download.indexBytes)} /{' '}
                            {formatSize(artifact.payload.size)}
                          </span>
                        )}
                      </div>
                      <div className="actions">
                        {repairInstanceId ? (
                          <ConfirmAction
                            label={t('Resume repair', '继续修复', '繼續修復')}
                            triggerProps={{ 'aria-label': t('Resume repair for ', '继续修复 ', '繼續修復 ') + target }}
                            disabled={!online || read.pending}
                            title={t('Resume repair for ', '继续修复 ', '繼續修復 ') + target + '?'}
                            description={t(
                              `Library checks installation ${repairInstanceId} again. If the server cannot resume, the entire file downloads again.`,
                              `将重新检查安装 ${repairInstanceId}。如果服务器不支持续传，将重新下载整个文件。`,
                              `將重新檢查安裝 ${repairInstanceId}。如果伺服器不支援續傳，將重新下載整個檔案。`,
                            )}
                            confirm={async () => {
                              const attempt = api.repairOpenSourceGame(repairInstanceId);
                              restoreTaskFocus();
                              await attempt;
                              read.reload();
                            }}
                          />
                        ) : (
                          <Button
                            ref={selected?.key === key ? returnFocus : undefined}
                            size="sm"
                            aria-haspopup="dialog"
                            aria-label={t('Resume ', '继续下载 ', '繼續下載 ') + target}
                            disabled={!online || read.pending}
                            onClick={() => select(download)}
                          >
                            {t('Resume', '继续下载', '繼續下載')}
                          </Button>
                        )}
                        <ConfirmAction
                          label={t('Discard', '丢弃', '捨棄')}
                          triggerProps={{ 'aria-label': t('Discard ', '丢弃 ', '捨棄 ') + target }}
                          title={
                            t('Discard the saved download for ', '丢弃已保存的下载 ', '捨棄已儲存的下載 ') +
                            target +
                            '?'
                          }
                          description={
                            t('This removes ', '将从此设备移除 ', '將從這部裝置移除 ') +
                            formatSize(bytes + (download.indexBytes ?? 0)) +
                            t(
                              ' from this device. Installed games and saves stay in place.',
                              '。保留已安装的游戏和存档。',
                              '。保留已安裝的遊戲和存檔。',
                            )
                          }
                          destructive
                          disabled={read.pending}
                          confirm={async () => {
                            await api.discardOpenSourceDownload(key, revision);
                            read.reload();
                            restoreTaskFocus();
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <Pager
            cursor={paging.cursor}
            previous={paging.previous}
            next={!read.pending && !read.error && next ? () => paging.next(next) : undefined}
          />
        </section>
      )}
      {selected && (
        <OpenSourceReleaseReview
          api={api}
          packageId={selected.packageId}
          releaseId={selected.releaseId}
          download={selected}
          cancel={() => {
            returnFocus.current?.focus();
            select(undefined);
          }}
          done={(instance) => {
            select(undefined);
            read.reload();
            openGame(instance, 'overview');
          }}
        />
      )}
    </>
  );
}
