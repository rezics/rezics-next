import { CircleCheck } from 'lucide-react';
import { PasskeyBootstrap } from '../passkey-bootstrap';
import { authPostBounded } from '../api';
import { createFileRoute, useBlocker, useRouter } from '@tanstack/react-router';
import { flushSync } from 'react-dom';
import { AuthButton as Button, authLinkClass } from '../button';
import { Field, FieldError } from '@rezics/ui/shadcn/field';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from 'react';
import { AuthDepartureDialog } from '../auth-departure-dialog';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { AuthPage } from '../frame';
import { AuthActions, AuthHelp, AuthNotice, AuthTask, AuthTaskSection } from '../auth-task-view';
import {
  createSignupKey,
  explainSignIn,
  normalizeSignupHandle,
  submitSignup,
  type SignupBody,
  type SignupPasswordLimits,
} from '../signup';
import { linkDestination, linkSection, guidedLink, socialProviders, type LinkIntent } from '../social';
import { signIn, signInTarget } from '../sign-in';
import { readRegistrationPage, type RegistrationPage } from '../registration-page';
import { RecoverySignInNavigation, WebsiteExit } from '../recovery-link';
import { recoveryEntryHref, websiteSignInRequest } from '../recovery-navigation';
import { SignupReturnView } from '../signup-return-view';
import { SignupReturnController, type SignupReturnState, type SignupReturnSummary } from '../signup-return';
import { TurnstileWidget, type TurnstileHandle, type TurnstileStatus } from '../turnstile.tsx';
import { ErrorAlert } from '../alert';
import {
  SignupAttemptController,
  signupAttemptHasPrivateInput,
  type SignupAttemptPhase,
  type SignupDraft,
} from '../signup-attempt';
import { SignupCredentials, signupCredentialFieldIds, type SignupCredentialErrors } from '../signup-credentials';

const { handle: handleId, password: passwordId, confirmation: confirmationId } = signupCredentialFieldIds;
const turnstileErrorId = 'signup-turnstile-error';
const uncertainPanelId = 'signup-uncertain-panel';

type SignupJourney = {
  active: boolean;
  sequence: number;
  query: string;
  link: LinkIntent | null;
  attempt: SignupAttemptController | null;
  freshAfterReturn: SignupReturnSummary['kind'] | null;
  requestBody: SignupBody | null;
  signInCredentials: { email: string; password: string } | null;
  retainOutcome: () => void;
};

type ActiveSignupJourney = SignupJourney & { attempt: SignupAttemptController };

type ActiveSignupPhase = Extract<
  SignupAttemptPhase,
  { kind: 'draft' | 'dispatched' | 'uncertain' | 'handle-unavailable' }
>;

const emptyErrors = (): SignupCredentialErrors => ({ handle: '', email: '', password: '', confirmation: '' });

function clearSignupInputs() {
  document.querySelectorAll<HTMLInputElement>('#signup-form input').forEach((input) => {
    input.value = '';
  });
}

function clearSignupPayload(body: SignupBody) {
  body.key = '';
  body.handle = '';
  body.email = '';
  body.password = '';
  body.turnstile_token = '';
}

function clearJourneySecrets(journey: SignupJourney) {
  if (journey.requestBody) clearSignupPayload(journey.requestBody);
  journey.requestBody = null;
  if (journey.signInCredentials) {
    journey.signInCredentials.email = '';
    journey.signInCredentials.password = '';
  }
  journey.signInCredentials = null;
}

function retireSignupJourney(journey: SignupJourney) {
  journey.active = false;
  journey.attempt?.retire();
  clearJourneySecrets(journey);
  clearSignupInputs();
}

async function finishSignupDispatch(
  journey: ActiveSignupJourney,
  attemptId: number,
  body: SignupBody,
  limits: SignupPasswordLimits,
  onResolution: (resolution: ReturnType<SignupAttemptController['resolveAttempt']>) => void,
  onSignInFailure: () => void,
) {
  const target = signInTarget(journey.query, window.location.origin);
  const result = await submitSignup(body, limits);
  if (journey.requestBody === body) {
    clearSignupPayload(body);
    journey.requestBody = null;
  }
  if (!journey.active) return;

  const resolution = journey.attempt.resolveAttempt(attemptId, result);
  if (resolution.kind !== 'created') {
    onResolution(resolution);
    return;
  }

  journey.signInCredentials = resolution.credentials;
  if (!journey.attempt.beginSignIn()) {
    resolution.credentials.email = '';
    resolution.credentials.password = '';
    journey.signInCredentials = null;
    return;
  }
  const signInResult = await signIn(resolution.credentials.email, resolution.credentials.password);
  if (journey.signInCredentials === resolution.credentials) {
    resolution.credentials.email = '';
    resolution.credentials.password = '';
    journey.signInCredentials = null;
  }
  if (!journey.active) return;
  if (signInResult.ok) {
    journey.attempt.finishSignIn(true);
    window.location.assign(journey.link ? linkDestination(journey.link, target) : target);
  } else {
    journey.attempt.finishSignIn(false, explainSignIn(signInResult));
    onSignInFailure();
  }
}

