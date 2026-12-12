import { Button } from '@rezics/ui/shadcn/button';
import { ArrowRight, CloudOff, ExternalLink, UserRound } from 'lucide-react';
import { createContext, useContext, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import logo from '../../assets/rezics.png';
import type { DesktopApi } from '../shared/desktop';
import { Failure, useAction } from './actions';

type Mode = 'offline' | 'mock' | 'web';
const preference = 'rezics.launcher.mode';
const Offline = createContext(false);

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
    if (mode === 'offline' || (mode === 'mock' && development) || (mode === 'web' && !development)) return mode;
  } catch {
    // A damaged or read-only profile must still allow local play.
  }
}

export function LauncherMode({
  api,
  development,
  children,
}: {
  api: Pick<DesktopApi, 'openRezicsLibrary'>;
  development: boolean;
  children: (account: ReactNode) => ReactNode;
}) {
  const [mode, setMode] = useState(() => readMode(development));
  const [temporary, setTemporary] = useState(false);
  const [expired, setExpired] = useState(false);
  const online = useConnection();
  const signIn = useAction();
  const choice = useRef(0);

  function select(next: Mode, expire = false) {
    choice.current += 1;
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
    void signIn.run(async () => {
      if (development) select('mock');
      else {
        // Only the browser owns a REZICS session. Opening it grants no desktop credentials.
        const started = choice.current;
        try {
          await api.openRezicsLibrary();
        } catch (error) {
          if (started === choice.current) throw error;
          return;
        }
        if (started === choice.current) select('web');
      }
    });
  }

  const unavailable = !development && !online;
  if (!mode) {
    return (
      <main className="welcome">
        <section aria-labelledby="welcome-title">
          <img src={logo} alt="" width="64" height="64" />
          <h1 id="welcome-title">REZICS Launcher</h1>
          <p>Play and manage your games on this device. You can switch modes later.</p>
          <div className="welcome-choices">
            <Button size="lg" disabled={signIn.pending || unavailable} onClick={connect}>
              Sign in to REZICS
              {development ? <ArrowRight aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
            </Button>
            <Button size="lg" variant="outline" onClick={() => select('offline')}>
              <CloudOff aria-hidden="true" /> Offline mode
            </Button>
          </div>
          <p className="muted">
            {development
              ? 'Development build. Sign-in uses a mock account.'
              : unavailable
                ? 'No connection. You can still use your local library.'
                : 'Sign-in opens your REZICS library in your browser.'}
          </p>
          <Failure error={signIn.error} />
        </section>
      </main>
    );
  }

  const account = (
    <section className="launcher-account" aria-label="REZICS account">
      <div role="status">
        {mode === 'offline' ? <CloudOff aria-hidden="true" /> : <UserRound aria-hidden="true" />}
        {mode === 'offline' ? 'Offline mode' : mode === 'mock' ? 'Mock account' : 'REZICS web'}
      </div>
      {expired && <p className="muted">Mock session expired.</p>}
      {!online && mode !== 'offline' && <p className="muted">No connection. Using your local library.</p>}
      {temporary && <p role="alert">Could not save this choice for next time.</p>}
      {mode === 'offline' ? (
        <>
          <Button size="sm" variant="outline" disabled={signIn.pending || unavailable} onClick={connect}>
            Sign in to REZICS
            {!development && <ExternalLink aria-hidden="true" />}
          </Button>
          {development && <p className="muted">Uses a mock account.</p>}
          {unavailable && <p className="muted">Connect to sign in.</p>}
          <Failure error={signIn.error} />
        </>
      ) : (
        <>
          <Button size="sm" variant="outline" onClick={() => select('offline')}>
            {mode === 'mock' ? 'Sign out' : 'Use offline mode'}
          </Button>
          {mode === 'mock' && (
            <Button size="sm" variant="ghost" onClick={() => select('offline', true)}>
              Expire session
            </Button>
          )}
        </>
      )}
    </section>
  );
  return <Offline.Provider value={mode === 'offline' || !online}>{children(account)}</Offline.Provider>;
}
