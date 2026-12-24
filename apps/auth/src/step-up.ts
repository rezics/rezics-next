import type { LoginPhaseObserver } from './login-return';
import { failureMessage } from './api';
import {
  selectOrganizationDeleteStepUp,
  organizationDeleteSessionMatches,
  organizationDeletePendingMatches,
} from './organization-delete-step-up';
import { loadAccountSession } from './account-operations';
import {
  accountOperationProfile,
  accountOperationSessionMatches,
  selectAccountOperationStepUp,
  pendingAccountOperationMatches,
} from './account-operation-step-up';
import { passkeySignInFailure, signInWithPasskey } from './passkeys';
import {
  organizationAppsStepUp,
  READING_PREVIEW_PROFILE,
  SIGN_IN_CLIENT_ID,
  SIGN_IN_SCOPE,
  signInTarget,
  signInResult,
  type SignInResult,
} from './sign-in';
import { submitSignIn, submitSignInFactor, type SignInChallenge } from './sign-in-transport';
import { readingStepUpReturn, type SignInProfile } from '@rezics/auth-contract';
import type { AuthenticatorMethod } from './authenticator-code-field';
import { m } from './paraglide/messages.js';
import {
  loadManagementSession,
  managementOperationProfile,
  managementProfileSessionMatches,
  managementSessionMatches,
} from './management-operations';
import {
  markManagementOperationReturned,
  markRenameReviewReturned,
  pendingManagementOperationMatches,
  selectManagementOperationStepUp,
  type PendingRenameReviewStepUp,
  type PendingManagementOperationStepUp,
} from './management-operation-step-up';

async function managementReturn(
  pending: PendingManagementOperationStepUp,
  origin: string,
  isCurrent: () => boolean,
): Promise<StepUpOutcome> {
  const session = await loadManagementSession();
  if (
    !isCurrent() ||
    session.kind !== 'ready' ||
    !managementSessionMatches(session, pending) ||
    !markManagementOperationReturned(pending)
  )
    return { ok: false, message: m.auth_account_operation_failure() };
  return { ok: true, target: new URL(pending.returnTo, origin).href };
}

async function renameReviewReturn(
  pending: PendingRenameReviewStepUp,
  origin: string,
  isCurrent: () => boolean,
): Promise<StepUpOutcome> {
  const session = await loadManagementSession();
  if (
    !isCurrent() ||
    session.kind !== 'ready' ||
    !managementProfileSessionMatches(session, 'rename', pending.accountId) ||
    !markRenameReviewReturned(pending)
  )
    return { ok: false, message: m.auth_account_operation_failure() };
  return { ok: true, target: new URL(pending.returnTo, origin).href };
}

export function selectStepUp(query: string) {
  if (new URLSearchParams(query).has('reading')) {
    return readingStepUpReturn(query) ? { kind: 'reading' as const } : { kind: 'invalid' as const };
  }
  const organization = selectOrganizationDeleteStepUp(query);
  return organization.kind === 'ordinary' ? selectAccountOperationStepUp(query) : organization;
}

export type RetainedSelection = Extract<ReturnType<typeof selectStepUp>, { kind: 'operation' | 'organization-delete' }>;

export function retainedSelectionMatches(query: string, selection: RetainedSelection): boolean {
  // Reuse validating readers: absent, malformed or unsupported replacement
  // targets cannot become ordinary navigation after authentication succeeds.
  const current = selectStepUp(query);
  if (selection.kind === 'organization-delete') {
    return (
      current.kind === 'organization-delete' &&
      current.pending.operation === selection.pending.operation &&
      current.pending.returnTo === selection.pending.returnTo &&
      organizationDeletePendingMatches(
        current.pending,
        selection.pending.humanAccountId,
        selection.pending.organizationId,
        selection.pending.operationKey,
      )
    );
  }
  return (
    current.kind === 'operation' &&
    current.pending.returnTo === selection.pending.returnTo &&
    pendingAccountOperationMatches(
      current.pending,
      selection.pending.accountId,
      selection.pending.operationKey,
      selection.pending.operation,
    )
  );
}

export function managementStepUpSelectionMatches(
  query: string,
  selection: Extract<ReturnType<typeof selectManagementOperationStepUp>, { kind: 'management' | 'review' }>,
): boolean {
  const current = selectManagementOperationStepUp(query);
  if (selection.kind === 'management')
    return (
      current.kind === 'management' &&
      current.pending.returnTo === selection.pending.returnTo &&
      pendingManagementOperationMatches(current.pending, selection.pending)
    );
  return (
    current.kind === 'review' &&
    current.pending.kind === selection.pending.kind &&
    current.pending.returnTo === selection.pending.returnTo &&
    current.pending.phase === 'awaiting' &&
    current.pending.accountId === selection.pending.accountId
  );
}

