import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import {
  emailChangeAddressLimit,
  emailChangeProofLimit,
  isEmailChangeAddress,
  isEmailChangeProof,
  performEmailChange,
  type EmailChangePurpose,
  type EmailChangeRequest,
  type EmailChangeResult,
  type EmailChangeState,
  type EmailChangeTarget,
  type EmailChangeTransport,
} from './security-email-change';
import { formatSecurityDate } from './security';
import { SecurityActionReview } from './security-target-review';

export type EmailChangeLease = { signal: AbortSignal; isCurrent: () => boolean; finish: () => void };
type PendingChange = Extract<EmailChangeState, { kind: 'pending' }>;
type Props = {
  target: EmailChangeTarget;
  disabled: boolean;
  begin: (target: EmailChangeTarget) => EmailChangeLease | null;
  stepUp: () => void;
  sessionEnded: (notice: string) => void;
  source?: EmailChangeTransport;
  protectedAccount?: boolean;
  locale: string;
};

function EmailAddresses({ pending }: { pending: PendingChange }) {
  return (
    <dl className="grid gap-2 wrap-anywhere">
      <div>
        <dt className="font-semibold">{m.auth_security_email_change_current()}</dt>
        <dd>
          <bdi>{pending.current_email}</bdi>
        </dd>
      </div>
      <div>
        <dt className="font-semibold">{m.auth_security_email_change_new()}</dt>
        <dd>
          <bdi>{pending.new_email}</bdi>
        </dd>
      </div>
    </dl>
  );
}

function EmailProofForm({
  purpose,
  confirmed,
  busy,
  submit,
}: {
  purpose: EmailChangePurpose;
  confirmed: boolean;
  busy: boolean;
  submit: (value: string) => void;
}) {
  const label =
    purpose === 'current' ? m.auth_security_email_change_current_code() : m.auth_security_email_change_new_code();
  const id = 'security-email-change-' + purpose + '-code';
  const input = useRef<HTMLInputElement>(null);

  if (confirmed) return null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = input.current;
    if (!field) return;
    const proof = field.value.trim();
    field.value = '';
    submit(proof);
  }

  return (
    <form method="post" autoComplete="off" onSubmit={onSubmit} className="grid gap-2">
      <Field>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Input
          ref={input}
          id={id}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={emailChangeProofLimit}
          required
          disabled={busy}
        />
      </Field>
      <div>
        <Button type="submit" variant="outline" disabled={busy}>
          {m.auth_security_email_change_check_code()}
        </Button>
      </div>
    </form>
  );
}

