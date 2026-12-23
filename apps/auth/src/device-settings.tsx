import { startAuthentication } from '@simplewebauthn/browser';
import { useState, useEffect, useRef } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Badge } from '@rezics/ui/shadcn/badge';
import { AuthButton as Button } from './button';
import { AuthActions, AuthNotice } from './auth-task-view';
import { ErrorAlert } from './alert';
import { deviceRequest, sensitiveAction } from './device-approval';
import { finishDeviceLogin, type PendingLogin } from './device-sign-in';
import { createApprover, createDeviceCredential, digest, installationId } from './installation';
import { generateRecoveryKey, RecoveryKit } from './recovery-kit';
import { AccountRecovery } from './account-recovery';
import { authPostBounded } from './api';
import { m } from './paraglide/messages.js';

type Device = { id: string; label: string; enrolled_at: string; approver: boolean; current: boolean };
type Status = {
  level: 'standard' | 'enhanced' | 'advanced';
  installations: Device[];
  canManage: boolean;
  passkey: boolean;
  hardware: boolean;
};
type Options = { challenge: string; primary: string; spare: string };
type Selected =
  | { op: 'upgrade' | 'mail' | 'advanced' | 'enhanced' | 'promote' }
  | { op: 'revoke'; device: Device }
  | { op: 'kit'; key: string };
type Props = { accountId: string; disabled: boolean; onProtectedOwner: (owner: string) => void };
const levels = { standard: m.auth_device_standard, enhanced: m.auth_device_enhanced, advanced: m.auth_device_advanced };