// Keep the router adapter with the journey: Stay retains its original attempt and focus.
function SignupDeparture({
  shouldWarn,
  leave,
  focus,
}: {
  shouldWarn: () => boolean;
  leave: () => void;
  focus: () => void;
}) {
  const blocker = useBlocker({ shouldBlockFn: shouldWarn, enableBeforeUnload: false, withResolver: true });
  useLayoutEffect(() => {
    if (blocker.status === 'blocked' && !shouldWarn()) blocker.proceed();
  });
  const stay = () => {
    if (blocker.status === 'blocked') blocker.reset();
  };
  return (
    <AuthDepartureDialog
      open={blocker.status === 'blocked'}
      title={m.auth_signup_departure_heading()}
      description={m.auth_signup_departure_description()}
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

export const Route = createFileRoute('/signup')({
  head: () => ({ meta: [{ title: `${m.auth_signup_heading()} · REZICS` }] }),
  component: SignupPage,
});

function SignupPage() {
  const router = useRouter();
  const { history } = router;
  const [page, setPage] = useState<RegistrationPage | null>(null);
  const pageRead = useRef<AbortController | null>(null);
  const readPage = useCallback(async () => {
    pageRead.current?.abort();
    const request = new AbortController();
    pageRead.current = request;
    const result = await readRegistrationPage(request.signal);
    if (request.signal.aborted || pageRead.current !== request) return null;
    setPage(result);
    return result;
  }, []);
  const cancelPageRead = useCallback(() => {
    pageRead.current?.abort();
    pageRead.current = null;
  }, []);
  useEffect(() => {
    void readPage();
    return cancelPageRead;
  }, [cancelPageRead, readPage]);
  const pageKey =
    page?.kind === 'already-signed-in'
      ? `account:${page.viewer.account_id}`
      : page?.kind === 'registration'
        ? 'registration'
        : null;
  const sequence = useRef(0);
  const currentJourney = useRef<SignupJourney | null>(null);
  const replaceJourney = useRef<(freshAfterReturn?: SignupReturnSummary['kind'] | null) => void>(() => {});
  const refreshAdvice = useRef<() => void>(() => {});
  const lastAuthority = useRef<string | null>(null);
  const [journey, setJourney] = useState<SignupJourney | null>(null);
  const returnControllerRef = useRef<SignupReturnController | null>(null);
  returnControllerRef.current ??= new SignupReturnController();
  const returnController = returnControllerRef.current;
  const [returnState, setReturnState] = useState<SignupReturnState>(returnController.state);

  const finishRead = useCallback(
    (readId: number, result: RegistrationPage | null) => {
      if (history.location.pathname !== '/signup' || result === null) return;
      const changed =
        result.kind === 'unavailable'
          ? returnController.adviceUnavailable(readId)
          : returnController.adviceReturned(readId);
      if (changed) setReturnState(returnController.state);
    },
    [history, returnController],
  );

  useLayoutEffect(() => {
    const createJourney = (
      query: string,
      withAttempt: boolean,
      freshAfterReturn: SignupReturnSummary['kind'] | null = null,
    ): SignupJourney => {
      const nextSequence = ++sequence.current;
      const attempt = withAttempt ? new SignupAttemptController(nextSequence) : null;
      return {
        active: true,
        sequence: nextSequence,
        query,
        link: guidedLink(query, history.location.hash),
        attempt,
        retainOutcome: () => {
          if (attempt) returnController.retain(attempt.phase);
        },
        freshAfterReturn,
        requestBody: null,
        signInCredentials: null,
      };
    };
    const retireCurrent = (current: SignupJourney | null) => {
      if (current) retireSignupJourney(current);
    };
    const replace = (freshAfterReturn: SignupReturnSummary['kind'] | null = null) => {
      const previous = currentJourney.current;
      if (previous?.attempt) returnController.retain(previous.attempt.phase);
      retireCurrent(previous);
      currentJourney.current = null;
      clearSignupInputs();
      if (history.location.pathname !== '/signup') {
        cancelPageRead();
        returnController.clear();
        setReturnState(returnController.state);
        setJourney(null);
        return;
      }
      const hasSummary = returnController.state.summary !== null;
      const next = createJourney(
        history.location.search,
        !hasSummary,
        hasSummary ? null : (freshAfterReturn ?? previous?.freshAfterReturn ?? null),
      );
      currentJourney.current = next;
      setJourney(next);
      setReturnState(returnController.state);
    };
    replaceJourney.current = replace;
    const unsubscribe = history.subscribe(() => {
      // A read from the previous request cannot publish advice into its replacement.
      cancelPageRead();
      setPage(null);
      replace();
      if (history.location.pathname === '/signup') refreshAdvice.current();
    });
    const refreshReturnedPage = (readId: number) => {
      void readPage().then((result) => finishRead(readId, result));
    };
    const readCurrentAdvice = () => {
      const state = returnController.state;
      if (!state.summary && !state.restorationRequired) {
        void readPage();
        return;
      }
      const readId = returnController.beginRefresh();
      if (readId === null) return;
      setReturnState(returnController.state);
      refreshReturnedPage(readId);
    };
    refreshAdvice.current = readCurrentAdvice;
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted || history.location.pathname !== '/signup') return;
      const current = currentJourney.current;
      if (current?.attempt) returnController.retain(current.attempt.phase);
      const readId = returnController.beginRestoration();
      if (readId === null) return;
      retireCurrent(current);
      const next = createJourney(history.location.search, returnController.state.summary === null);
      currentJourney.current = next;
      lastAuthority.current = null;
      setJourney(next);
      setReturnState(returnController.state);
      refreshReturnedPage(readId);
    };
    const pagehide = (event: PageTransitionEvent) => {
      const current = currentJourney.current;
      cancelPageRead();
      flushSync(() => {
        if (event.persisted && current?.attempt) returnController.retain(current.attempt.phase);
        returnController.suspend(event.persisted);
        retireCurrent(current);
        currentJourney.current = null;
        lastAuthority.current = null;
        clearSignupInputs();
        setReturnState(returnController.state);
        setJourney(null);
      });
    };
    window.addEventListener('pagehide', pagehide);
    window.addEventListener('pageshow', restore);
    window.addEventListener('focus', readCurrentAdvice);
    replace();
    return () => {
      retireCurrent(currentJourney.current);
      currentJourney.current = null;
      cancelPageRead();
      returnController.clear();
      replaceJourney.current = () => {};
      refreshAdvice.current = () => {};
      unsubscribe();
      window.removeEventListener('pagehide', pagehide);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('focus', readCurrentAdvice);
    };
  }, [cancelPageRead, finishRead, history, readPage, returnController]);

  useLayoutEffect(() => {
    if (pageKey === null) return;
    const previous = lastAuthority.current;
    if (previous !== null && previous !== pageKey) replaceJourney.current();
    returnController.noteAuthorityChange(previous, pageKey);
    setReturnState(returnController.state);
    lastAuthority.current = pageKey;
  }, [pageKey, returnController]);

  const acknowledge = () => {
    const outcome = returnController.state.summary?.kind ?? null;
    if (!returnController.acknowledge()) return;
    setReturnState(returnController.state);
    replaceJourney.current(page?.kind === 'registration' && page.actions.register ? outcome : null);
  };

  return journey ? (
    <SignupPageState
      key={journey.sequence}
      journey={journey}
      page={page}
      router={router}
      returnState={returnState}
      retryAdvice={() => refreshAdvice.current()}
      acknowledge={acknowledge}
    />
  ) : null;
}