async function retainedReturn(
  query: string,
  selection: RetainedSelection,
  origin: string,
  isCurrent: () => boolean,
): Promise<StepUpOutcome> {
  const failure = () => ({ ok: false as const, message: m.auth_step_up_continuation_changed() });
  if (!isCurrent() || !retainedSelectionMatches(query, selection)) return failure();
  const session = await loadAccountSession();
  if (!isCurrent() || !retainedSelectionMatches(query, selection)) return failure();
  if (session.kind === 'failure') return { ok: false, message: m.auth_failure_unavailable() };
  if (
    session.kind !== 'ready' ||
    !(selection.kind === 'organization-delete'
      ? organizationDeleteSessionMatches(session, selection.pending)
      : accountOperationSessionMatches(session, selection.pending))
  )
    return { ok: false, message: m.auth_step_up_account_changed() };
  return { ok: true, target: new URL(selection.pending.returnTo, origin).href };
}

// A null message is a dismissed passkey prompt, which stays silent.
export type StepUpOutcome =
  | { ok: true; target: string }
  | { ok: false; message: string | null; challenge?: SignInChallenge; restart?: boolean };
export type StepUpAttemptObserver = {
  onDispatch?: () => void;
  onAcknowledged?: () => void;
  onFactorRequired?: () => void;
  onRefused?: () => void;
};

function notify(callback: (() => void) | undefined): void {
  try {
    callback?.();
  } catch {
    // Local presentation bookkeeping must not change the authentication result.
  }
}

function observeResult(
  result: SignInResult | { ok: false; reason: 'cancelled' },
  observer?: StepUpAttemptObserver,
): void {
  if (result.ok) notify(observer?.onAcknowledged);
  else if (result.reason === 'second-factor') notify(observer?.onFactorRequired);
  else if (result.reason !== 'unavailable' && result.reason !== 'cancelled') notify(observer?.onRefused);
}

function passkeyCurrentCheck(isCurrent: () => boolean, observer?: StepUpAttemptObserver): () => boolean {
  let checks = 0;
  return () => {
    const current = isCurrent();
    checks++;
    // signInWithPasskey checks once after options and once after the credential
    // prompt. The second check is the existing seam immediately before Auth POST.
    if (current && checks === 2) notify(observer?.onDispatch);
    return current;
  };
}

// Known credential refusals and throttling stay on the page with their localized recovery copy.
export function stepUpFailure(result: Exclude<SignInResult, { ok: true }>): string {
  if (result.reason === 'credentials' || result.reason === 'suspended')
    return failureMessage(401, 'authentication_denied', null);
  if (result.reason === 'rate-limited') return failureMessage(429, 'rate_limited', result.retryAfter);
  if (result.reason === 'factor-invalid') return m.auth_factor_code_invalid();
  if (result.reason === 'factor-expired') return m.auth_factor_challenge_expired();
  return failureMessage(503, 'unavailable', null);
}

function accountManagementStepUp(query: string): boolean {
  if (organizationAppsStepUp(query)) return true;
  const targets = new URLSearchParams(query).getAll('return_to');
  return targets.length === 1 && targets[0] === '/security' && signInTarget(query) === '/security';
}

function credentialFailure(result: Exclude<SignInResult, { ok: true }>): StepUpOutcome {
  if (result.reason === 'second-factor') return { ok: false, message: null, challenge: result.challenge };
  return {
    ok: false,
    message: stepUpFailure(result),
    ...(result.reason === 'factor-expired' ? { restart: true } : {}),
  };
}

export function confirmStepUp(
  email: string,
  password: string,
  query: string,
  origin: string,
  isCurrent = () => true,
  observer?: StepUpAttemptObserver,
): Promise<StepUpOutcome> {
  return authenticateStepUp(query, origin, isCurrent, observer, async (profile) =>
    signInResult(await submitSignIn('/signin', { email, password, ...profile }, profile)),
  );
}

export function completeStepUpFactor(
  challenge: SignInChallenge,
  method: AuthenticatorMethod,
  code: string,
  query: string,
  origin: string,
  isCurrent: () => boolean,
  observer?: StepUpAttemptObserver,
): Promise<StepUpOutcome> {
  return authenticateStepUp(query, origin, isCurrent, observer, async (profile) =>
    signInResult(await submitSignInFactor(challenge, method, code, profile), true),
  );
}

