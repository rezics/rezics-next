import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import type { Relationship, ClaimVisibility } from './contract/verification';
import { ResourceIdentifier, SupportReference } from '../resource-identifier';
import { ChevronRight } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { ApplicationEvidence } from './verification-evidence';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ResourceDetails } from '../resource-details';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionDescription,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { productionSettingsShellPort, useSettingsSession, useSettingsShell } from './adapters/shell';
import {
  unwrapVerificationRead,
  type AgentVerificationRequest,
  type VerificationFailure,
  type VerificationInput,
  type VerificationRecoveryIO,
  type VerificationRecoveryState,
  type VerificationSnapshot,
} from './contract/verification';
import { usePreferenceRetry } from './preference-failure-retry';
import { useSettingsNavigationDraft } from './ports/navigation-draft';
import { verificationNeedsNavigationDecision } from './settings-draft-state';
import { VerificationSubjectChooser, useVerification } from './adapters/verification-view.tsx';
import { VerificationLinks, verificationIssueMessage, type VerificationLinkRow } from './verification-links';
import { validateVerificationDraft, verificationCharacterCount, type VerificationIssue } from './core/verification';
import {
  canRequestVerification,
  canRetryVerification,
  canWithdrawVerification,
  verificationQueryKey,
  verificationWithdrawalObservation,
  type VerificationRecovery,
} from './application/verification';
import {
  readVerificationState,
  readVerificationSubjectTitle,
  requestVerificationAction,
  withdrawVerificationAction,
} from './verification-actions';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import type { SettingsAmbient } from './ports/ambient';
import { withVerificationDeadline } from './verification-request-deadline';

import {
  SettingsSessionOwner,
  useSettingsSessionOwner,
  useSettingsReadCurrent,
  useSettingsLiveness,
  useSettingsDisposal,
} from './settings-session-owner';

const verificationActionClassName = 'ui-control w-full sm:w-auto';
const verificationSummaryClassName = 'ui-control cursor-pointer content-center py-1';

