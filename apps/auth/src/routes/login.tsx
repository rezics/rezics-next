import { ReviewDevice } from '../device-sign-in';
import { createFileRoute, useBlocker } from '@tanstack/react-router';
import { AuthDepartureDialog } from '../auth-departure-dialog';
import { AuthButton as Button } from '../button';
import { KeyRound } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PasswordSignInFields } from '../password-sign-in-fields';
import { m } from '../paraglide/messages.js';
import { activityMessages } from '../activity-messages';
import { accountDataMessages } from '../account-data-messages';
import { sharingMessages } from '../sharing-messages';
import { AuthPage } from '../frame';
import { AuthActions, AuthHelp, AuthNotice, AuthTask, AuthTaskSection } from '../auth-task-view';
import { RECOVERY_COMPLETE_NOTICE_KEY } from '../api';
import {
  passkeyAutofillSupported,
  passkeySignInFailure,
  passkeysSupported,
  signInWithPasskey,
  type PasskeySignInResult,
} from '../passkeys';
import {
  completeSignInFactor,
  signIn,
  signInTarget,
  signInResult,
  SIGN_IN_CLIENT_ID,
  SIGN_IN_SCOPE,
  type SignInResult,
} from '../sign-in';
import { submitSocialSignIn, type SignInChallenge } from '../sign-in-transport';
import { SocialSignIn } from '../social-sign-in';
import {
  consumeAttempt,
  linkDestination,
  rememberLink,
  socialProviders,
  startSocial,
  type SocialAttempt,
  type SocialProvider,
} from '../social';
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
import { loginResultPhase, type LoginPhase, type LoginReturnHistory } from '../login-return';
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
import { RecoveryLink, useEntryNavigation, WebsiteExit } from '../recovery-link';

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

// Name only a destination from the reviewed page. Request parameters are never identity or display copy.
function destinationLabel(href?: string) {
  switch (href?.split('?', 1)[0]) {
    case '/security':
      return m.auth_security_heading();
    case '/activity':
      return activityMessages().heading;
    case '/sharing':
      return sharingMessages().heading;
    case '/data':
      return accountDataMessages().heading;
    case '/device':
      return m.auth_device_heading();
    case '/developers':
      return m.auth_home_developers();
    case '/account/delete':
      return m.auth_home_delete();
    case '/organizations/new':
      return m.auth_home_organization();
    case '/consent':
      return m.auth_consent_heading();
  }
}

export function SignInPage({ initialHistory }: { initialHistory?: LoginReturnHistory }) {
  const { journey, records, dismiss } = useLoginJourney(initialHistory);
  const heading = useRef<HTMLHeadingElement>(null);
  const renderPage = (content: ReactNode, choosing = false, destination?: string) => (
    <AuthPage
      context={destinationLabel(destination)}
      heading={choosing ? m.auth_login_choose() : m.auth_login_heading()}
      headingRef={heading}
      headingTabIndex={-1}
    >
      <AuthTask>
        <LoginReturnView
          records={records}
          onDismiss={() => {
            dismiss();
            heading.current?.focus();
          }}
        />
        {content}
      </AuthTask>
    </AuthPage>
  );
  return journey ? (
    <LoginForm
      key={journey.key}
      query={journey.query}
      social={journey.social}
      cancelled={journey.cancelled}
      link={journey.link}
      attempt={journey.attempt}
      restored={journey.restored}
      renderPage={renderPage}
    />
  ) : (
    renderPage(<p role="status">{m.auth_inventory_loading()}</p>)
  );
}

