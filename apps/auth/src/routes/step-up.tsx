import { AuthIdentifier } from '../auth-identifier';
import { SignInIdentity } from '../sign-in-identity';
import { createFileRoute, useBlocker, useLocation, useRouter } from '@tanstack/react-router';
import { WebAuthnAbortService } from '@simplewebauthn/browser';
import { readingStepUpReturn } from '@rezics/auth-contract';
import { AuthButton as Button, authLinkClass } from '../button';
import { KeyRound } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { PasswordSignInFields } from '../password-sign-in-fields';
import { m } from '../paraglide/messages.js';
import { AuthPage } from '../frame';
import { AuthNotice, AuthTask } from '../auth-task-view';
import { organizationAppsStepUp } from '../sign-in';
import { passkeysSupported } from '../passkeys';
import { completeStepUpFactor, confirmStepUp, confirmStepUpWithPasskey, type StepUpOutcome } from '../step-up';
import type { AuthenticatorMethod } from '../authenticator-code-field';
import type { SignInChallenge } from '../sign-in-transport';
import { AuthenticatorChallengeView } from '../authenticator-challenge-view';
import { useStepUpAdvice, useStepUpReturnReview, type StepUpHistory } from '../step-up-return';
import { StepUpReturnView, StepUpHistoryNotice, StepUpReadingNotice } from '../step-up-return-view';
import { ErrorAlert } from '../alert';
import { AuthDepartureDialog } from '../auth-departure-dialog';
import { RecoveryLink } from '../recovery-link';

const emailId = 'step-up-email';
const passwordId = 'step-up-password';

function clearStepUpFields() {
  for (const field of document.querySelectorAll<HTMLInputElement>(
    '#step-up-email, #step-up-password, [data-auth-factor-challenge] input',
  ))
    field.value = '';
}

export const Route = createFileRoute('/step-up')({
  head: () => ({ meta: [{ title: `${m.auth_step_up_heading()} · REZICS` }] }),
  component: StepUpPage,
});

// Browser continuations belong to one mounted request, independently of a dispatched server sign-in.
class ConfirmationJourney {
  active = false;
  completed = false;
  private pending: { kind: 'password' | 'passkey' } | null = null;

  private request: { href: string; query: string; origin: string } | null = null;

  activate() {
    // Capture the browser spelling, preserving repeated/empty signed parameters through router normalization.
    this.request = { href: window.location.href, query: window.location.search, origin: window.location.origin };
    this.completed = false;
    this.active = true;
  }

  isCurrent() {
    return this.active && this.request?.href === window.location.href;
  }

  private cancel() {
    const previous = this.pending;
    this.pending = null;
    if (previous?.kind === 'passkey') WebAuthnAbortService.cancelCeremony();
  }

  retire() {
    this.active = false;
    this.cancel();
  }

  begin(kind: 'password' | 'passkey') {
    if (!this.isCurrent() || (this.pending && (this.pending.kind === 'password' || kind === 'passkey'))) return null;
    this.cancel();
    const pending = { kind };
    this.pending = pending;
    const isCurrent = () => this.isCurrent() && this.pending === pending;
    return {
      query: this.request!.query,
      origin: this.request!.origin,
      isCurrent,
      finish: (success: boolean) => {
        if (!isCurrent()) return false;
        // Keep a successful confirmation closed until navigation or an explicit new journey.
        if (success) this.completed = true;
        else this.pending = null;
        return true;
      },
    };
  }
}

