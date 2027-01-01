import {
  installSourceLabel,
  type Instance,
  type LauncherReleaseActivation,
  type LibraryActivation,
} from '@rezics/launcher-contract';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useRemote } from './actions';
import { InstalledReleaseCatalogue } from './installed-release-catalogue';
import { useConnection, useOfflineMode } from './library-mode';
import { OpenSourceReleaseReviewView, type OpenSourceReviewApi } from './open-source-release-review';

type ReleaseActivationApi = Pick<
  DesktopApi,
  'onReleaseActivation' | 'resolveReleaseActivation' | 'installReleaseActivation' | 'readInstalledOpenSourceRelease'
> &
  OpenSourceReviewApi;

function activationKey(request: LibraryActivation) {
  if ('kind' in request) return 'copies/' + request.subjectId;
  const { subjectId, packageId, releaseId, ticket, build } = request;
  return `${subjectId}/${packageId}/${releaseId}/${ticket}/${build ?? ''}`;
}

export function ReleaseActivation({
  api,
  instances = [],
  onInstalled,
  openGame,
}: {
  api: ReleaseActivationApi;
  instances?: readonly Instance[];
  onInstalled: () => void;
  openGame: (instance: Instance) => void;
}) {
  const [requests, setRequests] = useState<{
    current?: LibraryActivation;
    next?: LibraryActivation;
  }>({});
  useEffect(
    () =>
      api.onReleaseActivation((activation) => {
        setRequests((previous) => {
          if (!previous.current) return { current: activation };
          const key = activationKey(activation);
          if (activationKey(previous.current) === key || (previous.next && activationKey(previous.next) === key)) {
            return previous;
          }
          return { ...previous, next: activation };
        });
      }),
    [api],
  );
  const { current, next } = requests;
  if (!current) return null;

  function dismiss() {
    setRequests((previous) => (previous.next ? { current: previous.next } : {}));
  }

  if ('kind' in current) {
    const copies = instances.filter((game) => game.subjectId?.toLowerCase() === current.subjectId);
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) dismiss();
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogTitle>Open a local copy</DialogTitle>
          <DialogDescription>
            {copies.length
              ? 'Choose an installation to review before playing.'
              : 'No installation is linked to this catalogue entry. Check the exact release or link an installation in Library.'}
          </DialogDescription>
          <p className="text-xs break-all text-muted-foreground">{current.subjectId}</p>
          {copies.map((game) => (
            <Button
              key={game.id}
              variant="outline"
              className="h-auto w-full flex-col items-start gap-1 py-3 text-start whitespace-normal wrap-anywhere"
              onClick={() => {
                dismiss();
                openGame(game);
              }}
            >
              <span>{game.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {game.openSource ? 'REZICS · ' + game.openSource.version : installSourceLabel(game.installSource)}
                {' · '}
                {game.id}
              </span>
            </Button>
          ))}
          {next && <p role="status">Another link is waiting.</p>}
          <DialogClose render={<Button variant="secondary" />}>Close</DialogClose>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <ReleaseAccess key={activationKey(current)} dismiss={dismiss}>
      <ReleaseActivationDialog
        api={api}
        activation={current}
        nextReady={Boolean(next)}
        dismiss={dismiss}
        onInstalled={onInstalled}
        openGame={openGame}
      />
    </ReleaseAccess>
  );
}

function ReleaseAccess({ dismiss, children }: { dismiss: () => void; children: ReactNode }) {
  const offline = useOfflineMode();
  const online = useConnection();
  // Grant access to one incoming link. Keep a review or installation mounted if connectivity changes.
  const [accepted, setAccepted] = useState(!offline);
  if (accepted) return children;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <DialogContent>
        <DialogTitle>Game release from REZICS</DialogTitle>
        <DialogDescription>
          {online
            ? 'Reviewing this link contacts REZICS. Library will stay in offline mode.'
            : 'Connect to review this release or close the link and continue using your local library.'}
        </DialogDescription>
        <div className="actions">
          <Button disabled={!online} onClick={() => setAccepted(true)}>
            Review online
          </Button>
          <DialogClose render={<Button variant="outline" />}>Close link</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReleaseActivationDialog({
  api,
  activation,
  nextReady,
  dismiss,
  onInstalled,
  openGame,
}: {
  api: ReleaseActivationApi;
  activation: LauncherReleaseActivation;
  nextReady: boolean;
  dismiss: () => void;
  onInstalled: () => void;
  openGame: (instance: Instance) => void;
}) {
  const load = useCallback(() => api.resolveReleaseActivation(activation), [api, activation]);
  const resolution = useRemote(load);
  const result = resolution.pending || resolution.error ? undefined : resolution.data;
  const [installed, setInstalled] = useState<Instance>();
  const receipt = installed ?? (result?.kind === 'installed' ? result.instance : undefined);
  useLoadingFeedback(resolution.pending && !receipt, 'cover');
  const review = result?.kind === 'review' ? result.review : undefined;
  const installing = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (installed) title.current?.focus();
  }, [installed]);

  return (
    <Dialog
      open
      disablePointerDismissal
      onOpenChange={(open, event) => {
        if (open) return;
        if (installing.current) event.cancel();
        else dismiss();
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
        initialFocus={title}
        showCloseButton={false}
      >
        <DialogTitle ref={title} tabIndex={-1} className="wrap-anywhere">
          {receipt ? 'Installation receipt' : (review?.package.title ?? 'Game release from REZICS')}
        </DialogTitle>
        {nextReady && (
          <p role="status" className="muted">
            Another release link is ready. Close this request to open it.
          </p>
        )}
        {receipt ? (
          <>
            <InstalledReleaseCatalogue api={api} instance={receipt} back={dismiss} backLabel="Close" inDialog />
            <Button
              className="justify-self-start"
              onClick={() => {
                openGame(receipt);
                dismiss();
              }}
            >
              View installed game
            </Button>
          </>
        ) : review ? (
          <OpenSourceReleaseReviewView
            api={api}
            review={{ data: review, pending: false, reload: resolution.reload }}
            focusHeading={false}
            install={async (revision, attemptId, fromTransfer) => {
              installing.current = true;
              try {
                return await api.installReleaseActivation(activation, revision, attemptId, fromTransfer);
              } finally {
                installing.current = false;
              }
            }}
            cancel={dismiss}
            done={(instance) => {
              setInstalled(instance);
              onInstalled();
            }}
          />
        ) : (
          <>
            {resolution.pending && <Pending>Checking this REZICS release…</Pending>}
            <Failure error={resolution.error} retry={resolution.reload} />
            <DialogClose render={<Button className="justify-self-start" variant="outline" />}>Close</DialogClose>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
