import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { Suspense, useEffect, useState } from 'react';
import { ArrowRight, Power, ShieldCheck } from 'lucide-react';
import { address, supportedSystems, type Connection } from './catalog';
import { useConnectionForm } from './ConnectionForm';
import { RemoteError, RemoteHost, UNAVAILABLE } from './host';
import './remote.css';

export function RemoteTab({ initial }: { initial: Connection }) {
  const [connection, setConnection] = useState(initial);
  const { fields, read, protocol, available, platform, ready } = useConnectionForm('connect', connection);
  const [session, setSession] = useState<RemoteHost>();
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const { adapter, icon: Icon } = protocol;

  useEffect(() => () => session?.close(), [session]);

  if (!ready) return null;
  if (!available)
    return (
      <main className="remote-tab remote-setup">
        <section>
          <h1>{protocol.title}</h1>
          <Label className="grid min-w-0 gap-2 leading-snug">
            Server address
            <Input
              readOnly
              dir="ltr"
              value={address({ ...initial, username: undefined })}
              onFocus={(e) => e.target.select()}
            />
          </Label>
          <p>
            Connect on {supportedSystems(protocol)}. For a saved link, choose <strong>Save snapshot to Vault</strong> in
            the workspace switcher to use it on another device. Sign-in details stay on each device.
          </p>
          <a href="./index.html">Return to workspace</a>
        </section>
      </main>
    );

  if (session && adapter.type === 'tab') {
    const Pane = adapter.Pane;
    return (
      <main className="remote-tab">
        <header>
          <Icon />
          <strong>{protocol.title}</strong>
          <code>{address(session.target)}</code>
          <Button
            variant="outline"
            className="ui-control"
            onClick={() => {
              const warning = session.disconnectWarning?.();
              if (warning && !window.confirm(warning)) return;
              session.close();
              setSession(undefined);
              setReason('');
            }}
          >
            <Power />
            {reason ? 'Back' : 'Disconnect'}
          </Button>
        </header>
        {reason && (
          <div className="remote-notice" role="status">
            {reason}
          </div>
        )}
        <Suspense fallback={<div className="remote-notice">Opening…</div>}>
          <Pane host={session} ended={Boolean(reason)} />
        </Suspense>
      </main>
    );
  }

  return (
    <main className="remote-tab remote-setup">
      <form
        autoComplete="off"
        onChange={() => {
          setReason('');
          setNotice('');
        }}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !event.nativeEvent.isTrusted || !navigator.userActivation.isActive || window.top !== window)
            return;
          setReason('');
          setNotice('');
          try {
            const target = read(new FormData(event.currentTarget));
            setConnection(target);
            if (adapter.type === 'handoff') {
              setBusy(true);
              setNotice(await adapter.launch(target, platform));
            } else {
              setSession(new RemoteHost(target, setReason));
            }
          } catch (error) {
            setReason(error instanceof RemoteError ? error.message : UNAVAILABLE);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>Connect to a server</h1>
        <fieldset disabled={busy}>{fields}</fieldset>
        <div className="remote-trust">
          <ShieldCheck />
          <p>{protocol.notice(platform)}</p>
        </div>
        {reason && (
          <div className="remote-error" role="alert">
            {reason}
          </div>
        )}
        {notice && <div role="status">{notice}</div>}
        <Button type="submit" className="ui-control" disabled={busy || !available}>
          {adapter.type === 'handoff' ? adapter.action : 'Connect'}
          <ArrowRight />
        </Button>
      </form>
    </main>
  );
}
