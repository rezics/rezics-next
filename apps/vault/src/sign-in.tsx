import { useEffect, useEffectEvent, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { ExternalLink } from 'lucide-react';
import { Refused } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { CopyButton, Failure, Field, useClient, useTask } from './ui';
import { text } from './messages';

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

function Approval({ request, done, restart }: { request: Challenge; done: () => void; restart: () => void }) {
  const client = useClient();
  const complete = useEffectEvent(done);
  const [status, setStatus] = useState(text.waiting);
  const [failure, setFailure] = useState('');
  const { pending, error, run } = useTask();

  useEffect(() => {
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
      if (stopped || checking) return;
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
          complete();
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
    function resume() {
      if (!document.hidden) wake();
    }

    if (navigator.onLine) schedule(pollInterval);
    else offline();
    window.addEventListener('online', wake);
    window.addEventListener('offline', offline);
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', offline);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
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
        {text.pairingInstructions} <strong dir="ltr">{new URL(request.url).origin}</strong>. {text.pairingReturn}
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

export function SignIn({ server, done }: { server?: string; done: () => void }) {
  const client = useClient();
  const [address, setAddress] = useState(server ?? '');
  const [request, setRequest] = useState<Challenge>();
  const { pending, error, run } = useTask();

  useEffect(() => () => client.cancelLogin(), [client]);
  return (
    <FormSection title={text.connect} description={request ? undefined : text.serverHelp}>
      {request ? (
        <Approval request={request} done={done} restart={() => setRequest(undefined)} />
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              const challenge = await client.startLogin(trustedUrl(address));
              try {
                if (typeof challenge.code !== 'string' || !/^[A-F0-9]{12}$/i.test(challenge.code))
                  throw Error(text.pairingUnavailable);
                setRequest({ code: challenge.code, url: trustedUrl(challenge.url), expires: Date.now() + lifetime });
              } catch (cause) {
                client.cancelLogin();
                throw cause;
              }
            });
          }}
        >
          <Field
            label={text.server}
            name="server"
            type="url"
            value={address}
            onChange={(event) => setAddress(event.currentTarget.value)}
            disabled={pending}
            placeholder="https://vault.example.org"
            required
          />
          <Failure message={error} />
          <Button type="submit" disabled={pending}>
            {text.continue}
          </Button>
        </form>
      )}
      <FormActions>
        <Button variant="ghost" onClick={done}>
          {text.cancel}
        </Button>
      </FormActions>
    </FormSection>
  );
}