function SignupPageState({
  journey,
  page,
  router,
  returnState,
  retryAdvice,
  acknowledge,
}: {
  journey: SignupJourney;
  page: RegistrationPage | null;
  router: ReturnType<typeof useRouter>;
  returnState: SignupReturnState;
  retryAdvice: () => void;
  acknowledge: () => void;
}) {
  const { history } = router;
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.push(event.currentTarget.getAttribute('href')!);
  }

  if (page === null) {
    return (
      <AuthPage heading={m.auth_signup_heading()}>
        <AuthTask aria-busy="true">
          <p role="status">{m.auth_inventory_loading()}</p>
        </AuthTask>
      </AuthPage>
    );
  }

  const returning =
    returnState.summary !== null ||
    returnState.status === 'restoring' ||
    (returnState.restorationRequired && returnState.status === 'unavailable');
  if (returning) {
    return (
      <SignupReturnView
        state={returnState}
        page={page}
        query={journey.query}
        follow={follow}
        retry={retryAdvice}
        acknowledge={acknowledge}
      />
    );
  }
  if (!journey.attempt) return null;
  return (
    <SignupActivePageState
      journey={journey as ActiveSignupJourney}
      page={page}
      router={router}
      retryAdvice={retryAdvice}
    />
  );
}

function SignupActivePageState({
  journey,
  page,
  router,
  retryAdvice,
}: {
  journey: ActiveSignupJourney;
  page: RegistrationPage;
  router: ReturnType<typeof useRouter>;
  retryAdvice: () => void;
}) {
  const controller = journey.attempt;
  const [phase, setPhase] = useState(controller.phase);
  const returnFocus = useRef<HTMLElement | null>(null);
  const { history } = router;

  useLayoutEffect(() => controller.subscribe(setPhase), [controller]);

  useLayoutEffect(() => {
    if (phase.kind === 'refused') document.getElementById('signup-refusal')?.focus();
  }, [phase.kind]);

  const shouldWarn = useCallback(() => {
    const warn = journey.active && signupAttemptHasPrivateInput(controller.phase);
    if (warn && !document.activeElement?.closest('[role="alertdialog"]'))
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return warn;
  }, [controller, journey]);

  const leave = useCallback(() => {
    journey.retainOutcome();
    retireSignupJourney(journey);
  }, [journey]);

  useLayoutEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (!shouldWarn()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, [shouldWarn]);

  const departure = (
    <SignupDeparture
      shouldWarn={shouldWarn}
      leave={leave}
      focus={() => {
        const previous = returnFocus.current;
        if (previous?.isConnected && previous !== document.body) previous.focus();
        else (document.getElementById(handleId) ?? document.getElementById(uncertainPanelId))?.focus();
      }}
    />
  );

  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.push(event.currentTarget.getAttribute('href')!);
  }

  const { websiteOrigins } = useContext(RecoverySignInNavigation);
  if (page.kind === 'already-signed-in') {
    const website = websiteSignInRequest(journey.query, websiteOrigins);
    return (
      <AuthPage heading={m.auth_signup_already_signed_in()}>
        {departure}
        <AuthTask>
          <AuthTaskSection>
            <p role="status">{website ? m.auth_signup_active_website() : m.auth_signup_active_standalone()}</p>
            <AuthActions>
              {!website ? (
                <a
                  className={authLinkClass('default')}
                  href={journey.link ? '/security#' + linkSection : signInTarget(journey.query)}
                >
                  {m.auth_signup_continue()}
                </a>
              ) : null}
              <a
                className={authLinkClass(website ? 'default' : 'outline')}
                href={signupLogin(journey.query, journey.link)}
                onClick={follow}
              >
                {website ? m.auth_login_choose() : m.auth_signup_sign_in()}
              </a>
              <WebsiteExit query={journey.query} />
            </AuthActions>
          </AuthTaskSection>
          <AuthTaskSection className="border-t pt-4">
            <p>{m.auth_signup_create_another({ device: m.auth_security_this_device() })}</p>
            <a
              className={authLinkClass('outline', 'text-center text-balance sm:w-fit')}
              href="/security#devices"
              target="_blank"
              rel="noopener noreferrer"
            >
              {m.auth_signup_devices({ devices: m.auth_security_devices() })}
            </a>
          </AuthTaskSection>
        </AuthTask>
      </AuthPage>
    );
  }

  if (isCompletionPhase(phase)) {
    return (
      <AuthPage heading={m.auth_signup_heading()}>
        {departure}
        <SignupCompletion phase={phase} query={journey.query} follow={follow} />
      </AuthPage>
    );
  }

  if (phase.kind === 'refused') {
    return (
      <AuthPage heading={m.auth_signup_heading()}>
        {departure}
        <SignupRefusal message={phase.message} query={journey.query} follow={follow} />
      </AuthPage>
    );
  }

  if (page.kind === 'unavailable') {
    return (
      <AuthPage heading={m.auth_signup_heading()}>
        {departure}
        <AuthTask>
          <AuthTaskSection>
            {phase.kind === 'uncertain' ? (
              <SignupUncertainty phase={phase} unavailable />
            ) : phase.kind === 'dispatched' ? (
              <ErrorAlert className="max-w-prose">
                <p role="status">{m.auth_signup_creating()}</p>
                <p>{m.auth_signup_page_unavailable()}</p>
                <SignupAuthLinks query={journey.query} follow={follow} />
              </ErrorAlert>
            ) : (
              <ErrorAlert className="max-w-prose">
                <p>
                  {page.reason === 'verification' ? m.auth_signup_turnstile_failed() : m.auth_signup_page_unavailable()}
                </p>
              </ErrorAlert>
            )}
            <AuthActions>
              <Button type="button" onClick={retryAdvice}>
                {m.auth_signup_retry()}
              </Button>
            </AuthActions>
            {phase.kind !== 'dispatched' ? <SignupAuthLinks query={journey.query} follow={follow} /> : null}
          </AuthTaskSection>
        </AuthTask>
      </AuthPage>
    );
  }

  if (phase.kind === 'retired') return null;
  return (
    <AuthPage heading={m.auth_signup_heading()}>
      {departure}
      <AuthTask>
        <SignupForm journey={journey} registration={page} phase={phase as ActiveSignupPhase} />
      </AuthTask>
    </AuthPage>
  );
}

