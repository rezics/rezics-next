import { DeviceSettings } from './device-settings';
import { sensitiveAction } from './device-approval';
import { PasskeyRenameView, type PasskeyRenameLease } from './passkey-rename-view';
import { useBlocker, useRouter } from '@tanstack/react-router';
import { PrivateAccount, AccountIdentifier } from './private-account';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { AuthButton as Button, authLinkClass } from './button';
import { AuthNotice } from './auth-task-view';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@rezics/ui/shadcn/item';
import { Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent, type MutableRefObject } from 'react';
import { flushSync } from 'react-dom';
import { m } from './paraglide/messages.js';
import { SecurityDeviceGrant } from './security-device-grant';
import { SecurityCheckup, SecurityCheckupReturn, useSecurityEntry } from './security-checkup';
import { SecurityDepartureDialog } from './security-departure-dialog';
import { AuthPage } from './frame';
import { useAccountIdentity, type AccountIdentitySource } from './account-identity';
import { AccountIdentitySummary } from './account-identity-view';
import { failureMessage } from './api';
import { ErrorAlert } from './alert';
import { SecurityInventory, type InventorySource } from './security-inventory-view';
import { ConnectedApplicationHistory } from './connected-application-review-view';
import { loadSecurityPage, parseSecurityPage } from './security-inventory';
import type { SecurityPageEnvelope, SecurityAdvice } from '@rezics/auth-contract';
import type { ConsentReviewHistory, ConsentReviewOperation } from './security-inventory';
import { privateAuthRead } from './private-auth-read';
import { waitForSecurityAction } from './security-target-operation';
import {
  performOtherSessionsAction,
  type OtherSessionsResult,
  type OtherSessionsTarget,
} from './security-other-sessions';
import {
  retainSecurityTargetReturn,
  securityTargetReturnFromAttempt,
  type SecurityTargetReturnOutcome,
} from './security-target-return';
import { SecurityTargetReturnView } from './security-target-return-view';
import { SecurityEmailChangeView, type EmailChangeLease } from './security-email-change-view';
import type { EmailChangeTarget, EmailChangeTransport } from './security-email-change';
import { SecuritySocial, type SocialTransport } from './security-social';
import { SecurityAuthenticatorView, type AuthenticatorLease } from './security-authenticator-view';
import type { AuthenticatorTarget, AuthenticatorTransport } from './security-authenticator';
import {
  SecurityActionReview,
  SecurityTargetReview,
  sessionIdentity,
  SessionSummary,
  SecurityTargetRecovery,
  securityTargetRow,
  targetAdvice,
  type TargetRecoveryPhase,
} from './security-target-review';
import { addPasskey, passkeysSupported } from './passkeys';
import {
  PasskeyEnrollmentController,
  type PasskeyEnrollmentHistory,
  type PasskeyEnrollmentSnapshot,
} from './passkey-enrollment';
import { PasskeyEnrollmentHistoryView, PasskeyEnrollmentView } from './passkey-enrollment-view';
import {
  readSecurityTarget,
  performSecurityAction,
  type SecurityTarget,
  type SecurityActionResult,
  type SecuritySource,
} from './security-reconciliation';
import {
  dispatchPasswordChangePhase,
  formatSecurityDate,
  loadSecurity,
  reviewPasskeyRegistration,
  type PasskeysLoad,
  type SecurityPasskey,
  type SecuritySession,
  type SecurityLoadResult,
} from './security';
import {
  createPasswordChangeAttempt,
  type PasswordChangeAttempt,
  type PasswordChangeLimits,
} from './password-change-attempt';
import { PasswordChangeForm, type PasswordChangeOperation, type PasswordReviewBinding } from './password-change-form';
import { PasswordChangeReturnController, type PasswordChangeReturnHistory } from './password-change-return';
import { PasswordChangeReturnView } from './password-change-return-view';

type LoadState = 'loading' | 'ready' | 'signed-out' | 'failure';
type OtherSessionsOperation = {
  kind: 'other-sessions';
  all: boolean;
  target: OtherSessionsTarget;
  generation: number;
} & (
  | { phase: 'review'; advice: number }
  | { phase: 'dispatch' }
  | { phase: 'readback'; outcome: 'acknowledged' | 'unknown'; reading: boolean; unavailable: boolean }
);
type SecurityOperation =
  | { kind: 'password-review'; binding: PasswordReviewBinding }
  | PasswordChangeOperation
  | { kind: 'passkey-add'; attemptId?: number }
  | { kind: 'consent' }
  | { kind: 'passkey-rename' }
  | { kind: 'email-change' }
  | { kind: 'authenticator' }
  | { kind: 'social' }
  | { kind: 'device-reduction' }
  | OtherSessionsOperation
  | {
      kind: 'registration-review';
      accountId: string;
      attemptId: number;
      phase: 'unknown' | 'reviewed';
      reading: boolean;
      truncated: boolean;
    }
  | {
      kind: 'review';
      target: SecurityTarget;
      generation: number;
      advice: number;
      retry: boolean;
      outcome: SecurityTargetReturnOutcome | null;
    }
  | { kind: 'target'; target: SecurityTarget }
  | {
      kind: 'recovery';
      target: SecurityTarget;
      outcome: SecurityTargetReturnOutcome;
      phase: TargetRecoveryPhase;
      reading: boolean;
    };

type DepartureState = { protected: boolean; allow: boolean };
type DepartureBlocker =
  | { status: 'idle'; proceed: undefined; reset: undefined }
  | { status: 'blocked'; proceed: () => void; reset: () => void };
type SecurityPageSource = Omit<SecuritySource, 'load'> & {
  load?: (withPasskeys: boolean, signal?: AbortSignal) => Promise<SecurityLoadResult>;
  revokeAll?: (target: OtherSessionsTarget, signal: AbortSignal) => Promise<Response>;
  revokeOthers?: (target: OtherSessionsTarget, signal: AbortSignal) => Promise<OtherSessionsResult>;
  readOtherSessions?: typeof loadSecurityPage;
  emailChange?: EmailChangeTransport;
  authenticator?: AuthenticatorTransport;
  social?: SocialTransport;
};
type SecurityPageProps = {
  initial?: SecurityLoadResult;
  inventorySource?: InventorySource;
  securitySource?: SecurityPageSource & { reviewRegistration?: typeof reviewPasskeyRegistration };
  identitySource?: AccountIdentitySource;
  passwordLimits?: PasswordChangeLimits | null;
};

export function SecurityPage(props: SecurityPageProps = {}) {
  const router = useRouter({ warn: false });
  return router ? <RoutedSecurityPage {...props} /> : <SecurityPageView {...props} />;
}

function RoutedSecurityPage(props: SecurityPageProps) {
  const departure = useRef<DepartureState>({ protected: false, allow: false });
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      departure.current.protected && !departure.current.allow && current.pathname !== next.pathname,
    enableBeforeUnload: () => departure.current.protected && !departure.current.allow,
    withResolver: true,
  }) as DepartureBlocker;
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  useLayoutEffect(
    () => () => {
      if (blockerRef.current.status === 'blocked') blockerRef.current.proceed();
    },
    [],
  );
  return <SecurityPageView {...props} departure={departure} blocker={blocker} />;
}

const STEP_UP_URL = '/step-up?return_to=%2Fsecurity';
const FIXTURE_PASSWORD_LIMITS: PasswordChangeLimits = { minLength: 8, maxLength: 128 };
function canAct(advice: SecurityAdvice | undefined) {
  return advice === 'allowed' || advice === 'step-up-required';
}
function AdviceHint({ advice, id }: { advice: SecurityAdvice | undefined; id?: string }) {
  if (advice === 'allowed') return null;
  return (
    <p id={id} className="auth-security-hint">
      {advice === 'step-up-required'
        ? m.auth_security_step_up_advice()
        : advice === 'last-credential'
          ? m.auth_security_passkey_last_credential()
          : advice === 'capacity'
            ? m.auth_security_passkey_capacity()
            : m.auth_inventory_unavailable()}
    </p>
  );
}

