import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import qrcode from 'qrcode-generator';
import { ErrorAlert } from './alert';
import { failureMessage } from './api';
import { AuthActions } from './auth-task-view';
import { AuthenticatorCodeField } from './authenticator-code-field';
import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import {
  authenticatorTransport,
  type AuthenticatorEnrollment,
  type AuthenticatorOperation,
  type AuthenticatorStatus,
  type AuthenticatorTarget,
  type AuthenticatorTransport,
  type BackupCodes,
} from './security-authenticator';

export type AuthenticatorLease = { signal: AbortSignal; isCurrent: () => boolean; finish: () => void };
type Screen =
  | { kind: 'review'; operation: AuthenticatorOperation; factorId: string | null }
  | { kind: 'scan'; enrollment: AuthenticatorEnrollment; factorId: string | null }
  | { kind: 'codes'; backup: BackupCodes }
  | { kind: 'unknown' | 'stale' | 'step-up' };

const actionLabel = {
  enable: m.auth_factor_enable,
  replace: m.auth_factor_replace,
  rotate: m.auth_factor_rotate_codes,
  disable: m.auth_factor_disable,
};
const actionDescription = {
  enable: m.auth_factor_enable_description,
  replace: m.auth_factor_replace_description,
  rotate: m.auth_factor_rotate_description,
  disable: m.auth_factor_disable_description,
};

function SetupQR({ enrollment }: { enrollment: AuthenticatorEnrollment }) {
  const image = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(enrollment.uri);
    code.make();
    return { src: code.createDataURL(4, 16), size: (code.getModuleCount() + 8) * 4 };
  }, [enrollment.uri]);
  return (
    <div className="flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:items-center">
      <img
        width={image.size}
        height={image.size}
        src={image.src}
        alt={m.auth_factor_qr_alt()}
        className="h-auto w-full max-w-44 shrink-0 self-center rounded-md bg-white sm:self-auto"
      />
      <div className="grid min-w-0 gap-2">
        <p>{m.auth_factor_manual_key()}</p>
        <code className="wrap-anywhere select-all font-mono" dir="ltr">
          {enrollment.secret}
        </code>
      </div>
    </div>
  );
}

function BackupCodeList({ codes }: { codes: readonly string[] }) {
  const [copy, setCopy] = useState<'copied' | 'failed' | null>(null);
  async function copyCodes() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  }
  return (
    <div className="grid min-w-0 gap-3">
      <ul
        aria-label={m.auth_factor_show_codes()}
        className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-3 font-mono text-sm"
      >
        {codes.map((code) => (
          <li key={code} className="wrap-anywhere select-all" dir="ltr">
            {code}
          </li>
        ))}
      </ul>
      <AuthActions>
        <Button type="button" variant="outline" onClick={() => void copyCodes()}>
          {m.auth_factor_copy_codes()}
        </Button>
      </AuthActions>
      {copy ? (
        <p role="status">{copy === 'copied' ? m.auth_factor_codes_copied() : m.auth_factor_copy_failed()}</p>
      ) : null}
    </div>
  );
}

