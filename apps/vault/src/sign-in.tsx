import { useEffect, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { Failure, Field, useClient, useTask } from './ui';
import { text } from './messages';

function trustedUrl(raw: string) {
  const url = new URL(raw);
  const development = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !development) || url.username || url.password) throw Error(text.invalidUrl);
  return url.href;
}

export function SignIn({ server, done }: { server?: string; done: () => void }) {
  const client = useClient();
  const [request, setRequest] = useState<{ url: string; code: string }>();
  const [failure, setFailure] = useState('');
  const { pending, error, run } = useTask();

  useEffect(() => () => client.cancelLogin(), [client]);
  useEffect(() => {
    if (!request || failure) return;
    let canceled = false;
    async function poll() {
      try {
        const status = await client.finishLogin();
        if (canceled) return;
        if (status === 'pending') timer = window.setTimeout(poll, 3000);
        else done();
      } catch (cause) {
        if (!canceled) setFailure(cause instanceof Error ? cause.message : text.failure);
      }
    }
    let timer = window.setTimeout(poll, 3000);
    return () => {
      canceled = true;
      window.clearTimeout(timer);
    };
  }, [request, failure, client, done]);

  return (
    <FormSection title={text.connect} description={text.serverHelp}>
      {request ? (
        <>
          <div className="rounded-xl bg-muted p-4">
            <p className="text-xs">{text.code}</p>
            <p className="my-2 font-mono text-2xl tracking-widest">{request.code}</p>
            <p>{new URL(request.url).origin}</p>
          </div>
          <Button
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
          {failure ? (
            <>
              <Failure message={failure} />
              <Button
                variant="outline"
                onClick={() => {
                  client.cancelLogin();
                  setRequest(undefined);
                  setFailure('');
                }}
              >
                {text.retry}
              </Button>
            </>
          ) : (
            <p role="status">{text.waiting}</p>
          )}
        </>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const address = String(new FormData(event.currentTarget).get('server'));
            run(async () => {
              const challenge = await client.startLogin(trustedUrl(address));
              setRequest({ ...challenge, url: trustedUrl(challenge.url) });
            });
          }}
        >
          <Field
            label={text.server}
            name="server"
            type="url"
            defaultValue={server}
            placeholder="https://vault.example.org"
            required
          />
          <Button type="submit" disabled={pending}>
            {text.continue}
          </Button>
        </form>
      )}
      <Failure message={error} />
      <FormActions>
        <Button variant="ghost" onClick={done}>
          {text.cancel}
        </Button>
      </FormActions>
    </FormSection>
  );
}
