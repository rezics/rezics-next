import { Button } from '@rezics/ui/shadcn/button';
import { ArrowRight, CloudOff, ExternalLink, UserRound } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import type { DesktopApi } from '../shared/desktop';
import type { RezicsDeviceApi } from '../shared/rezics-device';
import { DeviceDialog } from './device-dialog';
import { Failure, useRemote } from './actions';

type Mode = 'offline' | 'mock' | 'web' | 'device';
const preference = 'rezics.launcher.mode';
const Offline = createContext(false);
const Device = createContext<{ id: string; name: string } | undefined>(undefined);

export function useDeviceAccount() {
  return useContext(Device)?.id;
}

export function useDeviceAccountName() {
  return useContext(Device)?.name;
}

export function useOfflineMode() {
  return useContext(Offline);
}

function subscribeNetwork(change: () => void) {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
}

function connected() {
  return window.navigator.onLine !== false;
}

export function useConnection() {
  return useSyncExternalStore(subscribeNetwork, connected);
}

export function useOnlineCatalogue() {
  const offline = useOfflineMode();
  const online = useConnection();
  const [requested, setRequested] = useState(false);
  if (requested && (!offline || !online)) setRequested(false);
  return {
    visible: online && (!offline || requested),
    open: online ? () => setRequested(true) : undefined,
  };
}

function readMode(development: boolean): Mode | undefined {
  try {
    const mode = window.localStorage.getItem(preference);
    if (mode === 'offline' || (mode === 'mock' && development) || mode === 'web' || mode === 'device') return mode;
  } catch {
    // A damaged or read-only profile must still allow local play.
  }
}

export function LauncherMode({
  api,
  development,
  device,
  children,
}: {
  api: Pick<DesktopApi, 'openRezicsLibrary'>;
  device?: RezicsDeviceApi;
  development: boolean;
  children: (account: ReactNode) => ReactNode;
}) {
  const [mode, setMode] = useState(() => readMode(development));
  const [temporary, setTemporary] = useState(false);
  const [expired, setExpired] = useState(false);
  const online = useConnection();
  const [dialog, setDialog] = useState(false);
  const managed = device && (mode === 'device' || dialog) ? device : undefined;
  const read = useRemote(useCallback(async () => managed?.readRezicsDevice(), [managed]));
  useEffect(() => managed?.onRezicsDeviceChanged(read.reload), [managed, read.reload]);
  useEffect(() => {
    if (!managed || (online && mode !== 'device')) return;
    void managed.setRezicsConnected(online, !online && mode === 'device').then(read.reload, read.reload);
  }, [managed, online, mode, read.reload]);
  const deviceAccount =
    mode === 'device' && (online ? read.data?.connected : read.data?.localOnly) ? read.data?.account : undefined;
  const accountId = deviceAccount?.id;
  const offline = mode === 'offline' || !online || (mode === 'device' && !accountId);

  function select(next: Mode, expire = false) {
    if (mode === 'device' && next !== mode) void device?.setRezicsConnected(false).catch(() => {});
    if (mode === 'device' && next === mode && online)
      void device?.setRezicsConnected(true).then(read.reload, read.reload);
    try {
      window.localStorage.setItem(preference, next);
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
    setExpired(expire);
    setMode(next);
  }

  function connect() {
    if (development) select('mock');
    else setDialog(true);
  }

  const management = dialog && device && (
    <DeviceDialog
      api={device}
      state={read.data}
      error={read.error}
      online={online}
      close={() => setDialog(false)}
      select={select}
      web={api.openRezicsLibrary}
    />
  );
  const unavailable = !development && !online;
  if (!mode) {
    return (
      <main className="welcome">
        <section aria-labelledby="welcome-title">
          <RezicsMark product="library" className="size-16" />
          <h1 id="welcome-title">REZICS Library</h1>
          <p>Organize projects, games and apps on this device. You can switch modes later.</p>
          <div className="welcome-choices">
            <Button className="ui-control-lg" size="lg" disabled={unavailable} onClick={connect}>
              Sign in to REZICS
              {development ? <ArrowRight aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
            </Button>
            <Button className="ui-control-lg" size="lg" variant="outline" onClick={() => select('offline')}>
              <CloudOff aria-hidden="true" /> Offline mode
            </Button>
          </div>
          <p className="muted">
            {development
              ? 'Development build. Sign-in uses a mock account.'
              : unavailable
                ? 'No connection. You can still use your local library.'
                : 'Choose permissions, then approve this device in your browser.'}
          </p>
          <Failure error={read.error} />
        </section>
        {management}
      </main>
    );
  }

  const account = (
    <section className="launcher-account" aria-label="REZICS account">
      <div role="status">
        {mode === 'offline' ? <CloudOff aria-hidden="true" /> : <UserRound aria-hidden="true" />}
        {mode === 'offline'
          ? 'Offline mode'
          : mode === 'mock'
            ? 'Mock account'
            : mode === 'web'
              ? 'REZICS web'
              : accountId
                ? online
                  ? 'REZICS device'
                  : 'Device · Offline'
                : 'Disconnected'}
      </div>
      {mode === 'device' && !dialog && (
        <>
          <Failure error={read.error ?? read.data?.warning} />
          {online && !read.pending && !read.data?.account && (
            <p className="muted">Sign in again to use online features.</p>
          )}
        </>
      )}
      {expired && <p className="muted">Mock session expired.</p>}
      {!online && mode !== 'offline' && (
        <p className="muted">
          No connection. Using your local library.{accountId && ' Manage pending changes in Settings.'}
        </p>
      )}
      {temporary && <p role="alert">Could not save this choice for next time.</p>}
      {device && (mode !== 'offline' || unavailable) && (
        <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setDialog(true)}>
          {mode === 'device' ? 'Manage device' : 'Device access'}
        </Button>
      )}
      {mode === 'offline' ? (
        <>
          <Button className="ui-control-sm" size="sm" variant="outline" disabled={unavailable} onClick={connect}>
            Sign in to REZICS
            {!development && <ExternalLink aria-hidden="true" />}
          </Button>
          {development && <p className="muted">Uses a mock account.</p>}
          {unavailable && <p className="muted">Connect to sign in.</p>}
        </>
      ) : (
        <>
          <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => select('offline')}>
            {mode === 'mock' ? 'Sign out' : 'Use offline mode'}
          </Button>
          {mode === 'mock' && (
            <Button className="ui-control-sm" size="sm" variant="ghost" onClick={() => select('offline', true)}>
              Expire session
            </Button>
          )}
        </>
      )}
    </section>
  );
  return (
    <Offline.Provider value={offline}>
      <Device.Provider value={deviceAccount}>
        {children(account)}
        {management}
      </Device.Provider>
    </Offline.Provider>
  );
}
