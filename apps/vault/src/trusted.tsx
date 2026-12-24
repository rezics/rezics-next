import { useEffect, useState } from 'react';
import { comparisonCode, type DeviceRequest, type State } from '@rezics/vault';
import { Refused } from '@rezics/vault/view';
import { FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { date, DeviceIdentity, Failure, Field, Prompt, useClient, useFieldError, useTask } from './ui';
import { Center } from './onboarding';
import { text, recovery as words } from './messages';

function deviceLabel(state: State, device: string, fallback: string) {
  const name = state.devices.find((d) => d.id === device)?.name;
  if (state.device === device) return name ? name + ' · ' + text.thisDevice : text.thisDevice;
  return name || fallback;
}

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
  const field = useFieldError();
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
  const device = request.purpose === 'unlock';
  return (
    <Center>
      <FormSection
        headingLevel={1}
        title={approved ? (device ? 'Open Vault on this device' : text.recover) : words.waiting}
        description={
          approved
            ? device
              ? 'Your other device approved access. You can protect a local copy with your device lock, or use this session until Vault locks.'
              : words.resetHelp
            : status === 'expired'
              ? undefined
              : words.waitHelp
        }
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
              {request.server}
            </p>
            <DeviceIdentity device={request.device} label={text.thisDevice} />
            {status === 'offline' && <p role="status">{words.offline}</p>}
            {approved && device && (
              <>
                {client.snapshot().supportsDeviceLock && (
                  <Button disabled={pending} onClick={() => run(() => client.finishAssistance(null))}>
                    Use my device lock
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() => run(() => client.finishAssistance(null, true))}
                >
                  Open until Vault locks
                </Button>
                <p className="text-sm text-muted-foreground">
                  Encrypted data stays on this installation. Without a device lock you need approval again after
                  locking.
                </p>
                <Failure message={error} />
              </>
            )}
            {approved && !device && (
              <form
                autoComplete="off"
                className="grid gap-4"
                onChange={field.clear}
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  if (data.get('password') !== data.get('confirm'))
                    return field.reject(e.currentTarget, 'confirm', text.mismatch);
                  run(() => client.finishAssistance(String(data.get('password'))));
                }}
              >
                <Field
                  type="password"
                  label={text.newPassword}
                  name="password"
                  autoComplete="new-password"
                  minLength={12}
                  hint={text.passwordAdvice}
                  required
                />
                <Field
                  type="password"
                  label={text.confirmPassword}
                  problem={field.problem('confirm')}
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
  const { error, run, pending, clearError } = useTask();
  const field = useFieldError();
  const review = decision.kind === 'review';
  const enroll = decision.kind === 'enroll';
  const state = client.snapshot();
  const byDevice = enroll ? state.deviceLock : state.approvalByDevice;
  const rescue = enroll && !state.recovery?.canEnroll;
  const opening = review && decision.request.purpose === 'unlock';
  const title = opening ? 'Approve Vault access' : review ? words.approve : enroll ? words.enroll : words.revoke;
  return (
    <Prompt
      title={title}
      description={
        opening
          ? 'Check the requesting device in person. This shares every synced vault with it. Account approval stays separate.'
          : review
            ? words.approveHelp
            : enroll
              ? byDevice
                ? 'Confirm with your device lock to authorize transfers from this installation. Approval keys stay on this device.'
                : words.enrollHelp
              : words.revokeHelp
      }
      close={close}
    >
      <form
        autoComplete="off"
        className="grid gap-4"
        onChange={() => {
          field.clear();
          clearError();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const passphrase = String(data.get('passphrase') ?? '');
          if (enroll && !byDevice) {
            if (passphrase === data.get('master')) return field.reject(e.currentTarget, 'passphrase', words.different);
            if (passphrase !== data.get('confirm')) return field.reject(e.currentTarget, 'confirm', words.mismatch);
          }
          run(async () => {
            if (decision.kind === 'enroll') {
              await client.enroll(
                String(data.get('master') ?? ''),
                passphrase,
                rescue ? String(data.get('rescue')) : undefined,
              );
            } else if (decision.kind === 'remove') await client.disableTrust(decision.id);
            else
              await client.approveRequest(
                decision.request.id,
                String(data.get('code')),
                passphrase,
                data.has('promote'),
              );
            close();
          });
        }}
      >
        {enroll && (
          <p className="font-semibold">
            <bdi>{deviceLabel(state, state.device, text.thisDevice)}</bdi>
          </p>
        )}
        {review && (
          <>
            <DeviceIdentity
              device={decision.request.device}
              label={deviceLabel(state, decision.request.device, words.requester)}
            />
            <Deadline expires={decision.request.expires} />
            <Field label={words.compare} name="code" required />
            <Label className="ui-touch-target items-start leading-snug">
              <Checkbox name="promote" />
              Allow this device to enroll as a Vault approver and manage recovery access
            </Label>
          </>
        )}
        {decision.kind === 'remove' && (
          <DeviceIdentity device={decision.device} label={deviceLabel(state, decision.device, text.unnamed)} />
        )}
        {rescue && (
          <>
            <p>
              Another approver must grant this permission. If unavailable, confirm your independent Vault recovery code
              here.
            </p>
            <Field type="password" name="rescue" label="Vault recovery code (RV1)" required />
          </>
        )}
        {enroll && !byDevice && <Field type="password" name="master" label={text.password} required />}
        {(enroll || review) && !byDevice && (
          <Field
            type="password"
            name="passphrase"
            label={words.passphrase}
            minLength={12}
            hint={enroll ? words.passphraseHint : undefined}
            problem={field.problem('passphrase')}
            required
          />
        )}
        {enroll && !byDevice && (
          <Field type="password" name="confirm" label={words.confirm} problem={field.problem('confirm')} required />
        )}
        <Failure message={error} />
        <Button variant={decision.kind === 'remove' ? 'destructive' : 'default'} type="submit" disabled={pending}>
          {title}
        </Button>
      </form>
    </Prompt>
  );
}

// Account sends only a correlation ID. Match against the current encrypted
// profile's live inbox. The original session and a fresh local proof are both
// required even when the user follows the link directly from the phone review.
export function ContinueApproval({ state }: { state: State }) {
  const [handoff, setHandoff] = useState(() => /^#handoff=([0-9a-f-]{36})$/.exec(location.hash)?.[1]);
  const [expired, setExpired] = useState(false);
  const [code, setCode] = useState<{ id: string; value: string }>();
  const client = useClient();
  const { pending, error, run } = useTask();
  const request = handoff
    ? state.recovery?.requests.find((r) => r.handoff === handoff && r.purpose === 'unlock')
    : undefined;
  useEffect(() => {
    if (!handoff) return;
    const timer = window.setTimeout(() => setExpired(true), 600000);
    return () => window.clearTimeout(timer);
  }, [handoff]);
  useEffect(() => {
    const { profileId: id, publicKey, signingKey } = state;
    if (!request || !id || !publicKey || !signingKey) return;
    let live = true;
    void comparisonCode({ id, publicKey, signingKey }, request)
      .then((value) => {
        if (live) setCode({ id: request.id, value });
      })
      .catch(() => {
        if (live) setExpired(true);
      });
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, Date.parse(request.expires) - Date.now()));
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [request, state.profileId, state.publicKey, state.signingKey]);
  if (!handoff) return null;
  function close() {
    if (location.hash === '#handoff=' + handoff) history.replaceState(null, '', location.pathname + location.search);
    setHandoff(undefined);
  }
  const ready =
    state.approvalByDevice &&
    state.enrolled &&
    state.recovery?.trusted.some((t) => t.id === state.enrolled && t.device === state.device);
  return (
    <Prompt
      title="Continue your device sign-in"
      description="Your Account sign-in was approved. Sharing Vault requires a separate device check."
      close={close}
    >
      <div className="grid gap-3">
        {expired ? (
          <Failure message="The transfer expired. Start again on the new device." />
        ) : !state.approvalByDevice || (state.recovery && !ready) ? (
          <p>
            This installation cannot approve with its device lock. Use another trusted device or your independent Vault
            recovery code.
          </p>
        ) : request && ready && code?.id === request.id ? (
          <>
            <p>
              Approve only if your new device shows this exact code. It will receive all synced vaults, without
              permission to approve others.
            </p>
            <p dir="ltr" className="font-mono text-xl tracking-widest">
              {code.value.match(/.{1,4}/g)?.join(' ')}
            </p>
            <DeviceIdentity device={request.device} label={deviceLabel(state, request.device, words.requester)} />
            <Deadline expires={request.expires} />
            <Button
              disabled={pending}
              onClick={() =>
                run(async () => {
                  await client.approveRequest(request.id, code.value, '', false);
                  close();
                })
              }
            >
              Codes match · Approve Vault access
            </Button>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  await client.denyRequest(request.id);
                  close();
                })
              }
            >
              {words.deny}
            </Button>
          </>
        ) : (
          <p role="status">
            On the new device, open Vault with the account you just approved and connect this browser. Keep this screen
            open while the device connects.
          </p>
        )}
        <Failure message={error} />
        <Button variant="ghost" disabled={pending} onClick={close}>
          Close without sharing
        </Button>
      </div>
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
      <FormSection
        title={words.devices}
        description={
          state.deviceLock
            ? 'Choose which installations may approve access to your synced Vault. Account devices are managed separately.'
            : words.details
        }
      >
        {local &&
          local.id === state.enrolled &&
          inbox?.requests.map((request) => (
            <div key={request.id} className="grid gap-3 rounded-xl border border-destructive/50 p-4">
              <DeviceIdentity device={request.device} label={deviceLabel(state, request.device, words.requester)} />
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
        {inbox?.trusted.map(({ id, device }) => (
          <div className="flex flex-wrap items-center justify-between gap-2" key={id}>
            <DeviceIdentity device={device} label={deviceLabel(state, device, text.unnamed)} />
            <Button variant="outline" disabled={!inbox.canEnroll} onClick={() => show({ kind: 'remove', id, device })}>
              {words.revoke}
            </Button>
          </div>
        ))}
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
