import { PasskeyBootstrap } from '../passkey-bootstrap';
import { createFileRoute, useBlocker, useRouter } from '@tanstack/react-router';
import { AuthButton as Button } from '../button';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronRight, KeyRound, Laptop, Mail } from 'lucide-react';
import { AccountTaskLink } from '../account-task-link';
import { AuthNotice, AuthTask, AuthTaskSection, AuthHelp } from '../auth-task-view';
import { AuthDepartureDialog } from '../auth-departure-dialog';
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { PasswordInput } from '../password-input';
import { m } from '../paraglide/messages.js';
import { AuthPage } from '../frame';
import { failureMessage, RECOVERY_COMPLETE_NOTICE_KEY } from '../api';
import { ErrorAlert } from '../alert';
import { RecoveryAttempt, useRecoveryAttempt } from '../recovery-attempt';
import {
  completeRecovery,
  definitiveRecoveryRefusal,
  recoveryFailure,
  recoverySubmission,
  startRecovery,
  type RecoverySubmission,
} from '../recovery';
import { useRecoveryPage } from '../recovery-page';
import { hasRecoveryHistory, unresolvedRecoveryHistory } from '../recovery-return';
import { RecoveryHistory, RecoveryReturnView } from '../recovery-return-view';
import {
  recoveryContinuation,
  recoveryRestartHref,
  recoverySignInHref,
  type RecoveryContinuation,
} from '../recovery-navigation';

const emailId = 'recovery-email';
const emailErrorId = 'recovery-email-error';
const passwordId = 'recovery-password';
const passwordErrorId = 'recovery-password-error';
const passwordHintId = 'recovery-password-hint';
type RecoveryControlEvent = ReactMouseEvent<HTMLElement>;
type AdviceControl = 'retry' | 'fresh' | 'fresh-link';

export const RecoverySignInNavigation = createContext({
  websiteOrigin: import.meta.env.PUBLIC_ORIGIN as string | undefined,
  assign: (href: string) => window.location.assign(href),
});

