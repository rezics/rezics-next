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
import { useGameText } from './game-text';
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
  const t = useGameText();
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
        <DialogTitle>{t('Game release from REZICS', '来自 REZICS 的游戏版本', '來自 REZICS 的遊戲版本')}</DialogTitle>
        <DialogDescription>
          {online
            ? t(
                'Reviewing this link contacts REZICS. Library will stay in offline mode.',
                '核对此链接将连接 REZICS，游戏库仍处于离线模式。',
                '核對此連結將連線至 REZICS，遊戲庫仍處於離線模式。',
              )
            : t(
                'Connect to review this release or close the link and continue using your local library.',
                '联网核对此版本，或关闭链接继续使用本地游戏库。',
                '連線核對此版本，或關閉連結繼續使用本機遊戲庫。',
              )}
        </DialogDescription>
        <div className="actions">
          <Button disabled={!online} onClick={() => setAccepted(true)}>
            {t('Review online', '在线核对', '線上核對')}
          </Button>
          <DialogClose render={<Button variant="outline" />}>{t('Close link', '关闭链接', '關閉連結')}</DialogClose>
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
  const t = useGameText();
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
          {receipt
            ? t('Installation receipt', '安装记录', '安裝紀錄')
            : (review?.package.title ??
              t('Game release from REZICS', '来自 REZICS 的游戏版本', '來自 REZICS 的遊戲版本'))}
        </DialogTitle>
        {nextReady && (
          <p role="status" className="muted">
            {t(
              'Another release link is ready. Close this request to open it.',
              '还有一个版本链接。关闭当前请求后可打开。',
              '還有一個版本連結。關閉目前的要求後即可開啟。',
            )}
          </p>
        )}
        {receipt ? (
          <>
            <InstalledReleaseCatalogue
              api={api}
              instance={receipt}
              back={dismiss}
              backLabel={t('Close', '关闭', '關閉')}
              inDialog
            />
            <Button
              className="justify-self-start"
              onClick={() => {
                openGame(receipt);
                dismiss();
              }}
            >
              {t('View installed game', '查看已安装游戏', '檢視已安裝遊戲')}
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
            {resolution.pending && (
              <Pending>
                {t('Checking this REZICS release…', '正在核对此 REZICS 版本…', '正在核對此 REZICS 版本…')}
              </Pending>
            )}
            <Failure error={resolution.error} retry={resolution.reload} />
            <DialogClose render={<Button className="justify-self-start" variant="outline" />}>
              {t('Close', '关闭', '關閉')}
            </DialogClose>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
