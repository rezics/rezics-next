import { OperatorChoice, OperatorName } from './operator-choice';
import { PublisherKeys } from './publisher-keys';
import { OperatedIdentity } from './operated-identity';
import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { AuthButton as Button, authLinkClass } from './button';
import { AuthActions, AuthHelp } from './auth-task-view';
import { AuthPage } from './frame';
import { AuthValidatedDeparture } from './auth-native-departure-dialog';
import { ErrorAlert } from './alert';
import { PasswordSignInFields } from './password-sign-in-fields';
import { AuthenticatorChallengeView } from './authenticator-challenge-view';
import { useInlineAuthenticator } from './inline-authenticator';
import type { InlineAuthenticationProof } from './inline-reauthentication';
import { m } from './paraglide/messages.js';
import { loadManagementSession, type ManagementSessionResult } from './management-operations';
import { normalizeSignupHandle } from './signup';
import {
  dismissAutomatedCreationReturnHistory,
  emptyAutomatedCreationReturnHistory,
  observeAutomatedCreationContinuation,
  recordAutomatedCreationReturnFact,
  type AutomatedCreationReturnHistory,
  type AutomatedCreationReturnFact,
} from './automated-creation-return';
import { AutomatedCreationReturnView } from './automated-creation-return-view';
import {
  createAutomatedAttempt,
  discardAutomatedReview,
  automatedId,
  loadAutomatedCreationPage,
  reauthenticateAutomated,
  restoreAutomatedAttempt,
  saveAutomatedAttempt,
  submitAutomatedAttempt,
  type AutomatedAttempt,
  type AutomatedCreationPage,
} from './automated-account-create';

function CreationExits() {
  return (
    <AuthHelp aria-label={m.auth_route_failure_safe_navigation()}>
      <a href="/security">{m.auth_security_heading()}</a>
      <a href="/">{m.auth_home_heading()}</a>
    </AuthHelp>
  );
}

