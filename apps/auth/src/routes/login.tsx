import { AccountLabel } from '../sign-in-identity';
import { ReviewDevice } from '../device-sign-in';
import { createFileRoute, useBlocker, useRouter } from '@tanstack/react-router';
import { AuthDepartureDialog } from '../auth-departure-dialog';
import { AuthButton as Button } from '../button';
import { KeyRound } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { PasswordSignInFields } from '../password-sign-in-fields';
import { m } from '../paraglide/messages.js';
import { AuthPage } from '../frame';
import { AuthActions, AuthHelp, AuthTask, AuthTaskSection } from '../auth-task-view';
import { RECOVERY_COMPLETE_NOTICE_KEY } from '../api';
import {
  passkeyAutofillSupported,
  passkeySignInFailure,
  passkeysSupported,
  signInWithPasskey,
  type PasskeySignInResult,
} from '../passkeys';
import { completeSignInFactor, signIn, signInTarget, type SignInResult } from '../sign-in';
import type { SignInChallenge } from '../sign-in-transport';
import { AuthenticatorChallengeView } from '../authenticator-challenge-view';
import type { AuthenticatorMethod } from '../authenticator-code-field';
import { ErrorAlert } from '../alert';
import { selectManagementOperationStepUp } from '../management-operation-step-up';
import {
  completeStepUpFactor,
  confirmStepUp,
  confirmStepUpWithPasskey,
  stepUpFailure,
  type StepUpOutcome,
} from '../step-up';
import { LoginAttempt, useLoginJourney } from '../login-attempt';
import { LoginReturnView } from '../login-return-view';
import { type LoginPhase, type LoginReturnHistory } from '../login-return';
import { changeAccount, savedAccounts, type AccountAction } from '../browser-accounts';
import { loadSignInPage, loadSignInPageForJourney } from '../signin-page';
import {
  initialLoginChoice,
  loginCanContinue,
  loginReview,
  loginShowsCredentials,
  observedLoginChoice,
  type LoginAccountChoice,
} from '../login-account-choice';
import { LoginAccountChoiceView } from '../login-account-choice-view';
import { selectAccountOperationStepUp } from '../account-operation-step-up';
import { selectOrganizationDeleteStepUp } from '../organization-delete-step-up';
import { recoveryEntryHref } from '../recovery-navigation';

const emailId = 'login-email';
const passwordId = 'login-password';

export const Route = createFileRoute('/login')({
  head: () => ({ meta: [{ title: `${m.auth_login_heading()} · REZICS` }] }),
  component: LoginPage,
});

function LoginPage() {
  const [review, setReview] = useState<string | null>(null);
  useLayoutEffect(() => {
    const match = /^#approve=([0-9a-f-]{36})$/.exec(location.hash);
    if (match?.[1]) setReview(match[1]);
  }, []);
  if (review)
    return (
      <AuthPage heading={m.auth_device_new()}>
        <ReviewDevice review={review} />
      </AuthPage>
    );
  return <SignInPage />;
}
export function SignInPage({ initialHistory }: { initialHistory?: LoginReturnHistory }) {
  const { journey, records, dismiss } = useLoginJourney(initialHistory);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <AuthPage heading={m.auth_login_heading()} headingRef={heading} headingTabIndex={-1}>
      <AuthTask>
        <LoginReturnView
          records={records}
          onDismiss={() => {
            dismiss();
            heading.current?.focus();
          }}
        />
        {journey ? (
          <LoginForm key={journey.key} query={journey.query} attempt={journey.attempt} restored={journey.restored} />
        ) : (
          <p role="status">{m.auth_inventory_loading()}</p>
        )}
      </AuthTask>
    </AuthPage>
  );
}