export function relationshipLabel(relationship: Relationship) {
  return relationship === 'self'
    ? m.agentclaim_self()
    : relationship === 'pen_name'
      ? m.agentclaim_pen()
      : m.agentclaim_rep();
}
export function claimDescription(claim: { relationship: Relationship; visibility: ClaimVisibility }) {
  return [
    relationshipLabel(claim.relationship),
    claim.visibility === 'private' ? m.settings_privacy_private() : m.settings_privacy_public(),
  ].join(' · ');
}
function VerificationEvidence({ statement, links }: Pick<VerificationInput, 'statement' | 'links'>) {
  return (
    <div className="min-w-0 space-y-2 wrap-anywhere">
      <p className="whitespace-pre-wrap">{statement}</p>
      {links.length ? (
        <ul>
          {links.map(({ label, url }, index) => (
            <li key={index}>{label === url ? url : `${label}: ${url}`}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type VerificationPresentationFocusIntent = {
  id: number;
  kind: 'confirmation-open' | 'confirmation-cancel' | 'result';
  accountId: string;
  observation: string | null;
  snapshot: VerificationRecoveryState;
  ready: boolean;
};

function visibleFocusTarget(target: HTMLElement | null) {
  if (!target?.isConnected || !target.getClientRects().length) return false;
  for (let current: HTMLElement | null = target; current; current = current.parentElement) {
    const style = current.ownerDocument.defaultView?.getComputedStyle(current);
    if (
      current.hasAttribute('hidden') ||
      current.hasAttribute('inert') ||
      current.getAttribute('aria-hidden') === 'true' ||
      style?.display === 'none' ||
      style?.visibility === 'hidden' ||
      style?.visibility === 'collapse' ||
      Number(style?.opacity ?? 1) === 0
    )
      return false;
  }
  return true;
}

function subjectName(title: string | null | undefined, subjectId: string | undefined) {
  const name = title?.trim();
  return name && name !== subjectId ? name : null;
}

function boundedDiagnosticId(value: string | null | undefined) {
  return value && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(value) ? value : null;
}

function diagnosticCode(value: string | undefined) {
  return value && /^[a-z][a-z0-9_]{0,63}$/.test(value) ? value : undefined;
}

function diagnosticRetryAfter(value: string | undefined) {
  if (!value) return undefined;
  // DOM attributes are disclosed too. Keep only the two standard header forms.
  return /^\d{1,10}$/.test(value) ||
    /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(
      value,
    )
    ? value
    : undefined;
}

function CommandDetails({ failure }: { failure: VerificationFailure }) {
  // Only bounded diagnostic identifiers belong here; never render the transported message or command key.
  const code = diagnosticCode(failure.code);
  const requestId = boundedDiagnosticId(failure.requestId);
  return (
    <ResourceDetails label={m.settings_verification_command_details()}>
      <div className="space-y-2 break-words">
        <p>{m.settings_verification_read_error({ status: failure.status })}</p>
        {code ? <p>{m.settings_verification_diagnostic_code({ code })}</p> : null}
        {requestId ? <SupportReference value={requestId} /> : null}
      </div>
    </ResourceDetails>
  );
}

function VerificationState({
  viewerId,
  verification,
  subjectTitle: suppliedTitle,
}: {
  viewerId?: string | undefined;
  verification: AgentVerificationRequest | null;
  subjectTitle: string | null;
}) {
  const { subjectHref } = useSettingsShell();
  const accountId = verification?.accountId;
  const subjectId = verification?.catalogueSubjectId;
  const locale = getLocale();
  const titleKey = JSON.stringify([accountId, subjectId, locale]);
  const [hydrated, setHydrated] = useState<{ key: string; title: string | null } | null>(null);
  const ambient = useSettingsAmbient();
  useEffect(() => {
    if (!accountId || !subjectId || suppliedTitle) return;
    const request = new AbortController();
    void withVerificationDeadline(
      (signal) =>
        readVerificationSubjectTitle({
          data: { accountId, subjectId, viewerId },
          signal,
        }),
      request.signal,
      ambient.timer,
    )
      .then((title) => {
        if (!request.signal.aborted) setHydrated({ key: titleKey, title });
      })
      .catch(() => {});
    return () => request.abort();
  }, [accountId, viewerId, ambient.timer, subjectId, locale, suppliedTitle, titleKey]);
  const subjectTitle = suppliedTitle ?? (hydrated?.key === titleKey ? hydrated.title : null);
  if (!verification) return null;
  const name = subjectName(subjectTitle, verification.catalogueSubjectId);
  const label = name ?? m.settings_verification_generic_subject();
  if (verification.state === 'pending') return <p>{m.settings_verification_pending({ subject: label })}</p>;
  if (verification.state === 'approving') return <p>{m.settings_verification_approving({ subject: label })}</p>;
  const subject = (
    <>
      <a
        className="text-primary underline underline-offset-4"
        href={
          subjectHref({ id: verification.catalogueSubjectId, label: name ?? verification.catalogueSubjectId }, locale)
            .href
        }
      >
        {name ?? m.av_requested_subject()}
      </a>
      {!name && (
        <ResourceIdentifier
          className="ms-2"
          value={verification.catalogueSubjectId}
          label={m.settings_verification_subject()}
        />
      )}
    </>
  );
  if (verification.state === 'approved')
    return (
      <p>
        <strong className="font-medium">{m.av_approved()}</strong> · {subject}
      </p>
    );
  if (verification.state === 'rejected')
    return (
      <div className="space-y-1">
        {subject}
        <p>{m.settings_verification_rejected({ reason: verification.reason ?? '' })}</p>
      </div>
    );
  if (verification.state === 'withdrawn')
    return (
      <div>
        {subject}
        <p>{m.settings_verification_withdrawn()}</p>
      </div>
    );
  if (verification.state === 'failed')
    return (
      <div>
        {subject}
        <p>{m.settings_verification_failed()}</p>
      </div>
    );
  return null;
}

export function VerificationSection({ admitted }: { admitted: boolean }) {
  const { state, csrfToken, subject } = useSettingsSession();

  if (state !== 'signed-in' || !subject) return null;
  return (
    <>
      <nav className="flex flex-wrap gap-x-6 text-sm font-medium underline underline-offset-4">
        <a
          className="ui-control inline-flex items-center"
          href={`/${getLocale()}/accounts/${encodeURIComponent(subject)}/verification`}
        >
          {m.agentclaim_title()}
        </a>
        <a className="ui-control inline-flex items-center" href={`/${getLocale()}/external-identities`}>
          {m.external_identities_title()}
        </a>
      </nav>
      {admitted && (
        <ViewerVerification
          key={JSON.stringify([subject, csrfToken])}
          accountId={subject}
          viewerId={subject}
          csrfToken={csrfToken}
        />
      )}
    </>
  );
}

/** Original credentials and a guarded query producer prevent late reads from entering another owner's cache. */
export function verificationRecoveryIO(
  owner: SettingsSessionOwner,
  client: QueryClient,
  ambient: SettingsAmbient,
  transport = {
    read: (accountId: string, signal?: AbortSignal) =>
      readVerificationState({ data: { accountId, viewerId: owner.subject }, ...(signal ? { signal } : {}) }).then(
        (result) => unwrapVerificationRead<VerificationSnapshot>(result),
      ),
    request: (accountId: string, input: VerificationInput, token: string, signal?: AbortSignal) =>
      requestVerificationAction({
        data: { ...input, accountId, viewerId: owner.subject },
        ...(signal ? { signal } : {}),
        headers: { 'X-CSRF-Token': token },
      }),
    withdraw: (
      accountId: string,
      input: { idempotencyKey: string; requestId: string },
      token: string,
      signal?: AbortSignal,
    ) =>
      withdrawVerificationAction({
        data: { ...input, accountId, viewerId: owner.subject },
        ...(signal ? { signal } : {}),
        headers: { 'X-CSRF-Token': token },
      }),
  },
  isCurrent: () => boolean = owner.readCurrent,
  target = owner.subject,
): VerificationRecoveryIO {
  const guard = async <T,>(dispatch: (token: string) => Promise<T>): Promise<T> => {
    if (!isCurrent()) throw new Error('Settings viewer unavailable');
    const result = await owner.guard(dispatch);
    if (!isCurrent()) throw new Error('Settings viewer changed');
    return result;
  };
  const readGuard = async <T,>(dispatch: () => Promise<T>): Promise<T> => {
    if (!isCurrent()) throw new Error('Settings viewer unavailable');
    const result = await owner.guardRead(dispatch);
    if (!isCurrent()) throw new Error('Settings viewer changed');
    return result;
  };
  const key =
    target === owner.subject ? verificationQueryKey(target) : [...verificationQueryKey(target), owner.subject];
  const lifetime = new AbortController();
  const scope = (signal?: AbortSignal) => (signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal);
  // This subscription owns only the original query, and runs synchronously on retirement.
  const release = owner.subscribe(() => {
    if (owner.readCurrent()) return;
    release();
    lifetime.abort();
    void client.cancelQueries({ queryKey: key, exact: true });
    client.removeQueries({ queryKey: key, exact: true });
  });
  return {
    read: (accountId, caller) =>
      readGuard(async () => {
        if (accountId !== target) throw new Error('Verification account changed');
        // A status read begun before this action cannot serve as its authoritative readback.
        await client.cancelQueries({ queryKey: key, exact: true });
        if (!isCurrent()) throw new Error('Settings viewer changed');
        return client.fetchQuery({
          ...productionSettingsShellPort.personalRead,
          queryKey: key,
          queryFn: ({ signal }) =>
            readGuard(async () => {
              const result = await withVerificationDeadline(
                (child) => transport.read(accountId, child),
                AbortSignal.any([signal, scope(caller)]),
                ambient.timer,
              );
              if (
                result.accountId !== target ||
                (result.verificationRequest && result.verificationRequest.accountId !== target)
              )
                throw new Error('Verification account changed');
              return result;
            }),
          staleTime: 0,
          retry: false,
        });
      }),
    request: (accountId, input, caller) =>
      guard((token) => {
        if (accountId !== target) throw new Error('Verification account changed');
        return withVerificationDeadline(
          (signal) => transport.request(accountId, input, token, signal),
          scope(caller),
          ambient.timer,
        );
      }),
    withdraw: (accountId, input, caller) =>
      guard((token) => {
        if (accountId !== target) throw new Error('Verification account changed');
        return withVerificationDeadline(
          (signal) => transport.withdraw(accountId, input, token, signal),
          scope(caller),
          ambient.timer,
        );
      }),
  };
}

export function ViewerVerification({
  accountId,
  viewerId,
  csrfToken,
  initialSubject,
  requestPenName = false,
  onDraft,
  selfVerified = false,
}: {
  accountId: string;
  viewerId: string;
  csrfToken: string | null;
  initialSubject?: string | undefined;
  requestPenName?: boolean;
  selfVerified?: boolean;
  onDraft?: DraftObserver | undefined;
}) {
  const queryClient = useQueryClient();
  const ambient = useSettingsAmbient();
  const owner = useSettingsSessionOwner(csrfToken, viewerId)!;
  const isCurrent = useSettingsLiveness(owner.readCurrent);
  const verification = useVerification();
  const [controller] = useState(() =>
    verification.application.recover(
      accountId,
      verificationRecoveryIO(owner, queryClient, ambient, undefined, isCurrent, accountId),
      isCurrent,
      () => isCurrent() && owner.isCurrent(),
    ),
  );
  const dispose = useCallback(() => controller.deactivate(), [controller]);
  useSettingsDisposal(dispose);
  useEffect(() => {
    void controller.reload();
  }, [controller]);
  return (
    <VerificationCard
      controller={controller}
      viewerId={viewerId}
      organization={accountId !== viewerId}
      initialSubject={initialSubject}
      requestPenName={requestPenName}
      onDraft={onDraft}
      selfVerified={selfVerified}
      csrfToken={csrfToken}
      publicIdentityLink={
        <Link
          to="/accounts/$accountId/verification"
          params={{ accountId }}
          preload={false}
          className="ui-control inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
        >
          {m.settings_verification_check_public_identity()}{' '}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      }
    />
  );
}

type DraftObserver = (state: { dirty: boolean; pending: boolean }) => void;
type VerificationDraft = {
  selected: { id: string; title: string; type: string } | null;
  statement: string;
  links: { label: string; url: string }[];
};

/** The production card and recovery stories use the same controller and controls. */
export function VerificationCard({
  viewerId,
  controller,
  csrfToken,
  initialDraft,
  initialSubject,
  requestPenName = false,
  onDraft,
  organization = false,
  selfVerified = false,
  publicIdentityLink,
}: {
  viewerId?: string | undefined;
  publicIdentityLink?: ReactNode;
  onDraft?: DraftObserver | undefined;
  initialSubject?: string | undefined;
  requestPenName?: boolean;
  organization?: boolean;
  selfVerified?: boolean;
  controller: VerificationRecovery;
  csrfToken: string | null;
  initialDraft?: VerificationDraft | undefined;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const id = useId();
  const [selected, setSelected] = useState<VerificationDraft['selected']>(initialDraft?.selected ?? null);
  const [statement, setStatement] = useState(initialDraft?.statement ?? '');
  const [relationship, setRelationship] = useState<Relationship>(
    requestPenName && !organization ? 'pen_name' : selfVerified ? 'representative' : 'self',
  );
  const [links, setLinks] = useState<VerificationLinkRow[]>(() =>
    (initialDraft?.links ?? []).map((link, key) => ({ ...link, key })),
  );
  const form = useRef<HTMLFormElement>(null);
  const [showValidation, setShowValidation] = useState(false);
  // Confirmation belongs to this request identity, state, and advice; a newer observation needs a fresh decision.
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [focusIntent, setFocusIntent] = useState<VerificationPresentationFocusIntent | null>(null);
  const focusIntentRef = useRef<VerificationPresentationFocusIntent | null>(null);
  const nextFocusIntent = useRef(0);
  const currentOutcome = useRef<HTMLDivElement>(null);
  // Capture the genuine label in the action handler, before a send clears current status or the draft changes.
  const [action, setAction] = useState<{ kind: 'request' | 'withdraw'; subject: string | null } | null>(null);
  const [acknowledged, setAcknowledged] = useState<Omit<VerificationInput, 'idempotencyKey'> | null>(null);
  const verificationCapability = useVerification();
  const [lookup, setLookup] = useState<'pending' | 'unavailable' | 'done'>(initialSubject ? 'pending' : 'done');
  useEffect(() => {
    if (!initialSubject || lookup !== 'pending') return;
    const cancel = new AbortController();
    void verificationCapability
      .search(initialSubject, cancel.signal)
      .then((result) => {
        if (cancel.signal.aborted) return;
        const match = result.ok ? result.value.find((item) => item.id === initialSubject) : null;
        if (match) {
          setSelected(match);
          if ((match.type === m.settings_verification_organization()) !== organization)
            setRelationship('representative');
          setLookup('done');
        } else setLookup('unavailable');
      })
      .catch(() => {
        if (!cancel.signal.aborted) setLookup('unavailable');
      });
    return () => cancel.abort();
  }, [initialSubject, lookup, verificationCapability, organization]);
  const isCurrent = useSettingsReadCurrent(csrfToken, true);
  const pending = state.phase === 'sending' || state.phase === 'reading';
  const commandWaiting = usePreferenceRetry(state.failure, state.commandRetryAt);
  const readWaiting = usePreferenceRetry(state.failure, state.readRetryAt);
  const verification = state.current?.verificationRequest ?? null;
  const subjectTitle = state.current?.subjectTitle ?? null;
  const observation = verificationWithdrawalObservation(state.current);
  const canRequest =
    canRequestVerification(state.current) && !state.attempt && !pending && !commandWaiting && !!csrfToken;
  // An accepted relationship is already shown on the account status page.
  // Its earlier public choice must never look like the visibility of this new request.
  const previousApproval =
    !!onDraft &&
    !action &&
    !state.attempt &&
    verification?.state === 'approved' &&
    canRequestVerification(state.current);
  const canWithdraw =
    canWithdrawVerification(state.current) &&
    !!verification &&
    !state.attempt &&
    !pending &&
    !commandWaiting &&
    !!csrfToken;
  const hasDraft = !!selected || !!statement || links.some((link) => link.label || link.url);

  function cancelFocusIntent(id?: number) {
    const active = focusIntentRef.current;
    if (!active || (id !== undefined && active.id !== id)) return;
    focusIntentRef.current = null;
    setFocusIntent(null);
  }

  function beginFocusIntent(
    kind: VerificationPresentationFocusIntent['kind'],
    snapshot: VerificationRecoveryState,
    currentObservation: string | null,
    ready: boolean,
  ) {
    cancelFocusIntent();
    const intent: VerificationPresentationFocusIntent = {
      id: ++nextFocusIntent.current,
      kind,
      accountId: controller.accountId,
      observation: currentObservation,
      snapshot,
      ready,
    };
    focusIntentRef.current = intent;
    setFocusIntent(intent);
    return intent.id;
  }

  function completeFocusIntent(id: number, snapshot: VerificationRecoveryState) {
    const active = focusIntentRef.current;
    if (!active || active.id !== id) return;
    if (!isCurrent() || active.accountId !== controller.accountId) {
      cancelFocusIntent(id);
      return;
    }
    const completed = {
      ...active,
      ready: true,
      snapshot,
      observation: verificationWithdrawalObservation(snapshot.current),
    };
    focusIntentRef.current = completed;
    setFocusIntent(completed);
  }

  useLayoutEffect(() => {
    if (!focusIntent || focusIntent.ready) return;
    const doc = currentOutcome.current?.ownerDocument;
    if (!doc) {
      cancelFocusIntent(focusIntent.id);
      return;
    }
    const cancelForManualChoice = () => cancelFocusIntent(focusIntent.id);
    doc.addEventListener('pointerdown', cancelForManualChoice, true);
    doc.addEventListener('keydown', cancelForManualChoice, true);
    doc.addEventListener('focusin', cancelForManualChoice, true);
    return () => {
      doc.removeEventListener('pointerdown', cancelForManualChoice, true);
      doc.removeEventListener('keydown', cancelForManualChoice, true);
      doc.removeEventListener('focusin', cancelForManualChoice, true);
    };
  }, [focusIntent]);

  useLayoutEffect(() => {
    if (!focusIntent?.ready || focusIntentRef.current?.id !== focusIntent.id) return;
    const latest = controller.snapshot();
    const latestObservation = verificationWithdrawalObservation(latest.current);
    const currentBelongsToAccount =
      (!latest.current || latest.current.accountId === focusIntent.accountId) &&
      (!latest.current?.verificationRequest || latest.current.verificationRequest.accountId === focusIntent.accountId);
    const currentIntent =
      isCurrent() &&
      controller.accountId === focusIntent.accountId &&
      latest === state &&
      latest === focusIntent.snapshot &&
      currentBelongsToAccount &&
      latestObservation === focusIntent.observation;
    const doc = currentOutcome.current?.ownerDocument;
    const target = (name: string) => doc?.getElementById(`${id}-verification-${name}`) ?? null;
    let destination: HTMLElement | null = null;

    if (currentIntent) {
      if (focusIntent.kind === 'confirmation-open') {
        if (confirmation === focusIntent.observation && observation === focusIntent.observation && canWithdraw)
          destination = target('confirmation-heading');
      } else if (focusIntent.kind === 'confirmation-cancel') {
        if (confirmation === null && observation === focusIntent.observation && canWithdraw)
          destination = target('withdraw');
      } else if (state.attempt) {
        const retry = target('retry');
        if (!state.attempt.receipt && retry && 'disabled' in retry && !retry.disabled && visibleFocusTarget(retry))
          destination = retry;
        else destination = target(state.current?.verificationRequest ? 'current-outcome' : 'recovery-heading');
      } else if (state.phase === 'refused') destination = target('refused-outcome');
      else if (state.readStatus === 'error') destination = target('read-outcome');
      else destination = target('current-outcome');
    }

    cancelFocusIntent(focusIntent.id);
    if (currentIntent && visibleFocusTarget(destination)) destination?.focus();
  }, [focusIntent, state, confirmation, observation, canWithdraw, controller, id, isCurrent]);

  // Wholly empty optional rows remain editable placeholders, as before. Every populated byte stays in order.
  const populated = links.filter((link) => link.label || link.url);
  const draft = {
    subject: selected?.id ?? '',
    relationship,
    visibility: (relationship === 'self' ? 'public' : 'private') as ClaimVisibility,
    statement,
    links: populated.map(({ label, url }) => ({ label, url })),
  };
  const hasChanges = verificationNeedsNavigationDecision(state, draft, acknowledged);
  useEffect(() => {
    onDraft?.({ dirty: hasChanges, pending: !!state.attempt });
  }, [onDraft, hasChanges, state.attempt]);
  useSettingsNavigationDraft(
    'verification',
    isCurrent() && hasChanges,
    () => isCurrent() && verificationNeedsNavigationDecision(controller.snapshot(), draft, acknowledged),
    controller,
  );
  const issues = showValidation ? validateVerificationDraft(draft) : [];
  function fieldId(issue: VerificationIssue) {
    if (issue.field === 'label' || issue.field === 'url') return `${id}-${issue.field}-${populated[issue.index!]!.key}`;
    return issue.field === 'links' ? `${id}-add-link` : `${id}-${issue.field}`;
  }
  const errors = new Map(issues.map((issue) => [fieldId(issue), verificationIssueMessage(issue)]));
  function focusField(target: string) {
    if (target === `${id}-subject`) form.current?.querySelector<HTMLInputElement>('[role="combobox"]')?.focus();
    else form.current?.ownerDocument.getElementById(target)?.focus();
  }

  async function recover(kind: 'request' | 'withdraw' | 'retry' | 'read-current', action: () => Promise<void>) {
    if (!isCurrent()) return;
    const before = controller.snapshot();
    const focusId = beginFocusIntent('result', before, verificationWithdrawalObservation(before.current), false);
    const command = action();
    const started = controller.snapshot();
    const original = started.attempt;
    const originalKey = original?.input.idempotencyKey;
    const dispatched =
      kind === 'read-current'
        ? started !== before && started.phase === 'reading' && started.readStatus === 'reading'
        : started.phase === 'sending' &&
          !!original &&
          (kind === 'request'
            ? original.kind === 'request'
            : kind === 'withdraw'
              ? original.kind === 'withdraw'
              : before.attempt?.input.idempotencyKey === originalKey);
    if (!dispatched) {
      cancelFocusIntent(focusId);
      await command;
      return;
    }
    await command;
    if (!isCurrent()) {
      cancelFocusIntent(focusId);
      return;
    }
    const current = controller.snapshot();
    const terminal = current !== started && current.phase !== 'sending' && current.phase !== 'reading';
    const sameAttempt = !!originalKey && current.attempt?.input.idempotencyKey === originalKey;
    const replacement =
      kind === 'read-current'
        ? current.readStatus === 'success' || current.readStatus === 'error'
        : sameAttempt || (!current.attempt && (current.phase === 'review' || current.phase === 'refused'));
    if (terminal && replacement) completeFocusIntent(focusId, current);
    else cancelFocusIntent(focusId);
    if (original?.kind === 'request' && !current.attempt && current.phase === 'review') setAcknowledged(original.input);
  }

  async function submit() {
    if (!isCurrent() || !csrfToken || !canRequest) return;
    const invalid = validateVerificationDraft(draft);
    setShowValidation(true);
    if (invalid.length) {
      focusField(fieldId(invalid[0]!));
      return;
    }
    setAction({ kind: 'request', subject: subjectName(selected?.title, selected?.id) });
    await recover('request', () => controller.submit(draft));
  }

  async function withdraw() {
    if (!isCurrent() || !csrfToken || confirmation === null || confirmation !== observation || !canWithdraw) return;
    setAction({ kind: 'withdraw', subject: subjectName(subjectTitle, verification?.catalogueSubjectId) });
    await recover('withdraw', () => controller.withdraw(true));
    if (isCurrent()) setConfirmation(null);
  }

  function openConfirmation() {
    const latest = controller.snapshot();
    if (
      !isCurrent() ||
      latest !== state ||
      !observation ||
      verificationWithdrawalObservation(latest.current) !== observation ||
      !canWithdraw
    )
      return;
    beginFocusIntent('confirmation-open', latest, observation, true);
    setConfirmation(observation);
  }

  function cancelConfirmation() {
    const latest = controller.snapshot();
    if (
      !isCurrent() ||
      latest !== state ||
      confirmation === null ||
      confirmation !== observation ||
      verificationWithdrawalObservation(latest.current) !== observation ||
      !canWithdraw
    ) {
      cancelFocusIntent();
      setConfirmation(null);
      return;
    }
    beginFocusIntent('confirmation-cancel', latest, observation, true);
    setConfirmation(null);
  }

  const retryAllowed = canRetryVerification(state.attempt, state.current);
  const showRetry = !state.attempt?.receipt && (state.readStatus !== 'success' || retryAllowed);
  const refreshStatus = (
    <Button
      type="button"
      variant="ghost"
      className="ui-control text-muted-foreground"
      id={`${id}-verification-read-current`}
      disabled={pending || readWaiting}
      onClick={() => void recover('read-current', () => controller.reload())}
    >
      {m.settings_verification_read_current()}
    </Button>
  );

  return (
    <ContentSection className="min-w-0">
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h2>{onDraft ? m.agentclaim_claim() : m.settings_verification_heading()}</h2>
        </ContentSectionTitle>
        {canRequest && <ContentSectionDescription>{m.settings_verification_intro()}</ContentSectionDescription>}
      </ContentSectionHeader>
      <ContentSectionBody className="min-w-0 space-y-4">
        <div
          ref={currentOutcome}
          hidden={previousApproval}
          id={`${id}-verification-current-outcome`}
          tabIndex={-1}
          className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {state.phase === 'loading' || state.readStatus === 'reading' ? (
            <p>{m.settings_verification_loading()}</p>
          ) : state.readStatus === 'success' && !verification ? (
            <p className={canRequest ? 'sr-only' : undefined}>{m.settings_verification_read_empty()}</p>
          ) : (
            <VerificationState viewerId={viewerId} verification={verification} subjectTitle={subjectTitle} />
          )}
        </div>
        {!previousApproval && verification && state.readStatus === 'success' ? (
          <>
            {!onDraft && verification.state === 'approved' && publicIdentityLink}
            <p className="text-sm">{claimDescription(verification)}</p>
            <ApplicationEvidence request={verification} />
          </>
        ) : null}
        {state.phase === 'sending' ? <p role="status">{m.settings_saving()}</p> : null}
        {state.readStatus === 'error' ? (
          <div
            role="alert"
            data-response-status={state.failure?.status}
            data-response-code={diagnosticCode(state.failure?.code)}
            data-request-id={boundedDiagnosticId(state.failure?.requestId)}
            data-retry-after={diagnosticRetryAfter(state.failure?.retryAfter)}
          >
            <p
              id={`${id}-verification-read-outcome`}
              tabIndex={-1}
              className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {m.settings_verification_load_failed()}{' '}
              {state.failure?.code === 'platform_closed' || state.failure?.message === 'rezics-platform-closed'
                ? m.settings_verification_read_closed()
                : state.failure?.status === 401 || state.failure?.status === 403
                  ? m.settings_verification_read_denied()
                  : m.settings_verification_read_unavailable()}
            </p>
            {state.failure ? (
              <ResourceDetails label={m.settings_verification_read_details()}>
                <p>{m.settings_verification_read_error({ status: state.failure.status })}</p>
              </ResourceDetails>
            ) : null}
          </div>
        ) : null}
        {state.attempt && !pending ? (
          <Alert>
            <AlertTitle
              id={`${id}-verification-recovery-heading`}
              tabIndex={-1}
              className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {state.attempt.receipt
                ? state.attempt.kind === 'request'
                  ? m.settings_verification_request_received()
                  : m.settings_verification_withdraw_received()
                : state.attempt.kind === 'request'
                  ? m.settings_verification_uncertain_request()
                  : m.settings_verification_uncertain_withdraw()}
            </AlertTitle>
            <AlertDescription className="min-w-0 space-y-3">
              <p>
                {state.attempt.receipt
                  ? m.settings_verification_check_guidance()
                  : state.attempt.kind === 'request'
                    ? verification
                      ? m.settings_verification_request_match_unknown()
                      : m.settings_verification_request_unconfirmed()
                    : verification && verification.id !== state.attempt.requestId
                      ? m.settings_verification_withdraw_changed()
                      : m.settings_verification_withdraw_unconfirmed()}
              </p>
              <p>
                {state.attempt.kind === 'request'
                  ? m.settings_verification_request_action({
                      subject: action?.subject ?? m.settings_verification_generic_subject(),
                    })
                  : m.settings_verification_withdraw_action({
                      subject: action?.subject ?? m.settings_verification_generic_subject(),
                    })}
              </p>
              {showRetry ? (
                <>
                  {state.readStatus !== 'success' ? <p>{m.settings_verification_check_guidance()}</p> : null}
                  <p>
                    {state.attempt.kind === 'request'
                      ? m.settings_verification_retry_request_guidance()
                      : m.settings_verification_retry_withdraw_guidance()}
                  </p>
                </>
              ) : null}
              {state.attempt.kind === 'request' ? (
                <details>
                  <NativeDisclosureSummary className={verificationSummaryClassName}>
                    {m.settings_verification_original()}
                  </NativeDisclosureSummary>
                  <p>{relationshipLabel(state.attempt.input.relationship ?? 'self')}</p>
                  <VerificationEvidence statement={state.attempt.input.statement} links={state.attempt.input.links} />
                </details>
              ) : boundedDiagnosticId(state.attempt.requestId) ? (
                <ResourceDetails label={m.settings_verification_withdraw_details()}>
                  <ResourceIdentifier full value={state.attempt.requestId} label={m.av_application()} />
                </ResourceDetails>
              ) : null}
              {commandWaiting ? <p role="status">{m.settings_retry_wait()}</p> : null}
              {showRetry ? (
                <Button
                  type="button"
                  className={verificationActionClassName}
                  id={`${id}-verification-retry`}
                  disabled={!retryAllowed || commandWaiting || !csrfToken}
                  onClick={() => void recover('retry', () => controller.retry())}
                >
                  {state.attempt.kind === 'request'
                    ? m.settings_verification_retry_original()
                    : m.settings_verification_retry_withdraw()}
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
        {state.phase === 'refused' ? (
          <Alert>
            <AlertTitle
              id={`${id}-verification-refused-outcome`}
              tabIndex={-1}
              className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {action?.kind === 'withdraw'
                ? m.settings_verification_withdraw_refused()
                : m.settings_verification_request_refused()}
            </AlertTitle>
            <AlertDescription>
              <p>
                {action?.kind === 'withdraw'
                  ? m.settings_verification_withdraw_action({ subject: action.subject })
                  : m.settings_verification_request_action({
                      subject: action?.subject ?? m.settings_verification_generic_subject(),
                    })}
              </p>
              {state.readStatus !== 'success' ? <p>{m.settings_verification_check_guidance()}</p> : null}
            </AlertDescription>
          </Alert>
        ) : null}
        {state.phase === 'review' && hasChanges && hasDraft ? (
          <p role="status">{m.settings_verification_draft_preserved()}</p>
        ) : null}
        {state.commandFailure ? <CommandDetails failure={state.commandFailure} /> : null}
        {state.failure && state.readStatus !== 'error' ? <CommandDetails failure={state.failure} /> : null}
        {commandWaiting && !state.attempt ? <p role="status">{m.settings_retry_wait()}</p> : null}
        {readWaiting ? <p role="status">{m.settings_retry_wait()}</p> : null}
        {state.attempt ? refreshStatus : null}
        {canRequest || hasDraft ? (
          <form
            ref={form}
            // Keep the owner-bound selection alive when an unchanged submission is displayed as a receipt.
            hidden={!!verification && !canRequest && !pending && !hasChanges}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
            className="space-y-4"
          >
            {issues.length ? (
              <Alert role="alert">
                <AlertTitle>{m.settings_verification_fix_fields()}</AlertTitle>
                <AlertDescription>
                  <ul>
                    {issues.map((issue) => (
                      <li key={fieldId(issue)}>
                        <a
                          className="flex items-center underline"
                          href={`#${fieldId(issue)}`}
                          onClick={(event) => {
                            event.preventDefault();
                            focusField(fieldId(issue));
                          }}
                        >
                          {issue.index === undefined
                            ? verificationIssueMessage(issue)
                            : m.settings_verification_link_issue({
                                number: links.indexOf(populated[issue.index]!) + 1,
                                message: verificationIssueMessage(issue),
                              })}
                        </a>
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}
            <FieldGroup className="gap-4">
              {lookup === 'unavailable' && (
                <p role="alert">
                  {m.av_subject_unavailable()}{' '}
                  <Button type="button" variant="outline" onClick={() => setLookup('pending')}>
                    {m.settings_retry()}
                  </Button>
                </p>
              )}
              {lookup === 'pending' && <p role="status">{m.av_loading()}</p>}
              <VerificationSubjectChooser
                owner={verificationCapability.ownerKey(controller.accountId, csrfToken)}
                selected={selected}
                onSelect={(subject) => {
                  setSelected(subject);
                  if (subject && (subject.type === m.settings_verification_organization()) !== organization)
                    setRelationship('representative');
                  cancelFocusIntent();
                  setConfirmation(null);
                }}
                disabled={lookup === 'pending' || pending || !csrfToken}
                search={verificationCapability.search}
              />
              <Field>
                <FieldLabel htmlFor={`${id}-relationship`}>{m.agentclaim_relationship()}</FieldLabel>
                <Select
                  items={(['self', 'pen_name', 'representative'] as const).map((value) => ({
                    label: relationshipLabel(value),
                    value,
                  }))}
                  value={relationship}
                  disabled={pending || !csrfToken}
                  onValueChange={(value) => {
                    if (value === 'self' || value === 'pen_name' || value === 'representative') setRelationship(value);
                  }}
                >
                  <SelectTrigger id={`${id}-relationship`} className="ui-control w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {!selfVerified &&
                      (!selected || (selected.type === m.settings_verification_organization()) === organization) && (
                        <SelectItem value="self">{m.agentclaim_self()}</SelectItem>
                      )}
                    {!organization && selected?.type !== m.settings_verification_organization() && (
                      <SelectItem value="pen_name">{m.agentclaim_pen()}</SelectItem>
                    )}
                    <SelectItem value="representative">{m.agentclaim_rep()}</SelectItem>
                  </SelectContent>
                </Select>
                <FieldDescription>
                  {relationship === 'self' ? m.agentclaim_self_help() : m.agentclaim_private_help()}
                </FieldDescription>
              </Field>
              <Field data-invalid={errors.has(`${id}-statement`)}>
                <FieldLabel htmlFor={`${id}-statement`}>{m.settings_verification_statement()}</FieldLabel>
                <Textarea
                  id={`${id}-statement`}
                  value={statement}
                  placeholder={m.settings_verification_statement_hint()}
                  aria-invalid={errors.has(`${id}-statement`)}
                  aria-describedby={`${id}-statement-count${errors.has(`${id}-statement`) ? ` ${id}-statement-error` : ''}`}
                  onChange={(event) => setStatement(event.target.value)}
                />
                <FieldDescription id={`${id}-statement-count`}>
                  {m.settings_verification_characters({ count: verificationCharacterCount(statement) })}
                </FieldDescription>
                {errors.has(`${id}-statement`) ? (
                  <FieldDescription id={`${id}-statement-error`} className="text-destructive">
                    {errors.get(`${id}-statement`)}
                  </FieldDescription>
                ) : null}
              </Field>
              <VerificationLinks id={id} rows={links} onChange={setLinks} errors={errors} />
            </FieldGroup>
            <Button
              type="submit"
              className={verificationActionClassName}
              disabled={!csrfToken || !canRequest || pending || !selected}
            >
              {m.settings_verification_submit()}
            </Button>
          </form>
        ) : null}
        {canWithdraw ? (
          confirmation !== null && confirmation === observation ? (
            <Alert>
              <AlertTitle
                id={`${id}-verification-confirmation-heading`}
                tabIndex={-1}
                className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {m.settings_verification_confirm_title()}
              </AlertTitle>
              <AlertDescription className="flex min-w-0 max-w-full flex-wrap gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  className={verificationActionClassName}
                  id={`${id}-verification-confirm`}
                  disabled={pending || !csrfToken}
                  onClick={() => void withdraw()}
                >
                  {m.settings_verification_confirm_withdraw()}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={verificationActionClassName}
                  id={`${id}-verification-cancel`}
                  onClick={cancelConfirmation}
                >
                  {m.settings_verification_cancel()}
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <Button
              type="button"
              variant="outline"
              className={verificationActionClassName}
              id={`${id}-verification-withdraw`}
              onClick={openConfirmation}
            >
              {m.av_withdraw()}
            </Button>
          )
        ) : null}
        {!state.attempt ? refreshStatus : null}
      </ContentSectionBody>
    </ContentSection>
  );
}