function isCompletionPhase(
  phase: SignupAttemptPhase,
): phase is Extract<SignupAttemptPhase, { kind: 'created' | 'signing-in' | 'sign-in-failed' | 'signed-in' }> {
  return (
    phase.kind === 'created' ||
    phase.kind === 'signing-in' ||
    phase.kind === 'sign-in-failed' ||
    phase.kind === 'signed-in'
  );
}

function signupLogin(query: string, link: LinkIntent | null) {
  return '/login' + query + (link ? '#link-' + link.provider : '');
}

function SignupAuthLinks({ query, follow }: { query: string; follow: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const { websiteOrigins } = useContext(RecoverySignInNavigation);
  const { history } = useRouter();
  return (
    <AuthHelp aria-label={m.auth_signup_sign_in()}>
      <a href={signupLogin(query, guidedLink(query, history.location.hash))} onClick={follow}>
        {m.auth_signup_sign_in()}
      </a>
      <a href={recoveryEntryHref(query, websiteOrigins)} onClick={follow}>
        {m.auth_signup_recovery()}
      </a>
      <WebsiteExit query={query} />
    </AuthHelp>
  );
}

function SignupCompletion({
  phase,
  query,
  follow,
}: {
  phase: Extract<SignupAttemptPhase, { kind: 'created' | 'signing-in' | 'sign-in-failed' | 'signed-in' }>;
  query: string;
  follow: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const alert = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (phase.kind === 'sign-in-failed') alert.current?.focus();
  }, [phase.kind]);
  return (
    <AuthTask aria-busy={phase.kind === 'signing-in'}>
      <AuthTaskSection>
        <AuthNotice className="max-w-prose">
          <p role="status">{phase.kind === 'signing-in' ? m.auth_signup_signing_in() : m.auth_signup_created()}</p>
        </AuthNotice>
        {phase.kind === 'sign-in-failed' ? (
          <ErrorAlert
            ref={alert}
            tabIndex={-1}
            className="max-w-prose outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <p>{phase.message}</p>
          </ErrorAlert>
        ) : null}
        <SignupAuthLinks query={query} follow={follow} />
      </AuthTaskSection>
    </AuthTask>
  );
}

