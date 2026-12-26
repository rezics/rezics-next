import { useEffect, useEffectEvent, useState, useRef } from 'react';
import {
  accountIssuer,
  browserClient,
  browserSync,
  hostedSync,
  readBrowserAccount,
  readHostedAccount,
} from './browser';
import { isTauri } from '@tauri-apps/api/core';
import { ExternalLink } from 'lucide-react';
import { Refused } from '@rezics/vault/view';
import { Button } from '@rezics/ui/shadcn/button';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { CopyButton, Failure, Field, observeLifecycle, useClient, useTask } from './ui';
import { text, recovery as words } from './messages';

export { hostedSync };
type Viewer = { account: string; csrf: string };

const vaultWebsite = 'https://vault.rezics.com';
async function connectBrowser(viewer: Viewer, code: string, bundled: boolean) {
  const response = await fetch((bundled ? vaultWebsite : '') + '/auth/vault', {
    credentials: 'include',
    method: 'POST',
    headers: { accept: 'application/json' },
    body: new URLSearchParams({ csrf_token: viewer.csrf, code, account: viewer.account }),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 400 || response.status === 403) throw Error(text.sessionChanged);
  if (response.status === 202) {
    const url = trustedUrl((await response.json()).confirmation);
    if (new URL(url).pathname !== '/vault-pair') throw Error(text.connectFailed);
    return url;
  }
  if (!response.ok || (await response.json()).approved !== true) throw Error(text.connectFailed);
}

type Challenge = { url: string; code: string; expires: number };
const lifetime = 10 * 60 * 1000;
const pollInterval = 3000;

function trustedUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw Error(text.invalidUrl);
  }
  const development = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !development) || url.username || url.password) throw Error(text.invalidUrl);
  return url.href;
}

function retryable(error: unknown) {
  if (error instanceof Refused) return error.status === 408 || error.status === 429 || error.status >= 500;
  return (
    error instanceof TypeError ||
    (error instanceof DOMException && ['AbortError', 'TimeoutError', 'NetworkError'].includes(error.name))
  );
}

function Approval({
  request,
  done,
  restart,
}: {
  request: Challenge;
  done: (result: 'unlock' | 'connected' | 'password') => void;
  restart: () => void;
}) {
  const client = useClient();
  const complete = useEffectEvent(done);
  const [status, setStatus] = useState(text.waiting);
  const [failure, setFailure] = useState('');
  const { pending, error, run } = useTask();

  useEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    let suspended = false;
    let stopped = false;
    let checking = false;
    let interrupted = false;
    let timer: ReturnType<typeof setTimeout>;
    let delay = pollInterval;

    function stop(message: string) {
      stopped = true;
      clearTimeout(timer);
      client.cancelLogin();
      setFailure(message);
    }
    function schedule(wait: number) {
      clearTimeout(timer);
      if (suspended) return;
      const remaining = request.expires - Date.now();
      if (remaining <= 0) stop(text.pairingExpired);
      else timer = setTimeout(wake, Math.min(wait, remaining));
    }
    function offline() {
      if (stopped) return;
      setStatus(text.pairingOffline);
      if (checking) interrupted = true;
      else schedule(lifetime);
    }
    // Focus, visibility and network events share one timer and one in-flight finish request.
    async function check() {
      if (stopped || checking || suspended) return;
      clearTimeout(timer);
      if (Date.now() >= request.expires) return stop(text.pairingExpired);
      if (!navigator.onLine) return offline();
      checking = true;
      interrupted = false;
      setStatus((current) => (current === text.waiting ? current : text.pairingChecking));
      try {
        const result = await client.finishLogin();
        if (stopped) return;
        if (result !== 'pending') {
          stopped = true;
          complete(result);
          return;
        }
        delay = pollInterval;
        setStatus(text.waiting);
      } catch (cause) {
        if (stopped) return;
        if (cause instanceof Refused && cause.status === 410) return stop(text.pairingUnavailable);
        if (!retryable(cause)) return stop(cause instanceof Error ? cause.message : text.failure);
        delay = Math.min(delay * 2, 30000);
        setStatus(text.pairingRetry);
      } finally {
        checking = false;
      }
      // A reconnect can arrive before the interrupted request rejects.
      if (navigator.onLine) schedule(interrupted ? 0 : delay);
      else offline();
    }
    function wake() {
      void check();
    }
    function suspend() {
      // A finish request can consume the ticket. Let that request settle and pause further polls.
      suspended = true;
      clearTimeout(timer);
      if (checking) interrupted = true;
    }
    function resume() {
      suspended = false;
      wake();
    }

    observeLifecycle(signal, suspend, resume);
    if (navigator.onLine) schedule(pollInterval);
    else offline();
    window.addEventListener('online', wake, { signal });
    window.addEventListener('offline', offline, { signal });
    return () => {
      stopped = true;
      clearTimeout(timer);
      listeners.abort();
    };
  }, [client, request]);

  if (failure)
    return (
      <>
        <Failure message={failure} />
        <Button variant="outline" onClick={restart}>
          {text.pairingRestart}
        </Button>
      </>
    );

  const expires = new Date(request.expires);
  return (
    <>
      <div className="grid min-w-0 gap-2 rounded-xl bg-muted p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">{text.code}</span>
          <CopyButton label={text.code} value={request.code} />
        </div>
        <p className="font-mono text-xl tracking-widest select-all sm:text-2xl" dir="ltr">
          {request.code}
        </p>
        <p className="text-xs text-muted-foreground">
          {text.pairingExpires} <time dateTime={expires.toISOString()}>{expires.toLocaleTimeString()}</time>
        </p>
      </div>
      <p>
        {new URL(request.url).pathname === '/vault-pair'
          ? 'Confirm the last four characters in your REZICS Account at'
          : text.pairingInstructions}{' '}
        <strong dir="ltr">{new URL(request.url).origin}</strong>. {text.pairingReturn}
      </p>
      <Button
        className="ui-control"
        disabled={pending}
        onClick={() =>
          run(async () => {
            if (isTauri()) {
              const { openUrl } = await import('@tauri-apps/plugin-opener');
              await openUrl(request.url);
            } else window.open(request.url, '_blank', 'noopener,noreferrer');
          })
        }
      >
        {text.signIn}
        <ExternalLink />
      </Button>
      <Failure message={error} />
      <p role="status">{status}</p>
    </>
  );
}

