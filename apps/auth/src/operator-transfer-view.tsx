import { AuthIdentifier } from './auth-identifier';
import { PrivateAccount, AccountIdentifier } from './private-account';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { flushSync } from 'react-dom';
import { rememberTransferReturn, type TransferReturnEntry } from './operator-transfer-return';
import { OperatorTransferReturnView } from './operator-transfer-return-view';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { AuthButton as Button } from './button';
import { AuthPage } from './frame';
import { AuthValidatedDeparture } from './auth-native-departure-dialog';
import { ErrorAlert } from './alert';
import { PasswordSignInFields } from './password-sign-in-fields';
import { AuthenticatorChallengeView } from './authenticator-challenge-view';
import { useInlineAuthenticator } from './inline-authenticator';
import type { InlineAuthenticationProof } from './inline-reauthentication';
import { loadAccountSession, type AccountSessionResult } from './account-operations';
import { m } from './paraglide/messages.js';
import {
  downloadTransferHandoff,
  readTransferHandoff,
  type HandoffError,
  type HandoffKind,
} from './operator-transfer-handoff';
import {
  parseTransferRequest,
  isTransferFailure,
  pageFailure,
  prepareTransfer,
  readOperatorRelation,
  readOperatorTransferPage,
  reauthenticateTransfer,
  refreshTransferAdvice,
  reviewDestinationTransfer,
  restoreTransferAttempt,
  sameRelation,
  storeTransferAttempt,
  submitTransferAttempt,
  type OperatorRelation,
  type TransferAttempt,
  type TransferFailure,
  type TransferResult,
} from './operator-transfer';
import {
  confirmsTransferReadback,
  readTransferRecovery,
  retainsTransferWork,
  transferRecoveryKind,
  type TransferRecoveryKind,
} from './operator-transfer-recovery';
import { OperatorTransferRecoveryView } from './operator-transfer-recovery-view';

function errorMessage(result: TransferFailure): string {
  switch (result.reason) {
    case 'account-changed':
      return m.auth_transfer_account_changed();
    case 'conflict':
      return m.auth_transfer_conflict();
    case 'denied':
      return m.auth_transfer_denied();
    case 'uncertain':
      return m.auth_transfer_uncertain();
    case 'step-up':
      return m.auth_transfer_step_up();
    case 'invalid':
      return m.auth_transfer_invalid();
    default:
      return m.auth_transfer_unavailable();
  }
}

function TransferDiagnostics({ failure }: { failure: TransferFailure }) {
  if (!failure.status) return null;
  return (
    <details>
      <NativeDisclosureSummary className="auth-disclosure">
        {m.auth_transfer_handoff_diagnostics()}
      </NativeDisclosureSummary>
      {failure.status}
      {failure.code && /^[a-z][a-z0-9_]{0,79}$/.test(failure.code) ? ` · ${failure.code}` : ''}
    </details>
  );
}

function fileError(reason: HandoffError): string {
  switch (reason) {
    case 'one-file':
      return m.auth_transfer_handoff_one_file();
    case 'too-large':
      return m.auth_transfer_handoff_too_large();
    case 'unreadable':
      return m.auth_transfer_handoff_unreadable();
    case 'invalid-request':
      return m.auth_transfer_handoff_invalid_request();
    case 'invalid-acceptance':
      return m.auth_transfer_handoff_invalid_acceptance();
  }
}