// Keep navigation ownership local to this form; credentials never enter the blocker or its copy.
function LoginDeparture({
  exiting,
  unfinished,
  leave,
  focus,
}: {
  exiting: { current: boolean };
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
        // For external navigation the router reports this page as the next location too.
        if (!exiting.current && next.pathname === '/login') {
          callbacks.current.leave();
          return false;
        }
        if (!unfinished.current) return false;
        returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return true;
      },
      [exiting, unfinished],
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

function LoginForm({
  query,
  social,
  cancelled,
  link,
  attempt,
  restored,
  renderPage,
}: {
  query: string;
  social: SocialAttempt | null;
  cancelled: boolean;
  link: SocialProvider | null;
  attempt: LoginAttempt;
  restored: boolean;
  renderPage: (content: ReactNode, choosing: boolean, destination?: string) => ReactNode;
}) {
  const navigate = useEntryNavigation();
  const released = useRef(false);
  const unfinished = useRef(false);
  const exiting = useRef(false);
  const [email, setEmail] = useState('');
  const suggestedEmail = useRef('');
  const [password, setPassword] = useState('');
  const [choice, setChoiceState] = useState<LoginAccountChoice>(initialLoginChoice);
  const currentChoice = useRef(choice);
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof savedAccounts>>>();
  const [accountPending, setAccountPending] = useState(false);
  const [pageRetry, setPageRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [socialPending, setSocialPending] = useState<SocialProvider | null>(null);
  const [socialFailed, setSocialFailed] = useState(cancelled);
  const [unlinked, setUnlinked] = useState<SocialProvider | null>(link);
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
  unfinished.current =
    !released.current &&
    Boolean((email.trim() && email !== suggestedEmail.current) || password || pending || challenge);

  function setChoice(next: LoginAccountChoice) {
    // Retire the private rows in the same render as their viewer, even when
    // Continue reads a replacement viewer without an intervening loading state.
    const previous = currentChoice.current;
    if (next.kind !== 'ready' || previous.kind !== 'ready' || next.page !== previous.page) setSaved(undefined);
    currentChoice.current = next;
    setChoiceState(next);
  }

  function clearFeedback() {
    setSocialFailed(false);
    setMessage('');
    setEmailError('');
    setPasswordError('');
  }

  function uncertain(action: 'sign-in' | 'saved' = 'sign-in') {
    challengeRef.current = null;
    setChallenge(null);
    setChoice({ kind: 'uncertain', review: { ...loginReview(currentChoice.current), uncertain: action } });
    setPassword('');
    setPending(false);
    setPasskeyPending(false);
    clearFeedback();
  }

  function leave() {
    released.current = true;
    unfinished.current = false;
    attempt.retire();
    suggestedEmail.current = '';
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
    window.location.assign(unlinked ? linkDestination({ provider: unlinked, query }, target) : target);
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
    async function enter() {
      if (social && !pageRetry) {
        // Wait for the mounted journey to own the return before consuming a one-use flow.
        await Promise.resolve();
        if (controller.signal.aborted) return;
        const consumed = consumeAttempt(social);
        if (consumed) attempt.restoreLocation(query);
        if (!consumed || cancelled || stepUp || social.action !== 'signin') {
          setSocialFailed(true);
        } else {
          const completion = attempt.begin('social');
          if (!completion) return;
          completion.observe('dispatched');
          setPending(true);
          const response = await submitSocialSignIn(social.flow, social.provider, {
            client_id: SIGN_IN_CLIENT_ID,
            scope: SIGN_IN_SCOPE,
          });
          const missing = !response.ok && response.status === 404 && response.code === 'not_linked';
          const refused = !response.ok && response.status === 403 && response.code === 'authentication_denied';
          const result = signInResult(response);
          completion.observe(missing || refused ? 'refused' : loginResultPhase(result));
          if (!completion.finish()) return;
          setPending(false);
          if (missing) {
            setUnlinked(social.provider);
            if ('email' in response && response.email) suggestedEmail.current = response.email;
            if (rememberLink(social)) attempt.restoreLocation(query, social.provider);
          } else if (refused || (!result.ok && result.reason === 'credentials')) setSocialFailed(true);
          else if (result.ok) return complete(signInTarget(query, window.location.origin));
          else if (result.reason === 'second-factor') return offerChallenge(result.challenge);
          else if (result.reason === 'unavailable') return uncertain();
          else setMessage(stepUpFailure(result));
        }
      }
      const result = await loadSignInPageForJourney(query, window.location.origin, attempt, controller.signal);
      if (!result) return;
      if (!pageRetry && suggestedEmail.current && result.kind === 'ready' && result.page.viewer.kind === 'signed-out')
        setEmail(suggestedEmail.current);
      setChoice(observedLoginChoice(result, review, restored || pageRetry > 0, restored && pageRetry === 0));
    }
    void enter();
    return () => {
      controller.abort();
    };
  }, [attempt, pageRetry, query, restored, social, cancelled, stepUp]);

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
    if (stepUp || !pageData?.chooser || pageData.continuation.requires_sign_in) return;
    const caller = new AbortController();
    const account = pageData.viewer.kind === 'signed-in' ? pageData.viewer.account_id : null;
    void savedAccounts(account, caller.signal).then((result) => {
      const active = currentChoice.current;
      if (!caller.signal.aborted && active.kind === 'ready' && active.page === pageData) setSaved(result);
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

  function reviewSession(selectedViewer?: string) {
    if (currentChoice.current !== choice || choice.kind === 'loading' || !attempt.choose()) return;
    setChoice({ kind: 'loading', review: { ...loginReview(choice), ...(selectedViewer && { selectedViewer }) } });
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
    const completion = attempt.begin('saved');
    if (!completion) return;
    setPending(true);
    setAccountPending(true);
    const accepted = await changeAccount(action, saved.current, target);
    completion.observe(accepted ? 'acknowledged' : 'unknown');
    if (!completion.finish()) return;
    setPending(false);
    setAccountPending(false);
    if (!accepted) return uncertain('saved');
    // Selection does not authorize the requesting app. Show the new viewer first.
    reviewSession(action === 'select' ? saved.others.find((row) => row.id === target)?.account_id : undefined);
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

  async function submitProvider(provider: SocialProvider) {
    const selected = credentialChoice();
    if (!selected || stepUp || !selected.page.providers?.includes(provider)) return;
    const completion = attempt.begin('social');
    if (!completion) return;
    clearFeedback();
    setPending(true);
    setSocialPending(provider);
    const result = await startSocial({ action: 'signin', provider, query }, completion.isCurrent);
    completion.observe(typeof result === 'string' ? 'refused' : 'prompt');
    if (!completion.finish()) return;
    if (typeof result !== 'string') {
      leave();
      window.location.assign(result.url);
      return;
    }
    setPending(false);
    setSocialPending(null);
    setMessage(m.auth_social_failure());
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
    if (choice.kind === 'loading') setPageRetry((value) => value + 1);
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

  const showSaved =
    !stepUp &&
    !email &&
    !password &&
    choice.kind === 'ready' &&
    choice.page.chooser &&
    !choice.page.continuation.requires_sign_in &&
    (choice.mode === 'current' || choice.page.viewer.kind === 'signed-out');
  const choosing =
    !stepUp &&
    !challenge &&
    (loginCanContinue(choice) ||
      (!!showSaved && choice.kind === 'ready' && choice.observation === 'initial' && !!saved?.others.length));
  const recoveryLink = <RecoveryLink query={query} />;
  return renderPage(
    <>
      <LoginDeparture
        exiting={exiting}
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
        {socialFailed && !challenge ? <ErrorAlert>{m.auth_social_failure()}</ErrorAlert> : null}
        {unlinked && !challenge ? (
          <AuthNotice role="status" className="gap-2">
            <p>{m.auth_social_missing({ provider: socialProviders[unlinked].name })}</p>
            <a
              className="inline-flex min-h-11 w-fit items-center font-medium underline underline-offset-4"
              href={`/signup${query}#link-${unlinked}`}
              onClick={navigate}
            >
              {m.auth_social_create()}
            </a>
          </AuthNotice>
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
            socialPending={socialPending ? socialProviders[socialPending].name : undefined}
            accountPending={accountPending}
            allowContinue={!stepUp}
            onContinue={continueCurrentAccount}
            saved={showSaved ? saved : undefined}
            loadingSaved={!!showSaved && saved === undefined}
            onSaved={chooseSaved}
            onSwitch={switchAccount}
            onReview={() => reviewSession()}
          >
            {showCredentials && pageData ? (
              <form className="grid min-w-0 gap-4" method="post" action="/signin" noValidate onSubmit={submit}>
                {message ? (
                  <ErrorAlert tabIndex={-1} ref={alert}>
                    {message}
                  </ErrorAlert>
                ) : null}
                {showPasskey && (
                  <section
                    aria-label={m.auth_login_passkey()}
                    aria-busy={passkeySupport === 'checking' || (pending && passkeyPending)}
                    className="grid min-w-0 content-start gap-3 [&_button]:w-full"
                  >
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
                  </section>
                )}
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
                        aria-busy={pending && !passkeyPending && !socialPending}
                      >
                        {m.auth_login_heading()}
                      </Button>
                    </AuthActions>
                  </section>
                </div>
                {!pageData.methods.passkey ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    {m.auth_login_passkey_method_unavailable()}
                  </p>
                ) : passkeySupport === 'none' ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    {m.auth_login_passkey_browser_unsupported()}
                  </p>
                ) : null}
                {!stepUp && pageData.providers?.length ? (
                  <SocialSignIn providers={pageData.providers} pending={pending} onChoose={submitProvider} />
                ) : null}
              </form>
            ) : null}
          </LoginAccountChoiceView>
        )}
        <div className="grid min-w-0 gap-3">
          <AuthHelp
            aria-label={m.auth_login_help()}
            className="text-muted-foreground justify-center [&_a]:no-underline [&_a:hover]:text-foreground"
          >
            {challenge || !showCredentials || !pageData ? recoveryLink : null}
            {!unlinked || challenge ? (
              <a href={`/signup${query}`} onClick={navigate}>
                {m.auth_login_signup()}
              </a>
            ) : null}
            {!stepUp ? (
              <a href="/privacy-contact" onClick={navigate}>
                {m.auth_privacy_contact_heading()}
              </a>
            ) : null}
            {!stepUp && !pending ? <WebsiteExit query={query} exiting={exiting} /> : null}
          </AuthHelp>
        </div>
      </AuthTaskSection>
    </>,
    choosing,
    pageData?.continuation.href,
  );
}