export function SignIn({
  server,
  mode = 'connect',
  headingLevel = 2,
  done,
}: {
  server?: string;
  mode?: 'assist' | 'trusted' | 'takeover' | 'connect' | 'refresh' | 'restore';
  headingLevel?: 1 | 2;
  done: () => void;
}) {
  const client = useClient();
  const { managed, selection, automaticLogin } = client.snapshot();
  const independent = selection === 'independent';
  const trusted = mode === 'trusted';
  const refresh = mode === 'refresh' || trusted;
  const recovering = mode === 'restore' || mode === 'assist' || trusted;
  const [address, setAddress] = useState(
    server ?? hostedSync ?? (browserClient || managed || independent ? browserSync : ''),
  );
  const browserAccount = browserClient && address === browserSync && mode === 'connect';
  const [viewer, setViewer] = useState<Viewer>();
  const [missingViewer, setMissingViewer] = useState(false);
  const [manual, setManual] = useState(false);
  const hosted = !manual && !!hostedSync && address === hostedSync && (mode === 'connect' || mode === 'restore');
  const bundled = browserAccount && managed && !manual;
  useEffect(() => {
    if (!hosted && !bundled) return;
    const abort = new AbortController();
    setMissingViewer(false);
    void fetch((bundled ? vaultWebsite : '') + '/auth/session', {
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(6500)]),
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const info = (await response.json()) as Viewer;
        if (!info.account || !info.csrf) throw Error();
        if (bundled && (await readBrowserAccount(abort.signal)) !== info.account) throw Error();
        if (!abort.signal.aborted) setViewer(info);
      })
      .catch(() => {
        if (!abort.signal.aborted && (!managed || bundled)) setManual(true);
        else if (!abort.signal.aborted) setMissingViewer(true);
      });
    return () => abort.abort();
  }, [hosted, managed, bundled]);
  const [request, setRequest] = useState<Challenge>();
  const [confirm, setConfirm] = useState(false);
  const { pending, error, run } = useTask();

  useEffect(() => () => client.cancelLogin(), [client]);
  const start = useRef<HTMLFormElement>(null);
  const started = useRef(false);
  useEffect(() => {
    if ((!hosted && !bundled) || !viewer || !automaticLogin) return;
    const begin = () => {
      if (started.current || document.hidden || !start.current) return;
      started.current = true;
      start.current.requestSubmit();
    };
    begin();
    document.addEventListener('visibilitychange', begin);
    return () => document.removeEventListener('visibilitychange', begin);
  }, [automaticLogin, hosted, bundled, viewer]);
  const title = {
    assist: words.ask,
    trusted: words.own,
    takeover: words.enter,
    connect: text.connect,
    refresh: text.refreshTitle,
    restore: text.recoverSynced,
  };
  const help = {
    assist: words.askHelp,
    trusted: words.ownHelp,
    takeover: words.enterHelp,
    connect: text.serverHelp,
    refresh: text.refreshHelp,
    restore: text.recoverServer,
  };
  return (
    <FormSection
      headingLevel={headingLevel}
      title={
        managed
          ? 'Open account vaults'
          : independent && mode === 'connect'
            ? 'Open independent vaults'
            : browserAccount
              ? text.browserSignIn
              : hosted && mode === 'connect'
                ? text.connectAccount
                : title[mode]
      }
      description={
        confirm
          ? trusted
            ? words.ownApproved
            : text.refreshApproved
          : request
            ? undefined
            : managed
              ? 'Sign in with REZICS Account to open Personal. REZICS can recover these vaults after account verification.'
              : independent && mode === 'connect'
                ? 'Connect to open or create a separate profile. You need your own unlock method. Account recovery cannot open these vaults.'
                : hosted
                  ? text.hostedHelp
                  : browserAccount
                    ? text.browserHelp
                    : help[mode]
      }
    >
      {confirm ? (
        <form
          autoComplete="off"
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const password = String(new FormData(event.currentTarget).get('password'));
            run(() => client.unlockSynced(password, trusted));
          }}
        >
          <Field name="password" type="password" label={trusted ? words.passphrase : text.password} required />
          <Failure message={error} />
          <Button type="submit" disabled={pending}>
            {text.unlock}
          </Button>
        </form>
      ) : request ? (
        <Approval
          request={request}
          done={(result) => {
            if (result === 'password') setConfirm(true);
            else if (result === 'connected') done();
            // For 'unlock', Gate follows the newly installed profile to the chosen local form.
          }}
          restart={() => setRequest(undefined)}
        />
      ) : (
        <form
          ref={start}
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const id =
              mode === 'takeover' ? String(new FormData(event.currentTarget).get('delegation')).trim() : undefined;
            run(async () => {
              if (mode === 'takeover' && !id) throw Error(words.enterHelp);
              const serverUrl = trustedUrl(address);
              const usesAccount = browserClient && new URL(serverUrl).origin === browserSync;
              const current = usesAccount
                ? readBrowserAccount
                : hostedSync && new URL(serverUrl).origin === hostedSync
                  ? readHostedAccount
                  : undefined;
              const account = await current?.();
              if (account === null) throw Error('Sign in to REZICS Account first. Return here to continue.');
              const challenge = await client.startLogin(
                serverUrl,
                refresh ? 'refresh' : mode === 'assist' || mode === 'restore' ? mode : undefined,
                id,
                account && current ? { subject: account, current } : undefined,
              );
              try {
                if (typeof challenge.code !== 'string' || !/^[A-F0-9]{12}$/i.test(challenge.code))
                  throw Error(text.pairingUnavailable);
                if (usesAccount && challenge.url !== 'https://vault.rezics.com/auth/vault')
                  throw Error(text.invalidUrl);
                if (
                  (hosted || bundled) &&
                  viewer &&
                  challenge.url === (bundled ? vaultWebsite : location.origin) + '/auth/vault'
                ) {
                  if (account !== viewer.account) throw Error(text.sessionChanged);
                  // Only approve the challenge we just requested from the configured Sync origin.
                  const url = await connectBrowser(viewer, challenge.code, !!bundled);
                  if (url) {
                    setRequest({ code: challenge.code, url, expires: Date.now() + 5 * 60 * 1000 });
                    return;
                  }
                  const result = await client.finishLogin();
                  if (result === 'password') setConfirm(true);
                  if (result === 'connected') done();
                  if (result !== 'pending') return;
                }
                setRequest({ code: challenge.code, url: trustedUrl(challenge.url), expires: Date.now() + lifetime });
              } catch (cause) {
                client.cancelLogin();
                throw cause;
              }
            });
          }}
        >
          {browserClient && address === browserSync ? (
            <div className="grid gap-2">
              <p dir="ltr" className="break-all">
                {viewer?.account ?? (bundled ? text.checkAccount : browserSync)}
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => window.open(accountIssuer + '/login', '_blank', 'noopener,noreferrer')}
              >
                Open REZICS Account
                <ExternalLink />
              </Button>
            </div>
          ) : hosted ? (
            <div className="grid gap-1 rounded-xl bg-muted p-4">
              <span className="font-medium">{text.signedInAccount}</span>
              <span className="break-all font-mono text-xs" dir="ltr">
                {viewer?.account ?? (missingViewer ? 'Reconnect to verify your account.' : text.checkAccount)}
              </span>
              <a href="/auth/account" className="w-fit font-semibold text-primary">
                {text.hostedAccount}
              </a>
            </div>
          ) : (
            <Field
              label={text.server}
              name="server"
              type="url"
              value={address}
              readOnly={refresh || (mode === 'assist' && !!server)}
              onChange={(event) => setAddress(event.currentTarget.value)}
              disabled={pending}
              placeholder="https://vault.example.org"
              required
            />
          )}
          {mode === 'takeover' && <Field label={words.delegation} name="delegation" required disabled={pending} />}
          <Failure message={error} />
          {missingViewer && (
            <Button type="button" onClick={() => location.reload()}>
              Reconnect
            </Button>
          )}
          <Button type="submit" disabled={pending || ((hosted || bundled) && !viewer)}>
            {pending && managed ? 'Opening account vaults…' : hosted ? text.approveBrowser : text.continue}
          </Button>
          {hosted && !managed && !independent && (
            <Button type="button" variant="outline" disabled={pending} onClick={() => setManual(true)}>
              {text.switchServer}
            </Button>
          )}
        </form>
      )}
      {recovering && <p className="text-sm text-muted-foreground">{text.recoverAccount}</p>}
      <FormActions>
        <Button variant="ghost" className="ui-control whitespace-normal" disabled={pending} onClick={done}>
          {headingLevel === 1 && mode === 'connect' && !request
            ? managed || independent
              ? 'Use local profile'
              : text.returnToSetup
            : text.cancel}
        </Button>
      </FormActions>
    </FormSection>
  );
}
