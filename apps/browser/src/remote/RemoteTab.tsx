import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import { Suspense, useEffect, useId, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Power } from 'lucide-react';
import { address, protocols, supportedSystems, type Connection } from './catalog';
import { useConnectionForm } from './ConnectionForm';
import { RemoteError, RemoteHost, UNAVAILABLE } from './host';
import { useFileReviews, type FileReviews } from './sftp/reviews';
import './remote.css';

type Saved = Connection & { name: string };
type Session = {
  close: () => void;
  warning?: () => string | undefined;
  pane: (ended: boolean, reviews: FileReviews) => ReactNode;
};
type Start = (
  target: Connection,
  platform: string,
  ended: (reason: string) => void,
  event: Event,
) => Session | Promise<string>;

const start: Start = (target, platform, ended, event) => {
  if (!event.isTrusted || !navigator.userActivation.isActive || window.top !== window)
    throw new RemoteError('Connect from the server tab.');
  const { adapter } = protocols[target.kind];
  if (adapter.type === 'handoff') return adapter.launch(target, platform);
  const host = new RemoteHost(target, ended);
  const Pane = adapter.Pane;
  return {
    close: () => host.close(),
    warning: () => host.disconnectWarning?.(),
    pane: (ended, reviews) => <Pane host={host} ended={ended} reviews={reviews} />,
  };
};

export function RemoteTab({ initial }: { initial: Saved }) {
  return <RemoteView initial={initial} start={start} />;
}

export function RemoteView({ initial, start, system }: { initial: Saved; start: Start; system?: string }) {
  const [connection, setConnection] = useState<Connection>(initial);
  const reviews = useFileReviews(connection);
  const reminderId = useId();
  const [session, setSession] = useState<Session>();
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [disconnected, setDisconnected] = useState(false);
  const [busy, setBusy] = useState(false);
  function clearFeedback() {
    setDisconnected(false);
    setReason('');
    setNotice('');
  }
  const { fields, preview, read, protocol, available, platform, ready } = useConnectionForm(
    'connect',
    connection,
    system,
    clearFeedback,
  );
  const { adapter, icon: Icon } = protocol;
  useEffect(() => () => session?.close(), [session]);
  if (!ready) return null;
  if (session) {
    return (
      <main className="remote-tab">
        <header>
          <strong>
            <Icon />
            {protocol.title}
          </strong>
          <code dir="ltr">{address(connection)}</code>
          <Button
            variant="outline"
            className="ui-control"
            onClick={() => {
              const warning = session.warning?.();
              if (warning && !window.confirm(warning)) return;
              setSession(undefined);
              setReason('');
              setDisconnected(true);
              setNotice(reason ? 'Session ended.' : 'Disconnected.');
            }}
          >
            {reason ? (
              <>
                <ArrowLeft />
                Review connection
              </>
            ) : (
              <>
                <Power />
                Disconnect
              </>
            )}
          </Button>
        </header>
        {reason && (
          <div className="remote-notice" role="status">
            {reason}
          </div>
        )}
        <Suspense fallback={<div className="remote-notice">Opening…</div>}>
          {session.pane(Boolean(reason), reviews)}
        </Suspense>
      </main>
    );
  }
  const saved = protocol === protocols[initial.kind] && preview === address({ ...initial, username: undefined });
  const needsReview = disconnected && reviews.pending.length > 0;
  const guidance = available && (
    <div>
      <p>
        {adapter.type === 'tab'
          ? protocol === protocols.sftp
            ? 'Browse remote files in this tab. Choose files to upload or download.'
            : 'Use this tab as a terminal. Commands run on the server.'
          : 'Only the protocol, host and port go to the desktop client.'}
      </p>
      <p>{protocol.notice(platform)}</p>
    </div>
  );
  return (
    <main className="remote-tab remote-setup">
      <form
        autoComplete="off"
        onChange={clearFeedback}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !available) return;
          clearFeedback();
          try {
            const target = read(new FormData(event.currentTarget));
            const result = start(target, platform, setReason, event.nativeEvent);
            setConnection(target);
            if (result instanceof Promise) {
              setBusy(true);
              setNotice((await result) || 'Canceled. No client was opened.');
            } else setSession(result);
          } catch (error) {
            setReason(error instanceof RemoteError ? error.message : UNAVAILABLE);
          } finally {
            setBusy(false);
          }
        }}
      >
        <a href="./index.html">
          <ArrowLeft />
          Return to workspace
        </a>
        <div>
          <h1 tabIndex={-1} ref={disconnected ? (node) => node?.focus() : undefined}>
            <bdi>{initial.name}</bdi>
          </h1>
          <strong>
            <Icon />
            {protocol.title} · {saved ? 'Saved destination' : 'This tab only'}
          </strong>
          <code dir="ltr">{preview}</code>
        </div>
        {available ? (
          <>
            {needsReview && (
              <Alert role="status" id={reminderId} className="gap-2">
                <AlertTitle className="font-semibold">{notice} A file operation needs review.</AlertTitle>
                <AlertDescription className="grid gap-2 text-foreground">
                  <span>To check the result, reconnect to the same server and port with the same username.</span>
                  <span>Closing or reloading this tab clears the reminder.</span>
                </AlertDescription>
              </Alert>
            )}
            <fieldset disabled={busy}>{fields}</fieldset>
            {!needsReview && guidance}
            {reason && <div role="alert">{reason}</div>}
            {!needsReview && notice && <div role="status">{notice}</div>}
            <Button
              type="submit"
              className="ui-control"
              disabled={busy}
              aria-describedby={needsReview ? reminderId : undefined}
            >
              {adapter.type === 'handoff' ? adapter.action : disconnected ? 'Reconnect' : 'Connect'}
              <ArrowRight />
            </Button>
            {needsReview && <NativeDisclosure label="SFTP setup">{guidance}</NativeDisclosure>}
          </>
        ) : (
          <p>
            Connect on {supportedSystems(protocol)}. To use this saved link there, choose <b>Save snapshot to Vault</b>{' '}
            in the workspace switcher. The snapshot includes server addresses and excludes usernames.
          </p>
        )}
      </form>
    </main>
  );
}