async function authenticateStepUp(
  query: string,
  origin: string,
  isCurrent: () => boolean,
  observer: StepUpAttemptObserver | undefined,
  authenticate: (profile: SignInProfile) => Promise<SignInResult>,
): Promise<StepUpOutcome> {
  const management = selectManagementOperationStepUp(query);
  if (management.kind === 'invalid') return { ok: false, message: m.auth_account_operation_failure() };
  if (management.kind === 'management' || management.kind === 'review') {
    const profile = managementOperationProfile(management.kind === 'management' ? management.pending.kind : 'rename');
    notify(observer?.onDispatch);
    const result = await authenticate(profile);
    if (!isCurrent()) return { ok: false, message: null };
    observeResult(result, observer);
    if (!result.ok) return credentialFailure(result);
    return management.kind === 'management'
      ? managementReturn(management.pending, origin, isCurrent)
      : renameReviewReturn(management.pending, origin, isCurrent);
  }
  const selection = selectStepUp(query);
  if (selection.kind === 'invalid') return { ok: false, message: m.auth_account_operation_failure() };
  const profile =
    selection.kind === 'reading'
      ? READING_PREVIEW_PROFILE
      : selection.kind === 'operation' || selection.kind === 'organization-delete'
        ? accountOperationProfile(selection.kind === 'organization-delete' ? 'delete' : selection.pending.kind)
        : accountManagementStepUp(query)
          ? managementOperationProfile('security')
          : { client_id: SIGN_IN_CLIENT_ID, scope: SIGN_IN_SCOPE };
  notify(observer?.onDispatch);
  const result = await authenticate(profile);
  if (!isCurrent()) return { ok: false, message: null };
  observeResult(result, observer);
  if (!result.ok) return credentialFailure(result);
  if (selection.kind === 'operation' || selection.kind === 'organization-delete') {
    return retainedReturn(query, selection, origin, isCurrent);
  }
  return { ok: true, target: signInTarget(query, origin) };
}

export async function confirmStepUpWithPasskey(
  query: string,
  origin: string,
  isCurrent = () => true,
  observer?: StepUpAttemptObserver,
): Promise<StepUpOutcome> {
  let awaitingOptions = false;
  const onPhase: LoginPhaseObserver = (phase) => {
    awaitingOptions = phase === 'options';
  };
  const failure = (result: Parameters<typeof passkeySignInFailure>[0]) =>
    awaitingOptions && result.reason === 'unavailable'
      ? m.auth_login_passkey_method_unavailable()
      : passkeySignInFailure(result);
  const management = selectManagementOperationStepUp(query);
  if (management.kind === 'invalid') return { ok: false, message: m.auth_account_operation_failure() };
  if (management.kind === 'management') {
    const result = await signInWithPasskey({
      onPhase,
      management: management.pending.kind,
      isCurrent: passkeyCurrentCheck(isCurrent, observer),
    });
    if (!isCurrent()) return { ok: false, message: null };
    observeResult(result, observer);
    if (result.ok) return managementReturn(management.pending, origin, isCurrent);
    if (result.reason === 'second-factor') return credentialFailure(result);
    return { ok: false, message: result.reason === 'cancelled' ? null : failure(result) };
  }
  if (management.kind === 'review') {
    const result = await signInWithPasskey({
      onPhase,
      management: 'rename',
      isCurrent: passkeyCurrentCheck(isCurrent, observer),
    });
    if (!isCurrent()) return { ok: false, message: null };
    observeResult(result, observer);
    if (result.ok) return renameReviewReturn(management.pending, origin, isCurrent);
    if (result.reason === 'second-factor') return credentialFailure(result);
    return { ok: false, message: result.reason === 'cancelled' ? null : failure(result) };
  }
  const selection = selectStepUp(query);
  if (selection.kind === 'invalid') return { ok: false, message: m.auth_account_operation_failure() };
  const current = passkeyCurrentCheck(isCurrent, observer);
  const result =
    selection.kind === 'reading'
      ? await signInWithPasskey({ onPhase, readingPreview: true, isCurrent: current })
      : selection.kind === 'organization-delete' || selection.kind === 'operation'
        ? await signInWithPasskey({
            onPhase,
            operation: selection.kind === 'organization-delete' ? 'delete' : selection.pending.kind,
            isCurrent: current,
          })
        : await signInWithPasskey({
            onPhase,
            ...(accountManagementStepUp(query) ? { management: 'security' } : {}),
            isCurrent: current,
          });
  if (!isCurrent()) return { ok: false, message: null };
  observeResult(result, observer);
  if (result.ok) {
    if (selection.kind === 'operation' || selection.kind === 'organization-delete') {
      return retainedReturn(query, selection, origin, isCurrent);
    }
    return { ok: true, target: signInTarget(query, origin) };
  }
  if (result.reason === 'cancelled') return { ok: false, message: null };
  if (result.reason === 'second-factor') return credentialFailure(result);
  return { ok: false, message: failure(result) };
}
