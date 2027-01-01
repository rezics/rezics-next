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
  if ('requiredBytes' in space) {
    const amount = (bytes: string) =>
      game && space.status === 'ready' ? formatSize(Number(bytes)) : number.format(BigInt(bytes)) + ' bytes';
    const amounts = game
      ? `The game and recovery copy need ${amount(space.requiredBytes)} of free space. ${amount(space.availableBytes)} available.`
      : `Staging needs ${amount(space.requiredBytes)}. The target volume has ${amount(space.availableBytes)} available.`;
    return space.status === 'insufficient' ? (
      <Failure error={`There is not enough space. ${amounts}`} retry={refresh} />
    ) : (
      <p className="text-sm text-muted-foreground">{amounts}</p>
    );
  }
  return space.status === 'different-volume' ? (
    <Failure
      error={
        game
          ? 'The game folder and Launcher staging are on different volumes.'
          : 'The mod folder and Launcher staging are on different volumes.'
      }
      retry={refresh}
    />
  ) : (
    <p className="text-sm text-muted-foreground">Launcher could not read free space on this volume.</p>
  );
}

export function DownloadOrigins({ origins }: { origins: string[] }) {
  return (
    <div className="grid gap-0.5 text-xs wrap-anywhere">
      {origins.map((origin, index) => (
        <div key={index}>
          {index ? 'Mirror ' + index : 'Download'} · <bdi className="select-text">{origin}</bdi>
        </div>
      ))}
    </div>
  );
}

function InstallProgress({ progress, game }: { progress: PackageInstallProgress | undefined; game: boolean }) {
  if (progress?.phase !== 'downloading' && progress?.phase !== 'verifying') {
    return <Pending>{progress ? phaseLabel[progress.phase] : 'Waiting to check reviewed releases…'}</Pending>;
  }
  const { phase, title, position, total, bytes, totalBytes } = progress;
  const count = game
    ? `${formatSize(bytes)} of ${formatSize(totalBytes)} received`
    : `${number.format(bytes)} of ${number.format(totalBytes)} bytes received`;
  return (
    <div className="grid min-w-0 gap-2">
      <Pending>
        <span className="min-w-0 wrap-anywhere">
          {phaseLabel[phase]} <bdi>{title}</bdi>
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
        aria-label="Package download progress"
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
  const blockedBySpace = space?.status === 'insufficient' || space?.status === 'different-volume';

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
          <strong>{formatSize(gameDownload.retainedBytes)} saved.</strong>{' '}
          {gameDownload.complete
            ? 'Library will verify this file before installing. If the check fails, it may download the file again.'
            : 'If the server cannot resume, Library downloads the whole file again.'}
        </p>
      )}
      {space && !action.pending && <InstallSpace space={space} refresh={retryReview} game={!!gameDownload} />}
      {action.pending &&
        (status === 'cancelling' ? (
          <Pending>{gameDownload ? 'Pausing download…' : 'Cancelling installation…'}</Pending>
        ) : status === 'finishing' ? (
          <Pending>Finishing installation…</Pending>
        ) : (
          <InstallProgress progress={progress} game={!!gameDownload} />
        ))}
      {status === 'cancelled' && !action.pending && (
        <p className="text-sm text-muted-foreground" role="status">
          {gameDownload
            ? 'Download stopped. Any saved progress is available in Task Hub.'
            : 'Installation cancelled. You can retry from this review.'}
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
          {action.pending ? (gameDownload ? 'Pause download' : 'Cancel installation') : 'Cancel'}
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
            {action.pending ? 'Continue in Task Hub' : 'Open Task Hub'}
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
            ? 'Verify and install'
            : gameDownload?.retainedBytes
              ? 'Resume download'
              : 'Confirm install'}
        </Button>
      </div>
    </>
  );
}
