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
  const offlineMode = useOfflineMode();
  const next = read.data?.nextCursor;
  if (empty && !selected) return null;

  return (
    <>
      {!empty && (
        <section className="grid min-w-0 gap-2" aria-label="Paused game downloads">
          <div className="section-heading">
            <h2>Paused game downloads</h2>
            <Button size="sm" variant="outline" disabled={read.pending} onClick={read.reload}>
              Refresh
            </Button>
          </div>
          {read.pending && <Pending>Checking saved downloads…</Pending>}
          <Failure error={read.error} retry={read.reload} />
          {!read.pending && !read.error && !items.length && <p className="muted">No saved files on this page.</p>}
          {!!items.length && (
            <>
              <p className="muted">
                {!online
                  ? 'Connect to resume. You can discard saved files offline.'
                  : offlineMode
                    ? 'Resuming contacts REZICS. Library stays in offline mode.'
                    : 'Review the release online before resuming.'}
              </p>
              <ul className="grid min-w-0 divide-y">
                {items.map((download) => {
                  const { key, revision, title, version, artifact, bytes, repairInstanceId } = download;
                  const reference = download.packageId + ' / ' + download.releaseId;
                  const target = [title, version, openSourceTarget(artifact), reference].join(' · ');
                  const saved =
                    bytes === artifact.size
                      ? formatSize(bytes) + ' saved · Awaiting verification'
                      : formatSize(bytes) + ' of ' + formatSize(artifact.size) + ' saved';
                  return (
                    <li className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3 py-3" key={key}>
                      <div className="grid min-w-0 flex-[1_1_16rem] gap-1 text-sm wrap-anywhere">
                        <strong>
                          <bdi>{title}</bdi>
                        </strong>
                        <span className="muted">
                          {version} · {openSourceTarget(artifact)} · <bdi>{reference}</bdi>
                        </span>
                        {repairInstanceId && <span className="muted">Repair installation · {repairInstanceId}</span>}
                        <Progress value={bytes} max={artifact.size} aria-label={target} aria-valuetext={saved}>
                          <span className="text-xs tabular-nums">{saved}</span>
                        </Progress>
                      </div>
                      <div className="actions">
                        {repairInstanceId ? (
                          <ConfirmAction
                            label="Resume repair"
                            triggerProps={{ 'aria-label': 'Resume repair for ' + target }}
                            disabled={!online || read.pending}
                            title={'Resume repair for ' + target + '?'}
                            description={`Library checks installation ${repairInstanceId} again. If the server cannot resume, the entire file downloads again.`}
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
                            aria-label={'Resume ' + target}
                            disabled={!online || read.pending}
                            onClick={() => select(download)}
                          >
                            Resume
                          </Button>
                        )}
                        <ConfirmAction
                          label="Discard"
                          triggerProps={{ 'aria-label': 'Discard ' + target }}
                          title={'Discard the saved download for ' + target + '?'}
                          description={
                            'This removes ' +
                            formatSize(bytes) +
                            ' from this device. Installed games and saves stay in place.'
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