function StepUpPage() {
  const href = useLocation({ select: (location) => location.href });
  const [generation, setGeneration] = useState(0);
  const [suspended, setSuspended] = useState(false);
  const [history, setHistory] = useState<StepUpHistory | null>(null);
  const historyRef = useRef<StepUpHistory | null>(null);
  const unresolvedRef = useRef(false);
  const [freshHref, setFreshHref] = useState<string | null>(href);
  const clearForm = useRef<() => void>(() => {});
  const remember = useCallback((next: StepUpHistory, unresolvedBefore = unresolvedRef.current) => {
    if (next === 'unknown') unresolvedRef.current = true;
    else if (next === 'refused' || next === 'acknowledged' || next === 'second-factor')
      unresolvedRef.current = unresolvedBefore;
    const value = unresolvedRef.current ? 'unknown' : next;
    historyRef.current = value;
    setHistory(value);
  }, []);
  const registerClear = useCallback((clear: () => void) => {
    clearForm.current = clear;
  }, []);
  const journey = useMemo(() => new ConfirmationJourney(), [href, generation]);
  useLayoutEffect(() => {
    journey.activate();
    const hide = () => {
      journey.retire();
      clearForm.current();
      clearStepUpFields();
      setFreshHref(null);
      setSuspended(true);
    };
    const show = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      journey.retire();
      setGeneration((value) => value + 1);
      setFreshHref(null);
      setSuspended(false);
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      journey.retire();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [journey]);
  return suspended ? (
    <AuthPage heading={m.auth_step_up_heading()} />
  ) : (
    <StepUpForm
      key={`${href}:${generation}`}
      journey={journey}
      href={href}
      history={history}
      fresh={freshHref === href}
      remember={remember}
      startFresh={() => setFreshHref(href)}
      registerClear={registerClear}
    />
  );
}

function StepUpForm({
  journey,
  href,
  history,
  fresh,
  remember,
  startFresh,
  registerClear,
}: {
  journey: ConfirmationJourney;
  href: string;
  history: StepUpHistory | null;
  fresh: boolean;
  remember: (phase: StepUpHistory, unresolvedBefore?: boolean) => void;
  startFresh: () => void;
  registerClear: (clear: () => void) => void;
}) {
  const advice = useStepUpAdvice();
  const page = advice.state.kind === 'ready' ? advice.state.page : null;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [challenge, setChallenge] = useState<SignInChallenge | null>(null);
  const challengeRef = useRef<SignInChallenge | null>(null);
  const [message, setMessage] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [accountChoice, setAccountChoice] = useState(0);
  // Passkey controls appear only after the browser reports WebAuthn, so the server render has none.
  const [passkeys, setPasskeys] = useState<boolean | null>(null);
  const [passkeyPending, setPasskeyPending] = useState(false);
  const alert = useRef<HTMLDivElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const emailValue = useRef('');
  const adviceViewer = useRef<string | null>(null);
  const passwordValue = useRef('');
  const confirming = useRef(false);
  const returnStatus = useRef<HTMLParagraphElement>(null);
  const router = useRouter({ warn: false });
  const isCurrent = useCallback(() => journey.isCurrent(), [journey]);
  // Capture the exact request only after hydration so the server and initial client markup agree.
  const [browserRequest, setBrowserRequest] = useState<{ query: string; origin: string } | null>(null);
  useLayoutEffect(() => {
    setBrowserRequest({ query: window.location.search, origin: window.location.origin });
  }, [href]);
  const query = browserRequest?.query ?? '';
  const origin = browserRequest?.origin ?? '';
  const organizationId = organizationAppsStepUp(query);
  const preview = readingStepUpReturn(query);
  const viewer = page?.viewer.kind === 'signed-in' ? page.viewer : null;
  const currentEmail = viewer?.email;
  const usingCurrentEmail = email.trim() === currentEmail;
  const showPassword = !page || page.methods.password;
  const showPasskey = passkeys && page?.methods.passkey && page.actions.authenticate;
  const returning = history !== null && !fresh;
  const returnReview = useStepUpReturnReview(
    query,
    origin,
    returning && browserRequest !== null,
    advice.state,
    isCurrent,
  );
  const [continuing, setContinuing] = useState(false);
  const continuingRef = useRef(false);
  const [reviewRequiresFreshRead, setReviewRequiresFreshRead] = useState(false);
  const shouldWarn = useCallback(
    () =>
      journey.isCurrent() &&
      !journey.completed &&
      (history === 'unknown' ||
        Boolean(emailValue.current.trim() || passwordValue.current || confirming.current || challengeRef.current)),
    [history, journey],
  );
  const departureLink = useRef<HTMLAnchorElement | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: ({ next }) => {
      if (!shouldWarn() || next.pathname === '/step-up') return false;
      departureLink.current = document.activeElement?.closest<HTMLAnchorElement>('a[href]') ?? null;
      return true;
    },
    enableBeforeUnload: false,
    withResolver: true,
  });
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;

  const clearSecrets = useCallback(() => {
    emailValue.current = '';
    passwordValue.current = '';
    challengeRef.current = null;
    setChallenge(null);
    setEmail('');
    setPassword('');
    confirming.current = false;
    clearStepUpFields();
  }, []);
  useLayoutEffect(() => {
    registerClear(clearSecrets);
    return () => registerClear(() => {});
  }, [clearSecrets, registerClear]);

  useLayoutEffect(() => {
    if (advice.state.kind === 'loading') {
      passwordValue.current = '';
      setPassword('');
      confirming.current = false;
      const input = document.getElementById(passwordId);
      if (input instanceof HTMLInputElement) input.value = '';
      setEmailError('');
      setPasswordError('');
      return;
    }
    if (advice.state.kind === 'unavailable') {
      clearSecrets();
      adviceViewer.current = null;
      setEmailError('');
      setPasswordError('');
      return;
    }
    const viewer =
      advice.state.page.viewer.kind === 'signed-in' ? `account:${advice.state.page.viewer.account_id}` : 'signed-out';
    if (adviceViewer.current !== null && adviceViewer.current !== viewer) {
      clearSecrets();
      setEmailError('');
      setPasswordError('');
    }
    adviceViewer.current = viewer;
  }, [advice.state, clearSecrets]);

  useLayoutEffect(() => {
    if (blocker.status === 'blocked' && !shouldWarn()) {
      if (journey.completed) blocker.reset();
      else blocker.proceed();
    }
  });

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
      const href = link.getAttribute('href');
      if (!href) return;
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

  function chooseEmail(address: string) {
    // Keep the exact request, but never carry a password across account choices.
    clearSecrets();
    setEmailError('');
    setPasswordError('');
    if (history === 'unsent' && message === m.auth_login_passkey_method_unavailable()) setMessage('');
    if (!usingCurrentEmail) {
      emailValue.current = address;
      setEmail(address);
    }
    setAccountChoice((previous) => previous + 1);
  }
  useLayoutEffect(() => {
    if (!accountChoice) return;
    if (emailValue.current) document.getElementById(passwordId)?.focus();
    else emailInput.current?.focus();
  }, [accountChoice]);

  const stay = () => {
    if (blocker.status === 'blocked') blocker.reset();
  };
  const leave = () => {
    clearSecrets();
    journey.retire();
    if (blocker.status === 'blocked') blocker.proceed();
  };
  const focusForm = () => {
    if (departureLink.current?.isConnected) {
      departureLink.current.focus();
      return;
    }
    if (returning) {
      returnStatus.current?.focus();
      return;
    }
    if (challenge) document.querySelector<HTMLInputElement>('[data-auth-factor-challenge] input')?.focus();
    else if (emailError) emailInput.current?.focus();
    else if (passwordError) document.getElementById(passwordId)?.focus();
    else emailInput.current?.focus();
  };

  useLayoutEffect(() => {
    if (returning) {
      if (['unavailable', 'changed', 'account-changed'].includes(returnReview.state.kind)) alert.current?.focus();
      else returnStatus.current?.focus();
    } else if (emailError) emailInput.current?.focus();
    else if (passwordError) document.getElementById(passwordId)?.focus();
    else if (message) alert.current?.focus();
  }, [advice.state, emailError, message, passwordError, returnReview.state, returning]);

  useEffect(() => setPasskeys(passkeysSupported()), []);

  const observerForAttempt = () => {
    const unresolvedBefore = history === 'unknown';
    return {
      onDispatch: () => remember('unknown', unresolvedBefore),
      onAcknowledged: () => remember('acknowledged', unresolvedBefore),
      onRefused: () => remember('refused', unresolvedBefore),
      onFactorRequired: () => remember('second-factor', unresolvedBefore),
    };
  };

  async function continueFromReview() {
    if (continuingRef.current || returnReview.state.kind !== 'continue' || !journey.isCurrent()) return;
    continuingRef.current = true;
    setReviewRequiresFreshRead(true);
    setContinuing(true);
    const result = await returnReview.recheck();
    if (!journey.isCurrent()) return;
    continuingRef.current = false;
    setContinuing(false);
    if (result?.kind !== 'continue') return;
    if (blockerRef.current.status === 'blocked') blockerRef.current.reset();
    journey.completed = true;
    journey.retire();
    window.location.assign(result.target);
  }

  async function submitPasskey() {
    if (challengeRef.current || !page?.actions.authenticate || !page.methods.passkey || !passkeys) return;
    const completion = journey.begin('passkey');
    if (!completion) return;
    const observer = observerForAttempt();
    remember('unsent', history === 'unknown');
    setPending(true);
    setPasskeyPending(true);
    confirming.current = true;
    setMessage('');
    setEmailError('');
    setPasswordError('');
    const outcome = await confirmStepUpWithPasskey(completion.query, completion.origin, completion.isCurrent, observer);
    finishAuthentication(completion, outcome);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (challengeRef.current || !page?.actions.authenticate || !page.methods.password) return;
    if (pending && !passkeyPending) return;
    const invalidEmail = !email.trim() || Boolean(emailInput.current?.validity.typeMismatch);
    const invalidPassword = !password;
    setEmailError(invalidEmail ? (email.trim() ? m.auth_form_email_invalid() : m.auth_form_required()) : '');
    setPasswordError(invalidPassword ? m.auth_form_required() : '');
    if (invalidEmail || invalidPassword) return;
    const completion = journey.begin('password');
    if (!completion) return;
    const observer = observerForAttempt();
    remember('unsent', history === 'unknown');
    setPending(true);
    setPasskeyPending(false);
    confirming.current = true;
    setMessage('');
    setEmailError('');
    setPasswordError('');
    const outcome = await confirmStepUp(
      email,
      password,
      completion.query,
      completion.origin,
      completion.isCurrent,
      observer,
    );
    finishAuthentication(completion, outcome);
  }

  function cancelChallenge() {
    challengeRef.current = null;
    setChallenge(null);
    setMessage('');
  }

  function finishAuthentication(completion: { finish: (success: boolean) => boolean }, outcome: StepUpOutcome) {
    if (!completion.finish(outcome.ok)) return;
    passwordValue.current = '';
    setPassword('');
    if (outcome.ok) {
      if (blockerRef.current.status === 'blocked') blockerRef.current.reset();
      window.location.assign(outcome.target);
      return;
    }
    confirming.current = false;
    setPending(false);
    setPasskeyPending(false);
    if (outcome.challenge) {
      challengeRef.current = outcome.challenge;
      setChallenge(outcome.challenge);
    } else if (!challengeRef.current || outcome.restart || outcome.message === m.auth_failure_unavailable()) {
      cancelChallenge();
      advice.retry();
    }
    setMessage(outcome.message ?? '');
  }

  async function submitFactor(method: AuthenticatorMethod, code: string) {
    const challenge = challengeRef.current;
    if (!challenge) return;
    const completion = journey.begin('password');
    if (!completion) return;
    const observer = observerForAttempt();
    setPending(true);
    confirming.current = true;
    setMessage('');
    const outcome = await completeStepUpFactor(
      challenge,
      method,
      code,
      completion.query,
      completion.origin,
      completion.isCurrent,
      observer,
    );
    finishAuthentication(completion, outcome);
  }

  if (new URLSearchParams(query).has('reading') && !preview) {
    return (
      <AuthPage heading={m.auth_step_up_heading()}>
        <ErrorAlert>{m.auth_step_up_reading_invalid()}</ErrorAlert>
        <a href="/security" className={authLinkClass('outline')}>
          {m.auth_step_up_return_exit()}
        </a>
      </AuthPage>
    );
  }

  return (
    <AuthPage heading={m.auth_step_up_heading()}>
      <>
        {preview ? <StepUpReadingNotice /> : null}
        {organizationId ? (
          <AuthNotice className="mt-4">
            <p>{m.auth_step_up_organization_apps()}</p>
            <AuthIdentifier value={organizationId} label={m.auth_members_organization_id()} />
          </AuthNotice>
        ) : null}
        {returning ? (
          <StepUpReturnView
            history={history!}
            review={returnReview.state}
            canAuthenticate={Boolean(
              !reviewRequiresFreshRead &&
              !continuing &&
              returnReview.state.kind !== 'checking' &&
              returnReview.state.kind !== 'unavailable' &&
              page?.actions.authenticate &&
              (page.methods.password || (passkeys && page.methods.passkey)),
            )}
            continuing={continuing}
            statusRef={returnStatus}
            alertRef={alert}
            onRetry={() => {
              setReviewRequiresFreshRead(false);
              advice.retry();
            }}
            onContinue={() => void continueFromReview()}
            onAuthenticate={startFresh}
          />
        ) : challenge ? (
          <AuthenticatorChallengeView
            pending={pending}
            message={message}
            onSubmit={(method, code) => void submitFactor(method, code)}
            onCancel={cancelChallenge}
          />
        ) : (
          <>
            {history && !(pending && history === 'unsent') ? (
              <div className="mt-4">
                <StepUpHistoryNotice history={history} />
              </div>
            ) : null}
            {advice.state.kind === 'loading' ? <p role="status">{m.auth_inventory_loading()}</p> : null}
            {advice.state.kind === 'unavailable' ? (
              <AuthTask>
                <ErrorAlert>{m.auth_failure_unavailable()}</ErrorAlert>
                <Button type="button" onClick={advice.retry}>
                  {m.auth_login_retry()}
                </Button>
                <a className={authLinkClass('outline')} href="/security">
                  {m.auth_step_up_return_exit()}
                </a>
              </AuthTask>
            ) : (
              <>
                {viewer && page ? (
                  <div className="mt-5 grid items-center gap-x-3 rounded-2xl bg-muted/60 px-4 pt-3 pb-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:pb-3">
                    <SignInIdentity current account={viewer} />
                    {page.methods.password && currentEmail ? (
                      <Button
                        variant="link"
                        className="justify-self-start px-0 underline underline-offset-4 max-sm:ms-[3.25rem] max-sm:max-w-[calc(100%-3.25rem)]"
                        disabled={pending}
                        onClick={() => chooseEmail(currentEmail)}
                      >
                        {usingCurrentEmail ? m.auth_login_switch_account() : m.auth_step_up_use_email()}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <form
                  className={page ? 'mt-4 grid min-w-0 gap-4' : 'auth-login-form'}
                  method="post"
                  action="/signin"
                  noValidate
                  onSubmit={submit}
                >
                  {page && !preview ? (
                    <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
                      {!organizationId && <span>{m.auth_step_up_explanation()}</span>}{' '}
                      {m.auth_step_up_review_required()}
                    </p>
                  ) : !organizationId && !preview ? (
                    <p>{m.auth_step_up_explanation()}</p>
                  ) : null}
                  {message ? (
                    <ErrorAlert tabIndex={-1} ref={alert}>
                      {message}
                    </ErrorAlert>
                  ) : null}
                  {showPasskey ? (
                    <Button
                      type="button"
                      variant="default"
                      size="lg"
                      disabled={pending}
                      aria-busy={passkeyPending}
                      onClick={() => void submitPasskey()}
                    >
                      <KeyRound aria-hidden="true" />
                      {m.auth_step_up_passkey()}
                    </Button>
                  ) : page && passkeys !== null ? (
                    <p role="status" className="text-sm text-muted-foreground">
                      {page.methods.passkey
                        ? m.auth_login_passkey_browser_unsupported()
                        : m.auth_login_passkey_method_unavailable()}
                    </p>
                  ) : null}
                  {showPassword && (
                    <PasswordSignInFields
                      key={accountChoice}
                      email={{
                        ref: emailInput,
                        id: emailId,
                        name: 'email',
                        maxLength: page?.requirements.email_max_length,
                        value: email,
                        onChange: (event) => {
                          emailValue.current = event.target.value;
                          setEmail(event.target.value);
                          setEmailError('');
                        },
                        readOnly: pending && !passkeyPending,
                      }}
                      password={{
                        id: passwordId,
                        name: 'password',
                        value: password,
                        onChange: (event) => {
                          passwordValue.current = event.target.value;
                          setPassword(event.target.value);
                          setPasswordError('');
                        },
                        readOnly: pending && !passkeyPending,
                      }}
                      emailError={emailError}
                      passwordError={passwordError}
                    />
                  )}
                  {browserRequest && (
                    <div className="-my-3">
                      <RecoveryLink query={query} />
                    </div>
                  )}
                  {currentEmail && email.trim() && !usingCurrentEmail ? (
                    <AuthNotice role="status">{m.auth_step_up_replace()}</AuthNotice>
                  ) : null}
                  {showPassword && (
                    <Button
                      type="submit"
                      variant={showPasskey ? 'outline' : 'default'}
                      disabled={(pending && !passkeyPending) || !page?.actions.authenticate || !page.methods.password}
                      aria-busy={pending && !passkeyPending}
                    >
                      {m.auth_step_up_heading()}
                    </Button>
                  )}
                </form>
              </>
            )}
          </>
        )}
        <AuthDepartureDialog
          open={blocker.status === 'blocked'}
          title={m.auth_step_up_departure_heading()}
          description={m.auth_step_up_departure_description()}
          onStay={stay}
          onLeave={leave}
          finalFocus={() => {
            focusForm();
            return false;
          }}
        />
      </>
    </AuthPage>
  );
}