function SignupRefusal({
  message,
  query,
  follow,
}: {
  message: string;
  query: string;
  follow: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <AuthTask>
      <AuthTaskSection>
        <div
          tabIndex={-1}
          id="signup-refusal"
          className="max-w-prose rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <ErrorAlert>
            <p>{message}</p>
          </ErrorAlert>
        </div>
        <SignupAuthLinks query={query} follow={follow} />
      </AuthTaskSection>
    </AuthTask>
  );
}

function SignupUncertainty({
  phase,
  unavailable = false,
}: {
  phase: Extract<SignupAttemptPhase, { kind: 'uncertain' }>;
  unavailable?: boolean;
}) {
  return (
    <div id={uncertainPanelId} tabIndex={-1} className="grid min-w-0 gap-3 [overflow-wrap:anywhere]">
      <div role="alert" className="grid gap-2">
        <h2>{m.auth_signup_uncertain_title()}</h2>
        <p className="text-sm leading-relaxed">{m.auth_signup_uncertain_body()}</p>
      </div>
      <AuthNotice>
        <dl className="grid min-w-0 gap-3 [&_dt]:text-sm [&_dd]:min-w-0 [&_dd]:font-medium [&_dd]:[overflow-wrap:anywhere]">
          <div>
            <dt>{m.auth_signup_handle()}</dt>
            <dd>{phase.attempt.handle}</dd>
          </div>
          <div>
            <dt>{m.auth_signup_email()}</dt>
            <dd>{phase.attempt.email}</dd>
          </div>
        </dl>
      </AuthNotice>
      {phase.verificationFailed ? (
        <p>{m.auth_signup_retry_verification_failed()}</p>
      ) : phase.failure.kind === 'conflict' || phase.failure.kind === 'handle-unavailable' ? (
        <p>{m.auth_signup_retry_refused()}</p>
      ) : phase.failure.kind !== 'uncertain' ? (
        <p>{phase.failure.message}</p>
      ) : null}
      {unavailable ? <p>{m.auth_signup_page_unavailable()}</p> : null}
    </div>
  );
}