export function DeviceSettings({ accountId, disabled, onProtectedOwner }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [code, setCode] = useState('');
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    void deviceRequest<Status>({ op: 'status', account_id: accountId }, {}, controller.signal)
      .then((result) => {
        if (
          !Object.hasOwn(levels, result.level) ||
          !Array.isArray(result.installations) ||
          result.installations.length > 32 ||
          result.installations.some(
            (row) =>
              !row ||
              typeof row.id !== 'string' ||
              typeof row.label !== 'string' ||
              typeof row.approver !== 'boolean' ||
              typeof row.current !== 'boolean' ||
              !Number.isFinite(Date.parse(row.enrolled_at)),
          )
        )
          throw new Error();
        if (controller.signal.aborted) return;
        onProtectedOwner(result.level === 'standard' ? '' : accountId);
        setStatus(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [accountId, onProtectedOwner]);
  const locked = busy || disabled;
  function choose(value: Selected | null) {
    setSelected(value);
    setFailed(false);
    setCode('');
  }

  async function commit() {
    const signal = lifetime.current?.signal;
    if (locked || !selected || !signal || signal.aborted) return;
    setBusy(true);
    setFailed(false);
    const request = { account_id: accountId };
    const op = selected.op;
    try {
      if (op === 'upgrade' || op === 'mail') {
        const result = await authPostBounded(
          '/recovery/passkey/enroll-mail/' + (op === 'upgrade' ? 'start' : 'verify'),
          op === 'upgrade' ? request : { ...request, code },
          1024,
          signal,
        );
        if (!result.ok || !result.body || typeof result.body !== 'object' || !('verified' in result.body))
          throw new Error();
        if (result.body.verified === true) choose({ op: 'kit', key: generateRecoveryKey() });
        else if (op === 'upgrade') choose({ op: 'mail' });
        else throw new Error();
        return;
      }
      if (op === 'promote') {
        const pending = await deviceRequest<PendingLogin>({ ...request, op: 'promotion-options' }, {}, signal);
        const result = await finishDeviceLogin(pending, () => !signal.aborted);
        if (!result || typeof result !== 'object' || !('promoted' in result) || result.promoted !== true)
          throw new Error();
        if (!signal.aborted) window.location.reload();
        return;
      }
      let reply: { reauthenticate: boolean };
      if (op === 'kit') {
        const options = await deviceRequest<Options>({ ...request, op: 'options', action: 'upgrade' }, {}, signal);
        const enrollment = await createApprover(accountId, options.challenge);
        signal.throwIfAborted();
        const challenge = await digest([
          'upgrade',
          options.challenge,
          await installationId(enrollment.proof),
          enrollment.assertion.id,
          await installationId(enrollment.binding),
          selected.key,
        ]);
        const assertion = await startAuthentication({
          optionsJSON: { rpId: 'rezics.com', challenge, userVerification: 'required' },
        });
        signal.throwIfAborted();
        reply = await deviceRequest(
          { ...request, op: 'upgrade', challenge: options.challenge, key: selected.key, enrollment, assertion },
          {},
          signal,
        );
      } else if (op === 'advanced') {
        const options = await deviceRequest<Options>({ ...request, op: 'options', action: op }, {}, signal);
        const primary = await createDeviceCredential(accountId, options.primary, 'primary');
        signal.throwIfAborted();
        const spare = await createDeviceCredential(accountId, options.spare, 'spare', primary.id);
        signal.throwIfAborted();
        const headers = await sensitiveAction(accountId, op, await digest([primary, spare]));
        signal.throwIfAborted();
        reply = await deviceRequest({ ...request, op, challenge: options.challenge, primary, spare }, headers, signal);
      } else {
        const id = selected.op === 'revoke' ? selected.device.id : null;
        const headers = await sensitiveAction(accountId, op, id);
        signal.throwIfAborted();
        reply = await deviceRequest({ ...request, op, id }, headers, signal);
      }
      if (reply.reauthenticate !== true) throw new Error();
      if (!signal.aborted) {
        choose(null);
        window.location.assign('/login?return_to=%2Fsecurity');
      }
    } catch {
      if (!signal.aborted) {
        setFailed(true);
        setSelected(null);
        setCode('');
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  const current = status?.installations.find((device) => device.current);
  const count = status?.installations.filter((device) => device.approver).length ?? 0;
  return (
    <section id="account-protection" tabIndex={-1} aria-labelledby="protection-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="protection-heading">{m.auth_device_settings()}</h2>
        {status ? <Badge variant="secondary">{levels[status.level]()}</Badge> : null}
      </div>
      {failed ? <ErrorAlert>{m.auth_device_change_failed()}</ErrorAlert> : null}
      {!status ? (
        failed ? null : (
          <p role="status">{m.auth_inventory_loading()}</p>
        )
      ) : (
        <>
          {status.level === 'standard' ? (
            <p>{m.auth_device_upgrade_help()}</p>
          ) : (
            <>
              <p>{m.auth_device_remaining({ count })}</p>
              <ul className="divide-y rounded-lg border px-3">
                {status.installations.map((device) => (
                  <li key={device.id} className="grid gap-2 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{device.id.slice(0, 10)}</strong>
                      {device.current ? <Badge>{m.auth_device_this()}</Badge> : null}
                      <Badge variant="outline">
                        {device.approver ? m.auth_device_approver() : m.auth_device_account()}
                      </Badge>
                    </div>
                    <p className="text-sm wrap-anywhere text-muted-foreground">
                      {device.label} · {new Date(device.enrolled_at).toLocaleString()}
                    </p>
                    {!selected && current?.approver && status.canManage && (!device.approver || count > 1) ? (
                      <AuthActions>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={locked}
                          onClick={() => choose({ op: 'revoke', device })}
                        >
                          {m.auth_device_revoke()}
                        </Button>
                      </AuthActions>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="auth-security-hint">
                {m.auth_device_no_vault()}{' '}
                <a href="https://vault.rezics.com/#sync" className="underline" rel="noreferrer">
                  {m.auth_device_vault()}
                </a>
              </p>
              {!current ? <p>{m.auth_device_temporary()}</p> : null}
            </>
          )}
          {selected ? (
            <AuthNotice>
              {selected.op === 'mail' ? (
                <Field>
                  <FieldLabel htmlFor="upgrade-code">{m.auth_device_mail()}</FieldLabel>
                  <Input
                    id="upgrade-code"
                    autoComplete="one-time-code"
                    maxLength={22}
                    value={code}
                    onChange={(event) => setCode(event.target.value.trim())}
                    disabled={locked}
                  />
                </Field>
              ) : null}
              {selected.op === 'kit' ? (
                <>
                  <p>{m.auth_device_bootstrap()}</p>
                  <fieldset disabled={locked}>
                    <RecoveryKit recoveryKey={selected.key} onConfirmed={() => void commit()} />
                  </fieldset>
                </>
              ) : null}
              {selected.op === 'revoke' ? (
                <p>
                  {m.auth_device_revoke_warning({
                    fingerprint: selected.device.id.slice(0, 10),
                    count: count - Number(selected.device.approver),
                  })}
                </p>
              ) : null}
              {selected.op === 'advanced' ? <p>{m.auth_device_advanced_help()}</p> : null}
              {selected.op === 'enhanced' ? <p>{m.auth_device_relax_warning()}</p> : null}
              {selected.op === 'promote' ? <p>{m.auth_device_promote_help()}</p> : null}
              {selected.op === 'upgrade' ? <p>{m.auth_device_retire()}</p> : null}
              <AuthActions>
                {selected.op !== 'kit' ? (
                  <Button
                    disabled={locked || (selected.op === 'mail' && code.length !== 22)}
                    aria-busy={busy}
                    onClick={() => void commit()}
                  >
                    {m.auth_device_confirm()}
                  </Button>
                ) : null}
                <Button disabled={busy} variant="ghost" onClick={() => choose(null)}>
                  {m.auth_device_cancel()}
                </Button>
              </AuthActions>
            </AuthNotice>
          ) : (
            <AuthActions>
              {!status.passkey ? (
                <a className="underline" href="#passkeys">
                  {m.auth_security_passkey_add()}
                </a>
              ) : !status.canManage ? (
                <a className="underline" href="/step-up?return_to=%2Fsecurity">
                  {m.auth_device_stepup()}
                </a>
              ) : status.level === 'standard' ? (
                <Button disabled={locked} onClick={() => choose({ op: 'upgrade' })}>
                  {m.auth_device_upgrade()}
                </Button>
              ) : current?.approver ? (
                status.level === 'advanced' ? (
                  <Button disabled={locked} variant="outline" onClick={() => choose({ op: 'enhanced' })}>
                    {m.auth_device_relax()}
                  </Button>
                ) : status.hardware ? (
                  <Button disabled={locked} onClick={() => choose({ op: 'advanced' })}>
                    {m.auth_device_raise()}
                  </Button>
                ) : (
                  <p className="text-sm text-muted-foreground">{m.auth_device_hardware_unavailable()}</p>
                )
              ) : current ? (
                <Button disabled={locked} onClick={() => choose({ op: 'promote' })}>
                  {m.auth_device_promote()}
                </Button>
              ) : null}
            </AuthActions>
          )}
          {status.level !== 'standard' ? <AccountRecovery accountId={accountId} /> : null}
        </>
      )}
    </section>
  );
}