function SecurityPageView({
  initial,
  passwordLimits: providedPasswordLimits,
  inventorySource,
  securitySource,
  identitySource,
  departure,
  blocker,
}: SecurityPageProps & { departure?: MutableRefObject<DepartureState>; blocker?: DepartureBlocker }) {
  const [loadState, setLoadState] = useState<LoadState>('loading');
  useSecurityEntry(loadState === 'ready');
  const [accountId, setAccountId] = useState('');
  const [showSocial, setShowSocial] = useState(false);
  const [protectedOwner, setProtectedOwner] = useState('');
  const protectedAccount = !!accountId && protectedOwner === accountId;
  const [page, setPage] = useState<SecurityPageEnvelope | null>(null);
  const [sessions, setSessions] = useState<SecuritySession[]>([]);
  const [loadMessage, setLoadMessage] = useState('');
  const [consentHistory, setConsentHistory] = useState<ConsentReviewHistory>('none');
  const [passwordError, setPasswordError] = useState('');
  const [passwordDraftPresent, setPasswordDraftPresent] = useState(false);
  const [passwordLimits, setPasswordLimits] = useState<PasswordChangeLimits | null>(null);
  const [sessionNotice, setSessionNotice] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [passkeysLoad, setPasskeysLoad] = useState<PasskeysLoad>({ kind: 'hidden' });
  const [passkeys, setPasskeys] = useState<SecurityPasskey[]>([]);
  const [passkeyName, setPasskeyName] = useState('');
  const [passkeyRenameDrafts, setPasskeyRenameDrafts] = useState<ReadonlySet<string>>(() => new Set());
  const passkeyStatus = useRef<HTMLDivElement>(null);
  const [passkeyNotice, setPasskeyNotice] = useState('');
  const [passkeyError, setPasskeyError] = useState('');
  const [renameUnknown, setRenameUnknown] = useState(false);
  const [enrollment, setEnrollment] = useState<PasskeyEnrollmentSnapshot | null>(null);
  const enrollmentController = useRef(new PasskeyEnrollmentController());
  const [enrollmentHistory, setEnrollmentHistory] = useState<PasskeyEnrollmentHistory | null>(
    enrollmentController.current.historySnapshot(),
  );
  const enrollmentHistoryValue = useRef(enrollmentHistory);
  const enrollmentHistoryStatus = useRef<HTMLDivElement>(null);
  const focusEnrollmentHistory = useRef(false);
  function syncEnrollment(forceFocus = false) {
    const snapshot = enrollmentController.current.snapshot();
    const history = enrollmentController.current.historySnapshot();
    if (history && (forceFocus || history !== enrollmentHistoryValue.current)) focusEnrollmentHistory.current = true;
    enrollmentHistoryValue.current = history;
    setEnrollment(snapshot);
    setEnrollmentHistory(history);
  }
  const [operation, setOperation] = useState<SecurityOperation | null>(null);
  // The ref closes the boundary synchronously, including two submissions before React renders.
  const activeOperation = useRef<SecurityOperation | null>(null);
  const passwordReturnController = useRef(new PasswordChangeReturnController());
  const [passwordReturnHistory, setPasswordReturnHistory] = useState<PasswordChangeReturnHistory | null>(null);
  const [passwordReturnAcknowledged, setPasswordReturnAcknowledged] = useState(false);
  const passwordOperation = operation?.kind === 'password' ? operation : null;
  const passwordReview = operation?.kind === 'password-review' ? operation.binding : null;
  const passkeyAdding = operation?.kind === 'passkey-add';
  const sessionPending = operation?.kind === 'target' && operation.target.kind === 'session' ? operation.target.id : '';
  const passkeyRemoving =
    operation?.kind === 'target' && operation.target.kind === 'passkey' ? operation.target.id : '';
  const targetReview = operation?.kind === 'review' ? operation : null;
  const recovery = operation?.kind === 'recovery' ? operation : null;
  const otherSessions = operation?.kind === 'other-sessions' ? operation : null;
  const otherSessionsRequireStepUp = page?.actions.revoke_other_sessions === 'step-up-required';
  const registrationRecovery = operation?.kind === 'registration-review' ? operation : null;
  const reading = recovery?.reading ?? false;
  const operationBlocked = operation !== null;
  const departureProtected = Boolean(
    passwordDraftPresent || passkeyName.trim() || passkeyRenameDrafts.size || operation,
  );
  if (departure) departure.current.protected = departureProtected;
  const [signedOutNotice, setSignedOutNotice] = useState('');
  const [targetReturn, setTargetReturn] = useState<SecurityTargetReturnOutcome | null>(null);
  const targetReturnValue = useRef<SecurityTargetReturnOutcome | null>(null);
  const targetReturnDismissed = useRef(false);
  const activeAccount = useRef('');
  const authorityGeneration = useRef(0);
  const renderGeneration = authorityGeneration.current;
  const adviceGeneration = useRef(0);
  const renderAdviceGeneration = adviceGeneration.current;
  const lifetime = useRef(new AbortController());
  const retryLoad = useRef<(() => void) | null>(null);
  const targetOrigin = useRef<HTMLElement | null>(null);
  const returnTargetFocus = useRef<'session' | 'passkey' | null>(null);
  const recoveryStatus = useRef<HTMLDivElement>(null);
  const sessionStatus = useRef<HTMLDivElement>(null);
  const signedOutStatus = useRef<HTMLParagraphElement>(null);
  const targetReturnStatus = useRef<HTMLDivElement>(null);
  const consentHistoryRef = useRef<HTMLDivElement>(null);
  const consentHistoryAttempt = useRef(0);
  const firstUnknownConsent = useRef(false);
  const consentHistoryValue = useRef<ConsentReviewHistory>('none');
  const focusConsentHistory = useRef(false);
  const passwordInput = useRef<HTMLInputElement>(null);
  const passwordAlert = useRef<HTMLDivElement>(null);
  const currentPasswordAdvice = useRef<SecurityAdvice | undefined>(page?.actions.change_password);
  currentPasswordAdvice.current = page?.actions.change_password;
  const departureFocus = useRef<HTMLElement | null>(null);
  const focusAfterStay = useRef(false);
  const identity = useAccountIdentity(
    accountId,
    authorityGeneration.current,
    (kind) => {
      enrollmentController.current.retireAuthority();
      syncEnrollment();
      clearPrivateData(kind === 'signed-out' ? 'signed-out' : 'failure');
    },
    identitySource,
  );

  useLayoutEffect(() => {
    if (!focusConsentHistory.current) return;
    focusConsentHistory.current = false;
    // A live review can already have restored the client or its recovery action.
    // Retired pages have no such target and still need the history notice.
    if (document.activeElement?.closest('#connections')) return;
    consentHistoryRef.current?.focus();
  }, [consentHistory, loadState]);

  useLayoutEffect(() => {
    if (!focusEnrollmentHistory.current) return;
    focusEnrollmentHistory.current = false;
    if (enrollmentHistory) enrollmentHistoryStatus.current?.focus();
    else document.querySelector<HTMLElement>('#security-passkeys-heading, [role="status"], h1')?.focus();
  }, [enrollmentHistory, enrollment, loadState]);

  useLayoutEffect(() => {
    const held = activeOperation.current;
    if (
      held?.kind === 'password-review' &&
      (held.binding.accountId !== activeAccount.current ||
        held.binding.authorityGeneration !== authorityGeneration.current ||
        held.binding.adviceGeneration !== adviceGeneration.current ||
        currentPasswordAdvice.current !== held.binding.advice)
    )
      updateOperation(null);
  }, [accountId, page?.actions.change_password, renderGeneration, renderAdviceGeneration]);

  useLayoutEffect(() => {
    if (providedPasswordLimits === undefined) return;
    if (activeOperation.current?.kind === 'password-review') updateOperation(null);
    setPasswordLimits(providedPasswordLimits);
  }, [providedPasswordLimits?.minLength, providedPasswordLimits?.maxLength]);

  useLayoutEffect(() => {
    let active = true;
    let pending = false;
    let departed = false;
    let unresolved: { target: SecurityTarget; outcome: SecurityTargetReturnOutcome } | null = null;
    async function load(provided?: SecurityLoadResult) {
      if (!active || departed || pending) return;
      pending = true;
      clearPrivateData('loading');
      const generation = authorityGeneration.current;
      const signal = lifetime.current.signal;
      const result =
        provided ??
        (await (
          securitySource?.load
            ? securitySource.load(passkeysSupported(), signal)
            : loadSecurity(passkeysSupported(), signal)
        ).catch((): SecurityLoadResult => ({
          kind: 'failure',
          message: failureMessage(503, 'unavailable', null),
        })));
      const limits =
        providedPasswordLimits !== undefined
          ? providedPasswordLimits
          : provided || securitySource
            ? FIXTURE_PASSWORD_LIMITS
            : result.kind === 'ready'
              ? (result.passwordLimits ?? null)
              : null;
      if (!active || departed || authorityGeneration.current !== generation) return;
      pending = false;
      if (result.kind === 'ready') {
        activeAccount.current = result.accountId;
        setAccountId(result.accountId);
        setPage(result.page ?? null);
        setSessions(result.sessions);
        setPasskeysLoad(result.passkeys);
        if (result.passkeys.kind === 'ready') setPasskeys(result.passkeys.passkeys);
        setPasswordLimits(limits);
        const restoredEnrollment = enrollmentController.current.restoreFor(result.accountId);
        syncEnrollment();
        if (unresolved?.target.accountId === result.accountId) {
          updateOperation({
            kind: 'recovery',
            target: unresolved.target,
            outcome: unresolved.outcome,
            phase: unresolved.outcome === 'acknowledged' ? 'accepted' : 'unknown',
            reading: false,
          });
        } else if (
          restoredEnrollment?.reviewRequired &&
          restoredEnrollment.accountId === result.accountId &&
          restoredEnrollment.attemptId !== null
        ) {
          updateOperation({
            kind: 'registration-review',
            accountId: result.accountId,
            attemptId: restoredEnrollment.attemptId,
            phase: 'unknown',
            reading: false,
            truncated: false,
          });
        } else if (restoredEnrollment?.phase === 'confirmed' && restoredEnrollment.accountId === result.accountId) {
          if (restoredEnrollment.attemptId !== null)
            enrollmentController.current.clearConfirmed(restoredEnrollment.attemptId);
          syncEnrollment();
        }
        unresolved = null;
        setLoadState('ready');
      } else if (result.kind === 'signed-out') {
        unresolved = null;
        enrollmentController.current.retireAuthority();
        syncEnrollment();
        setLoadState('signed-out');
      } else {
        setLoadMessage(result.message);
        syncEnrollment();
        setLoadState('failure');
      }
    }
    function depart() {
      if (departed) return;
      departed = true;
      const held = activeOperation.current;
      if (held?.kind === 'target' || held?.kind === 'recovery') {
        unresolved = {
          target: held.target,
          outcome: securityTargetReturnFromAttempt(held) ?? 'unknown',
        };
      }
      pending = false;
      enrollmentController.current.pagehide();
      // Commit the cleared DOM before the browser freezes this document.
      flushSync(() => {
        syncEnrollment();
        clearPrivateData('loading');
      });
    }
    function restore(event: PageTransitionEvent) {
      if (!departed && !event.persisted) return;
      // Never reuse the initial render snapshot or an old read's pending flag.
      if (!departed) depart();
      departed = false;
      void load();
    }
    window.addEventListener('pagehide', depart);
    window.addEventListener('pageshow', restore);
    retryLoad.current = () => void load();
    void load(initial);
    return () => {
      active = false;
      window.removeEventListener('pagehide', depart);
      window.removeEventListener('pageshow', restore);
      lifetime.current.abort();
      retryLoad.current = null;
      authorityGeneration.current++;
      activeAccount.current = '';
    };
  }, [initial, securitySource]);

  useLayoutEffect(() => {
    if (passwordError) passwordAlert.current?.focus();
  }, [passwordError]);

  useLayoutEffect(() => {
    if (returnTargetFocus.current && !operation) {
      const kind = returnTargetFocus.current;
      returnTargetFocus.current = null;
      const origin = targetOrigin.current;
      targetOrigin.current = null;
      if (origin?.isConnected && !origin.hasAttribute('disabled')) origin.focus();
      else
        document
          .getElementById(kind === 'session' ? 'security-sessions-heading' : 'security-passkeys-heading')
          ?.focus();
    } else if (recovery || registrationRecovery || (enrollment && enrollment.phase !== 'changed-account'))
      recoveryStatus.current?.focus();
    else if (otherSessions?.phase === 'readback' || sessionNotice) sessionStatus.current?.focus();
  }, [operation, recovery, registrationRecovery, sessionNotice, enrollment, otherSessions]);

  useLayoutEffect(() => {
    if (loadState === 'signed-out' && signedOutNotice) signedOutStatus.current?.focus();
  }, [loadState, signedOutNotice]);

  useLayoutEffect(() => {
    if (targetReturn && activeOperation.current?.kind !== 'recovery') targetReturnStatus.current?.focus();
  }, [targetReturn]);

  useLayoutEffect(() => {
    if (passkeyError || passkeyNotice) passkeyStatus.current?.focus();
  }, [passkeyError, passkeyNotice]);

  useLayoutEffect(() => {
    if (!blocker || !departure) return;
    if (blocker.status === 'blocked') {
      if (!departureProtected) {
        departure.current.allow = true;
        blocker.proceed();
        return;
      }
    } else if (focusAfterStay.current) {
      focusAfterStay.current = false;
      const target = departureFocus.current;
      departureFocus.current = null;
      if (target?.isConnected && !target.hasAttribute('disabled')) target.focus();
      else if (recovery || registrationRecovery || (enrollment && enrollment.phase !== 'changed-account'))
        recoveryStatus.current?.focus();
      else if (passwordOperation) document.querySelector<HTMLDivElement>('#security-password-recovery')?.focus();
      else if (passwordInput.current?.value) passwordInput.current.focus();
      else document.querySelector<HTMLInputElement>('#security-passkey-name')?.focus();
    } else if (departure.current.allow) departure.current.allow = false;
  }, [blocker?.status, departureProtected, recovery, registrationRecovery, passwordOperation, enrollment]);

  function updateOperation(next: SecurityOperation | null) {
    activeOperation.current = next;
    setOperation(next);
  }

  function rememberTargetReturn(outcome: SecurityTargetReturnOutcome) {
    if (targetReturnDismissed.current) return;
    const retained = retainSecurityTargetReturn(targetReturnValue.current, outcome);
    targetReturnValue.current = retained;
    setTargetReturn(retained);
  }

  function dismissTargetReturn() {
    targetReturnDismissed.current = true;
    targetReturnValue.current = null;
    setTargetReturn(null);
  }

  function dismissEnrollmentHistory() {
    enrollmentController.current.dismissHistory();
    focusEnrollmentHistory.current = true;
    syncEnrollment();
  }

  function captureRetiredPasswordOperation() {
    const held = activeOperation.current;
    if (held?.kind === 'password' && passwordReturnController.current.capture(held)) {
      setPasswordReturnHistory(passwordReturnController.current.snapshot());
      setPasswordReturnAcknowledged(false);
    }
  }

  function setConsentHistoryValue(history: ConsentReviewHistory) {
    consentHistoryValue.current = history;
    setConsentHistory(history);
    if (history === 'acknowledged' || history === 'unknown' || history === 'refused')
      focusConsentHistory.current = true;
  }

  function recordConsentHistory(attempt: number, history: Exclude<ConsentReviewHistory, 'none' | 'unsent'>) {
    if (attempt !== consentHistoryAttempt.current) return;
    if (history === 'unknown') firstUnknownConsent.current = true;
    setConsentHistoryValue(history);
  }

  function updatePasskeyRenameDraft(id: string, present: boolean) {
    setPasskeyRenameDrafts((drafts) => {
      if (drafts.has(id) === present) return drafts;
      const next = new Set(drafts);
      if (present) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function beginPasskeyRename(): PasskeyRenameLease | null {
    if (activeOperation.current || !activeAccount.current) return null;
    const previousUnknown = renameUnknown;
    const held: SecurityOperation = { kind: 'passkey-rename' };
    const generation = authorityGeneration.current;
    updateOperation(held);
    const isCurrent = () => authorityGeneration.current === generation && activeOperation.current === held;
    return {
      signal: lifetime.current.signal,
      isCurrent,
      record: (unknown) => {
        if (isCurrent()) setRenameUnknown(unknown || previousUnknown);
      },
      finish: () => {
        if (isCurrent()) updateOperation(null);
      },
    };
  }

  function beginConsentReview(): ConsentReviewOperation | null {
    if (activeOperation.current || !activeAccount.current) return null;
    const held: SecurityOperation = { kind: 'consent' };
    const generation = authorityGeneration.current;
    const attempt = ++consentHistoryAttempt.current;
    setConsentHistoryValue('unsent');
    updateOperation(held);
    const isCurrent = () => authorityGeneration.current === generation && activeOperation.current === held;
    return {
      signal: lifetime.current.signal,
      isCurrent,
      record: (history) => {
        if (isCurrent()) recordConsentHistory(attempt, history);
      },
      finish: () => {
        // A disposed review cannot release a later page authority's operation.
        if (isCurrent()) updateOperation(null);
      },
    };
  }

  function beginPrivateSecurityAction(
    target: EmailChangeTarget | AuthenticatorTarget,
    kind: 'email-change' | 'authenticator' | 'device-reduction' | 'social',
  ): EmailChangeLease | AuthenticatorLease | null {
    if (
      activeOperation.current ||
      activeAccount.current !== target.accountId ||
      page?.viewer.account_id !== target.accountId ||
      page.viewer.session_id !== target.sessionId
    ) {
      return null;
    }
    const held: SecurityOperation = { kind };
    const generation = authorityGeneration.current;
    updateOperation(held);
    const isCurrent = () => authorityGeneration.current === generation && activeOperation.current === held;
    return {
      signal: lifetime.current.signal,
      isCurrent,
      finish: () => {
        if (isCurrent()) updateOperation(null);
      },
    };
  }

  function clearPrivateData(
    state: Exclude<LoadState, 'ready'>,
    notice = '',
    returnedOutcome?: SecurityTargetReturnOutcome,
  ) {
    const held = activeOperation.current;
    const otherOutcome =
      held?.kind === 'other-sessions'
        ? held.phase === 'readback'
          ? held.outcome
          : held.phase === 'dispatch'
            ? 'unknown'
            : null
        : null;
    const outcome = returnedOutcome ?? otherOutcome ?? securityTargetReturnFromAttempt(held);
    if (outcome) rememberTargetReturn(outcome);
    captureRetiredPasswordOperation();
    departureFocus.current = null;
    focusAfterStay.current = false;
    if (departure) departure.current.protected = false;
    if (held?.kind === 'consent' && consentHistoryValue.current === 'dispatched')
      recordConsentHistory(consentHistoryAttempt.current, 'unknown');
    if (consentHistoryValue.current !== 'none') focusConsentHistory.current = true;
    authorityGeneration.current++;
    adviceGeneration.current++;
    lifetime.current.abort();
    lifetime.current = new AbortController();
    activeAccount.current = '';
    targetOrigin.current = null;
    returnTargetFocus.current = null;
    updateOperation(null);
    setPasswordReturnAcknowledged(false);
    setAccountId('');
    setPage(null);
    setSessions([]);
    setPasskeys([]);
    setPasskeysLoad({ kind: 'hidden' });
    setPasswordDraftPresent(false);
    setPasswordLimits(null);
    setPasskeyName('');
    setPasskeyRenameDrafts(new Set());
    setPasswordError('');
    setSessionNotice('');
    setSessionError('');
    setPasskeyNotice('');
    setPasskeyError('');
    setSignedOutNotice(state === 'signed-out' ? notice : '');
    setLoadMessage(notice || m.auth_security_authority_changed());
    setLoadState(state);
  }

  function stay() {
    if (blocker?.status !== 'blocked') return;
    focusAfterStay.current = true;
    blocker.reset();
  }

  function leave() {
    if (blocker?.status !== 'blocked' || !departure) return;
    departure.current.protected = false;
    departure.current.allow = true;
    enrollmentController.current.pagehide();
    syncEnrollment();
    clearPrivateData('loading');
    blocker.proceed();
  }

  function replaceInventory(current: SecurityPageEnvelope) {
    setPage(current);
    setSessions(current.sessions.kind === 'ready' ? current.sessions.rows : []);
    if (current.passkeys.kind === 'ready') {
      setPasskeys(current.passkeys.rows);
      setPasskeysLoad({ kind: 'ready', passkeys: current.passkeys.rows });
    } else {
      setPasskeys([]);
      setPasskeysLoad({ kind: 'failure', message: m.auth_security_passkeys_failed() });
    }
  }

  async function recoverTarget() {
    const held = activeOperation.current;
    if (held?.kind !== 'recovery' || held.reading) return;
    adviceGeneration.current++;
    const attempt: SecurityOperation = { ...held, reading: true };
    updateOperation(attempt);
    const { target, outcome } = held;
    const generation = authorityGeneration.current;
    const result = await privateAuthRead(
      (signal) => (securitySource?.read ?? readSecurityTarget)(target, signal),
      lifetime.current.signal,
    ).catch(() => ({ kind: 'unavailable' as const }));
    if (authorityGeneration.current !== generation || activeOperation.current !== attempt) return;
    if (activeAccount.current !== target.accountId) return;
    if (result.kind === 'signed-out' || result.kind === 'denied') {
      clearPrivateData(result.kind === 'signed-out' ? 'signed-out' : 'failure', m.auth_security_action_unverified());
      return;
    }
    if (result.kind === 'unavailable') {
      updateOperation({ kind: 'recovery', target, outcome, phase: 'unavailable', reading: false });
      setSessionError('');
      return;
    }
    setSessionError('');
    if (result.page) replaceInventory(result.page);
    else {
      setSessions(result.sessions);
      if (result.passkeys) setPasskeys(result.passkeys);
    }
    if (result.presence === 'absent') {
      returnTargetFocus.current = target.kind;
      updateOperation(null);
      if (target.kind === 'session') setSessionNotice(m.auth_security_session_absent());
      else setPasskeyNotice(m.auth_security_passkey_absent());
    } else {
      updateOperation({
        kind: 'recovery',
        target,
        outcome,
        phase: result.presence === 'present' ? 'present' : 'truncated',
        reading: false,
      });
    }
  }

  function finishAuthorityRefusal(kind: SecurityActionResult['kind']): boolean {
    if (kind === 'signed-out' || kind === 'denied' || kind === 'step-up') {
      clearPrivateData(
        kind === 'denied' ? 'failure' : 'signed-out',
        m.auth_security_action_unverified(),
        kind === 'signed-out' ? 'unknown' : 'refused',
      );
      if (kind === 'step-up') window.location.assign(STEP_UP_URL);
      return true;
    }
    return false;
  }

  function finishAction(target: SecurityTarget, result: SecurityActionResult, current: boolean) {
    if (finishAuthorityRefusal(result.kind)) return;
    if (result.kind === 'accepted' || result.kind === 'unknown') {
      const outcome = result.kind === 'accepted' ? 'acknowledged' : 'unknown';
      // Native passkey removal revokes all sessions. An acknowledgement is not a later inventory read.
      if (result.sessionEnded || (result.kind === 'accepted' && (current || target.kind === 'passkey'))) {
        clearPrivateData(
          'signed-out',
          result.kind === 'accepted' ? m.auth_security_action_accepted() : m.auth_security_action_unverified(),
          outcome,
        );
        if (result.kind === 'accepted' && current && target.kind === 'session') window.location.assign('/login');
        return;
      }
      rememberTargetReturn(outcome);
      updateOperation({ kind: 'recovery', target, outcome, phase: result.kind, reading: false });
      if (result.kind === 'accepted') void recoverTarget();
      return;
    }
    returnTargetFocus.current = target.kind;
    updateOperation(null);
    if (target.kind === 'passkey') {
      if (result.kind === 'last-credential') {
        setPasskeys((rows) => rows.map((row) => (row.id === target.id ? { ...row, remove: 'last-credential' } : row)));
      }
      setPasskeyError(
        result.kind === 'last-credential'
          ? m.auth_security_passkey_last_credential()
          : m.auth_security_passkey_remove_failed(),
      );
    } else setSessionError(m.auth_security_sessions_failed());
  }

  function reviewTarget(target: SecurityTarget, retry = false) {
    if (renderGeneration !== authorityGeneration.current || renderAdviceGeneration !== adviceGeneration.current) return;
    const held = activeOperation.current;
    const retryAllowed =
      retry &&
      held?.kind === 'recovery' &&
      !held.reading &&
      held.phase === 'present' &&
      held.target.accountId === target.accountId &&
      held.target.kind === target.kind &&
      held.target.id === target.id;
    if ((held && !retryAllowed) || activeAccount.current !== target.accountId || !target.accountId) return;
    const selected = securityTargetRow(target, sessions, passkeys);
    if (!selected || !canAct(targetAdvice(selected))) return;
    targetOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const outcome = retryAllowed && held?.kind === 'recovery' ? held.outcome : null;
    updateOperation({
      kind: 'review',
      target,
      generation: authorityGeneration.current,
      advice: adviceGeneration.current,
      retry,
      outcome,
    });
  }

  function cancelTargetReview(expected: Extract<SecurityOperation, { kind: 'review' }>) {
    const held = activeOperation.current;
    if (held !== expected || held.kind !== 'review') return;
    if (held.retry)
      updateOperation({
        kind: 'recovery',
        target: held.target,
        outcome: held.outcome ?? 'unknown',
        phase: 'present',
        reading: false,
      });
    else {
      returnTargetFocus.current = held.target.kind;
      updateOperation(null);
    }
  }

  async function confirmTarget(expected: Extract<SecurityOperation, { kind: 'review' }>) {
    const held = activeOperation.current;
    if (held !== expected || held.kind !== 'review') return;
    const { target, generation } = held;
    if (
      generation !== authorityGeneration.current ||
      held.advice !== adviceGeneration.current ||
      renderGeneration !== generation ||
      renderAdviceGeneration !== held.advice ||
      activeAccount.current !== target.accountId
    )
      return;
    const selected = securityTargetRow(target, sessions, passkeys);
    const advice = targetAdvice(selected);
    if (!selected || !canAct(advice)) {
      cancelTargetReview(held);
      return;
    }
    if (advice === 'step-up-required') {
      clearPrivateData('signed-out');
      window.location.assign(STEP_UP_URL);
      return;
    }
    const current = selected.kind === 'session' && selected.row.current;
    const dispatch: SecurityOperation = { kind: 'target', target };
    targetReturnDismissed.current = false;
    updateOperation(dispatch);
    setSessionNotice('');
    setSessionError('');
    setPasskeyNotice('');
    setPasskeyError('');
    let headers: Record<string, string> = {};
    if (!securitySource && protectedAccount && target.kind === 'passkey') {
      try {
        headers = await sensitiveAction(target.accountId, 'remove-passkey', target.id);
      } catch {
        if (activeOperation.current === dispatch) finishAction(target, { kind: 'denied' }, current);
        return;
      }
      if (activeOperation.current !== dispatch || activeAccount.current !== target.accountId) return;
    }
    const result = await waitForSecurityAction(
      (signal) =>
        securitySource ? securitySource.act(target, signal) : performSecurityAction(target, signal, headers),
      lifetime.current.signal,
    );
    if (
      authorityGeneration.current !== generation ||
      activeOperation.current !== dispatch ||
      activeAccount.current !== target.accountId
    )
      return;
    finishAction(target, result, current);
  }

  function reviewOtherSessions(all = false) {
    if (
      activeOperation.current ||
      renderGeneration !== authorityGeneration.current ||
      renderAdviceGeneration !== adviceGeneration.current ||
      !page ||
      page.viewer.account_id !== activeAccount.current ||
      page.sessions.kind !== 'ready' ||
      page.sessions.truncated ||
      (!all && !sessions.some((session) => !session.current)) ||
      !canAct(page.actions.revoke_other_sessions)
    )
      return;
    targetOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSessionNotice('');
    setSessionError('');
    updateOperation({
      kind: 'other-sessions',
      all,
      phase: 'review',
      target: { accountId: page.viewer.account_id, sessionId: page.viewer.session_id },
      generation: authorityGeneration.current,
      advice: adviceGeneration.current,
    });
  }

  function cancelOtherSessions(expected: OtherSessionsOperation) {
    if (activeOperation.current !== expected) return;
    returnTargetFocus.current = 'session';
    updateOperation(null);
  }

  function sameOtherSessionsAuthority(attempt: OtherSessionsOperation) {
    return (
      activeOperation.current === attempt &&
      authorityGeneration.current === attempt.generation &&
      activeAccount.current === attempt.target.accountId
    );
  }

  function readSessions(caller: AbortSignal) {
    return (
      securitySource?.readOtherSessions
        ? privateAuthRead(securitySource.readOtherSessions, caller)
        : loadSecurityPage(caller)
    ).catch(() => ({ kind: 'unavailable' as const }));
  }

  // Unlink revokes provider sessions. Do not keep their old count or actions beside the new link state.
  async function refreshProviderSessions(held: AuthenticatorLease) {
    const result = await readSessions(held.signal);
    if (!held.isCurrent() || !page) return;
    const current = result.kind === 'ready' ? parseSecurityPage(result.page) : null;
    if (
      result.kind === 'signed-out' ||
      result.kind === 'denied' ||
      (current && (current.viewer.account_id !== accountId || current.viewer.session_id !== page.viewer.session_id))
    ) {
      clearPrivateData(result.kind === 'signed-out' ? 'signed-out' : 'failure', m.auth_security_action_unverified());
      return;
    }
    adviceGeneration.current++;
    replaceInventory(current ?? { ...page, sessions: { kind: 'unavailable' } });
  }

  async function checkOtherSessions() {
    const held = activeOperation.current;
    if (held?.kind !== 'other-sessions' || held.phase !== 'readback' || held.reading) return;
    const attempt: OtherSessionsOperation = { ...held, reading: true, unavailable: false };
    updateOperation(attempt);
    const result = await readSessions(lifetime.current.signal);
    if (!sameOtherSessionsAuthority(attempt)) return;
    const current = result.kind === 'ready' ? parseSecurityPage(result.page) : null;
    if (
      result.kind === 'signed-out' ||
      result.kind === 'denied' ||
      (current &&
        (current.viewer.account_id !== held.target.accountId || current.viewer.session_id !== held.target.sessionId))
    ) {
      clearPrivateData(
        result.kind === 'signed-out' ? 'signed-out' : 'failure',
        m.auth_security_action_unverified(),
        held.outcome,
      );
      return;
    }
    if (!current || current.sessions.kind !== 'ready') {
      updateOperation({ ...held, reading: false, unavailable: true });
      return;
    }
    adviceGeneration.current++;
    replaceInventory(current);
    if (held.outcome === 'unknown')
      setSessionNotice(
        !current.sessions.truncated && current.sessions.rows.every((session) => session.current)
          ? m.auth_security_other_sessions_only_current()
          : m.auth_security_other_sessions_checked(),
      );
    targetOrigin.current = null;
    updateOperation(null);
  }

  async function confirmOtherSessions(expected: Extract<OtherSessionsOperation, { phase: 'review' }>) {
    if (
      !sameOtherSessionsAuthority(expected) ||
      expected.advice !== adviceGeneration.current ||
      page?.viewer.session_id !== expected.target.sessionId
    )
      return;
    const advice = page.actions.revoke_other_sessions;
    if (!canAct(advice)) {
      cancelOtherSessions(expected);
      return;
    }
    if (advice === 'step-up-required') {
      clearPrivateData('signed-out');
      window.location.assign(STEP_UP_URL);
      return;
    }
    const attempt: OtherSessionsOperation = { ...expected, phase: 'dispatch' };
    targetReturnDismissed.current = false;
    updateOperation(attempt);
    setSessionNotice('');
    setSessionError('');
    if (attempt.all) {
      // This command clears the native cookie as well as retiring the account's sessions.
      const signal = AbortSignal.any([lifetime.current.signal, AbortSignal.timeout(12000)]);
      const response = await (
        securitySource?.revokeAll
          ? securitySource.revokeAll(attempt.target, signal)
          : fetch('/sessions/revoke-all', {
              method: 'POST',
              credentials: 'same-origin',
              cache: 'no-store',
              redirect: 'error',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ current_session_id: attempt.target.sessionId }),
              signal,
            })
      ).catch(() => null);
      if (!sameOtherSessionsAuthority(attempt)) return;
      updateOperation(null);
      if (response?.status === 200) {
        clearPrivateData('signed-out', m.auth_security_all_ended());
      } else {
        clearPrivateData('failure', m.auth_security_all_unknown(), 'unknown');
      }
      return;
    }
    const result = await performOtherSessionsAction(
      attempt.target,
      lifetime.current.signal,
      securitySource?.revokeOthers,
    );
    if (!sameOtherSessionsAuthority(attempt)) return;
    if (finishAuthorityRefusal(result.kind)) return;
    if (result.kind === 'failure') {
      cancelOtherSessions(attempt);
      setSessionError(m.auth_security_sessions_failed());
      return;
    }
    const outcome = result.kind === 'accepted' ? 'acknowledged' : 'unknown';
    updateOperation({ ...attempt, phase: 'readback', outcome, reading: false, unavailable: false });
    if (result.kind === 'accepted') {
      setSessionNotice(
        result.revokedCount === 0
          ? m.auth_security_other_sessions_none()
          : m.auth_security_other_sessions_complete({ count: result.revokedCount }),
      );
      void checkOtherSessions();
    }
  }

  function requestPasswordReview(): PasswordReviewBinding | null {
    if (renderGeneration !== authorityGeneration.current || renderAdviceGeneration !== adviceGeneration.current)
      return null;
    const owner = activeAccount.current;
    if (!owner || owner !== accountId || activeOperation.current || !passwordLimits) return null;
    const advice = currentPasswordAdvice.current;
    if (advice === 'step-up-required') {
      clearPrivateData('signed-out');
      window.location.assign(STEP_UP_URL);
      return null;
    }
    if (advice !== 'allowed') return null;
    const binding: PasswordReviewBinding = {
      accountId: owner,
      authorityGeneration: authorityGeneration.current,
      adviceGeneration: adviceGeneration.current,
      advice: 'allowed',
    };
    setPasswordError('');
    updateOperation({ kind: 'password-review', binding });
    return binding;
  }

  function retirePasswordReview(binding: PasswordReviewBinding) {
    const held = activeOperation.current;
    if (held?.kind === 'password-review' && held.binding === binding) updateOperation(null);
  }

  function passwordReviewIsCurrent(binding: PasswordReviewBinding) {
    return (
      renderGeneration === authorityGeneration.current &&
      renderAdviceGeneration === adviceGeneration.current &&
      binding.authorityGeneration === authorityGeneration.current &&
      binding.adviceGeneration === adviceGeneration.current &&
      activeAccount.current === binding.accountId
    );
  }

  async function continuePasswordChange(attempt: PasswordChangeAttempt, generation: number, advice: number) {
    let current = attempt;
    for (;;) {
      const held = activeOperation.current;
      if (
        authorityGeneration.current !== generation ||
        activeAccount.current !== current.subjectId ||
        held?.kind !== 'password' ||
        held.attempt !== current ||
        held.attempt.key !== current.key ||
        held.attempt.phase !== current.phase
      )
        return;
      if (adviceGeneration.current !== advice || currentPasswordAdvice.current !== 'allowed') {
        updateOperation({ ...held, attempt: current, status: 'paused' });
        return;
      }
      const result = await dispatchPasswordChangePhase(current, lifetime.current.signal);
      const active = activeOperation.current;
      if (
        authorityGeneration.current !== generation ||
        activeAccount.current !== current.subjectId ||
        active?.kind !== 'password' ||
        active.attempt !== current ||
        active.attempt.key !== current.key ||
        active.attempt.phase !== current.phase
      )
        return;
      if (result.kind === 'next') {
        current = result.attempt;
        updateOperation({ kind: 'password', attempt: current, status: 'sending' });
        continue;
      }
      if (result.kind === 'complete') {
        passwordReturnController.current.confirmApplication();
        setPasswordReturnHistory(passwordReturnController.current.snapshot());
        setPasswordReturnAcknowledged(false);
        updateOperation(null);
        clearPrivateData('signed-out', m.auth_security_password_changed());
        return;
      }
      if (result.kind === 'refused') {
        updateOperation(null);
        setPasswordError(m.auth_security_password_refused());
        return;
      }
      if (result.kind === 'unknown') {
        updateOperation({ kind: 'password', attempt: result.attempt, status: 'unknown' });
        return;
      }
      updateOperation({ kind: 'password', attempt: result.attempt, status: 'paused' });
      return;
    }
  }

  function confirmPasswordChange(password: string, binding: PasswordReviewBinding): boolean {
    const held = activeOperation.current;
    if (held?.kind !== 'password-review' || held.binding !== binding) return false;
    if (!passwordReviewIsCurrent(binding)) {
      updateOperation(null);
      setPasswordError(m.auth_security_password_review_invalidated());
      return false;
    }
    if (currentPasswordAdvice.current === 'step-up-required') {
      clearPrivateData('signed-out');
      window.location.assign(STEP_UP_URL);
      return false;
    }
    if (currentPasswordAdvice.current !== 'allowed') {
      updateOperation(null);
      setPasswordError(m.auth_security_password_review_invalidated());
      return false;
    }
    const attempt = createPasswordChangeAttempt(binding.accountId, password);
    updateOperation({ kind: 'password', attempt, status: 'sending' });
    setPasswordDraftPresent(false);
    setPasswordError('');
    void continuePasswordChange(attempt, authorityGeneration.current, adviceGeneration.current);
    return true;
  }

  function retryPasswordChange() {
    const held = activeOperation.current;
    if (
      held?.kind !== 'password' ||
      held.status === 'sending' ||
      renderGeneration !== authorityGeneration.current ||
      renderAdviceGeneration !== adviceGeneration.current ||
      activeAccount.current !== held.attempt.subjectId ||
      currentPasswordAdvice.current !== 'allowed'
    )
      return;
    updateOperation({ ...held, status: 'sending' });
    void continuePasswordChange(held.attempt, authorityGeneration.current, adviceGeneration.current);
  }

  async function submitPasskey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (renderGeneration !== authorityGeneration.current || renderAdviceGeneration !== adviceGeneration.current) return;
    if (
      activeOperation.current ||
      !activeAccount.current ||
      !passkeysSupported() ||
      !canAct(page?.actions.register_passkey)
    )
      return;
    if (page?.actions.register_passkey === 'step-up-required') {
      clearPrivateData('signed-out');
      window.location.assign(STEP_UP_URL);
      return;
    }
    const owner = activeAccount.current;
    const attemptId = enrollmentController.current.begin(owner);
    if (attemptId === null) return;
    syncEnrollment();
    updateOperation({ kind: 'passkey-add', attemptId });
    setPasskeyNotice('');
    setPasskeyError('');
    const generation = authorityGeneration.current;
    const result = await addPasskey(
      passkeyName,
      lifetime.current.signal,
      (phase) => {
        if (enrollmentController.current.observe(attemptId, phase)) syncEnrollment();
      },
      protectedAccount ? owner : undefined,
    );
    if (authorityGeneration.current !== generation) return;
    if (activeAccount.current !== owner) return;
    const held = activeOperation.current as SecurityOperation | null;
    if (held?.kind !== 'passkey-add' || held.attemptId !== attemptId) return;
    if (result.ok) {
      // Retire earlier target advice until the native composition has caught up.
      setPasskeys((current) => [...current.map((row) => ({ ...row, remove: 'unavailable' as const })), result.passkey]);
      setPage(null);
      void refreshRegistrationInventory(owner, generation, attemptId);
      setPasskeyName('');
    } else if (result.reason === 'step-up') {
      updateOperation(null);
      enrollmentController.current.clearConfirmed(attemptId);
      syncEnrollment();
      clearPrivateData('signed-out');
      window.location.assign(STEP_UP_URL);
    } else if (result.reason === 'failure') {
      updateOperation(null);
      syncEnrollment();
      setPasskeyError(result.message);
    } else if (result.reason === 'unknown') {
      setPage(null);
      setPasskeys([]);
      setPasskeysLoad({ kind: 'hidden' });
      updateOperation({
        kind: 'registration-review',
        accountId: owner,
        attemptId,
        phase: 'unknown',
        reading: false,
        truncated: false,
      });
    } else {
      updateOperation(null);
      syncEnrollment();
      setPasskeyNotice(m.auth_security_passkey_registration_cancelled());
    }
  }

  async function refreshRegistrationInventory(owner: string, generation: number, attemptId?: number) {
    adviceGeneration.current++;
    const held: SecurityOperation = { kind: 'passkey-add', ...(attemptId === undefined ? {} : { attemptId }) };
    updateOperation(held);
    setSessions((current) => current.map((row) => ({ ...row, revoke: 'unavailable' as const })));
    const result = await (securitySource?.load ?? loadSecurity)(passkeysSupported()).catch((): SecurityLoadResult => ({
      kind: 'failure',
      message: m.auth_security_passkeys_failed(),
    }));
    if (authorityGeneration.current !== generation || activeAccount.current !== owner) return;
    if (activeOperation.current !== held) return;
    updateOperation(null);
    if (result.kind === 'signed-out' || (result.kind === 'ready' && result.accountId !== owner)) {
      if (result.kind === 'signed-out') enrollmentController.current.retireAuthority();
      else enrollmentController.current.restoreFor(result.accountId);
      syncEnrollment();
      clearPrivateData(result.kind === 'signed-out' ? 'signed-out' : 'failure');
      return;
    }
    setPage(result.kind === 'ready' ? (result.page ?? null) : null);
    if (result.kind === 'ready') {
      setSessions(result.sessions);
      setPasskeysLoad(result.passkeys);
      setPasskeys(result.passkeys.kind === 'ready' ? result.passkeys.passkeys : []);
      if (attemptId !== undefined) {
        enrollmentController.current.clearConfirmed(attemptId);
        syncEnrollment();
      }
    } else {
      setSessions([]);
      setPasskeys([]);
      setPasskeysLoad({ kind: 'failure', message: m.auth_security_passkeys_failed() });
      if (attemptId !== undefined) {
        enrollmentController.current.clearConfirmed(attemptId);
        syncEnrollment();
      }
    }
  }

  async function reviewRegistration() {
    const held = activeOperation.current;
    if (held?.kind !== 'registration-review' || held.reading) return;
    if (!enrollmentController.current.beginReview(held.attemptId)) return;
    syncEnrollment();
    const pending: SecurityOperation = { ...held, phase: 'unknown', reading: true, truncated: false };
    updateOperation(pending);
    setPasskeys([]);
    setPasskeysLoad({ kind: 'hidden' });
    setPage(null);
    setPasskeyError('');
    const generation = authorityGeneration.current;
    const result = await (securitySource?.reviewRegistration ?? reviewPasskeyRegistration)(
      held.accountId,
      lifetime.current.signal,
    );
    if (
      authorityGeneration.current !== generation ||
      activeAccount.current !== held.accountId ||
      activeOperation.current !== pending
    )
      return;
    if (result.kind === 'signed-out' || result.kind === 'denied') {
      enrollmentController.current.retireAuthority();
      syncEnrollment();
      clearPrivateData(result.kind === 'signed-out' ? 'signed-out' : 'failure', m.auth_security_action_unverified());
      return;
    }
    if (result.kind === 'unavailable') {
      enrollmentController.current.reviewUnavailable(held.attemptId);
      syncEnrollment();
      updateOperation({ ...held, phase: 'unknown', reading: false, truncated: false });
      setPasskeyError(m.auth_security_readback_unavailable());
      return;
    }
    setPasskeys(result.passkeys);
    setPasskeysLoad({ kind: 'ready', passkeys: result.passkeys });
    setPage(null);
    setPasskeyError('');
    // Native row IDs are authoritative. Neither a name nor a WebAuthn credential ID identifies a saved row.
    enrollmentController.current.reviewReady(held.attemptId);
    syncEnrollment();
    updateOperation({ ...held, phase: 'reviewed', reading: false, truncated: result.truncated });
  }

  function finishRegistrationReview() {
    const held = activeOperation.current;
    if (held?.kind !== 'registration-review' || held.reading || held.phase !== 'reviewed') return;
    if (!enrollmentController.current.finishReview(held.attemptId)) return;
    syncEnrollment();
    setPasskeyName('');
    setPasskeyNotice(m.auth_security_passkey_registration_review_finished());
    void refreshRegistrationInventory(held.accountId, authorityGeneration.current);
  }

  async function removeOnePasskey(passkey: SecurityPasskey) {
    reviewTarget({ kind: 'passkey', id: passkey.id, accountId });
  }

  async function revoke(session: SecuritySession) {
    reviewTarget({ kind: 'session', id: session.id, accountId });
  }

  function acknowledgePasswordReturn() {
    if (
      loadState !== 'ready' ||
      !activeAccount.current ||
      activeOperation.current ||
      passwordDraftPresent ||
      !canAct(currentPasswordAdvice.current)
    )
      return;
    setPasswordReturnAcknowledged(true);
  }

  function reviewPasswordReturn() {
    if (loadState === 'loading' || loadState === 'signed-out' || activeOperation.current || passwordDraftPresent)
      return;
    retryLoad.current?.();
  }

  const passwordReturnView = passwordReturnHistory ? (
    <PasswordChangeReturnView
      history={passwordReturnHistory}
      acknowledged={passwordReturnAcknowledged}
      reading={loadState === 'loading'}
      canReview={(loadState === 'ready' || loadState === 'failure') && !operation && !passwordDraftPresent}
      canStartNew={
        loadState === 'ready' &&
        Boolean(activeAccount.current) &&
        !operation &&
        !passwordDraftPresent &&
        canAct(page?.actions.change_password)
      }
      advice={page?.actions.change_password}
      onReview={reviewPasswordReturn}
      onAcknowledge={acknowledgePasswordReturn}
    />
  ) : null;
  const showPasswordForm =
    !protectedAccount &&
    (!passwordReturnHistory ||
      (passwordReturnAcknowledged &&
        loadState === 'ready' &&
        Boolean(activeAccount.current) &&
        canAct(currentPasswordAdvice.current)));

  useLayoutEffect(() => {
    if (passwordReturnHistory && passwordReturnAcknowledged) passwordInput.current?.focus();
  }, [passwordReturnHistory, passwordReturnAcknowledged]);

  if (loadState === 'signed-out')
    return (
      <AuthPage heading={m.auth_security_heading()}>
        <div className="auth-login-form">
          <PasskeyEnrollmentHistoryView
            history={enrollmentHistory}
            statusRef={enrollmentHistoryStatus}
            dismiss={dismissEnrollmentHistory}
          />
          {targetReturn ? (
            <SecurityTargetReturnView
              outcome={targetReturn}
              statusRef={targetReturnStatus}
              dismiss={dismissTargetReturn}
            />
          ) : null}
          {passwordReturnView}
          {renameUnknown ? <p role="status">{m.auth_security_passkey_rename_history()}</p> : null}
          {signedOutNotice && !passwordReturnHistory?.applicationConfirmed ? (
            <p ref={signedOutStatus} tabIndex={-1} role="status">
              {signedOutNotice}
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">{m.auth_security_sign_in_required()}</p>
          <PasskeyEnrollmentView
            state={enrollment}
            reading={false}
            truncated={false}
            canReview={false}
            statusRef={recoveryStatus}
            check={() => {}}
            finish={() => {}}
          />
          <ConnectedApplicationHistory
            history={consentHistory}
            priorUnknown={firstUnknownConsent.current}
            reference={consentHistoryRef}
          />
          {!passwordReturnHistory ? (
            <a className={authLinkClass('default')} href="/login">
              {m.auth_security_sign_in()}
            </a>
          ) : null}
        </div>
      </AuthPage>
    );

  if (loadState === 'failure')
    return (
      <AuthPage heading={m.auth_security_heading()}>
        <div className="auth-login-form">
          <PasskeyEnrollmentHistoryView
            history={enrollmentHistory}
            statusRef={enrollmentHistoryStatus}
            dismiss={dismissEnrollmentHistory}
          />
          {targetReturn ? (
            <SecurityTargetReturnView
              outcome={targetReturn}
              statusRef={targetReturnStatus}
              dismiss={dismissTargetReturn}
            />
          ) : null}
          {passwordReturnView}
          {renameUnknown ? <p role="status">{m.auth_security_passkey_rename_history()}</p> : null}
          {targetReturn === 'unknown' ? (
            <AuthNotice role="alert">{loadMessage}</AuthNotice>
          ) : (
            <ErrorAlert>{loadMessage}</ErrorAlert>
          )}
          <ConnectedApplicationHistory
            history={consentHistory}
            priorUnknown={firstUnknownConsent.current}
            reference={consentHistoryRef}
          />
          <PasskeyEnrollmentView
            state={enrollment}
            reading={false}
            truncated={false}
            canReview={false}
            statusRef={recoveryStatus}
            check={() => {}}
            finish={() => {}}
          />
          <Button type="button" variant="outline" onClick={() => retryLoad.current?.()}>
            {m.auth_inventory_reload()}
          </Button>
          {!passwordReturnHistory ? (
            <a className={authLinkClass('default')} href="/login">
              {m.auth_security_sign_in()}
            </a>
          ) : null}
        </div>
      </AuthPage>
    );

  const locale = typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en';
  const historicalTarget = (kind: SecurityTarget['kind'], id: string) =>
    (operation?.kind === 'target' ||
      (operation?.kind === 'recovery' && (operation.reading || operation.phase !== 'present'))) &&
    operation.target.kind === kind &&
    operation.target.id === id;
  const orderedSessions = [...sessions].sort((left, right) => Number(right.current) - Number(left.current));
  const showEmail = !initial || Boolean(securitySource?.emailChange);
  const showAuthenticator = !protectedAccount && (!initial || Boolean(securitySource?.authenticator));

  return (
    <>
      <AuthPage
        heading={m.auth_security_heading()}
        identity={
          <AccountIdentitySummary
            accountId={accountId}
            state={identity.state}
            action="security"
            retry={identity.retry}
          />
        }
      >
        <PasskeyEnrollmentHistoryView
          history={enrollmentHistory}
          statusRef={enrollmentHistoryStatus}
          dismiss={dismissEnrollmentHistory}
        />
        <div
          className="auth-security-page"
          aria-busy={
            loadState === 'loading' ||
            (otherSessions
              ? otherSessions.phase === 'dispatch' || (otherSessions.phase === 'readback' && otherSessions.reading)
              : operationBlocked &&
                operation?.kind !== 'review' &&
                operation?.kind !== 'email-change' &&
                operation?.kind !== 'authenticator')
          }
        >
          {passwordReturnView}
          {renameUnknown ? <p role="status">{m.auth_security_passkey_rename_history()}</p> : null}
          <ConnectedApplicationHistory
            history={consentHistory}
            priorUnknown={firstUnknownConsent.current}
            reference={consentHistoryRef}
          />
          {loadState === 'ready' && targetReview && securityTargetRow(targetReview.target, sessions, passkeys) ? (
            <SecurityTargetReview
              selected={securityTargetRow(targetReview.target, sessions, passkeys)!}
              locale={locale}
              retry={targetReview.retry}
              confirm={() => void confirmTarget(targetReview)}
              cancel={() => cancelTargetReview(targetReview)}
            />
          ) : null}
          {operation?.kind === 'target' ? <p role="status">{m.auth_inventory_loading()}</p> : null}
          {loadState === 'ready' && recovery ? (
            <SecurityTargetRecovery
              target={recovery.target}
              phase={recovery.phase}
              reading={reading}
              selected={securityTargetRow(recovery.target, sessions, passkeys)}
              locale={locale}
              retryAllowed={canAct(targetAdvice(securityTargetRow(recovery.target, sessions, passkeys)))}
              statusRef={recoveryStatus}
              check={() => void recoverTarget()}
              review={() => reviewTarget(recovery.target, true)}
            />
          ) : null}
          {targetReturn ? (
            <SecurityTargetReturnView
              outcome={targetReturn}
              statusRef={targetReturnStatus}
              dismiss={dismissTargetReturn}
            />
          ) : null}
          {loadState === 'loading' ? (
            <p role="status">{m.auth_inventory_loading()}</p>
          ) : (
            <>
              <PasskeyEnrollmentView
                state={enrollment}
                reading={registrationRecovery?.reading ?? false}
                truncated={registrationRecovery?.truncated ?? false}
                canReview={
                  loadState === 'ready' &&
                  Boolean(activeAccount.current) &&
                  enrollment?.accountId === activeAccount.current
                }
                statusRef={recoveryStatus}
                check={() => void reviewRegistration()}
                finish={finishRegistrationReview}
              />
              {passkeyError && passkeysLoad.kind === 'hidden' ? <ErrorAlert>{passkeyError}</ErrorAlert> : null}
              <div className="auth-security-layout">
                {page ? (
                  <SecurityCheckup
                    protection={!initial}
                    page={page}
                    reviewing={operationBlocked}
                    email={showEmail}
                    password={showPasswordForm}
                    authenticator={showAuthenticator}
                    social={showSocial}
                    passkeys={passkeysLoad.kind !== 'hidden'}
                  />
                ) : null}
                <div className="auth-security-tasks">
                  {page ? <SecurityCheckupReturn /> : null}
                  {page && !initial ? (
                    <DeviceSettings
                      key={page.viewer.session_id}
                      accountId={accountId}
                      disabled={operationBlocked}
                      onProtectedOwner={setProtectedOwner}
                    />
                  ) : null}
                  {page && showEmail ? (
                    <SecurityEmailChangeView
                      protectedAccount={protectedAccount}
                      key={`email-change:${renderGeneration}:${page.viewer.account_id}:${page.viewer.session_id}`}
                      target={{ accountId: page.viewer.account_id, sessionId: page.viewer.session_id }}
                      disabled={operationBlocked}
                      begin={(target) => beginPrivateSecurityAction(target, 'email-change')}
                      stepUp={() => {
                        if (departure) departure.current.allow = true;
                        window.location.assign(STEP_UP_URL);
                      }}
                      sessionEnded={(notice) => clearPrivateData('signed-out', notice)}
                      {...(securitySource?.emailChange ? { source: securitySource.emailChange } : {})}
                      locale={locale}
                    />
                  ) : null}
                  {showPasswordForm ? (
                    <PasswordChangeForm
                      accountId={accountId}
                      accountLabel={
                        identity.state.kind === 'ready' && identity.state.email ? identity.state.email : accountId
                      }
                      passwordLimits={passwordLimits}
                      advice={page?.actions.change_password}
                      review={passwordReview}
                      operation={passwordOperation}
                      blocked={
                        operation !== null && operation.kind !== 'password-review' && operation.kind !== 'password'
                      }
                      error={passwordError}
                      newPasswordRef={passwordInput}
                      errorRef={passwordAlert}
                      onDraftPresenceChange={setPasswordDraftPresent}
                      onRequestReview={requestPasswordReview}
                      onRetireReview={retirePasswordReview}
                      onConfirm={confirmPasswordChange}
                      onRetry={retryPasswordChange}
                      onDismissError={() => setPasswordError('')}
                    />
                  ) : null}

                  {page && ((!initial && !securitySource) || securitySource?.social) ? (
                    <SecuritySocial
                      key={`social:${renderGeneration}:${page.viewer.account_id}:${page.viewer.session_id}`}
                      accountId={accountId}
                      email={
                        identity.state.kind === 'ready' && identity.state.accountId === accountId
                          ? identity.state.email
                          : null
                      }
                      protectedAccount={protectedAccount}
                      visibility={setShowSocial}
                      refreshSessions={refreshProviderSessions}
                      disabled={operationBlocked}
                      begin={() =>
                        beginPrivateSecurityAction({ accountId, sessionId: page.viewer.session_id }, 'social')
                      }
                      source={securitySource?.social}
                      navigate={(url) => {
                        if (departure)
                          departure.current.allow =
                            !passwordDraftPresent && !passkeyName.trim() && !passkeyRenameDrafts.size;
                        window.location.assign(url ?? STEP_UP_URL);
                      }}
                    />
                  ) : null}
                  {page && showAuthenticator ? (
                    <SecurityAuthenticatorView
                      key={`authenticator:${renderGeneration}:${page.viewer.account_id}:${page.viewer.session_id}`}
                      target={{ accountId: page.viewer.account_id, sessionId: page.viewer.session_id }}
                      disabled={operationBlocked}
                      begin={(target) => beginPrivateSecurityAction(target, 'authenticator')}
                      {...(securitySource?.authenticator ? { source: securitySource.authenticator } : {})}
                      stepUp={() => {
                        if (departure) departure.current.allow = true;
                        window.location.assign(STEP_UP_URL);
                      }}
                      sessionEnded={(notice) => clearPrivateData('signed-out', notice)}
                    />
                  ) : null}

                  {passkeysLoad.kind === 'hidden' ? null : (
                    <section id="passkeys" tabIndex={-1} aria-labelledby="security-passkeys-heading">
                      <h2 id="security-passkeys-heading" tabIndex={-1}>
                        {m.auth_security_passkeys_heading()}
                      </h2>
                      {passkeysLoad.kind === 'failure' ? (
                        <>
                          <ErrorAlert>{passkeysLoad.message}</ErrorAlert>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={operationBlocked}
                            onClick={() => retryLoad.current?.()}
                          >
                            {m.auth_inventory_reload()}
                          </Button>
                        </>
                      ) : (
                        <>
                          <p className="auth-security-hint">{m.auth_security_passkeys_description()}</p>
                          {passkeyError ? (
                            <div tabIndex={-1} ref={passkeyStatus}>
                              <ErrorAlert>{passkeyError}</ErrorAlert>
                            </div>
                          ) : passkeyNotice ? (
                            <div className="auth-login-alert" role="status" tabIndex={-1} ref={passkeyStatus}>
                              {passkeyNotice}
                            </div>
                          ) : null}
                          {page?.passkeys.kind === 'ready' && page.passkeys.truncated ? (
                            <p>{m.auth_security_inventory_truncated()}</p>
                          ) : null}
                          {passkeys.length ? (
                            <ItemGroup className="auth-inventory-rows" aria-label={m.auth_security_passkeys_heading()}>
                              {passkeys.map((passkey) => (
                                <Item key={passkey.id} render={<li />}>
                                  <article className="flex w-full flex-col items-start gap-3.5 sm:flex-row sm:items-center">
                                    <ItemContent className="min-w-0 w-full sm:w-auto">
                                      <ItemTitle className="line-clamp-none wrap-anywhere">
                                        <h3 className="text-base font-semibold">
                                          <bdi>{passkey.name.trim() || m.auth_security_passkey_unnamed()}</bdi>
                                        </h3>
                                      </ItemTitle>
                                      <ItemDescription className="line-clamp-none wrap-anywhere">
                                        {historicalTarget('passkey', passkey.id) ? (
                                          <span className="block">{m.auth_security_target_historical()}</span>
                                        ) : null}
                                        {m.auth_security_created_at()}{' '}
                                        <time dateTime={passkey.created_at}>
                                          {formatSecurityDate(passkey.created_at, locale)}
                                        </time>
                                        {' · '}
                                        {passkey.last_used_at ? (
                                          <>
                                            {m.auth_security_passkey_last_used()}{' '}
                                            <time dateTime={passkey.last_used_at}>
                                              {formatSecurityDate(passkey.last_used_at, locale)}
                                            </time>
                                          </>
                                        ) : (
                                          m.auth_security_passkey_never_used()
                                        )}
                                      </ItemDescription>
                                    </ItemContent>
                                    <ItemActions className="max-w-full flex-wrap items-start">
                                      <PasskeyRenameView
                                        accountId={accountId}
                                        passkey={passkey}
                                        disabled={operationBlocked}
                                        begin={beginPasskeyRename}
                                        onDraftPresenceChange={updatePasskeyRenameDraft}
                                        observe={(id, name) =>
                                          setPasskeys((rows) =>
                                            name === null
                                              ? rows.filter((row) => row.id !== id)
                                              : rows.map((row) => (row.id === id ? { ...row, name } : row)),
                                          )
                                        }
                                      />
                                      <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => void removeOnePasskey(passkey)}
                                        disabled={operationBlocked || !canAct(passkey.remove)}
                                        aria-busy={passkeyRemoving === passkey.id}
                                        aria-label={m.auth_security_passkey_remove_named({
                                          name: passkey.name.trim() || m.auth_security_passkey_unnamed(),
                                        })}
                                      >
                                        {m.auth_security_passkey_remove()}
                                      </Button>
                                      {passkey.remove === 'last-credential' &&
                                      passkeyError === m.auth_security_passkey_last_credential() ? null : (
                                        <AdviceHint advice={passkey.remove} />
                                      )}
                                    </ItemActions>
                                  </article>
                                </Item>
                              ))}
                            </ItemGroup>
                          ) : (page?.passkeys.kind === 'ready' && !page.passkeys.truncated) ||
                            (registrationRecovery?.phase === 'reviewed' && !registrationRecovery.truncated) ? (
                            <p>{m.auth_security_passkeys_empty()}</p>
                          ) : null}
                          {registrationRecovery ? null : !passkeysSupported() ? (
                            <p>{m.auth_security_passkeys_browser_unavailable()}</p>
                          ) : (
                            <form className="auth-login-form" noValidate onSubmit={submitPasskey}>
                              <Field>
                                <FieldLabel htmlFor="security-passkey-name">
                                  {m.auth_security_passkey_name()}
                                </FieldLabel>
                                <Input
                                  id="security-passkey-name"
                                  name="passkey-name"
                                  autoComplete="off"
                                  maxLength={64}
                                  value={passkeyName}
                                  onChange={(event) => setPasskeyName(event.target.value)}
                                  readOnly={operationBlocked}
                                />
                                <p className="auth-security-hint">{m.auth_security_passkey_name_help()}</p>
                              </Field>
                              <Button
                                type="submit"
                                disabled={operationBlocked || !canAct(page?.actions.register_passkey)}
                                aria-busy={passkeyAdding}
                                className="w-full"
                              >
                                {m.auth_security_passkey_add()}
                              </Button>
                            </form>
                          )}
                          {registrationRecovery ? null : <AdviceHint advice={page?.actions.register_passkey} />}
                        </>
                      )}
                    </section>
                  )}

                  <section id="devices" tabIndex={-1} aria-labelledby="security-sessions-heading">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 id="security-sessions-heading" tabIndex={-1}>
                        {m.auth_security_devices()}
                      </h2>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={operationBlocked}
                        onClick={() => retryLoad.current?.()}
                      >
                        {m.auth_inventory_reload()}
                      </Button>
                    </div>
                    {sessionNotice ? (
                      <div className="auth-login-alert" role="status" tabIndex={-1} ref={sessionStatus}>
                        {sessionNotice}
                      </div>
                    ) : null}
                    {sessionError ? <ErrorAlert>{sessionError}</ErrorAlert> : null}
                    {otherSessions?.phase === 'review' ? (
                      <SecurityActionReview
                        title={
                          otherSessionsRequireStepUp
                            ? m.auth_step_up_heading()
                            : otherSessions.all
                              ? m.auth_security_all_sessions()
                              : m.auth_security_other_sessions_review()
                        }
                        consequence={
                          <p>
                            {otherSessionsRequireStepUp
                              ? m.auth_security_other_sessions_step_up_consequence()
                              : otherSessions.all
                                ? m.auth_security_all_sessions_help()
                                : m.auth_security_other_sessions_consequence()}
                          </p>
                        }
                        confirmLabel={
                          otherSessionsRequireStepUp
                            ? m.auth_security_other_sessions_step_up_action()
                            : otherSessions.all
                              ? m.auth_security_all_sessions()
                              : m.auth_security_other_sessions_confirm()
                        }
                        confirm={() => void confirmOtherSessions(otherSessions)}
                        cancel={() => cancelOtherSessions(otherSessions)}
                      >
                        <PrivateAccount
                          accountId={accountId}
                          email={
                            identity.state.kind === 'ready' && identity.state.accountId === accountId
                              ? identity.state.email
                              : null
                          }
                          label={m.auth_account_identity_heading()}
                          fallback={<AccountIdentifier accountId={accountId} />}
                        />
                      </SecurityActionReview>
                    ) : null}
                    {otherSessions?.phase === 'dispatch' ? <p role="status">{m.auth_inventory_loading()}</p> : null}
                    {otherSessions?.phase === 'readback' ? (
                      <div className="auth-login-form rounded-lg bg-muted/40 p-4">
                        <div role="status" tabIndex={-1} ref={sessionNotice ? undefined : sessionStatus}>
                          {otherSessions.reading
                            ? m.auth_security_target_checking()
                            : otherSessions.unavailable
                              ? otherSessions.outcome === 'unknown'
                                ? m.auth_security_readback_unavailable()
                                : m.auth_security_sessions_failed()
                              : m.auth_security_session_unknown()}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={otherSessions.reading}
                          onClick={() => void checkOtherSessions()}
                        >
                          {m.auth_security_check_current()}
                        </Button>
                      </div>
                    ) : null}
                    {page?.sessions.kind === 'unavailable' || !page ? (
                      <ErrorAlert>{m.auth_security_sessions_failed()}</ErrorAlert>
                    ) : null}
                    {page?.sessions.kind === 'ready' && page.sessions.truncated ? (
                      <p>{m.auth_security_inventory_truncated()}</p>
                    ) : null}
                    {page?.sessions.kind === 'ready' && !orderedSessions.length ? (
                      <p>{m.auth_security_sessions_empty()}</p>
                    ) : null}
                    <ItemGroup className="auth-inventory-rows" aria-label={m.auth_security_sessions_heading()}>
                      {orderedSessions.map((session) => {
                        const { device } = sessionIdentity(session);
                        return (
                          <Item key={session.id} render={<li />}>
                            <article className="flex w-full flex-col items-start gap-3.5 sm:flex-row sm:items-center">
                              <ItemContent className="min-w-0 w-full sm:w-auto">
                                <SessionSummary
                                  session={session}
                                  locale={locale}
                                  id={`session-name-${session.id}`}
                                  historical={historicalTarget('session', session.id)}
                                />
                                {session.device && page ? (
                                  <SecurityDeviceGrant
                                    key={page.viewer.session_id}
                                    sessionId={session.id}
                                    device={session.device}
                                    viewerId={page.viewer.session_id}
                                    disabled={operationBlocked}
                                    begin={() =>
                                      beginPrivateSecurityAction(
                                        { accountId, sessionId: page.viewer.session_id },
                                        'device-reduction',
                                      )
                                    }
                                    signedOut={() => clearPrivateData('signed-out')}
                                    reduced={(scopes) => {
                                      const narrow = <T extends SecuritySession>(row: T) =>
                                        row.id === session.id && row.device
                                          ? { ...row, device: { name: row.device.name, scopes } }
                                          : row;
                                      setSessions((rows) => rows.map(narrow));
                                      setPage((current) =>
                                        current?.sessions.kind === 'ready'
                                          ? {
                                              ...current,
                                              sessions: {
                                                ...current.sessions,
                                                rows: current.sessions.rows.map(narrow),
                                              },
                                            }
                                          : current,
                                      );
                                      setSessionError('');
                                      setSessionNotice(m.auth_device_reduced());
                                    }}
                                  />
                                ) : null}
                              </ItemContent>
                              <ItemActions className="max-w-full flex-col items-start sm:max-w-56">
                                <Button
                                  type="button"
                                  variant="outline"
                                  aria-describedby={
                                    session.revoke === 'allowed'
                                      ? `session-name-${session.id}`
                                      : `session-name-${session.id} session-advice-${session.id}`
                                  }
                                  onClick={() => void revoke(session)}
                                  disabled={operationBlocked || !canAct(session.revoke)}
                                  aria-busy={sessionPending === session.id}
                                  aria-label={m.auth_security_sign_out_session({ device })}
                                >
                                  {m.auth_security_sign_out()}
                                </Button>
                                <AdviceHint id={`session-advice-${session.id}`} advice={session.revoke} />
                              </ItemActions>
                            </article>
                          </Item>
                        );
                      })}
                    </ItemGroup>
                    {page?.sessions.kind === 'ready' ? (
                      <div
                        hidden={otherSessions?.phase === 'review'}
                        className="grid min-w-0 gap-4 border-t pt-4 [&[hidden]]:hidden"
                      >
                        {orderedSessions.some((session) => !session.current) && (
                          <div className="grid min-w-0 gap-1 justify-items-start">
                            <Button
                              type="button"
                              variant="outline"
                              aria-describedby={
                                page.actions.revoke_other_sessions === 'allowed'
                                  ? 'other-sessions-help'
                                  : 'other-sessions-help other-sessions-advice'
                              }
                              disabled={
                                operationBlocked ||
                                page.sessions.truncated ||
                                !canAct(page.actions.revoke_other_sessions)
                              }
                              onClick={() => reviewOtherSessions()}
                            >
                              {m.auth_security_other_sessions_action()}
                            </Button>
                            <p id="other-sessions-help" className="text-sm text-muted-foreground">
                              {m.auth_security_other_sessions_consequence()}
                            </p>
                          </div>
                        )}
                        {((!initial && !securitySource) || securitySource?.revokeAll) && (
                          <div className="grid min-w-0 gap-1 justify-items-start">
                            <Button
                              type="button"
                              variant="outline"
                              aria-describedby={
                                page.actions.revoke_other_sessions === 'allowed'
                                  ? 'all-sessions-help'
                                  : 'all-sessions-help other-sessions-advice'
                              }
                              disabled={
                                operationBlocked ||
                                page.sessions.truncated ||
                                !canAct(page.actions.revoke_other_sessions)
                              }
                              onClick={() => reviewOtherSessions(true)}
                            >
                              {m.auth_security_all_sessions()}
                            </Button>
                            <p id="all-sessions-help" className="text-sm text-muted-foreground">
                              {m.auth_security_all_sessions_help()}
                            </p>
                          </div>
                        )}
                        <AdviceHint id="other-sessions-advice" advice={page.actions.revoke_other_sessions} />
                      </div>
                    ) : null}
                  </section>

                  <SecurityInventory
                    account={{ accountId, email: identity.state.kind === 'ready' ? identity.state.email : null }}
                    lifetime={lifetime.current.signal}
                    {...(inventorySource ? { source: inventorySource } : {})}
                    operation={{ blocked: operationBlocked, begin: beginConsentReview }}
                    onSessionEnded={() => clearPrivateData('signed-out')}
                  />

                  <section id="organizations" aria-labelledby="security-organizations-heading">
                    <h2 id="security-organizations-heading">{m.auth_organization_security_heading()}</h2>
                    <nav aria-labelledby="security-organizations-heading">
                      <a className={buttonVariants({ variant: 'outline' })} href="/organizations/new">
                        {m.auth_organization_security_create()}
                      </a>
                    </nav>
                  </section>

                  <section id="delete-account" aria-labelledby="security-delete-account-heading">
                    <h2 id="security-delete-account-heading">{m.auth_account_delete_submit()}</h2>
                    <p>{m.auth_account_delete_security_description()}</p>
                    <nav aria-labelledby="security-delete-account-heading">
                      <a
                        className={`${buttonVariants({ variant: 'outline' })} border-destructive/50 hover:border-destructive/70`}
                        href="/account/delete"
                      >
                        <Trash2 aria-hidden="true" className="text-destructive" />
                        {m.auth_account_delete_submit()}
                      </a>
                    </nav>
                  </section>
                </div>
              </div>
            </>
          )}
        </div>
      </AuthPage>
      {blocker?.status === 'blocked' && departureProtected ? (
        <SecurityDepartureDialog
          onStay={stay}
          onLeave={leave}
          captureFocus={(target) => {
            departureFocus.current = target;
          }}
        />
      ) : null}
    </>
  );
}