export function OperatorTransferPage({
  initial,
  selectedSubject = '',
}: { initial?: AccountSessionResult; selectedSubject?: string } = {}) {
  const router = useRouter({ warn: false });
  const [reload, setReload] = useState(0);
  const [history, setHistory] = useState<TransferReturnEntry[]>([]);
  const unresolvedSource = useRef(false);
  const historyRef = useRef<TransferReturnEntry[]>([]);
  const historyFocus = useRef<HTMLHeadingElement>(null);
  function remember(kind: TransferRecoveryKind, localOutcome = false) {
    if (kind === 'source-unknown') unresolvedSource.current = true;
    const next = rememberTransferReturn(historyRef.current, kind, localOutcome);
    if (next !== historyRef.current) {
      historyRef.current = next;
      setHistory(next);
    }
  }
  const [session, setSession] = useState<AccountSessionResult | null>(null);
  const [attempt, setAttempt] = useState<TransferAttempt | null>(null);
  const [subject, setSubject] = useState(selectedSubject);
  const [destination, setDestination] = useState('');
  const [requestText, setRequestText] = useState('');
  const [acceptance, setAcceptance] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<TransferResult | null>(null);
  const [current, setCurrent] = useState<OperatorRelation | null>(null);
  const [needsProof, setNeedsProof] = useState(false);
  const factor = useInlineAuthenticator(needsProof);
  const [nativeAdvice, setNativeAdvice] = useState<'source' | 'destination' | null>(null);
  const [reconfirmed, setReconfirmed] = useState(false);
  const [invalidContinuation, setInvalidContinuation] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fileFeedback, setFileFeedback] = useState<{ error: boolean; text: string; local?: boolean } | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [nativeReady, setNativeReady] = useState(false);
  const [attemptReviewed, setAttemptReviewed] = useState(false);
  const [recovery, setRecovery] = useState<TransferRecoveryKind>('none');
  const [recoveryReviewed, setRecoveryReviewed] = useState(false);
  const [readRecovery, setReadRecovery] = useState(false);
  const retryRead = useRef<(() => Promise<TransferFailure | void>) | null>(null);
  const view = useRef(0);
  const fileRead = useRef(0);
  const liveAttempt = useRef<TransferAttempt | null>(null);
  const busy = useRef(false);
  const confirmInput = useRef<HTMLInputElement>(null);
  const focusConfirmation = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const notice = useRef<HTMLDivElement>(null);

  const retired = useRef(false);
  const lifetime = useRef(new AbortController());
  const recoveryKind = useRef<TransferRecoveryKind>('none');
  // Only a review created here is known to be unsent. Restored commands may be unresolved.
  const unsent = useRef<TransferAttempt | null>(null);
  const state = useRef({
    session,
    result,
    attempt,
    subject,
    destination,
    requestText,
    acceptance,
    invalidContinuation,
    needsProof,
    nativeReady,
    recovery,
  });
  state.current = {
    session,
    result,
    attempt,
    subject,
    destination,
    requestText,
    acceptance,
    invalidContinuation,
    needsProof,
    nativeReady,
    recovery,
  };
  function showRecovery(value: TransferRecoveryKind) {
    recoveryKind.current = value;
    setRecovery(value);
  }
  function updateRecovery(value: TransferRecoveryKind, localOutcome = false) {
    showRecovery(value);
    remember(value, localOutcome);
  }
  const protectedWork = () => {
    const value = state.current;
    if (unresolvedSource.current) return true;
    if (value.result?.kind === 'acknowledged' && value.result.readback.kind === 'current') return false;
    if (retainsTransferWork(recoveryKind.current)) return true;
    if (retired.current || value.invalidContinuation || value.needsProof || value.session?.kind !== 'ready')
      return false;
    if (
      value.result?.kind === 'current' ||
      (value.result?.kind === 'acknowledged' && value.result.readback.kind === 'current')
    )
      return false;
    return Boolean(
      value.attempt ||
      value.subject.trim() ||
      value.destination.trim() ||
      value.requestText.trim() ||
      value.acceptance.trim(),
    );
  };
  function retire(synchronous = true) {
    if (retired.current) return;
    retired.current = true;
    lifetime.current.abort();
    view.current++;
    fileRead.current++;
    const discardUnsent = unsent.current && JSON.stringify(restoreTransferAttempt()) === JSON.stringify(unsent.current);
    const currentAttempt = liveAttempt.current ?? state.current.attempt;
    const inferred = transferRecoveryKind(currentAttempt, state.current.result);
    const retained = discardUnsent
      ? 'none'
      : inferred !== 'none' || currentAttempt || state.current.result
        ? inferred
        : recoveryKind.current;
    // Never remove a command that may have reached native, or another view's saved work.
    if (unsent.current && JSON.stringify(restoreTransferAttempt()) === JSON.stringify(unsent.current)) {
      try {
        window.sessionStorage.removeItem('rezics.operator-transfer.attempt');
      } catch {
        /* Recovery remains saved. */
      }
    }
    unsent.current = null;
    liveAttempt.current = null;
    busy.current = false;
    retryRead.current = null;
    const clear = () => {
      updateRecovery(retained);
      if (discardUnsent) {
        const next = rememberTransferReturn(historyRef.current, 'review', true);
        historyRef.current = next;
        setHistory(next);
      }
      setSession(null);
      setAttempt(null);
      setResult(null);
      setCurrent(null);
      setNativeReady(false);
      setAttemptReviewed(false);
      setRecoveryReviewed(false);
      setConfirmed(false);
      setPending(false);
      setSubject('');
      setDestination('');
      setRequestText('');
      setAcceptance('');
      factor.clear();
      setPassword('');
      setEmail('');
      setFileFeedback(null);
      setNativeAdvice(null);
      setUncertain(false);
      setReconfirmed(false);
      setReadRecovery(false);
    };
    if (synchronous) {
      flushSync(clear);
      (historyFocus.current ?? notice.current)?.focus();
    } else clear();
  }
  async function validateCaller() {
    const started = view.current;
    const owner = state.current.session;
    if (retired.current || busy.current || owner?.kind !== 'ready') return;
    setConfirmed(false);
    setRecoveryReviewed(false);
    setNativeAdvice(null);
    const caller = await loadAccountSession(lifetime.current.signal);
    if (started !== view.current) return;
    if (caller.kind === 'failure') {
      offerReadRetry(() => validateCaller());
      return;
    }
    if (caller.kind === 'signed-out' || (caller.kind === 'ready' && caller.accountId !== owner.accountId)) {
      retire();
      setSession(caller);
      setNativeReady(false);
      setNeedsProof(false);
      setInvalidContinuation(true);
      setResult({ kind: 'failure', reason: 'account-changed' });
      return;
    }
    if (caller.kind !== 'ready') return;
    const readiness = await readOperatorTransferPage({ kind: 'readiness' }, owner.accountId, lifetime.current.signal);
    if (started !== view.current) return;
    if (isTransferFailure(readiness)) {
      if (readiness.reason === 'unavailable') offerReadRetry(() => validateCaller());
      else showFailure(readiness);
      return;
    }
    if (readiness.viewer.kind !== 'ready') {
      retire();
      setSession(caller);
      setNativeReady(false);
      setNeedsProof(readiness.viewer.kind === 'authentication-required');
      setInvalidContinuation(readiness.viewer.kind === 'signed-out' || readiness.viewer.kind === 'refused');
      setResult({
        kind: 'failure',
        reason: readiness.viewer.kind === 'authentication-required' ? 'step-up' : 'denied',
      });
      return;
    }
    setSession(caller);
    setNativeReady(true);
  }
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setReload((value) => value + 1);
    };
    const hide = () => retire();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    window.addEventListener('focus', validateCaller);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('focus', validateCaller);
    };
  }, []);

  function clearImported() {
    fileRead.current++;
    setRequestText('');
    setAcceptance(liveAttempt.current?.acceptance ?? '');
    setFileFeedback(null);
    setConfirmed(false);
  }
  // Invalidate pending local reads before another session view can be installed.
  useLayoutEffect(() => {
    view.current++;
    retired.current = false;
    lifetime.current = new AbortController();
    unsent.current = null;
    busy.current = false;
    liveAttempt.current = null;
    clearImported();
    setSession(null);
    setAttempt(null);
    setResult(null);
    setCurrent(null);
    setNativeReady(false);
    setAttemptReviewed(false);
    updateRecovery('none');
    setRecoveryReviewed(false);
    setNativeAdvice(null);
    setReconfirmed(false);
    setInvalidContinuation(false);
    setNeedsProof(false);
    setUncertain(false);
    retryRead.current = null;
    setReadRecovery(false);
    setPending(false);
    setPassword('');
    setEmail('');
    setSubject(selectedSubject);
    setDestination('');
    return () => {
      retire(false);
    };
  }, [initial, reload, selectedSubject]);
  useEffect(() => {
    readPage(() => loadPageSession(reload === 0 ? initial : undefined, reload > 0));
  }, [initial, reload]);
  useLayoutEffect(() => {
    if (result || reconfirmed || readRecovery || (recovery !== 'none' && !nativeReady)) notice.current?.focus();
  }, [result, reconfirmed, readRecovery, recovery, nativeReady]);
  useLayoutEffect(() => {
    if (fileFeedback && !fileFeedback.local) notice.current?.focus();
  }, [fileFeedback]);

  useLayoutEffect(() => {
    if (history.length) historyFocus.current?.focus();
  }, [history]);

  async function loadPageSession(supplied?: AccountSessionResult, recover = false): Promise<TransferFailure | void> {
    const started = view.current;
    const value = await (supplied ?? loadAccountSession(lifetime.current.signal));
    if (started !== view.current) return;
    setSession(value);
    setNativeReady(false);
    const saved = restoreTransferAttempt();
    if (saved === 'invalid' || (!saved && unresolvedSource.current)) updateRecovery('unreadable');
    else if (saved) updateRecovery(transferRecoveryKind(saved));
    // An unavailable read says nothing about the saved attempt's owner.
    if (value.kind === 'failure') {
      offerReadRetry(() => loadPageSession(undefined, recover));
      return { kind: 'failure', reason: 'unavailable' };
    }
    if (saved === 'invalid') {
      setInvalidContinuation(true);
      setResult({ kind: 'failure', reason: 'invalid' });
      return { kind: 'failure', reason: 'invalid' };
    }
    if (saved && (value.kind !== 'ready' || saved.accountId !== value.accountId)) {
      retire();
      setSession(value);
      setInvalidContinuation(true);
      setResult({ kind: 'failure', reason: 'account-changed' });
      return { kind: 'failure', reason: 'account-changed' };
    }
    const readiness = await readOperatorTransferPage(
      { kind: 'readiness' },
      value.kind === 'ready' ? value.accountId : undefined,
      lifetime.current.signal,
    );
    if (started !== view.current) return;
    if (isTransferFailure(readiness)) {
      offerReadRetry(() => loadPageSession(undefined, recover));
      return readiness;
    }
    if (value.kind !== 'ready' || readiness.viewer.kind !== 'ready') {
      retire();
      setSession(value.kind === 'ready' && readiness.viewer.kind === 'signed-out' ? { kind: 'signed-out' } : value);
      setNativeReady(false);
      setNeedsProof(readiness.viewer.kind === 'authentication-required');
      setInvalidContinuation(readiness.viewer.kind === 'signed-out' || readiness.viewer.kind === 'refused');
      const reason = readiness.viewer.kind === 'authentication-required' ? 'step-up' : 'denied';
      setResult({ kind: 'failure', reason });
      return { kind: 'failure', reason };
    }
    setNativeReady(true);
    setNeedsProof(false);
    setInvalidContinuation(false);
    if (saved) {
      setRecoveryReviewed(false);
      if (recover && saved.phase !== 'approve') return reviewRecovery(saved);
      if (saved.phase === 'approve') {
        const advice = await refreshTransferAdvice(saved, lifetime.current.signal);
        if (
          started !== view.current ||
          retired.current ||
          JSON.stringify(restoreTransferAttempt()) !== JSON.stringify(saved)
        )
          return;
        if (advice) {
          showFailure(advice);
          if (advice.reason === 'unavailable') offerReadRetry(() => retryAttemptRead(saved));
        } else {
          exposeAttempt(saved);
          setNativeAdvice(saved.side);
        }
      }
    }
  }

  function offerReadRetry(action: () => Promise<TransferFailure | void>) {
    retryRead.current = action;
    setReadRecovery(true);
  }
  function readPage(action: () => Promise<TransferFailure | void>) {
    if (busy.current || retired.current) return;
    view.current++;
    const started = view.current;
    void perform(async () => {
      setConfirmed(false);
      setRecoveryReviewed(false);
      setNativeAdvice(null);
      setCurrent(null);
      setResult((value) => (value?.kind === 'failure' && value.reason === 'unavailable' ? null : value));
      const failure = await action();
      if (started !== view.current || !failure) return;
      showFailure(failure);
      if (failure.reason === 'unavailable' && !retryRead.current) offerReadRetry(action);
    });
  }
  function storedAttemptMatches(value: TransferAttempt): boolean {
    return JSON.stringify(restoreTransferAttempt()) === JSON.stringify(value);
  }
  function replacedAttemptFeedback() {
    setFileFeedback({ error: true, text: m.auth_transfer_handoff_preserved() });
  }
  function exposeAttempt(value: TransferAttempt) {
    liveAttempt.current = value;
    setAttempt(value);
    setAcceptance(value.acceptance ?? '');
    setAttemptReviewed(true);
    setReconfirmed(true);
  }
  // Observing the same saved command updates its status without reopening dismissed history.
  async function readCurrent(value: TransferAttempt) {
    const started = view.current;
    const stored = JSON.stringify(restoreTransferAttempt());
    if (stored !== JSON.stringify(value)) {
      replacedAttemptFeedback();
      return;
    }
    const relation = await readOperatorRelation(
      value.request.previous.subjectAccountId,
      value.accountId,
      lifetime.current.signal,
    );
    if (started !== view.current || retired.current) return;
    if (stored !== JSON.stringify(restoreTransferAttempt())) {
      replacedAttemptFeedback();
      return;
    }
    const acknowledged = value.side === 'source' && value.phase === 'readback';
    if (relation.kind !== 'ready') {
      if (acknowledged && ['account-changed', 'denied', 'step-up'].includes(relation.reason)) return relation;
      if (acknowledged) {
        const result: TransferResult = { kind: 'acknowledged', reference: value.reference!, readback: relation };
        setResult(result);
        showRecovery(transferRecoveryKind(value, result));
        if (relation.reason === 'unavailable') offerReadRetry(() => readCurrent(value));
        return;
      }
      return relation;
    }
    setCurrent(relation.relation);
    if (value.side === 'source' && value.phase === 'execute') {
      const exact = sameRelation(relation.relation, value.request);
      setRecoveryReviewed(exact);
      setNativeAdvice(exact ? 'source' : null);
      setUncertain(true);
      setResult({ kind: 'failure', reason: 'uncertain' });
      showRecovery('source-unknown');
    }
    if (acknowledged) {
      const confirmed = confirmsTransferReadback(value, relation.relation);
      const result: TransferResult = {
        kind: 'acknowledged',
        reference: value.reference!,
        readback: confirmed
          ? { kind: 'current', relation: relation.relation }
          : { kind: 'failure', reason: 'conflict' },
      };
      setResult(result);
      showRecovery(transferRecoveryKind(value, result));
    }
  }
  async function reviewRecovery(value: TransferAttempt): Promise<TransferFailure | void> {
    const started = view.current;
    const stored = JSON.stringify(restoreTransferAttempt());
    if (stored !== JSON.stringify(value)) {
      replacedAttemptFeedback();
      return;
    }
    const outcome = await readTransferRecovery(value, lifetime.current.signal);
    if (started !== view.current || retired.current) return;
    if (stored !== JSON.stringify(restoreTransferAttempt())) {
      replacedAttemptFeedback();
      return;
    }
    if (outcome.kind === 'failure') {
      if (value.side === 'source' && value.phase === 'readback' && outcome.reason === 'conflict')
        showRecovery('source-acknowledged-conflict');
      return outcome;
    }
    if (outcome.kind === 'relation') {
      setCurrent(outcome.relation);
      if (!state.current.attempt && !liveAttempt.current) exposeAttempt(value);
      if (value.side === 'source' && value.phase === 'execute') {
        const exact = sameRelation(outcome.relation, value.request);
        setRecoveryReviewed(exact);
        setNativeAdvice(exact ? 'source' : null);
        setUncertain(true);
        setResult({ kind: 'failure', reason: 'uncertain' });
        showRecovery('source-unknown');
      } else if (value.side === 'source' && value.phase === 'readback') {
        const confirmed = confirmsTransferReadback(value, outcome.relation);
        const result: TransferResult = {
          kind: 'acknowledged',
          reference: value.reference!,
          readback: confirmed
            ? { kind: 'current', relation: outcome.relation }
            : { kind: 'failure', reason: 'conflict' },
        };
        setResult(result);
        showRecovery(transferRecoveryKind(value, result));
      }
      return;
    }
    if (value.side === 'destination' && value.phase === 'accepted') {
      setResult({ kind: 'accepted', reference: value.reference! });
      showRecovery('destination-accepted');
    } else setNativeAdvice(value.side);
    if (!state.current.attempt && !liveAttempt.current) exposeAttempt(value);
  }
  async function reviewStoredRecovery(): Promise<TransferFailure | void> {
    const owner = state.current.session;
    if (owner?.kind !== 'ready' || !nativeReady || retired.current) return;
    const saved = restoreTransferAttempt();
    if (saved === 'invalid' || saved === null) {
      updateRecovery('unreadable');
      return { kind: 'failure', reason: 'invalid' };
    }
    if (saved.accountId !== owner.accountId) {
      updateRecovery(transferRecoveryKind(saved));
      return { kind: 'failure', reason: 'account-changed' };
    }
    const expected = recoveryKind.current;
    const actual = transferRecoveryKind(saved);
    const compatible =
      expected === actual ||
      (['source-acknowledged', 'source-acknowledged-conflict'].includes(expected) &&
        ['source-acknowledged', 'source-acknowledged-conflict'].includes(actual));
    if (!compatible) {
      updateRecovery('unreadable');
      return { kind: 'failure', reason: 'invalid' };
    }
    return reviewRecovery(saved);
  }

  async function perform(action: () => Promise<void>, allowRetired = false) {
    if (busy.current || (retired.current && !allowRetired)) return;
    busy.current = true;
    retryRead.current = null;
    const started = view.current;
    fileRead.current++;
    setPending(true);
    try {
      await action();
    } finally {
      if (started === view.current) {
        busy.current = false;
        setPending(false);
        if (!retryRead.current) setReadRecovery(false);
      }
    }
  }
  function showFailure(value: TransferFailure) {
    const currentAttempt = liveAttempt.current ?? state.current.attempt;
    const retained = transferRecoveryKind(currentAttempt, state.current.result);
    if (retained !== 'none') updateRecovery(retained);
    setNativeAdvice(null);
    if (value.reason === 'uncertain') setUncertain(true);
    if (['account-changed', 'step-up', 'denied'].includes(value.reason)) clearImported();
    if (value.reason === 'step-up') {
      setNeedsProof(true);
      setConfirmed(false);
    }
    if (value.reason === 'account-changed' || value.reason === 'denied' || value.reason === 'step-up') {
      retire();
      setNativeReady(false);
      if (value.reason !== 'step-up') setInvalidContinuation(true);
    }
    setResult(value);
  }
  useLayoutEffect(() => {
    if (attempt && unsent.current === attempt) reviewHeading.current?.focus();
  }, [attempt]);
  function install(value: TransferAttempt) {
    if (JSON.stringify(restoreTransferAttempt()) !== JSON.stringify(liveAttempt.current)) {
      setFileFeedback({ error: true, text: m.auth_transfer_handoff_preserved() });
      return;
    }
    if (!storeTransferAttempt(value)) {
      showFailure({ kind: 'failure', reason: 'unavailable' });
      return;
    }
    const locallyUnsent = !liveAttempt.current || unsent.current === liveAttempt.current;
    liveAttempt.current = value;
    unsent.current = locallyUnsent && value.phase === 'approve' && !value.reference ? value : null;
    clearImported();
    setAttempt(value);
    setAttemptReviewed(true);
    setResult(null);
    setCurrent(null);
    updateRecovery(transferRecoveryKind(value), true);
    setRecoveryReviewed(false);
    setNativeAdvice(null);
    setConfirmed(false);
  }
  function prepare(event: FormEvent) {
    event.preventDefault();
    if (
      session?.kind !== 'ready' ||
      !nativeReady ||
      needsProof ||
      invalidContinuation ||
      retired.current ||
      retainsTransferWork(recoveryKind.current) ||
      unresolvedSource.current ||
      attempt ||
      restoreTransferAttempt() !== null
    )
      return;
    readPage(async () => {
      const started = view.current;
      const value = await prepareTransfer(
        subject.trim(),
        destination.trim(),
        session.accountId,
        lifetime.current.signal,
      );
      if (started !== view.current) return;
      if ('kind' in value) {
        if (value.reason === 'unavailable')
          offerReadRetry(async () => {
            const reading = view.current;
            const relation = await readOperatorRelation(subject.trim(), session.accountId, lifetime.current.signal);
            if (reading !== view.current) return;
            if (relation.kind !== 'ready') return relation;
            setCurrent(relation.relation);
          });
        return value;
      } else {
        install({ accountId: session.accountId, request: value, side: 'source', phase: 'approve' });
        setNativeAdvice('source');
      }
    });
  }
  function review(event: FormEvent) {
    event.preventDefault();
    if (
      session?.kind !== 'ready' ||
      !nativeReady ||
      needsProof ||
      invalidContinuation ||
      retired.current ||
      retainsTransferWork(recoveryKind.current) ||
      unresolvedSource.current ||
      attempt ||
      restoreTransferAttempt() !== null
    )
      return;
    const request = parseTransferRequest(requestText);
    if (!request) {
      showFailure({ kind: 'failure', reason: 'invalid' });
      return;
    }
    reviewRequest(request);
  }
  function reviewRequest(request: TransferAttempt['request']) {
    if (
      session?.kind !== 'ready' ||
      !nativeReady ||
      needsProof ||
      invalidContinuation ||
      retired.current ||
      uncertain ||
      retainsTransferWork(recoveryKind.current) ||
      unresolvedSource.current
    )
      return;
    readPage(async () => {
      const started = view.current;
      const failure = await reviewDestinationTransfer(request, session.accountId, lifetime.current.signal);
      if (started !== view.current) return;
      if (failure) return failure;
      install({ accountId: session.accountId, request, side: 'destination', phase: 'approve' });
      setNativeAdvice('destination');
    });
  }
  function reviewAttempt() {
    if (!attempt || session?.kind !== 'ready' || !nativeReady || needsProof || invalidContinuation || retired.current)
      return;
    const selected = attempt;
    readPage(async () => {
      const started = view.current;
      const failure = await refreshTransferAdvice(selected, lifetime.current.signal);
      if (started !== view.current) return;
      if (!failure) {
        focusConfirmation.current = true;
        setNativeAdvice(selected.side);
      }
      return failure ?? undefined;
    });
  }
  useLayoutEffect(() => {
    if (!pending && focusConfirmation.current) {
      focusConfirmation.current = false;
      if (nativeAdvice) confirmInput.current?.focus();
    }
  }, [nativeAdvice, pending]);
  async function retryAttemptRead(value: TransferAttempt): Promise<TransferFailure | void> {
    if (value.phase === 'execute' || value.phase === 'readback') return readCurrent(value);
    if (value.phase === 'accepted') return reviewRecovery(value);
    const started = view.current;
    const failure = await refreshTransferAdvice(value, lifetime.current.signal);
    if (started !== view.current || retired.current) return;
    if (!failure && storedAttemptMatches(value)) {
      setNativeAdvice(value.side);
      if (!liveAttempt.current) exposeAttempt(value);
    } else if (!failure) replacedAttemptFeedback();
    return failure ?? undefined;
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (
      !attempt ||
      !confirmed ||
      (attempt.side === 'source' && !acceptance) ||
      !nativeReady ||
      needsProof ||
      invalidContinuation ||
      retired.current ||
      attempt.phase === 'readback' ||
      (attempt.phase === 'approve' && nativeAdvice !== attempt.side) ||
      (attempt.phase === 'execute' && (!recoveryReviewed || nativeAdvice !== 'source'))
    )
      return;
    if (!storedAttemptMatches(attempt)) {
      retire();
      return;
    }
    const started = view.current;
    let command = JSON.stringify(liveAttempt.current);
    void perform(async () => {
      const value = { ...attempt, ...(attempt.side === 'source' && attempt.phase === 'approve' ? { acceptance } : {}) };
      unsent.current = null;
      const outcome = await submitTransferAttempt(
        value,
        (next) => {
          if (started !== view.current || retired.current) return false;
          liveAttempt.current = { ...next };
          command = JSON.stringify(liveAttempt.current);
          if (next.phase === 'readback') remember('source-acknowledged');
          setAttempt(liveAttempt.current);
          return storeTransferAttempt(next);
        },
        () => started === view.current && !retired.current && JSON.stringify(liveAttempt.current) === command,
        lifetime.current.signal,
      );
      if (started !== view.current) return;
      if (!storedAttemptMatches(liveAttempt.current ?? value)) {
        // Preserve evidence in generic history, without exposing the replaced command.
        if (outcome.kind === 'acknowledged') remember('source-acknowledged');
        retire();
        return;
      }
      setConfirmed(false);
      if (outcome.kind === 'failure') {
        showFailure(outcome);
        // Read recovery never repeats approve/execute, even after an uncertain write.
        if (outcome.reason === 'unavailable') offerReadRetry(() => retryAttemptRead(liveAttempt.current ?? value));
      } else {
        setUncertain(false);
        setResult(outcome);
        setNativeAdvice(null);
        if (outcome.kind === 'current') setCurrent(outcome.relation);
        if (outcome.kind === 'acknowledged') {
          if (outcome.readback.kind === 'current') setCurrent(outcome.readback.relation);
          else if (['account-changed', 'denied', 'step-up'].includes(outcome.readback.reason)) {
            showFailure(outcome.readback);
          } else offerReadRetry(() => readCurrent(liveAttempt.current ?? value));
        }
        updateRecovery(transferRecoveryKind(liveAttempt.current ?? value, outcome), true);
      }
    });
  }
  function authenticate(event: FormEvent) {
    event.preventDefault();
    if (email && password) runAuthentication({ email, password });
  }
  function runAuthentication(proof: InlineAuthenticationProof) {
    if (!needsProof || invalidContinuation || !factor.admits(proof)) return;
    const started = view.current;
    void perform(async () => {
      // Explicit sign-in starts a new read lifetime after step-up retired the old one.
      // Native readiness and saved-command review remain locked until it completes.
      lifetime.current = new AbortController();
      retired.current = false;
      setPassword('');
      const caller = session?.kind === 'ready' ? session : await loadAccountSession(lifetime.current.signal);
      if (started !== view.current) return;
      if (caller.kind !== 'ready') {
        showFailure({ kind: 'failure', reason: 'account-changed' });
        return;
      }
      const outcome = await reauthenticateTransfer(
        caller.accountId,
        proof,
        () => started === view.current,
        lifetime.current.signal,
      );
      if (started !== view.current) return;
      if (outcome?.kind === 'factor' || outcome?.kind === 'factor-error') {
        factor.observe(outcome);
        return;
      }
      factor.clear();
      if (outcome) showFailure(outcome);
      else {
        const readiness = await readOperatorTransferPage(
          { kind: 'readiness' },
          caller.accountId,
          lifetime.current.signal,
        );
        if (started !== view.current) return;
        if (isTransferFailure(readiness)) {
          showFailure(readiness);
          return;
        }
        const authentication = pageFailure(readiness);
        if (authentication || readiness.viewer.kind !== 'ready') {
          showFailure(authentication ?? { kind: 'failure', reason: 'denied' });
          return;
        }
        const saved = restoreTransferAttempt();
        if (saved === 'invalid') {
          updateRecovery('unreadable');
          setInvalidContinuation(true);
          setNeedsProof(false);
          return;
        }
        if (saved && saved.accountId !== caller.accountId) {
          updateRecovery(transferRecoveryKind(saved));
          showFailure({ kind: 'failure', reason: 'account-changed' });
          return;
        }
        retired.current = false;
        lifetime.current = new AbortController();
        setSession(caller);
        setNativeReady(true);
        setNeedsProof(false);
        setInvalidContinuation(false);
        setReconfirmed(true);
        setConfirmed(false);
        setCurrent(null);
        setNativeAdvice(null);
        setResult(null);
        setUncertain(false);
        setAttemptReviewed(false);
        setRecoveryReviewed(false);
        if (saved) {
          if (!retainsTransferWork(recoveryKind.current)) updateRecovery(transferRecoveryKind(saved));
          setAttempt(null);
          setNativeAdvice(null);
          setRecoveryReviewed(false);
        } else if (!retainsTransferWork(recoveryKind.current)) {
          setResult(null);
        }
      }
    }, true);
  }

  const locked = pending || needsProof || invalidContinuation || !nativeReady || retired.current;
  const canDisclose =
    session?.kind === 'ready' && nativeReady && !needsProof && !invalidContinuation && !retired.current;
  const canDiscloseAttempt = canDisclose && attemptReviewed;
  const recoveryVisible =
    recovery !== 'none' && (!canDisclose || recovery !== 'saved-step' || !attemptReviewed || !attempt);
  const recoveryReadUnavailable =
    readRecovery ||
    (result?.kind === 'failure' && result.reason === 'unavailable') ||
    (result?.kind === 'acknowledged' && result.readback.kind === 'failure' && result.readback.reason === 'unavailable');
  const recoveryCanReview =
    recoveryVisible &&
    (retired.current ||
      recovery === 'unreadable' ||
      (!needsProof && !invalidContinuation && (canDisclose || Boolean(readRecovery && retryRead.current))));
  function restartRead() {
    if (busy.current) return;
    // A new read lifetime never reuses a retired callback or its private bindings.
    retired.current = false;
    lifetime.current = new AbortController();
    fileRead.current++;
    setInvalidContinuation(false);
    setNeedsProof(false);
    readPage(() => loadPageSession(undefined, true));
  }
  function reviewCurrentRecovery() {
    if (retired.current) restartRead();
    else if (recovery === 'unreadable') restartRead();
    else if (canDisclose && attempt) readPage(() => reviewRecovery(attempt));
    else if (canDisclose) readPage(() => reviewStoredRecovery());
    else if (retryRead.current) readPage(retryRead.current);
  }
  const acceptanceEditable =
    attempt?.side === 'source' &&
    attempt.phase === 'approve' &&
    !attempt.acceptance &&
    !attempt.reference &&
    !uncertain;
  async function importFile(files: File[], kind: HandoffKind) {
    if (locked || busy.current || session?.kind !== 'ready') return;
    if ((kind === 'request' && attempt) || (kind === 'acceptance' && !acceptanceEditable)) {
      setFileFeedback({ error: true, text: m.auth_transfer_handoff_preserved() });
      return;
    }
    const started = view.current;
    const reading = ++fileRead.current;
    const saved = JSON.stringify(restoreTransferAttempt());
    if (saved !== JSON.stringify(liveAttempt.current)) {
      setFileFeedback({ error: true, text: m.auth_transfer_handoff_preserved() });
      return;
    }
    // A replacement must never leave the previous file ready to submit.
    setConfirmed(false);
    setNativeAdvice(null);
    setFileFeedback(null);
    if (kind === 'request') setRequestText('');
    else setAcceptance('');
    const imported = await readTransferHandoff(files, kind);
    if (started !== view.current || reading !== fileRead.current) return;
    if (saved !== JSON.stringify(restoreTransferAttempt()) || (kind === 'request' && saved !== 'null')) {
      setFileFeedback({ error: true, text: m.auth_transfer_handoff_preserved() });
      return;
    }
    if (imported.kind === 'failure') {
      setFileFeedback({ local: true, error: true, text: fileError(imported.reason) });
      return;
    }
    if (imported.kind === 'request') setRequestText(imported.text);
    else setAcceptance(imported.text);
    setFileFeedback({
      local: true,
      error: false,
      text: kind === 'request' ? m.auth_transfer_handoff_request_loaded() : m.auth_transfer_handoff_acceptance_loaded(),
    });
  }
  function download(kind: HandoffKind) {
    if (locked || !attempt) return;
    const text = kind === 'request' ? JSON.stringify(attempt.request) : attempt.reference;
    if (!text || (kind === 'acceptance' && attempt.phase !== 'accepted')) return;
    const ok = downloadTransferHandoff(kind, text);
    setFileFeedback({
      error: !ok,
      text: ok ? m.auth_transfer_handoff_downloaded() : m.auth_transfer_handoff_download_failed(),
    });
  }
  function fileField(kind: HandoffKind) {
    const id = `transfer-${kind}-file`;
    return (
      <Field>
        <FieldLabel htmlFor={id}>
          {kind === 'request' ? m.auth_transfer_handoff_select_request() : m.auth_transfer_handoff_select_acceptance()}
        </FieldLabel>
        <Input
          id={id}
          type="file"
          disabled={locked || (kind === 'acceptance' && !acceptanceEditable)}
          aria-describedby="transfer-file-help transfer-file-feedback"
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            void importFile(files, kind);
          }}
        />
        <p className="text-sm leading-relaxed text-muted-foreground" id="transfer-file-help">
          {kind === 'request' ? m.auth_transfer_handoff_request_format() : m.auth_transfer_handoff_acceptance_format()}{' '}
          {m.auth_transfer_handoff_file_help()}
        </p>
        <div
          id="transfer-file-feedback"
          role={fileFeedback?.local && fileFeedback.error ? 'alert' : 'status'}
          className={
            fileFeedback?.error
              ? 'text-sm font-medium text-destructive empty:hidden'
              : 'text-sm font-medium empty:hidden'
          }
        >
          {fileFeedback?.local ? fileFeedback.text : null}
        </div>
      </Field>
    );
  }

  return (
    <AuthPage
      returnToSecurity
      showLeaveNotice={pending || Boolean(attempt) || recoveryVisible}
      heading={m.auth_transfer_heading()}
    >
      {router ? (
        <AuthValidatedDeparture
          hasWork={protectedWork}
          validate={validateCaller}
          retire={retire}
          focusFallback={() => notice.current?.focus()}
          title={m.auth_transfer_departure_heading()}
          description={
            <>
              <p>{m.auth_transfer_departure_description()}</p>
              <p>{m.auth_account_operation_leave_notice()}</p>
            </>
          }
        />
      ) : null}
      <div className="auth-login-form min-w-0 text-start wrap-anywhere [&_h2]:text-lg [&_h2]:font-semibold [&_dt]:text-sm [&_dt]:text-muted-foreground [&_dd]:font-mono [&_dd]:text-sm [&_dd]:font-medium [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal">
        <OperatorTransferReturnView
          entries={history}
          focusRef={historyFocus}
          onDismiss={() => {
            historyRef.current = [];
            setHistory([]);
            notice.current?.focus();
          }}
        />
        {!session ? <p role="status">{m.auth_inventory_loading()}</p> : null}
        {session?.kind === 'signed-out' ? (
          <p role="status">
            {m.auth_transfer_signed_out()} <a href="/login">{m.auth_security_sign_in()}</a>
          </p>
        ) : null}
        {session?.kind === 'failure' ? <ErrorAlert>{m.auth_transfer_unavailable()}</ErrorAlert> : null}
        {canDisclose ? (
          <PrivateAccount
            accountId={session.accountId}
            email={null}
            label={m.auth_account_identity_heading()}
            fallback={<AccountIdentifier accountId={session.accountId} />}
          />
        ) : null}
        <div
          className="space-y-3 empty:-my-2 rounded-lg outline-offset-4"
          id="transfer-notice"
          ref={notice}
          tabIndex={-1}
          aria-live="polite"
        >
          {fileFeedback && !fileFeedback.local ? (
            <div role={fileFeedback.error ? 'alert' : 'status'}>
              <p>{fileFeedback.text}</p>
            </div>
          ) : null}
          {reconfirmed && !recoveryVisible ? <p>{m.auth_transfer_reconfirm()}</p> : null}
          {pending && !recoveryVisible ? <p role="status">{m.auth_transfer_pending()}</p> : null}
          {recoveryVisible ? (
            <OperatorTransferRecoveryView
              kind={recovery}
              pending={pending}
              authorityRetired={retired.current}
              readUnavailable={recoveryReadUnavailable}
              observed={canDisclose && current !== null}
              canReview={recoveryCanReview}
              onReview={reviewCurrentRecovery}
            >
              {canDiscloseAttempt &&
              attempt?.side === 'destination' &&
              attempt.phase === 'accepted' &&
              attempt.reference ? (
                <>
                  <p>{m.auth_transfer_accepted()}</p>
                  <Button disabled={locked} onClick={() => download('acceptance')}>
                    {m.auth_transfer_handoff_download_acceptance()}
                  </Button>
                  <details>
                    <NativeDisclosureSummary className="auth-disclosure">
                      {m.auth_transfer_handoff_technical()}
                    </NativeDisclosureSummary>
                    <Field>
                      <FieldLabel htmlFor="transfer-accepted">{m.auth_transfer_acceptance()}</FieldLabel>
                      <Textarea id="transfer-accepted" value={attempt.reference} readOnly />
                    </Field>
                  </details>
                </>
              ) : null}
            </OperatorTransferRecoveryView>
          ) : null}
          {result?.kind === 'failure' ? (
            result.reason === 'uncertain' ? (
              <>
                {recovery !== 'source-unknown' ? <p role="alert">{m.auth_transfer_uncertain()}</p> : null}
                <TransferDiagnostics failure={result} />
              </>
            ) : (
              <ErrorAlert>
                {errorMessage(result)}
                <TransferDiagnostics failure={result} />
              </ErrorAlert>
            )
          ) : null}
          {readRecovery && !recoveryVisible ? (
            <Button
              disabled={pending}
              aria-busy={pending}
              onClick={() => {
                if (retired.current) {
                  restartRead();
                  return;
                }
                readPage(retryRead.current ?? (() => loadPageSession()));
              }}
            >
              {recovery === 'none' ? m.auth_account_delete_retry() : m.auth_transfer_recovery_retry()}
            </Button>
          ) : null}
          {canDisclose && result?.kind === 'current' ? <p>{m.auth_transfer_observed()}</p> : null}
          {canDiscloseAttempt && result?.kind === 'acknowledged' ? (
            <div role="status">
              <h2>{m.auth_transfer_acknowledged()}</h2>
              <details>
                <NativeDisclosureSummary className="auth-disclosure">
                  {m.auth_transfer_handoff_technical()}
                </NativeDisclosureSummary>
                <Field>
                  <FieldLabel htmlFor="transfer-acknowledgment">{m.auth_transfer_acceptance()}</FieldLabel>
                  <Textarea id="transfer-acknowledgment" value={result.reference} readOnly />
                </Field>
              </details>
              {result.readback.kind === 'current' ? <p>{m.auth_transfer_observed()}</p> : null}
            </div>
          ) : null}
        </div>
        {canDisclose && current ? (
          <div role="status" className="space-y-2 border-s-2 ps-4">
            <h2>{m.auth_transfer_current()}</h2>
            <dl>
              <dt>{m.auth_transfer_source()}</dt>
              <dd>
                <AccountIdentifier accountId={current.previous.operatorAccountId} />
              </dd>
            </dl>
            <details>
              <NativeDisclosureSummary className="auth-disclosure">
                {m.auth_transfer_handoff_technical()}
              </NativeDisclosureSummary>
              <dl>
                <dt>{m.auth_transfer_version()}</dt>
                <dd>{current.expectedVersion}</dd>
                <dt>{m.auth_transfer_handoff_reservation()}</dt>
                <dd>{current.previous.reservationId}</dd>
              </dl>
            </details>
          </div>
        ) : null}
        {needsProof && !invalidContinuation && factor.challenge ? (
          <AuthenticatorChallengeView
            pending={pending}
            message={factor.message}
            onCancel={factor.clear}
            onSubmit={(method, code) => {
              if (factor.challenge) runAuthentication({ challenge: factor.challenge, method, code });
            }}
          />
        ) : needsProof && !invalidContinuation ? (
          <form className="auth-login-form" onSubmit={authenticate} method="post" action="/signin">
            <p>{m.auth_transfer_step_up()}</p>
            {factor.message ? <ErrorAlert>{factor.message}</ErrorAlert> : null}
            <PasswordSignInFields
              email={{
                id: 'transfer-email',
                value: email,
                onChange: (event) => setEmail(event.target.value),
                readOnly: pending,
              }}
              password={{
                id: 'transfer-password',
                value: password,
                onChange: (event) => setPassword(event.target.value),
                readOnly: pending,
              }}
            />
            <Button type="submit" disabled={pending} aria-busy={pending}>
              {m.auth_step_up_heading()}
            </Button>
          </form>
        ) : null}
        {canDisclose && !attempt && !retainsTransferWork(recoveryKind.current) && !unresolvedSource.current ? (
          <>
            <form
              className="auth-login-form"
              method="post"
              action="/account-management/operators/relation"
              onSubmit={prepare}
            >
              <h2>{m.auth_transfer_handoff_prepare_heading()}</h2>
              <Field>
                <FieldLabel htmlFor="transfer-subject">{m.auth_transfer_handoff_subject()}</FieldLabel>
                <Input
                  id="transfer-subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  required
                  readOnly={pending}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="transfer-destination">{m.auth_transfer_handoff_destination()}</FieldLabel>
                <Input
                  id="transfer-destination"
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  required
                  readOnly={pending}
                />
              </Field>
              <Button type="submit" disabled={pending} aria-busy={pending}>
                {m.auth_transfer_prepare()}
              </Button>
            </form>
            <form
              className="auth-login-form border-t pt-5"
              method="post"
              action="/account-management/operators/relation"
              onSubmit={review}
            >
              <h2>{m.auth_transfer_handoff_review_heading()}</h2>
              {fileField('request')}
              <details>
                <NativeDisclosureSummary className="auth-disclosure">
                  {m.auth_transfer_handoff_manual_request()}
                </NativeDisclosureSummary>
                <Field>
                  <FieldLabel htmlFor="transfer-request-input">{m.auth_transfer_request()}</FieldLabel>
                  <Textarea
                    id="transfer-request-input"
                    value={requestText}
                    onChange={(event) => {
                      fileRead.current++;
                      setFileFeedback(null);
                      setRequestText(event.target.value);
                      setConfirmed(false);
                    }}
                    maxLength={4096}
                    readOnly={pending}
                  />
                </Field>
              </details>
              <Button type="submit" disabled={pending || !requestText} aria-busy={pending}>
                {m.auth_transfer_review()}
              </Button>
            </form>
          </>
        ) : null}
        {canDiscloseAttempt && attempt ? (
          <>
            <h2 ref={reviewHeading} tabIndex={-1} className="scroll-mt-6">
              {attempt.phase !== 'approve'
                ? m.auth_transfer_handoff_original()
                : attempt.side === 'source'
                  ? m.auth_transfer_handoff_send_heading()
                  : m.auth_transfer_handoff_accept_heading()}
            </h2>
            {attempt.side === 'destination' ? (
              <p className="text-sm">{m.auth_transfer_imported_request_provenance()}</p>
            ) : null}
            <dl className="grid gap-3 rounded-xl bg-muted/60 p-4">
              <div>
                <dt>{m.auth_transfer_handoff_subject()}</dt>
                <dd>
                  <AuthIdentifier
                    full
                    value={attempt.request.previous.subjectAccountId}
                    label={m.auth_transfer_handoff_subject()}
                  />
                </dd>
              </div>
              <div>
                <dt>{m.auth_transfer_handoff_request_operator()}</dt>
                <dd>
                  <AuthIdentifier
                    full
                    value={attempt.request.previous.operatorAccountId}
                    label={m.auth_transfer_handoff_request_operator()}
                  />
                </dd>
              </div>
              <div>
                <dt>{m.auth_transfer_handoff_destination()}</dt>
                <dd>
                  <AuthIdentifier
                    full
                    value={attempt.request.operatorAccountId}
                    label={m.auth_transfer_handoff_destination()}
                  />
                </dd>
              </div>
              <div>
                <dt>{m.auth_transfer_version()}</dt>
                <dd>{attempt.request.expectedVersion}</dd>
              </div>
            </dl>
            <p className="text-sm leading-relaxed">{m.auth_transfer_handoff_consequences()}</p>
            {attempt.side === 'source' ? (
              <>
                <p>
                  {uncertain || attempt.phase !== 'approve'
                    ? m.auth_transfer_handoff_preserved()
                    : m.auth_transfer_handoff_send_request()}
                </p>
                <Button
                  variant={attempt.phase === 'approve' ? 'default' : 'outline'}
                  disabled={locked}
                  onClick={() => download('request')}
                >
                  {m.auth_transfer_handoff_download_request()}
                </Button>
              </>
            ) : null}
            <details>
              <NativeDisclosureSummary className="auth-disclosure">
                {m.auth_transfer_handoff_technical()}
              </NativeDisclosureSummary>
              <dl>
                <dt>{m.auth_transfer_handoff_reservation()}</dt>
                <dd>{attempt.request.previous.reservationId}</dd>
                <dt>{m.auth_transfer_handoff_key()}</dt>
                <dd>{attempt.request.sourceOperationKey}</dd>
              </dl>
              <Field>
                <FieldLabel htmlFor="transfer-request">{m.auth_transfer_request()}</FieldLabel>
                <Textarea id="transfer-request" value={JSON.stringify(attempt.request)} readOnly />
              </Field>
            </details>
            {attempt.phase !== 'accepted' &&
            attempt.phase !== 'readback' &&
            (attempt.phase !== 'execute' || recoveryReviewed) &&
            result?.kind !== 'current' &&
            result?.kind !== 'acknowledged' ? (
              <form
                className="auth-login-form border-t pt-5"
                method="post"
                action="/account-operations/approve"
                onSubmit={submit}
              >
                {attempt.side === 'source' ? (
                  <>
                    {acceptanceEditable ? (
                      <p>{m.auth_transfer_handoff_import_response()}</p>
                    ) : attempt.phase === 'approve' && !uncertain ? (
                      <p>{m.auth_transfer_handoff_preserved()}</p>
                    ) : null}
                    {acceptanceEditable ? fileField('acceptance') : null}
                    <details>
                      <NativeDisclosureSummary className="auth-disclosure">
                        {acceptanceEditable
                          ? m.auth_transfer_handoff_manual_acceptance()
                          : m.auth_transfer_acceptance()}
                      </NativeDisclosureSummary>
                      <Field>
                        <FieldLabel
                          className={acceptanceEditable ? undefined : 'sr-only'}
                          htmlFor="transfer-acceptance"
                        >
                          {m.auth_transfer_acceptance()}
                        </FieldLabel>
                        <Textarea
                          id="transfer-acceptance"
                          value={acceptance}
                          onChange={(event) => {
                            fileRead.current++;
                            setFileFeedback(null);
                            setAcceptance(event.target.value);
                            setConfirmed(false);
                            setNativeAdvice(null);
                          }}
                          maxLength={4096}
                          readOnly={locked || !acceptanceEditable}
                        />
                      </Field>
                    </details>
                  </>
                ) : null}
                {attempt.phase === 'approve' && nativeAdvice !== attempt.side ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={locked || Boolean(attempt.reference) || (attempt.side === 'source' && !acceptance)}
                    onClick={reviewAttempt}
                  >
                    {attempt.side === 'source' ? m.auth_transfer_review_same_person() : m.auth_transfer_native_review()}
                  </Button>
                ) : null}
                {attempt.side === 'destination' ? (
                  <p id="transfer-return-response" className="text-sm font-medium">
                    {m.auth_transfer_handoff_return_response()}
                  </p>
                ) : null}
                <Field>
                  <FieldLabel htmlFor="transfer-confirm">
                    <input
                      ref={confirmInput}
                      id="transfer-confirm"
                      aria-describedby={attempt.side === 'destination' ? 'transfer-return-response' : undefined}
                      className="size-5 shrink-0"
                      type="checkbox"
                      checked={confirmed}
                      onChange={(event) => setConfirmed(event.target.checked)}
                      disabled={
                        pending ||
                        (attempt.side === 'source' && !acceptance) ||
                        !nativeReady ||
                        needsProof ||
                        invalidContinuation ||
                        (attempt.phase === 'approve' && nativeAdvice !== attempt.side) ||
                        (attempt.phase === 'execute' && (!recoveryReviewed || nativeAdvice !== 'source'))
                      }
                      required
                    />
                    {attempt.side === 'source'
                      ? m.auth_transfer_confirm_source()
                      : m.auth_transfer_confirm_destination()}
                  </FieldLabel>
                </Field>
                <Button
                  type="submit"
                  disabled={
                    pending ||
                    !nativeReady ||
                    !confirmed ||
                    needsProof ||
                    invalidContinuation ||
                    retired.current ||
                    (attempt.phase === 'approve' && nativeAdvice !== attempt.side) ||
                    (attempt.phase === 'execute' && (!recoveryReviewed || nativeAdvice !== 'source')) ||
                    (attempt.side === 'source' && !acceptance)
                  }
                  aria-busy={pending}
                >
                  {attempt.phase === 'execute'
                    ? m.auth_transfer_recovery_retry_exact()
                    : attempt.side === 'destination'
                      ? m.auth_transfer_accept()
                      : m.auth_transfer_submit()}
                </Button>
              </form>
            ) : null}
            {attempt.side === 'destination' ? (
              <Button
                variant="outline"
                disabled={locked || uncertain}
                onClick={() => {
                  const reference = attempt.phase === 'accepted' ? attempt.reference : undefined;
                  install({
                    accountId: attempt.accountId,
                    request: attempt.request,
                    side: 'source',
                    ...(reference ? { acceptance: reference } : {}),
                    phase: 'approve',
                  });
                }}
              >
                {m.auth_transfer_continue_source()}
              </Button>
            ) : null}
            {attempt.phase !== 'execute' && attempt.phase !== 'readback' ? (
              <Button variant="outline" disabled={locked} onClick={() => readPage(() => readCurrent(attempt))}>
                {m.auth_transfer_readback()}
              </Button>
            ) : null}
          </>
        ) : null}
        <details>
          <NativeDisclosureSummary className="auth-disclosure">
            {m.auth_transfer_guide_heading()}
          </NativeDisclosureSummary>
          <div className="space-y-3">
            <p>{m.auth_transfer_handoff_explanation()}</p>
            <ol className="list-decimal space-y-3 ps-6">
              <li>{m.auth_transfer_handoff_step_request()}</li>
              <li>{m.auth_transfer_handoff_step_accept()}</li>
              <li>{m.auth_transfer_handoff_step_submit()}</li>
              <li>{m.auth_transfer_handoff_step_readback()}</li>
            </ol>
          </div>
        </details>
      </div>
    </AuthPage>
  );
}