function SignupForm({
  journey,
  registration,
  phase,
}: {
  journey: ActiveSignupJourney;
  registration: Extract<RegistrationPage, { kind: 'registration' }>;
  phase: ActiveSignupPhase;
}) {
  const router = useRouter();
  const { history } = router;
  const { siteKey, scriptUrl, requirements } = registration;
  const { query, attempt: controller } = journey;
  const turnstile = useRef<TurnstileHandle>(null);
  const form = useRef<HTMLFormElement>(null);
  // Keep this journey's challenge/token generation when shell presentation changes.
  const challengeLanguage = useRef(getLocale()).current;
  const alert = useRef<HTMLDivElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [verified, setVerified] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const [challengeStatus, setChallengeStatus] = useState<TurnstileStatus>('loading');
  const [errors, setErrors] = useState<SignupCredentialErrors>(emptyErrors);
  const [turnstileError, setTurnstileError] = useState('');
  const [retryClock, setRetryClock] = useState(Date.now());
  const [passwordMode, setPasswordMode] = useState(Boolean(journey.link));
  const [starting, setStarting] = useState(false);
  const returningFromCode = useRef(false);
  const [signup, setSignup] = useState<{ registration_id: string; email: string } | null>(null);
  const passkeyRequest = useRef<{ identity: string; key: string } | null>(null);
  const draftForm = phase.kind === 'draft' || phase.kind === 'handle-unavailable' || phase.kind === 'dispatched';

  useLayoutEffect(() => {
    if (!draftForm || signup) return;
    if (returningFromCode.current) {
      returningFromCode.current = false;
      emailInput.current?.focus();
    }
    const ownedInputs = [...form.current!.querySelectorAll('input')];
    return () => {
      for (const input of ownedInputs) input.value = '';
    };
  }, [draftForm, signup]);

  const values: SignupDraft | null =
    phase.kind === 'draft'
      ? phase.values
      : phase.kind === 'handle-unavailable'
        ? phase.values
        : phase.kind === 'dispatched'
          ? phase.values
          : null;
  const readOnly = starting || phase.kind === 'dispatched';
  const handleCorrectionReady =
    phase.kind === 'handle-unavailable' &&
    normalizeSignupHandle(phase.values.handle) !== null &&
    normalizeSignupHandle(phase.values.handle) !== phase.attempt.handle;
  const retryAt = phase.kind === 'uncertain' ? phase.retryAt : null;
  const retryWait = retryAt !== null && retryClock < retryAt;

  useEffect(() => {
    if (retryAt === null || retryAt <= Date.now()) return;
    const delay = retryAt - Date.now();
    if (delay <= 0) return;
    const timer = window.setTimeout(() => setRetryClock(Date.now()), Math.min(delay, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [retryAt, retryClock]);

  useLayoutEffect(() => {
    if (errors.handle) document.getElementById(handleId)?.focus();
    else if (errors.email) emailInput.current?.focus();
    else if (errors.password) document.getElementById(passwordId)?.focus();
    else if (errors.confirmation) document.getElementById(confirmationId)?.focus();
    else if (startFailed) alert.current?.focus();
    else if (turnstileError) document.getElementById('signup-turnstile')?.focus();
    else if (phase.kind === 'uncertain') alert.current?.focus();
  }, [errors, phase, turnstileError, startFailed]);

  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.push(event.currentTarget.getAttribute('href')!);
  }

  function clearErrors() {
    setStartFailed(false);
    setErrors(emptyErrors());
    setTurnstileError('');
  }

  function change(field: keyof SignupDraft, value: string) {
    controller.updateDraft(field, value);
    setErrors((current) => ({ ...current, [field]: '' }));
  }

  function sendAttempt(retrying: boolean, event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!journey.active || submitting.current) return;
    const current = controller.phase;
    if (retrying && current.kind !== 'uncertain') return;
    if (!retrying && current.kind !== 'draft') return;

    if (!retrying) {
      if (current.kind !== 'draft') return;
      clearErrors();
      const draft = current.values;
      const invalidHandle =
        normalizeSignupHandle(draft.handle) === null ||
        draft.handle.length < requirements.handle.minLength ||
        draft.handle.length > requirements.handle.maxLength;
      const invalidEmail =
        !draft.email.trim() ||
        draft.email.length > requirements.email.maxLength ||
        Boolean(emailInput.current?.validity.typeMismatch);
      const invalidPassword =
        passwordMode &&
        (draft.password.length < requirements.password.minLength ||
          draft.password.length > requirements.password.maxLength);
      const invalidConfirmation = Boolean(draft.password && draft.confirmation !== draft.password);
      setErrors({
        handle: invalidHandle ? (draft.handle ? m.auth_signup_handle_invalid() : m.auth_form_required()) : '',
        email: invalidEmail ? (draft.email.trim() ? m.auth_form_email_invalid() : m.auth_form_required()) : '',
        password: invalidPassword
          ? draft.password
            ? m.auth_signup_password_invalid({
                minimum: String(requirements.password.minLength),
                maximum: String(requirements.password.maxLength),
              })
            : m.auth_form_required()
          : '',
        confirmation: invalidConfirmation ? m.auth_signup_password_mismatch() : '',
      });
      if (invalidHandle || invalidEmail || invalidPassword || invalidConfirmation) return;
    }

    if (!passwordMode && current.kind === 'draft') {
      const token = turnstile.current?.getToken();
      if (!token) {
        setTurnstileError(m.auth_signup_turnstile_required());
        return;
      }
      const handle = current.values.handle.toLowerCase();
      const email = current.values.email.trim().toLowerCase();
      const identity = JSON.stringify([handle, email]);
      if (passkeyRequest.current?.identity !== identity) passkeyRequest.current = { identity, key: createSignupKey() };
      submitting.current = true;
      setStarting(true);
      void authPostBounded(
        '/signup/passkey/start',
        { handle, email, key: passkeyRequest.current.key, turnstile_token: token },
        1024,
      ).then((response) => {
        submitting.current = false;
        if (!journey.active) return;
        setStarting(false);
        const body = response.body;
        if (
          response.ok &&
          body &&
          typeof body === 'object' &&
          'registration_id' in body &&
          typeof body.registration_id === 'string' &&
          /^[\w-]{32}$/.test(body.registration_id)
        ) {
          setSignup({ registration_id: body.registration_id, email });
          return;
        }
        turnstile.current?.reset();
        if (
          !response.ok &&
          response.status === 409 &&
          body &&
          typeof body === 'object' &&
          'error' in body &&
          body.error === 'handle_unavailable'
        )
          setErrors({ ...emptyErrors(), handle: m.auth_signup_handle_unavailable() });
        else setStartFailed(true);
      });
      return;
    }
    const dispatch = controller.dispatch(turnstile.current?.getToken() ?? '');
    if (!dispatch) {
      setTurnstileError(m.auth_signup_turnstile_required());
      return;
    }
    submitting.current = true;
    setTurnstileError('');
    journey.requestBody = dispatch.body;
    void finishSignupDispatch(
      journey,
      dispatch.attempt.id,
      dispatch.body,
      requirements.password,
      (resolution) => {
        submitting.current = false;
        if (resolution.kind === 'ignored') return;
        turnstile.current?.reset();
        if (resolution.kind === 'request-rejected') {
          setTurnstileError(m.auth_signup_verification_failed());
        } else if (resolution.kind === 'handle-unavailable') {
          setErrors((currentErrors) => ({ ...currentErrors, handle: resolution.failure.message }));
        }
      },
      () => {
        submitting.current = false;
      },
    );
  }

  function useCorrectedHandle() {
    clearErrors();
    if (!controller.useDifferentHandle()) return;
    turnstile.current?.reset();
    document.getElementById(handleId)?.focus();
  }

  if (signup)
    return (
      <PasskeyBootstrap
        signup={signup}
        login={`/login${query}`}
        done={() => controller.passkeyCreated()}
        cancel={() => {
          passkeyRequest.current = null;
          returningFromCode.current = true;
          setSignup(null);
        }}
      />
    );
  return (
    <>
      {journey.freshAfterReturn === 'created' ? (
        <AuthNotice className="max-w-prose" role="status">
          {m.auth_signup_return_new_attempt_created()}
        </AuthNotice>
      ) : journey.freshAfterReturn === 'unresolved' ? (
        <AuthNotice className="max-w-prose" role="status">
          {m.auth_signup_return_new_attempt()}
        </AuthNotice>
      ) : null}
      <form
        ref={form}
        id="signup-form"
        className="grid min-w-0 gap-4 [overflow-wrap:anywhere]"
        aria-busy={readOnly}
        method="post"
        action={passwordMode ? '/signup' : '/signup/passkey/start'}
        noValidate
        onSubmit={(event) => void sendAttempt(false, event)}
      >
        {draftForm && values ? (
          <section aria-label={`${m.auth_signup_handle()}, ${m.auth_signup_email()}`} className="grid min-w-0 gap-4">
            {journey.link && passwordMode && (
              <AuthNotice>{m.auth_social_signup({ provider: socialProviders[journey.link.provider].name })}</AuthNotice>
            )}
            {!passwordMode && (
              <AuthNotice>
                <p>{m.auth_kit_signup()}</p>
                {journey.link && <p>{m.auth_social_standard()}</p>}
              </AuthNotice>
            )}
            <SignupCredentials
              passwordMode={passwordMode}
              values={values}
              requirements={requirements}
              errors={errors}
              readOnly={readOnly}
              emailRef={emailInput}
              onChange={change}
              handleNotice={
                phase.kind === 'handle-unavailable' ? (
                  <ErrorAlert className="max-w-prose">
                    <p>{m.auth_signup_handle_correction_body()}</p>
                    <AuthActions>
                      <Button type="button" disabled={!handleCorrectionReady} onClick={useCorrectedHandle}>
                        {m.auth_signup_handle_correction_action()}
                      </Button>
                    </AuthActions>
                  </ErrorAlert>
                ) : null
              }
            />
          </section>
        ) : null}
        {phase.kind === 'uncertain' ? (
          <div
            ref={alert}
            tabIndex={-1}
            className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-4"
          >
            <SignupUncertainty phase={phase} />
          </div>
        ) : null}
        <section className="grid min-w-0 gap-3">
          <Field className="min-w-0 gap-3" data-invalid={Boolean(turnstileError) || challengeStatus === 'failed'}>
            <div
              id="signup-turnstile"
              tabIndex={-1}
              className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              aria-describedby={[
                challengeStatus === 'failed' || turnstileError ? null : 'signup-verification-hint',
                turnstileError ? turnstileErrorId : null,
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <TurnstileWidget
                ref={turnstile}
                siteKey={siteKey}
                scriptUrl={scriptUrl}
                language={challengeLanguage}
                onStatus={(status) => {
                  if (journey.active) setChallengeStatus(status);
                }}
                onToken={(value) => {
                  if (!journey.active) return;
                  setVerified(Boolean(value));
                  if (value) setTurnstileError('');
                }}
              />
            </div>
            {challengeStatus !== 'failed' && !turnstileError && (
              <p
                id="signup-verification-hint"
                role="status"
                className="flex items-center gap-2 text-sm text-muted-foreground"
              >
                {verified && <CircleCheck aria-hidden="true" className="size-4 shrink-0" />}
                {verified
                  ? m.auth_signup_turnstile_complete()
                  : challengeStatus === 'loading'
                    ? m.auth_signup_turnstile_loading()
                    : m.auth_signup_turnstile_required()}
              </p>
            )}
            {challengeStatus === 'failed' ? (
              <div className="grid min-w-0 gap-3 sm:max-w-prose">
                <ErrorAlert>
                  <p>{m.auth_signup_turnstile_failed()}</p>
                </ErrorAlert>
                <AuthActions>
                  <Button
                    type="button"
                    disabled={readOnly}
                    onClick={() => {
                      setTurnstileError('');
                      turnstile.current?.retry();
                    }}
                  >
                    {m.auth_signup_turnstile_retry()}
                  </Button>
                </AuthActions>
              </div>
            ) : null}
            {turnstileError ? <FieldError id={turnstileErrorId}>{turnstileError}</FieldError> : null}
          </Field>
        </section>
        {startFailed && (
          <ErrorAlert ref={alert} tabIndex={-1}>
            {m.auth_kit_start_failed()}
          </ErrorAlert>
        )}
        {phase.kind === 'dispatched' ? (
          <p role="status" aria-busy="true">
            {m.auth_signup_creating()}
          </p>
        ) : phase.kind === 'uncertain' ? (
          <AuthActions>
            <Button
              size="lg"
              disabled={retryWait || challengeStatus === 'failed'}
              onClick={() => void sendAttempt(true)}
            >
              {m.auth_signup_retry_original()}
            </Button>
          </AuthActions>
        ) : phase.kind === 'draft' ? (
          <AuthActions>
            <Button type="submit" size="lg" aria-busy={starting} disabled={starting || challengeStatus === 'failed'}>
              {passwordMode ? m.auth_signup_heading() : m.auth_kit_start()}
            </Button>
            <Button
              id="signup-switch-method"
              variant="link"
              disabled={starting}
              onClick={() => {
                clearErrors();
                controller.updateDraft('password', '');
                controller.updateDraft('confirmation', '');
                setPasswordMode(!passwordMode);
              }}
            >
              {passwordMode ? m.auth_kit_start() : m.auth_kit_password()}
            </Button>
          </AuthActions>
        ) : null}
      </form>
      {phase.kind === 'uncertain' ? <SignupAuthLinks query={query} follow={follow} /> : null}
      {phase.kind === 'draft' || phase.kind === 'handle-unavailable' ? (
        <AuthHelp aria-label={m.auth_signup_sign_in()}>
          <a href={signupLogin(query, journey.link)} onClick={follow}>
            {m.auth_signup_sign_in()}
          </a>
          <WebsiteExit query={query} />
        </AuthHelp>
      ) : null}
    </>
  );
}