// Keep navigation ownership local to this form; credentials never enter the blocker or its copy.
function LoginDeparture({
  unfinished,
  leave,
  focus,
}: {
  unfinished: { current: boolean };
  leave: () => void;
  focus: () => void;
}) {
  const callbacks = useRef({ leave, focus });
  callbacks.current = { leave, focus };
  const returnFocus = useRef<HTMLElement | null>(null);
  const shouldWarn = useCallback(() => unfinished.current, [unfinished]);
  const blocker = useBlocker({
    shouldBlockFn: useCallback(
      ({ next }: { next: { pathname: string } }) => {
        // A replacement authentication request revokes the previous request before any async continuation.
        if (next.pathname === '/login') {
          callbacks.current.leave();
          return false;
        }
        if (!unfinished.current) return false;
        returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return true;
      },
      [unfinished],
    ),
    enableBeforeUnload: shouldWarn,
    withResolver: true,
  });
  const resolver = useRef(blocker);
  resolver.current = blocker;
  useLayoutEffect(
    () => () => {
      if (resolver.current.status === 'blocked') resolver.current.reset();
    },
    [],
  );
  useLayoutEffect(() => {
    // A completed sign-in owns its validated destination, even while a departure choice is open.
    if (blocker.status === 'blocked' && !unfinished.current) blocker.reset();
  });
  const stay = () => {
    if (blocker.status === 'blocked') blocker.reset();
  };
  return (
    <AuthDepartureDialog
      open={blocker.status === 'blocked'}
      title={m.auth_login_departure_heading()}
      description={m.auth_login_departure_description()}
      onStay={stay}
      onLeave={() => {
        if (blocker.status !== 'blocked') return;
        callbacks.current.leave();
        blocker.proceed();
      }}
      finalFocus={() => {
        if (returnFocus.current?.isConnected) returnFocus.current.focus();
        else callbacks.current.focus();
        return false;
      }}
    />
  );
}