export function SecurityEmailChangeView({
  target,
  disabled,
  begin,
  stepUp,
  sessionEnded,
  source,
  locale,
  protectedAccount,
}: Props) {
  const [state, setState] = useState<EmailChangeResult | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needsStatus, setNeedsStatus] = useState(false);
  const [review, setReview] = useState<PendingChange | null>(null);
  const [message, setMessage] = useState('');
  const lease = useRef<EmailChangeLease | null>(null);
  const sending = useRef(false);
  const reviewedApplyId = useRef<string | null>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const newAddress = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open]);

  function openChange() {
    if (lease.current || disabled) return;
    const held = begin(target);
    if (!held) return;
    lease.current = held;
    setOpen(true);
    void send({ ...target, action: 'status' });
  }

  function closeChange() {
    if (sending.current) return;
    lease.current?.finish();
    lease.current = null;
    reviewedApplyId.current = null;
    setReview(null);
    setState(null);
    setOpen(false);
    requestAnimationFrame(() => openButton.current?.focus());
  }

  async function send(request: EmailChangeRequest) {
    const held = lease.current;
    if (!held?.isCurrent() || held.signal.aborted || sending.current || (needsStatus && request.action !== 'status'))
      return;
    if (request.action === 'apply' && review?.operation_id === request.operationId)
      reviewedApplyId.current = request.operationId;
    sending.current = true;
    setBusy(true);
    setReview(null);
    setMessage('');
    let result = await performEmailChange(request, held.signal, source, protectedAccount);
    if (!held.isCurrent() || held.signal.aborted) return;
    const observing = request.action !== 'status' && (result.kind === 'unknown' || result.kind === 'refused');
    if (observing) {
      const notice =
        result.kind === 'refused' ? m.auth_security_email_change_refused() : m.auth_security_email_change_unknown();
      const scope =
        request.action === 'start' && !request.operationId
          ? { newEmail: request.newEmail }
          : { operationId: request.operationId };
      setMessage(notice);
      setState(null);
      result = await performEmailChange(
        { ...target, action: 'status', ...scope },
        held.signal,
        source,
        protectedAccount,
      );
      if (!held.isCurrent() || held.signal.aborted) return;
    }
    sending.current = false;
    setBusy(false);

    switch (result.kind) {
      case 'idle':
      case 'pending':
      case 'applying':
        setNeedsStatus(false);
        setState(result);
        return;
      case 'applied':
        setNeedsStatus(false);
        setState(result);
        if (result.sessionEnded || result.operation_id === reviewedApplyId.current) {
          sessionEnded(
            result.notification === 'pending'
              ? m.auth_security_email_change_applied() + ' ' + m.auth_security_email_change_notice_pending()
              : m.auth_security_email_change_applied(),
          );
        } else if (request.action === 'apply' && result.notification === 'sent') {
          setMessage(m.auth_security_email_change_notice_sent());
        }
        return;
      case 'step-up':
        setState(result);
        return;
      case 'signed-out':
        sessionEnded(m.auth_security_action_unverified());
        return;
      case 'invalid':
        setMessage(
          !observing && request.action === 'prove'
            ? m.auth_security_email_change_invalid_code()
            : m.auth_security_email_change_refused(),
        );
        if (observing || request.action !== 'prove') setNeedsStatus(true);
        return;
      case 'refused':
      case 'denied':
        setMessage(m.auth_security_email_change_refused());
        break;
      case 'unavailable':
        setMessage(m.auth_security_readback_unavailable());
        break;
      default:
        setMessage(m.auth_security_email_change_unknown());
    }
    setNeedsStatus(true);
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = newAddress.current?.value.trim();
    if (!isEmailChangeAddress(normalized)) {
      setMessage(m.auth_form_email_invalid());
      return;
    }
    void send({ ...target, action: 'start', newEmail: normalized });
  }

  function prove(pending: PendingChange, purpose: EmailChangePurpose, proof: string) {
    if (!isEmailChangeProof(proof)) {
      setMessage(m.auth_security_email_change_invalid_code());
      return;
    }
    void send({ ...target, action: 'prove', operationId: pending.operation_id, purpose, proof });
  }

  const newChange = state?.kind === 'idle' || (state?.kind === 'applied' && state.notification === 'sent');
  return (
    <section
      id="email"
      tabIndex={-1}
      aria-labelledby="security-email-change-heading"
      aria-busy={busy}
      className="auth-login-form"
    >
      <h2 id="security-email-change-heading" ref={heading} tabIndex={-1}>
        {m.auth_security_email_change_heading()}
      </h2>
      {!open ? (
        <div>
          <Button ref={openButton} type="button" variant="outline" disabled={disabled} onClick={openChange}>
            {m.auth_security_email_change_begin()}
          </Button>
        </div>
      ) : (
        <>
          {message ? <p role="status">{message}</p> : null}
          {busy ? <p role="status">{m.auth_inventory_loading()}</p> : null}
          {state?.kind === 'step-up' ? (
            <>
              <p>{m.auth_security_step_up_advice()}</p>
              <Button type="button" variant="outline" disabled={busy} onClick={stepUp}>
                {m.auth_step_up_heading()}
              </Button>
            </>
          ) : needsStatus ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void send({ ...target, action: 'status' })}
            >
              {m.auth_security_check_current()}
            </Button>
          ) : review ? (
            <SecurityActionReview
              title={m.auth_security_email_change_review()}
              confirmLabel={m.auth_security_email_change_confirm()}
              consequence={<p>{m.auth_security_email_change_consequence()}</p>}
              confirm={() => void send({ ...target, action: 'apply', operationId: review.operation_id })}
              cancel={() => setReview(null)}
            >
              <EmailAddresses pending={review} />
            </SecurityActionReview>
          ) : newChange ? (
            <form method="post" autoComplete="off" onSubmit={start} className="grid gap-2">
              <Field>
                <FieldLabel htmlFor="security-email-change-address">{m.auth_security_email_change_new()}</FieldLabel>
                <Input
                  ref={newAddress}
                  id="security-email-change-address"
                  type="email"
                  disabled={busy}
                  autoComplete="off"
                  maxLength={emailChangeAddressLimit}
                  required
                />
              </Field>
              <div>
                <Button type="submit" disabled={busy}>
                  {m.auth_security_email_change_send()}
                </Button>
              </div>
            </form>
          ) : state?.kind === 'pending' ? (
            <>
              <EmailAddresses pending={state} />
              <p>
                {m.auth_security_expires_at()}{' '}
                <time dateTime={state.expires_at}>{formatSecurityDate(state.expires_at, locale)}</time>
              </p>
              <EmailProofForm
                purpose="current"
                confirmed={state.current_confirmed}
                busy={busy}
                submit={(proof) => prove(state, 'current', proof)}
              />
              <EmailProofForm
                purpose="new"
                confirmed={state.new_confirmed}
                busy={busy}
                submit={(proof) => prove(state, 'new', proof)}
              />
              {state.current_confirmed && state.new_confirmed ? (
                <Button type="button" disabled={busy} onClick={() => setReview(state)}>
                  {m.auth_security_email_change_review()}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void send({
                      ...target,
                      action: 'start',
                      newEmail: state.new_email,
                      operationId: state.operation_id,
                    })
                  }
                >
                  {m.auth_security_email_change_resend()}
                </Button>
              )}
            </>
          ) : state?.kind === 'applying' || state?.kind === 'applied' ? (
            <>
              <p>
                {state.kind === 'applying'
                  ? m.auth_security_email_change_applying()
                  : m.auth_security_email_change_notice_pending()}
              </p>
              <Button
                type="button"
                disabled={busy}
                onClick={() => void send({ ...target, action: 'apply', operationId: state.operation_id })}
              >
                {state.kind === 'applying'
                  ? m.auth_security_email_change_retry_apply()
                  : m.auth_security_email_change_retry_notice()}
              </Button>
            </>
          ) : null}
          {!review ? (
            <div>
              <Button type="button" variant="ghost" disabled={busy} onClick={closeChange}>
                {m.auth_security_email_change_close()}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
