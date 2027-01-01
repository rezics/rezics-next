import { useEffect, useState } from 'react';
import type { State } from '@rezics/vault';
import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { accountIssuer, browserClient, readBrowserAccount } from './browser';
import { Failure, observeLifecycle } from './ui';

/** The bundled browser owns this account screen. Leave the unlocked Vault tab in place. */
export function PausedBrowserAccount({ state, disabled = false }: { state: State; disabled?: boolean }) {
  if (!browserClient || !state.signedIn || state.status !== 'account-paused') return null;
  return (
    <Button
      type="button"
      variant="outline"
      className="ui-touch-target"
      disabled={disabled}
      onClick={() => window.open(chrome.runtime.getURL('index.html#account'), '_blank', 'noopener,noreferrer')}
    >
      Open REZICS Account
      <ExternalLink aria-hidden />
    </Button>
  );
}

export function BrowserAccount({ next }: { next: () => void }) {
  const [account, setAccount] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let frame = 0;
    let request: AbortController | undefined;
    const stop = () => {
      cancelAnimationFrame(frame);
      request?.abort();
      request = undefined;
    };
    const check = () => {
      stop();
      if (document.hidden || document.documentElement.hasAttribute('data-vault-covered')) return;
      frame = requestAnimationFrame(() => {
        setAccount(undefined);
        setFailed(navigator.onLine === false);
        if (navigator.onLine === false) return;
        request = new AbortController();
        const current = request.signal;
        void readBrowserAccount(current).then(
          (id) => {
            if (!current.aborted) setAccount(id);
          },
          () => {
            if (!current.aborted) setFailed(true);
          },
        );
      });
    };
    observeLifecycle(signal, stop, check);
    window.addEventListener('online', check, { signal });
    window.addEventListener('offline', check, { signal });
    check();
    return () => {
      stop();
      controller.abort();
    };
  }, [revision]);

  return (
    <main className="mx-auto grid min-h-svh max-w-lg content-center gap-5 px-6 py-10">
      <header>
        <p className="text-sm text-muted-foreground">REZICS Browser</p>
        <h1 className="text-2xl font-bold tracking-tight">REZICS Account</h1>
      </header>
      <section className="grid gap-3">
        {failed ? (
          <Failure message="Cannot check this browser’s account. You can still use Vault offline." />
        ) : (
          <p role="status" className="break-all">
            {account === undefined ? (
              'Checking account…'
            ) : account ? (
              <>
                Signed in as <bdi>{account}</bdi>
              </>
            ) : (
              'This profile is signed out.'
            )}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {account !== undefined && (
            <Button
              onClick={() =>
                window.open(accountIssuer + (account ? '/security' : '/login'), '_blank', 'noopener,noreferrer')
              }
            >
              {account ? 'Manage account and sessions' : 'Sign in to REZICS'}
            </Button>
          )}
          {failed && (
            <Button variant="outline" onClick={() => refresh((value) => value + 1)}>
              Try again
            </Button>
          )}
        </div>
      </section>
      <section className="grid gap-3 border-t pt-5">
        <h2 className="font-semibold">Passwords and credentials</h2>
        <p>
          Sign in to open account vaults that REZICS can recover. For independent protection or local use, switch
          profiles in Vault. Signing out of Vault Web ends sync for devices approved through that login. Local copies
          stay on the device.
        </p>
        <Button variant="outline" onClick={next}>
          Open Vault and sync settings
        </Button>
        {account && (
          <Button
            variant="ghost"
            onClick={() => window.open('https://vault.rezics.com/auth/account', '_blank', 'noopener,noreferrer')}
          >
            Switch or sign out of Vault Web
          </Button>
        )}
      </section>
    </main>
  );
}