function LoginForm({ query, attempt, restored }: { query: string; attempt: LoginAttempt; restored: boolean }) {
  const { history } = useRouter();
  const released = useRef(false);
  const unfinished = useRef(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [choice, setChoiceState] = useState<LoginAccountChoice>(initialLoginChoice);
  const currentChoice = useRef(choice);
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof savedAccounts>>>(null);
  const [accountPending, setAccountPending] = useState(false);
  const [pageRetry, setPageRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [challenge, setChallenge] = useState<SignInChallenge | null>(null);
  const challengeRef = useRef<SignInChallenge | null>(null);
  const offeredChallenge = useRef(false);
  const [message, setMessage] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [recoveryComplete, setRecoveryComplete] = useState(false);
  // Passkey controls appear only after the browser reports WebAuthn, so the server render has none.
  const [passkeySupport, setPasskeySupport] = useState<'checking' | 'none' | 'prompt' | 'autofill'>('checking');
  const [passkeyPending, setPasskeyPending] = useState(false);
  const alert = useRef<HTMLDivElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const focusCredentials = useRef(false);
  const stepUp =
    selectManagementOperationStepUp(query).kind !== 'ordinary' ||
    selectAccountOperationStepUp(query).kind !== 'ordinary' ||
    selectOrganizationDeleteStepUp(query).kind !== 'ordinary';
  const pageData = choice.kind === 'ready' ? choice.page : null;
  const showCredentials = loginShowsCredentials(choice) || (choice.kind === 'ready' && stepUp);
  unfinished.current = !released.current && Boolean(email.trim() || password || pending || challenge);

  function setChoice(next: LoginAccountChoice) {
    currentChoice.current = next;
    setChoiceState(next);
  }

  function clearFeedback() {
    setMessage('');
    setEmailError('');
    setPasswordError('');
  }

  function uncertain() {
    challengeRef.current = null;
    setChallenge(null);
    setChoice({ kind: 'uncertain', review: { ...loginReview(currentChoice.current), uncertain: true } });
    setPassword('');
    setPending(false);
    setPasskeyPending(false);
    clearFeedback();
  }

  function leave() {
    released.current = true;
    unfinished.current = false;
    attempt.retire();
    challengeRef.current = null;
    setChallenge(null);
    setEmail('');
    setPassword('');
    setPending(false);
    setPasskeyPending(false);
    setChoice(initialLoginChoice());
  }

  function complete(target: string) {
    leave();
    window.location.assign(target);
  }

  function navigate(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    // Push the original href so repeated, empty and signed query parameters keep their exact encoding.
    history.push(event.currentTarget.getAttribute('href')!);
  }

  useLayoutEffect(() => {
    if (emailError) emailInput.current?.focus();
    else if (passwordError) document.getElementById(passwordId)?.focus();
    else if (message) alert.current?.focus();
  }, [emailError, passwordError, message]);

  useLayoutEffect(() => {
    if (focusCredentials.current) {
      focusCredentials.current = false;
      emailInput.current?.focus();
    }
  }, [choice, challenge]);

  useEffect(() => {
    const controller = new AbortController();
    const review = loginReview(currentChoice.current);
    void loadSignInPageForJourney(query, window.location.origin, attempt, controller.signal).then((result) => {
      if (!result) return;
      setChoice(observedLoginChoice(result, review, restored || pageRetry > 0, restored && pageRetry === 0));
    });
    return () => {
      controller.abort();
    };
  }, [attempt, pageRetry, query, restored]);

  useLayoutEffect(() => {
    if (choice.kind !== 'ready') return;
    try {
      if (window.sessionStorage.getItem(RECOVERY_COMPLETE_NOTICE_KEY) === '1') {
        window.sessionStorage.removeItem(RECOVERY_COMPLETE_NOTICE_KEY);
        setRecoveryComplete(true);
      }
    } catch {
      // The notice is optional when browser storage is unavailable.
    }
  }, [choice.kind]);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!passkeysSupported()) {
        setPasskeySupport('none');
        return;
      }
      setPasskeySupport('prompt');
      if ((await passkeyAutofillSupported()) && active) setPasskeySupport('autofill');
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setSaved(null);
    if (stepUp || !pageData?.chooser || pageData.continuation.requires_sign_in) return;
    const caller = new AbortController();
    const account = pageData.viewer.kind === 'signed-in' ? pageData.viewer.account_id : null;
    void savedAccounts(account, caller.signal).then((result) => {
      if (!caller.signal.aborted) setSaved(result);
    });
    return () => caller.abort();
  }, [pageData, stepUp]);

  // The browser offers passkeys in the email field once its autocomplete token is on the page.
  useEffect(() => {
    if (
      offeredChallenge.current ||
      !showCredentials ||
      choice.kind !== 'ready' ||
      choice.uncertain ||
      choice.observation !== 'initial' ||
      !choice.page.methods.passkey ||
      passkeySupport !== 'autofill' ||
      stepUp
    )
      return;
    startAutofill();
  }, [attempt, choice, passkeySupport, query, showCredentials, stepUp]);

  function startAutofill() {
    const selected = currentChoice.current;
    if (
      offeredChallenge.current ||
      selected.kind !== 'ready' ||
      selected.uncertain ||
      selected.observation !== 'initial' ||
      !loginShowsCredentials(selected) ||
      !selected.page.methods.passkey ||
      stepUp
    )
      return;
    const completion = attempt.begin('autofill');
    if (!completion) return;
    void signInWithPasskey({
      autofill: true,
      isCurrent: completion.isCurrent,
      onPhase: (phase) => observePasskey(completion, phase),
    }).then((result) => {
      if (completion.finish()) finishPasskey(result, true);
    });
  }

  function observePasskey(
    completion: { isCurrent: () => boolean; observe: (phase: LoginPhase) => void },
    phase: LoginPhase,
  ) {
    if (!completion.isCurrent()) return;
    completion.observe(phase);
    if (phase === 'dispatched') {
      unfinished.current = true;
      setPending(true);
      setPasskeyPending(true);
    }
  }

  function switchAccount() {
    if (currentChoice.current !== choice || choice.kind !== 'ready' || !attempt.choose()) return;
    focusCredentials.current = true;
    setChoice({ ...choice, mode: 'credentials' });
    setEmail('');
    setPassword('');
    clearFeedback();
  }

  function reviewSession() {
    if (currentChoice.current !== choice || choice.kind === 'loading' || !attempt.choose()) return;
    setChoice({ kind: 'loading', review: loginReview(choice) });
    setEmail('');
    setPassword('');
    clearFeedback();
    setPageRetry((value) => value + 1);
  }

  async function continueCurrentAccount() {
    if (currentChoice.current !== choice || !loginCanContinue(choice) || stepUp || choice.kind !== 'ready') return;
    const completion = attempt.begin('continue');
    if (!completion) return;
    setPending(true);
    setAccountPending(true);
    const result = await loadSignInPage(query, window.location.origin);
    if (!completion.finish()) return;
    setPending(false);
    setAccountPending(false);
    const observed = observedLoginChoice(result, loginReview(choice), true);
    if (
      observed.kind !== 'ready' ||
      observed.observation !== 'reviewed' ||
      !loginCanContinue(observed) ||
      observed.page.continuation.href !== choice.page.continuation.href
    )
      return setChoice(observed);
    complete(observed.page.continuation.href);
  }

  async function chooseSaved(action: AccountAction, target?: string) {
    if (currentChoice.current !== choice || !saved || stepUp || email || password || challengeRef.current) return;
    const completion = attempt.begin('continue');
    if (!completion) return;
    setPending(true);
    setAccountPending(true);
    const accepted = await changeAccount(action, saved.current, target);
    if (!completion.finish()) return;
    setPending(false);
    setAccountPending(false);
    if (!accepted) return uncertain();
    // Selection does not authorize the requesting app. Show the new viewer first.
    reviewSession();
  }

  function credentialChoice() {
    const selected = currentChoice.current;
    return !challengeRef.current &&
      selected === choice &&
      selected.kind === 'ready' &&
      (loginShowsCredentials(selected) || stepUp)
      ? selected
      : null;
  }

  const showPasskey = pageData?.methods.passkey && ['prompt', 'autofill'].includes(passkeySupport);

  function finishPasskey(result: PasskeySignInResult, autofill = false) {
    if (result.ok) {
      complete(signInTarget(query, window.location.origin));
      return;
    }
    setPending(false);
    setPasskeyPending(false);
    if (result.reason === 'second-factor') return offerChallenge(result.challenge);
    if (result.reason === 'cancelled') {
      if (!autofill) setMessage(m.auth_login_prompt_cancelled());
      return;
    }
    if (result.reason === 'unavailable' && ['unknown', 'dispatched'].includes(attempt.snapshot()?.phase ?? '')) {
      uncertain();
      return;
    }
    if (result.reason === 'unavailable' && attempt.snapshot()?.phase === 'options') {
      // Background suggestions must not take focus from password entry.
      if (!autofill) setMessage(m.auth_login_passkey_method_unavailable());
      return;
    }
    setMessage(passkeySignInFailure(result));
  }

  async function submitPasskey() {
    const selected = credentialChoice();
    if (!selected || !selected.page.methods.passkey || !['prompt', 'autofill'].includes(passkeySupport)) return;
    const completion = attempt.begin('passkey');
    if (!completion) return;
    setChoice({ ...selected, mode: 'credentials' });
    setPending(true);
    setPasskeyPending(true);
    setMessage('');
    setEmailError('');
    setPasswordError('');
    if (stepUp) {
      completion.observe('dispatched');
      const outcome = await confirmStepUpWithPasskey(query, window.location.origin, completion.isCurrent);
      finishStepUp(completion, outcome);
      return;
    }
    const result = await signInWithPasskey({
      isCurrent: completion.isCurrent,
      onPhase: (phase) => observePasskey(completion, phase),
    });
    if (!completion.finish()) return;
    finishPasskey(result);
    // A deliberate button prompt never restarts conditional mediation when it retires.
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = credentialChoice();
    if (!selected || !selected.page.methods.password) return;
    const invalidEmail = !email.trim() || Boolean(emailInput.current?.validity.typeMismatch);
    const invalidPassword = !password;
    setEmailError(invalidEmail ? (email.trim() ? m.auth_form_email_invalid() : m.auth_form_required()) : '');
    setPasswordError(invalidPassword ? m.auth_form_required() : '');
    if (invalidEmail || invalidPassword) {
      if (invalidEmail) emailInput.current?.focus();
      else document.getElementById(passwordId)?.focus();
      return;
    }
    const completion = attempt.begin('password');
    if (!completion) return;
    setChoice({ ...selected, mode: 'credentials' });
    setPending(true);
    setPasskeyPending(false);
    setMessage('');
    setEmailError('');
    setPasswordError('');
    if (stepUp) {
      const outcome = await confirmStepUp(email, password, query, window.location.origin, completion.isCurrent);
      finishStepUp(completion, outcome);
      return;
    }
    const result = await signIn(email, password, completion.observe);
    if (!completion.finish()) return;
    finishPasswordOrFactor(result);
  }

  function offerChallenge(next: SignInChallenge) {
    offeredChallenge.current = true;
    challengeRef.current = next;
    setChallenge(next);
    setPassword('');
    clearFeedback();
  }

  function cancelChallenge() {
    focusCredentials.current = true;
    challengeRef.current = null;
    setChallenge(null);
    clearFeedback();
  }

  function finishPasswordOrFactor(result: SignInResult) {
    setPassword('');
    if (result.ok) return complete(signInTarget(query, window.location.origin));
    setPending(false);
    if (result.reason === 'second-factor') return offerChallenge(result.challenge);
    if (result.reason === 'unavailable') return uncertain();
    if (result.reason === 'factor-expired') cancelChallenge();
    setMessage(stepUpFailure(result));
  }

  function finishStepUp(
    completion: { observe: (phase: LoginPhase) => void; finish: () => boolean },
    outcome: StepUpOutcome,
  ) {
    completion.observe(
      outcome.ok
        ? 'acknowledged'
        : outcome.challenge
          ? 'second-factor'
          : outcome.message === m.auth_failure_unavailable()
            ? 'unknown'
            : 'refused',
    );
    if (!completion.finish()) return;
    setPassword('');
    if (outcome.ok) return complete(outcome.target);
    setPending(false);
    setPasskeyPending(false);
    if (outcome.challenge) return offerChallenge(outcome.challenge);
    if (outcome.message === m.auth_failure_unavailable()) return uncertain();
    if (outcome.restart) cancelChallenge();
    setMessage(outcome.message ?? '');
  }

  async function submitFactor(method: AuthenticatorMethod, code: string) {
    const challenge = challengeRef.current;
    if (!challenge) return;
    const completion = attempt.begin('authenticator');
    if (!completion) return;
    setPending(true);
    setMessage('');
    if (stepUp) {
      const outcome = await completeStepUpFactor(
        challenge,
        method,
        code,
        query,
        window.location.origin,
        completion.isCurrent,
      );
      finishStepUp(completion, outcome);
      return;
    }
    const result = await completeSignInFactor(challenge, method, code, completion.observe);
    if (completion.finish()) finishPasswordOrFactor(result);
  }

  const recoveryLink = (
    <a
      href={recoveryEntryHref(query, import.meta.env.PUBLIC_ORIGIN)}
      onClick={navigate}
      className="inline-flex min-h-11 w-fit items-center text-sm underline underline-offset-4"
    >
      {m.auth_login_recovery()}
    </a>
  );
  return (
    <>
      <LoginDeparture
        unfinished={unfinished}
        leave={leave}
        focus={() =>
          (challenge
            ? document.querySelector<HTMLInputElement>('[data-auth-factor-challenge] input')
            : emailInput.current
          )?.focus()
        }
      />
      <AuthTaskSection className="gap-6">
        {recoveryComplete ? (
          <div className="auth-login-alert" role="status">
            {m.auth_login_recovery_success()}
          </div>
        ) : null}
        {challenge ? (
          <AuthenticatorChallengeView
            pending={pending}
            message={message}
            onSubmit={(method, code) => void submitFactor(method, code)}
            onCancel={cancelChallenge}
          />
        ) : (
          <LoginAccountChoiceView
            choice={choice}
            pending={pending}
            passkeyPending={passkeyPending}
            accountPending={accountPending}
            allowContinue={!stepUp}
            onContinue={continueCurrentAccount}
            onSwitch={switchAccount}
            onReview={reviewSession}
          >
            {saved &&
              choice.kind === 'ready' &&
              (choice.mode === 'current' || choice.page.viewer.kind === 'signed-out') &&
              !stepUp &&
              !email &&
              !password && (
                <div className="grid min-w-0 gap-3">
                  {saved.others.length > 0 && <h2 className="mt-2">{m.auth_login_browser_accounts()}</h2>}
                  {saved.others.map((other) => (
                    <div key={other.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-auto justify-start rounded-lg py-3 text-start"
                        disabled={pending}
                        onClick={() => void chooseSaved('select', other.id)}
                      >
                        <AccountLabel account={other.email ?? other.account_id} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-muted-foreground"
                        disabled={pending}
                        aria-label={m.auth_security_sign_out() + ' ' + (other.email ?? other.account_id)}
                        onClick={() => void chooseSaved('forget', other.id)}
                      >
                        {m.auth_security_sign_out()}
                      </Button>
                    </div>
                  ))}
                  {saved.current && choice.mode === 'current' && saved.others.length < 4 && (
                    <div className="grid gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={pending}
                        onClick={() => void chooseSaved('add')}
                      >
                        {m.auth_login_add_account()}
                      </Button>
                      <p className="text-sm text-muted-foreground">{m.auth_login_add_help()}</p>
                    </div>
                  )}
                </div>
              )}
            {showCredentials && pageData ? (
              <form className="grid min-w-0 gap-4" method="post" action="/signin" noValidate onSubmit={submit}>
                {message ? (
                  <ErrorAlert tabIndex={-1} ref={alert}>
                    {message}
                  </ErrorAlert>
                ) : null}
                <section
                  aria-label={m.auth_login_passkey()}
                  aria-busy={passkeySupport === 'checking' || (pending && passkeyPending)}
                  className="grid min-w-0 content-start gap-3 [&_button]:w-full"
                >
                  {showPasskey ? (
                    <AuthActions>
                      <Button
                        type="button"
                        variant="default"
                        size="lg"
                        disabled={pending}
                        aria-busy={passkeyPending}
                        onClick={() => void submitPasskey()}
                      >
                        <KeyRound aria-hidden="true" />
                        {m.auth_login_passkey()}
                      </Button>
                    </AuthActions>
                  ) : null}
                  {!pageData.methods.passkey ? (
                    <p role="status" className="text-sm text-muted-foreground">
                      {m.auth_login_passkey_method_unavailable()}
                    </p>
                  ) : passkeySupport === 'none' ? (
                    <p role="status" className="text-sm text-muted-foreground">
                      {m.auth_login_passkey_browser_unsupported()}
                    </p>
                  ) : null}
                </section>
                <PasswordSignInFields
                  email={{
                    ref: emailInput,
                    id: emailId,
                    name: 'email',
                    autoComplete: passkeySupport === 'autofill' ? 'username webauthn' : 'username',
                    value: email,
                    onChange: (event) => {
                      setEmail(event.target.value);
                      setEmailError('');
                    },
                    readOnly: pending,
                  }}
                  password={{
                    id: passwordId,
                    name: 'password',
                    value: password,
                    onChange: (event) => {
                      setPassword(event.target.value);
                      setPasswordError('');
                    },
                    readOnly: pending,
                  }}
                  emailError={emailError}
                  passwordError={passwordError}
                />
                <div className="-mt-3">{recoveryLink}</div>
                <div className="grid min-w-0 items-start gap-3">
                  <section
                    aria-label={m.auth_login_password()}
                    className="grid min-w-0 content-start gap-3 [&_button]:w-full"
                  >
                    <AuthActions>
                      <Button
                        type="submit"
                        variant={showPasskey ? 'outline' : 'default'}
                        size="lg"
                        disabled={pending}
                        aria-busy={pending && !passkeyPending}
                      >
                        {m.auth_login_heading()}
                      </Button>
                    </AuthActions>
                  </section>
                </div>
              </form>
            ) : null}
          </LoginAccountChoiceView>
        )}
        <div className="grid min-w-0 gap-3">
          <AuthHelp aria-label={m.auth_login_help()}>
            {challenge || !showCredentials || !pageData ? recoveryLink : null}
            <a href={`/signup${query}`} onClick={navigate}>
              {m.auth_login_signup()}
            </a>
            {!stepUp ? (
              <a href="/privacy-contact" onClick={navigate}>
                {m.auth_privacy_contact_heading()}
              </a>
            ) : null}
          </AuthHelp>
        </div>
      </AuthTaskSection>
    </>
  );
}