export function SecurityAuthenticatorView({
  target,
  disabled,
  begin,
  stepUp,
  sessionEnded,
  source = authenticatorTransport,
}: {
  target: AuthenticatorTarget;
  disabled: boolean;
  begin: (target: AuthenticatorTarget) => AuthenticatorLease | null;
  stepUp: () => void;
  sessionEnded: (notice?: string) => void;
  source?: AuthenticatorTransport;
}) {
  const { accountId, sessionId } = target;
  const [status, setStatus] = useState<AuthenticatorStatus | null>();
  const managed = status?.kind === 'managed' ? status : null;
  const [epoch, setEpoch] = useState(0);
  const [screen, setScreen] = useState<Screen | null>(null);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const lease = useRef<AuthenticatorLease | null>(null);
  const action = useRef<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const error = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    void source
      .read({ accountId, sessionId }, abort.signal)
      .catch(() => null)
      .then((next) => {
        if (!abort.signal.aborted) setStatus(next);
      });
    return () => abort.abort();
  }, [accountId, sessionId, epoch, source]);
  useLayoutEffect(() => {
    title.current?.focus();
  }, [screen?.kind]);
  useLayoutEffect(() => {
    if (message) error.current?.focus();
  }, [message]);

  function open(operation: AuthenticatorOperation, origin: HTMLElement) {
    if (disabled || !managed || managed.stepUpRequired || lease.current) return;
    const held = begin(target);
    if (!held) return;
    lease.current = held;
    action.current = origin;
    setScreen({ kind: 'review', operation, factorId: managed.factorId });
    setMessage('');
  }

  function dismiss(recheck = false) {
    lease.current?.finish();
    lease.current = null;
    setCode('');
    setMessage('');
    setScreen(null);
    if (recheck) {
      setStatus(undefined);
      setEpoch((current) => current + 1);
    }
  }

  function close() {
    if (busy.current) return;
    const reauthenticate = screen?.kind === 'codes' && screen.backup.reauthenticate;
    dismiss(screen?.kind !== 'review' && !reauthenticate);
    if (reauthenticate) sessionEnded(m.auth_factor_saved_sign_in());
  }

  const needsCode = screen?.kind === 'scan' || (screen?.kind === 'review' && screen.operation !== 'enable');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const held = lease.current;
    if (!held?.isCurrent() || busy.current || (screen?.kind !== 'review' && screen?.kind !== 'scan')) return;
    if (needsCode && !/^\d{6}$/.test(code)) {
      setMessage(m.auth_factor_code_required());
      return;
    }
    busy.current = true;
    setPending(true);
    setCode('');
    setMessage('');
    const command =
      screen.kind === 'scan'
        ? { path: 'confirm' as const, setupId: screen.enrollment.setupId, code }
        : screen.operation === 'enable' || screen.operation === 'replace'
          ? { path: 'setup' as const, ...(screen.operation === 'replace' ? { code } : {}) }
          : { path: screen.operation, code };
    const result = await source.send(target, screen.factorId, command, held.signal);
    busy.current = false;
    if (!held.isCurrent()) return;
    setPending(false);
    switch (result.kind) {
      case 'setup':
        setScreen({ kind: 'scan', enrollment: result.enrollment, factorId: screen.factorId });
        break;
      case 'codes':
        setScreen({ kind: 'codes', backup: result.backup });
        break;
      case 'disabled':
        dismiss();
        sessionEnded(m.auth_factor_disabled_sign_in());
        break;
      case 'invalid':
        setMessage(m.auth_factor_code_invalid());
        break;
      case 'rate-limited':
        setMessage(failureMessage(429, 'rate_limited', result.retryAfter));
        break;
      case 'closed':
        dismiss(true);
        break;
      case 'signed-out':
        dismiss();
        sessionEnded();
        break;
      default:
        setScreen({ kind: result.kind });
    }
  }

  const heading =
    screen?.kind === 'review'
      ? actionLabel[screen.operation]()
      : screen?.kind === 'scan'
        ? m.auth_factor_scan_heading()
        : screen?.kind === 'codes'
          ? m.auth_factor_show_codes()
          : m.auth_factor_heading();
  const description =
    screen?.kind === 'review'
      ? actionDescription[screen.operation]()
      : screen?.kind === 'scan'
        ? m.auth_factor_scan_description()
        : screen?.kind === 'codes'
          ? m.auth_factor_save_codes()
          : screen?.kind === 'stale'
            ? m.auth_factor_settings_changed()
            : screen?.kind === 'step-up'
              ? m.auth_security_step_up_advice()
              : m.auth_factor_operation_unknown();

  function control(operation: AuthenticatorOperation) {
    return (
      <Button
        type="button"
        variant={operation === 'enable' ? 'default' : 'outline'}
        disabled={disabled}
        onClick={(event) => open(operation, event.currentTarget)}
      >
        {actionLabel[operation]()}
      </Button>
    );
  }

  return (
    <section id="authenticator" tabIndex={-1} aria-labelledby="security-authenticator-heading">
      <h2 id="security-authenticator-heading" tabIndex={-1}>
        {m.auth_factor_heading()}
      </h2>
      {status === undefined ? <p role="status">{m.auth_inventory_loading()}</p> : null}
      {status === null ? <p role="status">{m.auth_factor_unavailable()}</p> : null}
      {managed ? <p>{managed.factorId ? m.auth_factor_enabled() : m.auth_factor_disabled()}</p> : null}
      <AuthActions>
        {status === null ? (
          <Button type="button" variant="outline" disabled={disabled} onClick={() => dismiss(true)}>
            {m.auth_login_retry()}
          </Button>
        ) : status?.kind === 'step-up' || managed?.stepUpRequired ? (
          <Button type="button" variant="outline" disabled={disabled} onClick={stepUp}>
            {m.auth_step_up_heading()}
          </Button>
        ) : managed?.factorId ? (
          <>
            {control('replace')}
            {control('rotate')}
            {control('disable')}
          </>
        ) : managed ? (
          control('enable')
        ) : null}
      </AuthActions>
      <Dialog
        open={Boolean(screen)}
        disablePointerDismissal
        onOpenChange={(open) => {
          if (!open && screen?.kind !== 'codes') close();
        }}
      >
        {screen ? (
          <DialogContent
            showCloseButton={false}
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
            finalFocus={() => {
              const origin = action.current;
              if (origin?.isConnected && !origin.hasAttribute('disabled')) origin.focus();
              else document.getElementById('security-authenticator-heading')?.focus();
              return false;
            }}
          >
            <DialogHeader>
              <DialogTitle ref={title} tabIndex={-1}>
                {heading}
              </DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            {screen.kind === 'scan' ? <SetupQR enrollment={screen.enrollment} /> : null}
            {screen.kind === 'review' || screen.kind === 'scan' ? (
              <form className="grid min-w-0 gap-4" noValidate onSubmit={(event) => void submit(event)}>
                {message ? (
                  <ErrorAlert tabIndex={-1} ref={error}>
                    {message}
                  </ErrorAlert>
                ) : null}
                {needsCode ? (
                  <AuthenticatorCodeField
                    value={code}
                    disabled={pending}
                    onChange={(value) => {
                      setCode(value);
                      setMessage('');
                    }}
                  />
                ) : null}
                <AuthActions>
                  <Button type="submit" disabled={pending} aria-busy={pending}>
                    {screen.kind === 'scan' ? m.auth_factor_verify() : actionLabel[screen.operation]()}
                  </Button>
                  <Button type="button" variant="outline" disabled={pending} onClick={close}>
                    {m.auth_inventory_cancel()}
                  </Button>
                </AuthActions>
              </form>
            ) : (
              <>
                {screen.kind === 'codes' ? <BackupCodeList codes={screen.backup.codes} /> : null}
                <AuthActions>
                  {screen.kind === 'step-up' ? (
                    <Button
                      type="button"
                      onClick={() => {
                        dismiss();
                        stepUp();
                      }}
                    >
                      {m.auth_step_up_heading()}
                    </Button>
                  ) : null}
                  <Button type="button" variant={screen.kind === 'step-up' ? 'outline' : 'default'} onClick={close}>
                    {m.auth_factor_done()}
                  </Button>
                </AuthActions>
              </>
            )}
          </DialogContent>
        ) : null}
      </Dialog>
    </section>
  );
}