function notice(kind: string): string {
  if (kind === 'step-up') return m.auth_automated_step_up();
  if (kind === 'refused') return m.auth_automated_refused();
  if (kind === 'unknown') return m.auth_automated_unknown();
  if (kind === 'blocked') return m.auth_automated_history_blocked();
  if (kind === 'signed-out') return m.auth_account_operation_sign_in_required();
  return m.auth_automated_unavailable();
}
type Draft = Readonly<{ accountId: string; operatorId: string; handle: string }>;
type Session = Extract<ManagementSessionResult, { kind: 'ready' }>;
function sameCaller(left: Session, right: Session) {
  return (
    left.accountId === right.accountId &&
    left.clientId === right.clientId &&
    left.authTime === right.authTime &&
    left.authnEpoch === right.authnEpoch &&
    JSON.stringify(left.scopes) === JSON.stringify(right.scopes) &&
    JSON.stringify(left.amr) === JSON.stringify(right.amr)
  );
}
function possiblySent(attempt: AutomatedAttempt | null | 'invalid' | undefined): boolean {
  return !!attempt && attempt !== 'invalid' && (!!attempt.submitted || !!attempt.reference);
}
type RouteWork = { isCurrent: () => boolean; signal?: AbortSignal };
export function AutomatedAccountCreatePage({
  initial,
  linked = null,
}: { initial?: ManagementSessionResult; linked?: string | null } = {}) {
  const router = useRouter({ warn: false });
  const [accountId, setAccountId] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [manualOperator, setManualOperator] = useState(false);
  const [handle, setHandle] = useState('');
  const [page, setPage] = useState<AutomatedCreationPage | null>(null);
  const [attempt, setAttempt] = useState<AutomatedAttempt | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [retired, setRetired] = useState(false);
  const [status, setStatus] = useState('');
  const [errors, setErrors] = useState({ operator: false, handle: false });
  const [reauth, setReauth] = useState(false);
  const factor = useInlineAuthenticator(reauth);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [created, setCreated] = useState('');
  const [history, setHistory] = useState<AutomatedCreationReturnHistory>(emptyAutomatedCreationReturnHistory);
  const [historyDismissed, setHistoryDismissed] = useState(false);
  const [historyFocusRequest, setHistoryFocusRequest] = useState(0);
  const lock = useRef(false);
  const caller = useRef<Session | null>(null);
  const lifetime = useRef<object | null>(null);
  const lifetimeController = useRef<AbortController | null>(null);
  const historyRef = useRef(history);
  const acknowledgedSeen = useRef(false);
  const uncertaintySeen = useRef(false);
  const unresolvedUnknown = useRef(false);
  const focusAfterRead = useRef(false);
  const [reload, setReload] = useState(0);
  const feedback = useRef<HTMLDivElement>(null);
  const confirmation = useRef<HTMLHeadingElement>(null);
  const work = useRef({ accountId, attempt, draft, page, ready, created, busy, operatorId, handle, email, password });
  work.current = { accountId, attempt, draft, page, ready, created, busy, operatorId, handle, email, password };
  function updateHistory(next: AutomatedCreationReturnHistory) {
    if (next === historyRef.current) return;
    historyRef.current = next;
    setHistory(next);
    setHistoryDismissed(false);
    setHistoryFocusRequest((value) => value + 1);
  }
  function noteFact(fact: AutomatedCreationReturnFact) {
    if (fact === 'unknown') unresolvedUnknown.current = true;
    if (fact === 'acknowledged') acknowledgedSeen.current = true;
    updateHistory(recordAutomatedCreationReturnFact(historyRef.current, fact));
  }
  function noteStoredContinuation(saved: AutomatedAttempt | null | 'invalid' | undefined) {
    if (!possiblySent(saved) || uncertaintySeen.current) return;
    uncertaintySeen.current = true;
    const next = observeAutomatedCreationContinuation(historyRef.current, true);
    if (next.includes('unknown')) unresolvedUnknown.current = true;
    updateHistory(next);
  }
  function dismissHistory() {
    const next = dismissAutomatedCreationReturnHistory(historyRef.current);
    if (next === historyRef.current) return;
    historyRef.current = next;
    setHistory(next);
    setHistoryDismissed(true);
    setHistoryFocusRequest((value) => value + 1);
    if (status === 'unknown') setStatus('');
  }
  const protectedWork = () => {
    const value = work.current;
    return (
      !!lifetime.current &&
      value.ready &&
      !value.created &&
      !!(value.busy || value.attempt || value.operatorId.trim() || value.handle.trim())
    );
  };
  function retire(cached = false, synchronous = true) {
    const previous = work.current;
    lifetime.current = null;
    lifetimeController.current?.abort();
    lifetimeController.current = null;
    caller.current = null;
    lock.current = false;
    const saved = restoreAutomatedAttempt();
    work.current = {
      ...work.current,
      attempt: saved && saved !== 'invalid' ? saved : null,
    };
    discardAutomatedReview(previous.attempt);
    const clear = () => {
      const previousHistory = historyRef.current;
      const sameSavedAttempt =
        !!previous.attempt &&
        saved !== 'invalid' &&
        !!saved &&
        saved.accountId === previous.attempt.accountId &&
        saved.operationKey === previous.attempt.operationKey &&
        JSON.stringify(saved.operation) === JSON.stringify(previous.attempt.operation) &&
        JSON.stringify(saved.operator) === JSON.stringify(previous.attempt.operator);
      if (possiblySent(previous.attempt) || (sameSavedAttempt && possiblySent(saved)))
        noteStoredContinuation(sameSavedAttempt && possiblySent(saved) ? saved : previous.attempt);
      else if (previous.attempt || previous.draft || previous.operatorId.trim() || previous.handle.trim())
        noteFact('interrupted');
      if (cached && historyRef.current === previousHistory && (historyRef.current.length > 0 || historyDismissed))
        setHistoryFocusRequest((value) => value + 1);
      work.current = {
        accountId: '',
        attempt: null,
        draft: null,
        page: null,
        ready: false,
        created: '',
        busy: false,
        operatorId: '',
        handle: '',
        email: '',
        password: '',
      };
      setAccountId('');
      setOperatorId('');
      setManualOperator(false);
      setHandle('');
      setPage(null);
      setAttempt(null);
      setDraft(null);
      setConfirmed(false);
      setBusy(false);
      setReady(false);
      setStatus('');
      setErrors({ operator: false, handle: false });
      setReauth(false);
      factor.clear();
      setEmail('');
      setPassword('');
      setCreated('');
      setRetired(cached);
    };
    if (synchronous) flushSync(clear);
    else clear();
  }
  const retireForDeparture = () => retire(true, true);
  function revoked(kind: string) {
    retire(false, true);
    setStatus(kind);
  }
  async function validateCaller(signal?: AbortSignal) {
    const current = lifetime.current;
    if (!current || !caller.current) return;
    const session = await loadManagementSession(signal);
    if (lifetime.current !== current) return;
    if (session.kind !== 'ready' || !sameCaller(caller.current, session))
      revoked(
        session.kind === 'signed-out' ? 'signed-out' : session.kind === 'unavailable' ? 'unavailable' : 'refused',
      );
  }
  async function blockFreshCreation(session: Session, current: object, status: 'blocked' | 'refused') {
    const read = await loadAutomatedCreationPage(session.accountId, null);
    if (lifetime.current !== current) return;
    if (read.kind !== 'ready' || read.page.readiness === 'refused') {
      revoked(read.kind === 'ready' ? 'refused' : read.kind);
      return;
    }
    await validateCaller();
    if (lifetime.current !== current) return;
    retire(false, true);
    setStatus(status);
  }
  useLayoutEffect(() => {
    const current = {};
    const controller = new AbortController();
    focusAfterRead.current = reload > 0;
    lifetime.current = current;
    lifetimeController.current = controller;
    caller.current = null;
    lock.current = false;
    setBusy(false);
    setReady(false);
    setRetired(false);
    setStatus('');
    setConfirmed(false);
    setReauth(false);
    factor.clear();
    setPage(null);
    setDraft(null);
    setErrors({ operator: false, handle: false });
    setPassword('');
    setCreated('');
    setAccountId('');
    setAttempt(null);
    setOperatorId('');
    setManualOperator(false);
    setHandle('');
    setEmail('');
    const onPageHide = () => retire(true, true);
    const onFocus = () => void validateCaller();
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setReload((value) => value + 1);
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', restore);
    void (async () => {
      const saved = restoreAutomatedAttempt();
      work.current = {
        ...work.current,
        attempt: saved && saved !== 'invalid' ? saved : null,
      };
      noteStoredContinuation(saved);
      const session = initial && reload === 0 ? initial : await loadManagementSession();
      if (lifetime.current !== current) return;
      if (session.kind !== 'ready') {
        setStatus(session.kind);
        return;
      }
      const currentSaved = restoreAutomatedAttempt();
      caller.current = session;
      setAccountId(session.accountId);
      if (
        currentSaved === 'invalid' ||
        (currentSaved && currentSaved.accountId !== session.accountId) ||
        JSON.stringify(currentSaved) !== JSON.stringify(saved)
      ) {
        await blockFreshCreation(session, current, unresolvedUnknown.current ? 'blocked' : 'refused');
        return;
      }
      // Every visit, including restoration, starts with native page advice. It has no command effect.
      const read = await loadAutomatedCreationPage(session.accountId, currentSaved?.operator.id ?? linked);
      if (lifetime.current !== current) return;
      if (JSON.stringify(restoreAutomatedAttempt()) !== JSON.stringify(currentSaved)) {
        revoked('refused');
        return;
      }
      if (read.kind !== 'ready') {
        revoked(read.kind);
        return;
      }
      if (read.page.readiness === 'refused') {
        revoked('refused');
        return;
      }
      await validateCaller();
      if (lifetime.current !== current) return;
      if (unresolvedUnknown.current && !currentSaved) {
        retire(false, true);
        setStatus('blocked');
        return;
      }
      setPage(read.page);
      setAttempt(currentSaved);
      setReauth(!!currentSaved && read.page.readiness === 'authentication-needed');
      setStatus(
        read.page.readiness === 'authentication-needed'
          ? 'step-up'
          : currentSaved?.submitted && (unresolvedUnknown.current || !acknowledgedSeen.current)
            ? 'unknown'
            : '',
      );
      setReady(true);
    })();
    return () => {
      retire(false, false);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', restore);
    };
  }, [initial, reload, linked]);
  useLayoutEffect(() => {
    if (status) feedback.current?.focus();
  }, [status]);
  useLayoutEffect(() => {
    if (attempt || draft) confirmation.current?.focus();
  }, [attempt, draft]);
  useLayoutEffect(() => {
    if (!ready || !focusAfterRead.current) return;
    focusAfterRead.current = false;
    if (!attempt && !draft) document.getElementById('automated-first-operator')?.focus();
  }, [attempt, draft, ready]);

  // Approval references may change; the exact parties, key and business body cannot.
  function currentWork(): RouteWork {
    const current = lifetime.current;
    const signal = lifetimeController.current?.signal;
    const binding = () => {
      const saved = restoreAutomatedAttempt();
      return saved && saved !== 'invalid'
        ? JSON.stringify({ ...saved, reference: undefined, submitted: undefined })
        : saved;
    };
    const saved = binding();
    return {
      ...(signal ? { signal } : {}),
      isCurrent: () => {
        if (current === null || lifetime.current !== current) return false;
        if (binding() !== saved) {
          revoked('refused');
          return false;
        }
        return true;
      },
    };
  }
  async function observe(selection: Draft, current: RouteWork) {
    const read = await loadAutomatedCreationPage(selection.accountId, selection.operatorId);
    if (!current.isCurrent()) return;
    await validateCaller();
    if (!current.isCurrent()) return;
    if (read.kind !== 'ready') {
      revoked(read.kind);
      return;
    }
    setPage(read.page);
    setConfirmed(false);
    if (read.page.readiness === 'authentication-needed') {
      setDraft(Object.freeze(selection));
      setReauth(true);
      setStatus('step-up');
      return;
    }
    if (read.page.readiness !== 'review' || !read.page.operator) {
      revoked('refused');
      return;
    }
    const next = attempt ?? createAutomatedAttempt(selection.accountId, read.page.operator, selection.handle);
    if (!next || !saveAutomatedAttempt(next)) {
      setStatus('unavailable');
      return;
    }
    setAttempt(next);
    setDraft(null);
    setReauth(false);
    setStatus(next.submitted ? 'unknown' : '');
  }
  async function review(event: FormEvent) {
    event.preventDefault();
    if (!lifetime.current || !ready || lock.current || attempt || draft) return;
    const normalized = normalizeSignupHandle(handle);
    const invalid = { operator: !automatedId(operatorId.trim()), handle: !normalized };
    setErrors(invalid);
    if (invalid.operator || invalid.handle) {
      const target = document.getElementById(
        invalid.operator ? (operatorId.trim() ? 'automated-operator' : 'automated-first-operator') : 'automated-handle',
      );
      const alternate = target?.closest('details');
      if (alternate) alternate.open = true;
      target?.focus();
      return;
    }
    // Keep entered text in the mounted form and normalize only the reviewed selection.
    const selection = Object.freeze({ accountId, operatorId: operatorId.trim(), handle: normalized! });
    // Ordinary sessions can authenticate before any privileged selected-operator read.
    if (page?.readiness === 'authentication-needed') {
      setDraft(selection);
      setReauth(true);
      setStatus('step-up');
      return;
    }
    const currentWorkToken = currentWork();
    const current = lifetime.current;
    lock.current = true;
    setBusy(true);
    setStatus('');
    try {
      await observe(selection, currentWorkToken);
    } finally {
      if (lifetime.current === current) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  const canChange =
    attempt && page?.readiness === 'review' && !reauth && !possiblySent(attempt) && !unresolvedUnknown.current;
  function changeDetails() {
    if (!canChange || !attempt || !lifetime.current || lock.current || work.current.attempt !== attempt) return;
    // A submitted marker can arrive without changing the operation key.
    const saved = restoreAutomatedAttempt();
    if (JSON.stringify(saved) !== JSON.stringify(attempt)) {
      revoked(possiblySent(saved) ? 'blocked' : 'unavailable');
      return;
    }
    discardAutomatedReview(attempt);
    if (restoreAutomatedAttempt() !== null) {
      revoked('unavailable');
      return;
    }
    const selected = operatorId || attempt.operation.operatorAccountId;
    setManualOperator(manualOperator || (selected !== linked && selected !== accountId));
    setOperatorId(selected);
    setHandle(handle || attempt.operation.handle);
    setConfirmed(false);
    setStatus('');
    setAttempt(null);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!lifetime.current || lock.current || !attempt || !confirmed || reauth || page?.readiness !== 'review') return;
    const currentWorkToken = currentWork();
    lock.current = true;
    setBusy(true);
    setStatus('');
    setConfirmed(false);
    try {
      await validateCaller(currentWorkToken.signal);
      if (!currentWorkToken.isCurrent()) return;
      const result = await submitAutomatedAttempt(attempt, currentWorkToken.isCurrent, currentWorkToken.signal);
      if (!currentWorkToken.isCurrent()) return;
      if (result.kind === 'complete') {
        uncertaintySeen.current = true;
        noteFact('acknowledged');
      } else {
        noteStoredContinuation(attempt);
        if (result.kind === 'unknown') {
          uncertaintySeen.current = true;
          noteFact('unknown');
        }
      }
      if (!currentWorkToken.isCurrent()) return;
      await validateCaller(currentWorkToken.signal);
      if (!currentWorkToken.isCurrent()) return;
      const saved = restoreAutomatedAttempt();
      if (saved && saved !== 'invalid') setAttempt(saved);
      if (result.kind === 'complete') setCreated(result.accountId);
      else if (result.kind === 'refused') revoked('refused');
      else {
        setStatus(result.kind);
        setReauth(result.kind === 'step-up');
      }
    } finally {
      if (currentWorkToken.isCurrent()) {
        lock.current = false;
        setBusy(false);
        setPassword('');
      }
    }
  }
  function authenticate(event: FormEvent) {
    event.preventDefault();
    if (email && password) void runAuthentication({ email, password });
  }
  async function runAuthentication(proof: InlineAuthenticationProof) {
    const selection = attempt
      ? {
          accountId: attempt.accountId,
          operatorId: attempt.operation.operatorAccountId,
          handle: attempt.operation.handle,
        }
      : draft;
    if (!reauth || !lifetime.current || lock.current || !selection || !factor.admits(proof)) return;
    const currentWorkToken = currentWork();
    const current = lifetime.current;
    lock.current = true;
    setBusy(true);
    setConfirmed(false);
    setStatus('');
    work.current = { ...work.current, email: '', password: '' };
    setPassword('');
    setEmail('');
    try {
      const result = await reauthenticateAutomated(
        selection.accountId,
        proof,
        currentWorkToken.isCurrent,
        currentWorkToken.signal,
      );
      if (!currentWorkToken.isCurrent()) return;
      if (result?.kind === 'factor' || result?.kind === 'factor-error') {
        factor.observe(result);
        return;
      }
      factor.clear();
      if (result) {
        if (result.kind === 'refused') revoked('refused');
        else setStatus(result.kind);
        return;
      }
      const session = await loadManagementSession(currentWorkToken.signal);
      if (!currentWorkToken.isCurrent()) return;
      if (session.kind !== 'ready' || session.accountId !== selection.accountId) {
        revoked('refused');
        return;
      }
      // This explicit authentication alone may replace the admitted session binding.
      caller.current = session;
      await observe(selection, currentWorkToken);
    } finally {
      if (lifetime.current === current) {
        lock.current = false;
        setBusy(false);
        setPassword('');
      }
    }
  }
  const selection = attempt
    ? {
        accountId: attempt.accountId,
        operatorId: attempt.operation.operatorAccountId,
        handle: attempt.operation.handle,
      }
    : draft;
  const selectedOperator = page?.operator && page.operator.id === selection?.operatorId ? page.operator : null;
  const personal = selection?.operatorId === accountId;
  return (
    <AuthPage heading={m.auth_automated_heading()}>
      {router && !retired ? (
        <AuthValidatedDeparture
          hasWork={protectedWork}
          validate={validateCaller}
          retire={retireForDeparture}
          title={m.auth_automated_departure()}
          description={m.auth_account_operation_leave_notice()}
          stayLabel={m.auth_automated_stay()}
          leaveLabel={m.auth_automated_leave()}
        />
      ) : null}
      {retired ? (
        <div className="mt-6 space-y-5">
          <AutomatedCreationReturnView
            history={history}
            dismissed={historyDismissed}
            focusRequest={historyFocusRequest}
            onDismiss={dismissHistory}
          />
          <CreationExits />
        </div>
      ) : (
        <div className="mt-6 space-y-5" aria-busy={busy}>
          <AutomatedCreationReturnView
            history={history}
            dismissed={historyDismissed}
            focusRequest={historyFocusRequest}
            onDismiss={dismissHistory}
          />
          {busy ? (
            <p role="status" aria-live="polite">
              {m.auth_automated_pending()}
            </p>
          ) : null}
          {status ? (
            <ErrorAlert ref={feedback} tabIndex={-1}>
              {notice(status)}
            </ErrorAlert>
          ) : null}
          {!ready ? (
            <div className="space-y-3">
              {!status ? <p role="status">{m.auth_inventory_loading()}</p> : null}
              {status ? (
                <AuthActions>
                  {status === 'signed-out' ? (
                    <a className={authLinkClass('outline')} href="/login">
                      {m.auth_security_sign_in()}
                    </a>
                  ) : null}
                  <Button
                    type="button"
                    onClick={() => {
                      setRetired(false);
                      setReload((value) => value + 1);
                    }}
                  >
                    {m.auth_account_delete_retry()}
                  </Button>
                </AuthActions>
              ) : null}
              <CreationExits />
            </div>
          ) : created ? (
            <div role="status" className="space-y-3">
              <dl id="automated-result" className="divide-y">
                <OperatedIdentity
                  role="subject"
                  peers={[created, selection?.operatorId ?? '']}
                  label={m.auth_automated_created()}
                  id={created}
                >
                  <strong>@{selection?.handle}</strong>
                </OperatedIdentity>
                <OperatedIdentity
                  role="operator"
                  peers={[created]}
                  label={m.auth_automated_operator()}
                  id={selection?.operatorId}
                >
                  <OperatorName operator={selectedOperator} personal={personal} />
                </OperatedIdentity>
              </dl>
              {selection && (
                <PublisherKeys subjectId={created} operatorId={selection.operatorId} accountId={selection.accountId} />
              )}
              <CreationExits />
            </div>
          ) : !selection ? (
            <form noValidate onSubmit={(event) => void review(event)} className="space-y-4">
              <p className="text-sm leading-relaxed">{m.auth_home_automated_description()}</p>
              <OperatorChoice
                accountId={accountId}
                linked={linked}
                operator={page?.operator ?? null}
                selected={operatorId}
                busy={busy}
                invalid={errors.operator}
                manual={manualOperator}
                choose={(value, manual) => {
                  if (lock.current || !lifetime.current) return;
                  work.current = { ...work.current, operatorId: value };
                  setManualOperator(manual);
                  setOperatorId(value);
                  setErrors((previous) => ({ ...previous, operator: false }));
                }}
              />
              <Field data-invalid={errors.handle || undefined}>
                <FieldLabel htmlFor="automated-handle">{m.auth_automated_handle()}</FieldLabel>
                <Input
                  id="automated-handle"
                  value={handle}
                  required
                  disabled={busy}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={errors.handle}
                  aria-describedby={errors.handle ? 'automated-handle-error' : 'automated-handle-help'}
                  onChange={(event) => {
                    work.current = { ...work.current, handle: event.target.value };
                    setHandle(event.target.value);
                    setErrors((value) => ({ ...value, handle: false }));
                  }}
                />
                {errors.handle ? (
                  <p id="automated-handle-error" className="text-sm">
                    {m.auth_signup_handle_invalid()}
                  </p>
                ) : (
                  <p id="automated-handle-help" className="text-sm text-muted-foreground">
                    {m.auth_signup_handle_requirement({
                      minimum: page!.handleRules.minLength,
                      maximum: page!.handleRules.maxLength,
                    })}
                  </p>
                )}
              </Field>
              <Button type="submit" disabled={busy}>
                {page?.action === 'authenticate' ? m.auth_members_reauthenticate() : m.auth_automated_review()}
              </Button>
            </form>
          ) : (
            <section className="space-y-4" aria-labelledby="automated-confirmation">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  className="text-lg font-semibold outline-offset-4"
                  id="automated-confirmation"
                  ref={confirmation}
                  tabIndex={-1}
                >
                  {m.auth_automated_confirm_heading()}
                </h2>
                {canChange && (
                  <Button type="button" variant="outline" onClick={changeDetails} disabled={busy}>
                    {m.auth_automated_change()}
                  </Button>
                )}
              </div>
              <dl className="divide-y">
                <OperatedIdentity role="subject" label={m.auth_admin_automated()}>
                  <bdi dir="ltr" className="text-base font-semibold">
                    @{selection.handle}
                  </bdi>
                </OperatedIdentity>
                <OperatedIdentity
                  role="operator"
                  peers={[selection.accountId]}
                  label={m.auth_automated_operator()}
                  id={selection.operatorId}
                >
                  <OperatorName operator={selectedOperator} personal={personal} />
                </OperatedIdentity>
                {!personal && (
                  <OperatedIdentity
                    role="human"
                    peers={[selection.operatorId]}
                    label={m.auth_account_identity_heading()}
                    id={selection.accountId}
                  />
                )}
              </dl>
              <p className="text-sm leading-relaxed">{m.auth_automated_responsibility()}</p>
              {reauth && factor.challenge ? (
                <AuthenticatorChallengeView
                  pending={busy}
                  message={factor.message}
                  onCancel={factor.clear}
                  onSubmit={(method, code) => {
                    if (factor.challenge) void runAuthentication({ challenge: factor.challenge, method, code });
                  }}
                />
              ) : reauth ? (
                <form onSubmit={authenticate} className="space-y-4">
                  {factor.message ? <ErrorAlert>{factor.message}</ErrorAlert> : null}
                  <PasswordSignInFields
                    email={{
                      id: 'automated-email',
                      disabled: busy,
                      value: email,
                      onChange: (event) => {
                        work.current = { ...work.current, email: event.target.value };
                        setEmail(event.target.value);
                      },
                    }}
                    password={{
                      id: 'automated-password',
                      disabled: busy,
                      value: password,
                      onChange: (event) => {
                        work.current = { ...work.current, password: event.target.value };
                        setPassword(event.target.value);
                      },
                    }}
                  />
                  <Button type="submit" disabled={busy}>
                    {m.auth_members_reauthenticate()}
                  </Button>
                </form>
              ) : (
                <form onSubmit={(event) => void submit(event)} className="space-y-4">
                  <label className="flex min-h-11 items-start gap-3 text-sm leading-relaxed">
                    <input
                      id="automated-confirm"
                      className="mt-1 size-4 shrink-0"
                      type="checkbox"
                      checked={confirmed}
                      disabled={busy}
                      onChange={(event) => setConfirmed(event.target.checked)}
                    />
                    {m.auth_automated_confirm_check()}
                  </label>
                  <Button type="submit" disabled={busy || !confirmed} aria-busy={busy}>
                    {m.auth_automated_submit()}
                  </Button>
                </form>
              )}
            </section>
          )}
        </div>
      )}
    </AuthPage>
  );
}
