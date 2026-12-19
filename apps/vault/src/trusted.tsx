import { useEffect, useState } from 'react';
import type { DeviceRequest, State } from '@rezics/vault';
import { Refused } from '@rezics/vault/view';
import { FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { date, Failure, Field, Prompt, useClient, useTask, Value } from './ui';
import { Center } from './onboarding';
import { text, recovery as words } from './messages';

function Deadline({ expires }: { expires: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      {words.expires} · <time dateTime={expires}>{date(expires)}</time>
    </p>
  );
}

export function WaitingForDevice({ request }: { request: NonNullable<State['assistance']> }) {
  const client = useClient();
  const { error, pending, run } = useTask();
  const [status, set] = useState<'waiting' | 'approved' | 'offline' | 'expired'>('waiting');
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      if (stopped) return;
      const left = Date.parse(request.expires) - Date.now();
      if (left <= 0) {
        set('expired');
        return;
      }
      if (!document.hidden) {
        try {
          const approved = await client.checkAssistance();
          if (stopped) return;
          set(approved ? 'approved' : 'waiting');
          if (approved) {
            timer = setTimeout(() => set('expired'), Math.max(0, Date.parse(request.expires) - Date.now()));
            return;
          }
        } catch (e) {
          if (stopped) return;
          if (e instanceof Refused && [401, 403, 404, 410, 423].includes(e.status)) {
            set('expired');
            return;
          }
          set('offline');
        }
      }
      timer = setTimeout(() => void check(), Math.min(left, 3000));
    }
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [client, request.expires]);
  const approved = status === 'approved';
  return (
    <Center>
      <FormSection
        headingLevel={1}
        title={approved ? text.recover : words.waiting}
        description={approved ? words.resetHelp : status === 'expired' ? undefined : words.waitHelp}
      >
        {status === 'expired' ? (
          <Failure message={words.unavailable} />
        ) : (
          <>
            {!approved && (
              <div className="rounded-xl bg-muted p-4">
                <p className="text-sm">{words.compare}</p>
                <p dir="ltr" className="mt-2 font-mono text-xl tracking-widest">
                  {request.code.match(/.{1,4}/g)?.join(' ')}
                </p>
              </div>
            )}
            <Deadline expires={request.expires} />
            <p dir="ltr" className="break-all text-xs text-muted-foreground">
              {request.server} · {request.device}
            </p>
            {status === 'offline' && <p role="status">{words.offline}</p>}
            {approved && (
              <form
                autoComplete="off"
                className="grid gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  run(async () => {
                    if (data.get('password') !== data.get('confirm')) throw Error(text.mismatch);
                    await client.finishAssistance(String(data.get('password')));
                  });
                }}
              >
                <Field
                  type="password"
                  label={text.newPassword}
                  name="password"
                  autoComplete="new-password"
                  minLength={12}
                  required
                />
                <Field
                  type="password"
                  label={text.confirmPassword}
                  name="confirm"
                  autoComplete="new-password"
                  required
                />
                <Failure message={error ? words.failed + ' ' + error : undefined} />
                <Button type="submit" disabled={pending}>
                  {text.recover}
                </Button>
              </form>
            )}
          </>
        )}
        <Button variant="outline" disabled={pending} onClick={() => client.cancelAssistance()}>
          {text.cancel}
        </Button>
      </FormSection>
    </Center>
  );
}

type Decision =
  | { kind: 'enroll' }
  | { kind: 'remove'; id: string; device: string }
  | { kind: 'review'; request: DeviceRequest };
function DecisionPrompt({ decision, close }: { decision: Decision; close: () => void }) {
  const client = useClient();
  const { error, run, pending } = useTask();
  const review = decision.kind === 'review';
  const enroll = decision.kind === 'enroll';
  const title = review ? words.approve : enroll ? words.enroll : words.revoke;
  return (
    <Prompt
      title={title}
      description={review ? words.approveHelp : enroll ? words.enrollHelp : words.revokeHelp}
      close={close}
    >
      <form
        autoComplete="off"
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          run(async () => {
            const passphrase = String(data.get('passphrase'));
            if (decision.kind === 'enroll') {
              if (passphrase !== data.get('confirm')) throw Error(text.mismatch);
              await client.enroll(String(data.get('master')), passphrase);
            } else if (decision.kind === 'remove') await client.disableTrust(decision.id);
            else await client.approveRequest(decision.request.id, String(data.get('code')), passphrase);
            close();
          });
        }}
      >
        {review && (
          <>
            <Value label={text.deviceName} value={decision.request.device} />
            <Deadline expires={decision.request.expires} />
            <Field label={words.compare} name="code" required />
          </>
        )}
        {decision.kind === 'remove' && <Value label={text.deviceName} value={decision.device} />}
        {enroll && <Field type="password" name="master" label={text.password} required />}
        {(enroll || review) && (
          <Field type="password" name="passphrase" label={words.passphrase} minLength={12} required />
        )}
        {enroll && <Field type="password" name="confirm" label={words.confirm} required />}
        <Failure message={error} />
        <Button variant={decision.kind === 'remove' ? 'destructive' : 'default'} type="submit" disabled={pending}>
          {title}
        </Button>
      </form>
    </Prompt>
  );
}

export function TrustedDevices({ state }: { state: State }) {
  const client = useClient();
  const [decision, show] = useState<Decision>();
  const { pending, error, run } = useTask();
  const inbox = state.recovery;
  const local = inbox?.trusted.find((t) => t.device === state.device);
  return (
    <div id="trusted-devices" tabIndex={-1}>
      <FormSection title={words.devices} description={words.details}>
        {local &&
          local.id === state.enrolled &&
          inbox?.requests.map((request) => (
            <div key={request.id} className="grid gap-3 rounded-xl border border-destructive/50 p-4">
              <Value label={words.request} value={request.device} />
              <Deadline expires={request.expires} />
              <div className="flex flex-wrap gap-2">
                <Button disabled={pending} onClick={() => show({ kind: 'review', request })}>
                  {words.request}
                </Button>
                <Button variant="outline" disabled={pending} onClick={() => run(() => client.denyRequest(request.id))}>
                  {words.deny}
                </Button>
              </div>
            </div>
          ))}
        {inbox?.trusted.map(({ id, device }) => {
          const name = state.devices.find((d) => d.id === device)?.name;
          return (
            <div className="flex flex-wrap items-center justify-between gap-2" key={id}>
              <div className="min-w-0">
                <strong>
                  {name ?? text.unnamed}
                  {device === state.device ? ' · ' + text.thisDevice : ''}
                </strong>
                <p className="break-all text-xs text-muted-foreground">{device}</p>
              </div>
              <Button variant="outline" onClick={() => show({ kind: 'remove', id, device })}>
                {words.revoke}
              </Button>
            </div>
          );
        })}
        <Failure message={error} />
        {!local && (
          <Button disabled={!inbox || !!state.passwordChange} onClick={() => show({ kind: 'enroll' })}>
            {words.enroll}
          </Button>
        )}
        {decision && <DecisionPrompt decision={decision} close={() => show(undefined)} />}
      </FormSection>
    </div>
  );
}