// One mounted control owns one orientation. Observation never creates intent.
function useRecoveryFocus() {
  const intent = useRef<{ trigger: HTMLElement; destination: 'form' | 'return' } | null>(null);
  const cancel = useCallback(() => {
    intent.current = null;
  }, []);
  const claim = (event: RecoveryControlEvent, destination: 'form' | 'return') => {
    cancel();
    if (event.detail === 0 && document.activeElement === event.currentTarget)
      intent.current = { trigger: event.currentTarget, destination };
  };
  const settle = (target: (destination: 'form' | 'return') => HTMLElement | null) => {
    const owned = intent.current;
    cancel();
    if (!owned) return;
    // A completed transition may have just removed its trigger. A connected
    // trigger must still hold focus; detached controls never own another reader.
    if (
      document.activeElement !== owned.trigger &&
      (owned.trigger.isConnected || document.activeElement !== document.body)
    )
      return;
    target(owned.destination)?.focus();
  };
  useLayoutEffect(() => {
    const moved = (event: FocusEvent) => {
      if (intent.current && event.target !== intent.current.trigger) cancel();
    };
    const blurred = (event: FocusEvent) => {
      const owned = intent.current;
      if (!owned || event.target !== owned.trigger) return;
      // Chromium fires focusout while React removes the requesting control.
      // Allow that commit to settle focus, but cancel a blur on a retained control.
      if (event.relatedTarget) cancel();
      else
        queueMicrotask(() => {
          if (intent.current === owned && owned.trigger.isConnected) cancel();
        });
    };
    const acted = (event: MouseEvent | KeyboardEvent) => {
      if (!intent.current) return;
      const sameControl = event.target instanceof Node && intent.current.trigger.contains(event.target);
      if (!sameControl || event.type === 'click' || ('key' in event && (event.key === 'Enter' || event.key === ' ')))
        cancel();
    };
    document.addEventListener('focusin', moved, true);
    document.addEventListener('focusout', blurred, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('mousedown', cancel, true);
    document.addEventListener('touchstart', cancel, true);
    document.addEventListener('click', acted, true);
    document.addEventListener('keydown', acted, true);
    document.addEventListener('visibilitychange', cancel);
    window.addEventListener('focus', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('pagehide', cancel);
    return () => {
      cancel();
      document.removeEventListener('focusin', moved, true);
      document.removeEventListener('focusout', blurred, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('mousedown', cancel, true);
      document.removeEventListener('touchstart', cancel, true);
      document.removeEventListener('click', acted, true);
      document.removeEventListener('keydown', acted, true);
      document.removeEventListener('visibilitychange', cancel);
      window.removeEventListener('focus', cancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('pagehide', cancel);
    };
  }, [cancel]);
  return { claim, settle, cancel };
}

export const Route = createFileRoute('/recovery')({
  head: () => ({ meta: [{ title: `${m.auth_kit_recovery()} · REZICS` }] }),
  component: RecoveryPage,
});

function RecoveryPage() {
  const journey = useRecoveryAttempt();
  return journey ? (
    <RecoveryForm key={journey.key} attempt={journey.attempt} />
  ) : (
    <AuthPage heading={m.auth_kit_recovery()} />
  );
}

function RecoveryForm({ attempt }: { attempt: RecoveryAttempt }) {
  const router = useRouter();
  const signInNavigation = useContext(RecoverySignInNavigation);
  const [hasFragment, setHasFragment] = useState<boolean | null>(null);
  const [continuation, setContinuation] = useState<RecoveryContinuation>();
  const signInHref = recoverySignInHref(continuation, signInNavigation.websiteOrigin);
  const [fresh, setFresh] = useState(false);
  const historical = !hasFragment && hasRecoveryHistory(attempt.returned);
  const advice = useRecoveryPage(
    hasFragment === null
      ? null
      : hasFragment || (historical && !fresh && attempt.returned.complete)
        ? 'complete'
        : 'start',
  );
  const reading = advice.state.kind === 'loading';
  const page = advice.state.kind === 'ready' ? advice.state.page : null;
  const [credentials, setCredentials] = useState<{ accountId: string; token: string } | null>(null);
  const [email, setEmail] = useState('');
  const [recoverPasskey, setRecoverPasskey] = useState(false);
  const keyWork = useRef(false);
  const noteKeyWork = useCallback((active: boolean) => {
    keyWork.current = active;
  }, []);
  const keyHeading = useRef<HTMLHeadingElement>(null);
  const keyButton = useRef<HTMLButtonElement>(null);
  const changingMethod = useRef(false);
  function chooseKey(useKey: boolean) {
    changingMethod.current = true;
    setRecoverPasskey(useKey);
  }
  useLayoutEffect(() => {
    if (recoverPasskey && page && !page.methods.passkey) setRecoverPasskey(false);
    if (!changingMethod.current) return;
    changingMethod.current = false;
    (recoverPasskey ? keyHeading.current : keyButton.current)?.focus();
  }, [page, recoverPasskey]);
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const acknowledgement = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState('');
  const [message, setMessage] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordFieldError, setPasswordFieldError] = useState('');
  const unsent = useRef(false);
  const unresolved = useRef(false);
  const submission = useRef<RecoverySubmission | null>(null);
  const [unknown, setUnknown] = useState(false);
  const [confirmResend, setConfirmResend] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const readStatus = useRef<HTMLDivElement>(null);
  const focusIntent = useRecoveryFocus();
  const [adviceControl, setAdviceControl] = useState<AdviceControl | null>(null);
  const retiring = useRef(false);
  const initialized = useRef(false);
  const initialAlertFocus = useRef(false);
  const alert = useRef<HTMLDivElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const shouldWarn = useCallback(
    () =>
      !retiring.current &&
      (keyWork.current || unsent.current || unresolved.current || unresolvedRecoveryHistory(attempt.returned)),
    [attempt],
  );
  const retryAdvice = (event: RecoveryControlEvent) => {
    if (advice.state.kind === 'loading') return;
    focusIntent.claim(event, historical && !fresh ? 'return' : 'form');
    setAdviceControl('retry');
    advice.retry();
  };
  const startFresh = (event: RecoveryControlEvent) => {
    if (!page || !attempt.available) return;
    focusIntent.claim(event, 'form');
    setAdviceControl('fresh');
    setFresh(true);
  };
  const clearSecrets = useCallback(() => {
    retiring.current = true;
    focusIntent.cancel();
    for (const input of form.current?.querySelectorAll('input') ?? []) {
      input.value = '';
      input.defaultValue = '';
    }
    attempt.retire();
    setRecoverPasskey(false);
    unsent.current = false;
    unresolved.current = false;
    submission.current = null;
    setUnknown(false);
    setCredentials(null);
    setEmail('');
    setPassword('');
    setEmailError('');
    setPasswordFieldError('');
    setMessage('');
    setNotice('');
    setPending(false);
  }, [attempt, focusIntent.cancel]);

  useLayoutEffect(
    () => () => {
      // Clear detached input nodes too, before a document can enter the browser cache.
      for (const input of form.current?.querySelectorAll('input') ?? []) {
        input.value = '';
        input.defaultValue = '';
      }
    },
    [],
  );

  useLayoutEffect(() => {
    if (advice.state.kind === 'loading' || !adviceControl) return;
    setAdviceControl(null);
    if (adviceControl === 'fresh-link') setMessage('');
    focusIntent.settle((destination) => {
      if (destination === 'return') return document.getElementById('recovery-return-heading');
      if (!page) return readStatus.current;
      if (recoverPasskey) return keyHeading.current;
      if (hasFragment && !credentials) return alert.current;
      return emailInput.current ?? document.getElementById(passwordId);
    });
  }, [advice.state, adviceControl, fresh]);

  useLayoutEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (!shouldWarn()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const follow = (event: MouseEvent) => {
      if (
        !shouldWarn() ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (
        !(link instanceof HTMLElement) ||
        link.hasAttribute('download') ||
        (link.getAttribute('target') && link.getAttribute('target') !== '_self')
      )
        return;
      const href = link.getAttribute('href')!;
      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin || href.startsWith('#')) return;
      event.preventDefault();
      void router.navigate({ href: `${url.pathname}${url.search}${url.hash}` });
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', follow);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', follow);
    };
  }, [router, shouldWarn]);

  useLayoutEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    setContinuation(recoveryContinuation(window.location.search));
    const fragment = window.location.hash;
    if (fragment) {
      const parameters = new URLSearchParams(fragment.slice(1));
      const recovered = { accountId: parameters.get('account_id'), token: parameters.get('token') };
      attempt.removeFragment();
      if (recovered.accountId && recovered.token) {
        setCredentials({ accountId: recovered.accountId, token: recovered.token });
      } else {
        initialAlertFocus.current = true;
        setMessage(failureMessage(401, 'invalid_recovery', null));
      }
      setHasFragment(true);
    } else {
      setHasFragment(false);
    }
  }, [attempt]);

  const malformedAlertReady = page !== null && hasFragment && !credentials;
  useLayoutEffect(() => {
    if (reading || !initialAlertFocus.current) return;
    initialAlertFocus.current = false;
    if (malformedAlertReady && document.activeElement === document.body) alert.current?.focus();
  }, [malformedAlertReady, reading]);

  useLayoutEffect(() => {
    if (emailError) emailInput.current?.focus();
    else if (passwordFieldError) document.getElementById(passwordId)?.focus();
    else if (message) alert.current?.focus();
    else if (notice) acknowledgement.current?.focus();
  }, [emailError, passwordFieldError, message, notice]);

  async function submitStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    focusIntent.cancel();
    if (!attempt.available || !page?.actions.start || !page.methods.email) return;
    const invalidEmail = !email.trim() || Boolean(emailInput.current?.validity.typeMismatch);
    if (invalidEmail) {
      setNotice('');
      setEmailError(email.trim() ? m.auth_form_email_invalid() : m.auth_form_required());
      return;
    }
    setEmailError('');
    if ((unknown || notice) && !confirmResend) return;
    const finish = attempt.begin();
    if (!finish) return;
    const settle = attempt.outcomes.dispatch('start');
    unresolved.current = true;
    setPending(true);
    setNotice('');
    setMessage('');
    const result = await startRecovery({ email: email.trim(), ...(continuation ? { continuation } : {}) });
    if (!finish()) return;
    settle(result);
    // An unavailable acknowledgement may still have sent mail. A later refusal
    // is about the new request, and cannot settle the earlier unknown send.
    const uncertain = unknown || (!result.ok && !definitiveRecoveryRefusal(result));
    unresolved.current = uncertain;
    setUnknown(uncertain);
    setConfirmResend(false);
    unsent.current = false;
    setPending(false);
    if (result.ok) {
      setNotice(m.auth_recovery_start_success());
      if (uncertain) setMessage(m.auth_recovery_start_unknown());
      return;
    }
    setMessage(uncertain ? m.auth_recovery_start_unknown() : recoveryFailure(result, 'start'));
  }

  async function submitComplete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    focusIntent.cancel();
    if (!attempt.available || !page?.actions.complete || !page.methods.password) return;
    const passwordLength = password.length;
    if (
      !submission.current &&
      (passwordLength < page.requirements.password_min_length || passwordLength > page.requirements.password_max_length)
    ) {
      const error = password
        ? m.auth_signup_password_invalid({
            minimum: String(page.requirements.password_min_length),
            maximum: String(page.requirements.password_max_length),
          })
        : m.auth_form_required();
      setPasswordFieldError(error);
      setMessage('');
      return;
    }
    setPasswordFieldError('');
    if (!credentials?.accountId || !credentials.token) {
      setMessage(failureMessage(401, 'invalid_recovery', null));
      return;
    }
    const finish = attempt.begin();
    if (!finish) return;
    const original = submission.current ?? recoverySubmission(credentials.accountId, credentials.token, password);
    const settle = attempt.outcomes.dispatch('complete', submission.current !== null);
    submission.current = original;
    unresolved.current = true;
    setPending(true);
    setMessage('');
    const result = await completeRecovery(original);
    if (!finish()) return;
    settle(result);
    unsent.current = false;
    setPending(false);
    if (result.ok) {
      unresolved.current = false;
      submission.current = null;
      setUnknown(false);
      retiring.current = true;
      attempt.retire();
      setPassword('');
      setCredentials(null);
      try {
        window.sessionStorage.setItem(RECOVERY_COMPLETE_NOTICE_KEY, '1');
      } catch {
        // The optional notice must not prevent navigation after native completion.
      }
      signInNavigation.assign(signInHref);
      return;
    }
    // A later refusal cannot resolve an earlier unknown effect. Keep the exact
    // submission until acknowledged success or local retirement, with no replay
    // except the person's explicit retry.
    if (unknown || !definitiveRecoveryRefusal(result)) {
      setUnknown(true);
      setMessage(m.auth_recovery_unknown());
    } else {
      unresolved.current = false;
      submission.current = null;
      setMessage(recoveryFailure(result));
    }
  }

  if (hasFragment === null) return <AuthPage heading={m.auth_kit_recovery()} />;

  const readAdvice = (
    <>
      {reading ? <p role="status">{m.auth_recovery_advice_loading()}</p> : null}
      {advice.state.kind === 'unavailable' ? <ErrorAlert>{m.auth_failure_unavailable()}</ErrorAlert> : null}
      {advice.state.kind === 'unavailable' || (reading && adviceControl === 'retry') ? (
        <Button type="button" aria-disabled={reading} aria-busy={reading} onClick={retryAdvice}>
          {m.auth_login_retry()}
        </Button>
      ) : null}
    </>
  );

  if (historical && (!fresh || (reading && adviceControl === 'fresh'))) {
    return (
      <AuthPage heading={m.auth_recovery_heading()}>
        <RecoveryReturnView
          signInHref={signInHref}
          summary={attempt.returned}
          status={advice.state.kind}
          retry={retryAdvice}
          retrying={reading && adviceControl === 'retry'}
          freshPending={reading && adviceControl === 'fresh'}
          fresh={startFresh}
        />
        <RecoveryDeparture
          shouldWarn={shouldWarn}
          leave={clearSecrets}
          focus={() => document.getElementById('recovery-return-heading')?.focus()}
        />
      </AuthPage>
    );
  }

  if (malformedAlertReady || (reading && adviceControl === 'fresh-link')) {
    return (
      <AuthPage heading={m.auth_recovery_heading()}>
        <ErrorAlert tabIndex={-1} ref={alert}>
          {message}
        </ErrorAlert>
        {readAdvice}
        <a
          href={recoveryRestartHref(continuation)}
          className="me-5"
          aria-disabled={reading}
          aria-busy={reading}
          onClick={(event) => {
            event.preventDefault();
            if (reading) return;
            focusIntent.claim(event, 'form');
            setAdviceControl('fresh-link');
            setHasFragment(false);
            setFresh(true);
          }}
        >
          {m.auth_recovery_new_link()}
        </a>
        <a href={signInHref}>{m.auth_login_heading()}</a>
      </AuthPage>
    );
  }

  if (recoverPasskey && !hasFragment && (!page || page.methods.passkey)) {
    // A trip to the inbox refreshes advice. Keep the proof in this mounted
    // attempt, unavailable until the new read succeeds.
    return (
      <AuthPage heading={m.auth_kit_key()} headingRef={keyHeading} headingTabIndex={-1}>
        <AuthTask>
          <div ref={readStatus} tabIndex={-1} className="empty:hidden">
            {readAdvice}
          </div>
          <fieldset hidden={!page} disabled={!page}>
            <PasskeyBootstrap login={signInHref} cancel={() => chooseKey(false)} onWorkChange={noteKeyWork} />
          </fieldset>
          {advice.state.kind === 'unavailable' && (
            <AuthHelp>
              <a href={signInHref}>{m.auth_login_heading()}</a>
            </AuthHelp>
          )}
        </AuthTask>
        <RecoveryDeparture
          shouldWarn={shouldWarn}
          leave={clearSecrets}
          focus={() => (page ? keyHeading.current : readStatus.current)?.focus()}
        />
      </AuthPage>
    );
  }
  if (!page) {
    return (
      <AuthPage heading={hasFragment ? m.auth_recovery_heading() : m.auth_kit_recovery()}>
        <div ref={readStatus} tabIndex={-1}>
          {readAdvice}
        </div>
        {hasRecoveryHistory(attempt.returned) ? <RecoveryHistory summary={attempt.returned} /> : null}
        <a href={signInHref}>{m.auth_login_heading()}</a>
        <RecoveryDeparture shouldWarn={shouldWarn} leave={clearSecrets} focus={() => readStatus.current?.focus()} />
      </AuthPage>
    );
  }

  const feedback = message ? (
    unknown ? (
      <AuthNotice role="alert" tabIndex={-1} ref={alert} className="border-s-2 border-s-foreground">
        {message}
      </AuthNotice>
    ) : (
      <ErrorAlert tabIndex={-1} ref={alert}>
        {message}
      </ErrorAlert>
    )
  ) : null;

  if (hasFragment) {
    return (
      <AuthPage heading={m.auth_recovery_heading()}>
        {readAdvice}
        <AuthTask>
          <p>{m.auth_recovery_consequences()}</p>
          <form
            ref={form}
            className="grid min-w-0 gap-4"
            method="post"
            action="/recovery/complete"
            noValidate
            onSubmit={submitComplete}
          >
            <Field data-invalid={Boolean(passwordFieldError)}>
              <FieldLabel htmlFor={passwordId}>{m.auth_recovery_password()}</FieldLabel>
              <PasswordInput
                name="new_password"
                autoComplete="new-password"
                required
                readOnly={pending || unknown}
                id={passwordId}
                value={password}
                onChange={(event) => {
                  if (unknown) return;
                  const value = event.target.value;
                  unsent.current = value.length > 0;
                  setPassword(value);
                  setPasswordFieldError('');
                  setMessage('');
                }}
                aria-invalid={passwordFieldError ? true : undefined}
                aria-describedby={passwordFieldError ? passwordErrorId : passwordHintId}
              />
              {passwordFieldError ? (
                <FieldError id={passwordErrorId} role="alert">
                  {passwordFieldError}
                </FieldError>
              ) : (
                <p id={passwordHintId} className="text-sm text-muted-foreground">
                  {m.auth_signup_password_requirement({
                    minimum: String(page.requirements.password_min_length),
                    maximum: String(page.requirements.password_max_length),
                  })}
                </p>
              )}
            </Field>
            {feedback}
            {unknown || message === failureMessage(401, 'invalid_recovery', null) ? (
              <a
                className="inline-flex min-h-11 items-center underline underline-offset-4"
                href={recoveryRestartHref(continuation)}
              >
                {m.auth_recovery_new_link()}
              </a>
            ) : null}
            <Button
              type="submit"
              disabled={pending || !page?.actions.complete || !page.methods.password}
              aria-busy={pending}
            >
              {unknown ? m.auth_recovery_retry_exact() : m.auth_recovery_complete_submit()}
            </Button>
          </form>
          <AuthHelp>
            <a href={signInHref}>{m.auth_login_heading()}</a>
          </AuthHelp>
        </AuthTask>
        <RecoveryDeparture
          shouldWarn={shouldWarn}
          leave={clearSecrets}
          focus={() => document.getElementById(passwordId)?.focus()}
        />
      </AuthPage>
    );
  }

  return (
    <AuthPage heading={m.auth_kit_recovery()}>
      {readAdvice}
      <AuthTask>
        <div className="grid gap-1">
          <AccountTaskLink
            href={signInHref}
            title={m.auth_login_heading()}
            description={m.auth_kit_prefer()}
            icon={Laptop}
          />
          {page.methods.passkey && !unknown && (
            <Button
              ref={keyButton}
              variant="ghost"
              className="h-auto w-full justify-start rounded-lg border border-transparent px-2.5 py-2.5 text-start [&>span]:w-full"
              disabled={pending}
              onClick={() => chooseKey(true)}
              aria-label={m.auth_kit_recover()}
              aria-describedby="recovery-key-hint"
            >
              <span className="flex min-w-0 items-start gap-3">
                <KeyRound aria-hidden="true" className="mt-0.5 size-[18px] text-muted-foreground" />
                <span className="grid min-w-0 flex-1 gap-1 leading-snug">
                  {m.auth_kit_recover()}
                  <span
                    id="recovery-key-hint"
                    className="font-normal leading-relaxed text-balance text-muted-foreground"
                  >
                    {m.auth_kit_when_lost()}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-4 self-center text-muted-foreground" />
              </span>
            </Button>
          )}
        </div>
        <AuthTaskSection className="border-t pt-4">
          <div className="grid gap-1">
            <h2>{m.auth_recovery_heading()}</h2>
            <p className="text-sm text-muted-foreground">{m.auth_recovery_standard()}</p>
          </div>
          {historical ? <RecoveryHistory summary={attempt.returned} /> : null}
          <form
            ref={form}
            className="grid min-w-0 gap-4"
            method="post"
            action="/recovery/start"
            noValidate
            onSubmit={submitStart}
          >
            <Field data-invalid={Boolean(emailError)}>
              <FieldLabel htmlFor={emailId}>{m.auth_recovery_email()}</FieldLabel>
              <Input
                ref={emailInput}
                id={emailId}
                name="email"
                type="email"
                maxLength={page?.requirements.email_max_length}
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  const value = event.target.value;
                  unsent.current = Boolean(value.trim());
                  setEmail(value);
                  if (!unknown) setMessage('');
                  setNotice('');
                  setEmailError('');
                  setConfirmResend(false);
                }}
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? emailErrorId : undefined}
                readOnly={pending}
                required
              />
              {emailError ? <FieldError id={emailErrorId}>{emailError}</FieldError> : null}
            </Field>
            {notice ? (
              <AuthNotice
                ref={acknowledgement}
                tabIndex={-1}
                role="status"
                className="flex items-start gap-3 p-4 text-base"
              >
                <Mail aria-hidden="true" className="mt-1 size-5 shrink-0" />
                <p>{notice}</p>
              </AuthNotice>
            ) : null}
            {feedback}
            {(unknown || notice) && !confirmResend ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending || !page.actions.start || !page.methods.email}
                onClick={(event) => {
                  if (!attempt.available) return;
                  setConfirmResend(true);
                  retryAdvice(event);
                }}
              >
                {m.auth_recovery_new_link()}
              </Button>
            ) : (
              <>
                {confirmResend && unknown ? <p>{m.auth_recovery_resend_confirmation()}</p> : null}
                <Button
                  size="lg"
                  type="submit"
                  disabled={pending || !page.actions.start || !page.methods.email}
                  aria-busy={pending}
                >
                  <Mail aria-hidden="true" />
                  {confirmResend ? m.auth_recovery_resend_submit() : m.auth_recovery_start_submit()}
                </Button>
              </>
            )}
          </form>
        </AuthTaskSection>
      </AuthTask>
      <RecoveryDeparture shouldWarn={shouldWarn} leave={clearSecrets} focus={() => emailInput.current?.focus()} />
    </AuthPage>
  );
}

function RecoveryDeparture({
  shouldWarn,
  leave,
  focus,
}: {
  shouldWarn: () => boolean;
  leave: () => void;
  focus: () => void;
}) {
  const blocker = useBlocker({
    shouldBlockFn: ({ next }) => shouldWarn() && next.pathname !== '/recovery',
    enableBeforeUnload: false,
    withResolver: true,
  });
  const stay = () => {
    if (blocker.status === 'blocked') blocker.reset();
  };
  return (
    <AuthDepartureDialog
      open={blocker.status === 'blocked'}
      title={m.auth_recovery_departure_heading()}
      description={m.auth_recovery_departure_description()}
      onStay={stay}
      onLeave={() => {
        if (blocker.status !== 'blocked') return;
        leave();
        blocker.proceed();
      }}
      finalFocus={() => {
        focus();
        return false;
      }}
    />
  );
}
