import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { browserAdmissions } from './admissions/source';
import { MyAdmissionPanel } from './admissions/personal';
import type { JoinPolicy } from './realm-policy';
import { useSession } from '../session/query';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import { AccountActionDialog } from '../session/account-action-dialog';
import type { RealmHome } from './realm-page-model';
import {
  RealmAdmissionAccount,
  RealmJoinedAction,
  RealmParticipationView,
  type MembershipProblem,
  type MembershipRefreshState,
} from './realm-participation';
import { changeRealmMembership } from './realm-actions';
import { readRealmJoinAdvice } from './realm-membership-actions';
import { membershipDelays } from './membership-progress';
import {
  realmMembershipQuery,
  refreshJoinedRealmFollow,
  refreshRealmMembership,
  type RealmViewer,
} from './realm-membership-queries';
import {
  beginRealmMembershipRead,
  hasCurrentRealmMembership,
  realmMembershipObservationVersion,
  useRealmMembershipCaller,
  type RealmMembershipCommandAttempt,
  type RealmMembershipCaller,
} from './realm-membership-lifetime';
import {
  classifyRealmLeaveFailure,
  realmLeaveReadResolves,
  type RealmLeaveRecoveryState,
} from './realm-leave-recovery';
import { RealmLeaveRecovery, type RealmLeaveCheck } from './realm-leave-recovery.tsx';
import type { NativeRealmHomeObservation } from './realm-home-native';
import { RealmMemberGuide, type RealmMemberGuideSource } from './realm-membership-guide';
import { useRealmPageLifetime } from './realm-page-lifetime';
import {
  useRealmCompletionFocus,
  type RealmCompleted,
  type RealmMembershipCompletion,
  type RealmCompletionFocus,
} from './realm-community/completion';

export type { RealmMembershipCompletion } from './realm-community/completion';

export type RealmMembershipCheck = { status: 'loading' | 'unavailable'; retry: () => Promise<unknown> };

/** Keep keyboard intent above the public and personal homes, which have separate lifetimes. */
export function useRealmMembershipCheck({
  check,
  scope,
  currentReader,
  pageRoot,
}: {
  check: RealmMembershipCheck | null | undefined;
  scope: string;
  currentReader: boolean;
  pageRoot: React.RefObject<HTMLElement | null>;
}) {
  const capture = useRealmCompletionFocus();
  const pending = useRef<{ scope: string; focus: RealmCompletionFocus } | null>(null);
  useEffect(() => {
    const intent = pending.current;
    if (!intent || !currentReader || check?.status === 'loading') return;
    pending.current = null;
    if (intent.scope !== scope) return intent.focus.cancel();
    const membership = pageRoot.current?.querySelector<HTMLElement>('[data-slot="realm-membership"]');
    intent.focus.restore(membership ?? null);
  }, [scope, currentReader, check?.status, pageRoot]);

  if (!check) return null;
  return (
    <section
      data-slot="realm-membership"
      tabIndex={-1}
      aria-label={m.realm_membership_label()}
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-sm @3xl/realm:justify-end"
    >
      <p role="status">
        {check.status === 'loading' ? m.realm_membership_loading() : m.realm_membership_unavailable()}
      </p>
      {check.status === 'unavailable' ? (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          onClick={(event) => {
            pending.current = { scope, focus: capture(event) };
            void check.retry();
          }}
        >
          {m.realm_membership_retry()}
        </Button>
      ) : null}
    </section>
  );
}

type MembershipOperation = {
  caller: RealmMembershipCaller;
  kind: 'command' | 'check';
  action?: 'join' | 'leave';
  focus: MembershipFocus | null;
};

type MembershipFocus = {
  caller: RealmMembershipCaller;
  control: HTMLElement;
  cancel: () => void;
};

/** Joining and following the same Realm are independent choices. */
export function RealmMembership({
  realm,
  returnTo,
  guide,
  memberLabel,
  admittedAction,
  admissionReader,
  onCheckMembership,
  nativeObservation,
  sourceIdentity,
  onCompleted,
  compact = false,
}: {
  realm: Pick<RealmHome, 'id' | 'viewer' | 'nativeSource'> & { visibility: RealmHome['visibility'] | 'unknown' };
  returnTo: string;
  guide?: RealmMemberGuideSource | undefined;
  memberLabel?: string;
  admittedAction?: 'join' | 'leave' | 'sign-in' | null | undefined;
  admissionReader?: string | null;
  onCheckMembership?: (() => Promise<unknown>) | undefined;
  nativeObservation?: NativeRealmHomeObservation;
  sourceIdentity?: string | null;
  onCompleted?: RealmCompleted<RealmMembershipCompletion>;
  compact?: boolean;
}) {
  const { state: session, csrfToken, subject } = useSession();
  const admissionAccountId =
    realm.visibility === 'protected' && session === 'signed-in' && subject && subject === admissionReader
      ? subject
      : null;
  if (nativeObservation)
    return (
      <NativeMembership
        realmId={realm.id}
        visibility={realm.visibility}
        joinPolicy={realm.nativeSource?.realm.joinPolicy}
        returnTo={returnTo}
        guide={guide}
        observation={nativeObservation}
        onCheckMembership={onCheckMembership}
        admissionAccountId={admissionAccountId}
        sourceIdentity={sourceIdentity ?? null}
        session={session}
        subject={subject ?? null}
        csrfToken={csrfToken}
        onCompleted={onCompleted}
        compact={compact}
      />
    );
  if (session === 'unknown' || session === 'unavailable') return null;
  if (session === 'signed-out') {
    if (admittedAction !== undefined && admittedAction !== 'sign-in') return null;
    if (realm.visibility === 'protected')
      return (
        <section
          className="rounded-2xl bg-card p-3 text-card-foreground"
          aria-label={m.realm_membership_label()}
          data-slot="realm-membership"
        >
          <p className="text-sm">{m.realm_protected_admission()}</p>
        </section>
      );
    return (
      <section aria-label={m.realm_membership_label()} data-slot="realm-membership" data-member-state="none">
        <AccountActionDialog returnTo={returnTo} trigger={<Button className="ui-control">{m.realm_join()}</Button>} />
      </section>
    );
  }
  if (!subject) return null;
  return (
    <PersonalMembership
      key={`${realm.id}:${subject}`}
      realm={realm}
      admissionAccountId={admissionAccountId}
      subject={subject}
      csrfToken={csrfToken}
      memberLabel={memberLabel}
      admittedAction={admittedAction}
      onCompleted={onCompleted}
      compact={compact}
    />
  );
}

// Keep the same bounded read budget through a Home refresh or same-source remount.
// This is keyed by the retained command, never by the shared Realm or Account.
type HomeCheck = { revision: number; accepted: boolean; count: number };
const homeChecks = new WeakMap<RealmMembershipCommandAttempt, HomeCheck>();

function useJoinedFollow(caller: RealmMembershipCaller) {
  const task = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => task.current?.abort(), [caller]);
  return (current: () => boolean) => {
    task.current?.abort();
    const controller = new AbortController();
    task.current = controller;
    void refreshJoinedRealmFollow(caller.client, caller.subject, caller.realmId, current, controller.signal);
  };
}

function NativeMembership({
  realmId,
  joinPolicy,
  visibility,
  returnTo,
  guide,
  observation,
  admissionAccountId,
  onCheckMembership,
  sourceIdentity,
  session,
  subject,
  csrfToken,
  onCompleted,
  compact,
}: {
  realmId: string;
  joinPolicy: JoinPolicy | undefined;
  visibility: RealmHome['visibility'] | 'unknown';
  returnTo: string;
  guide: RealmMemberGuideSource | undefined;
  observation: NativeRealmHomeObservation;
  admissionAccountId: string | null;
  onCheckMembership: (() => Promise<unknown>) | undefined;
  sourceIdentity: string | null;
  session: ReturnType<typeof useSession>['state'];
  subject: string | null;
  csrfToken: string | null;
  onCompleted?: RealmCompleted<RealmMembershipCompletion> | undefined;
  compact: boolean;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const lifetime = useRealmPageLifetime();
  const caller = useRealmMembershipCaller(client, realmId, subject ?? '', csrfToken);
  const refreshFollow = useJoinedFollow(caller);
  const currentObservation = useRef(observation);
  currentObservation.current = observation;
  const captureFocus = useRealmCompletionFocus();
  const summary = useRef<HTMLElement>(null);
  const acknowledged = useRef<{
    command: RealmMembershipCommandAttempt;
    caller: RealmMembershipCaller;
    focus: RealmCompletionFocus | undefined;
  } | null>(null);
  const [completed, setCompleted] = useState<{
    receipt: RealmMembershipCompletion;
    focus: RealmCompletionFocus;
  } | null>(null);
  const delivered = useRef(new WeakSet<RealmMembershipCompletion>());
  const source = observation;
  const observationVersion = realmMembershipObservationVersion(source);
  const [attemptRevision, setAttemptRevision] = useState(0);
  const [busy, setBusy] = useState<{
    attempt: RealmMembershipCommandAttempt;
    caller: RealmMembershipCaller;
    observation: NativeRealmHomeObservation;
  } | null>(null);
  const attempt = useMemo(
    () => (subject ? caller.store.nativeCommand(realmId, subject) : null),
    [attemptRevision, caller, realmId, subject],
  );
  const lifetimeCurrent = !lifetime || lifetime.current();
  const current = () => currentObservation.current === source && (!lifetime || lifetime.current());
  const joinCandidate = source.viewer.state === 'member' && source.viewer.membership === 'none';
  const byDecision = joinPolicy === 'approval_required' || joinPolicy === 'invite_only';
  const open = visibility === 'public' && (joinPolicy === undefined || joinPolicy === 'open');
  const admissions = useMemo(
    () => (byDecision && subject && csrfToken ? browserAdmissions(subject, csrfToken) : null),
    [byDecision, subject, csrfToken, caller],
  );
  const canCheck =
    !!admissions &&
    !attempt &&
    joinCandidate &&
    session === 'signed-in' &&
    source.actions.participate !== 'banned' &&
    source.actions.participate !== 'orphaned' &&
    current() &&
    caller.isCurrent();
  const adviceKey = ['realm-membership-advice', realmId, caller.revision, observationVersion] as const;
  const joinAdvice = useQuery({
    queryKey: adviceKey,
    enabled:
      session === 'signed-in' &&
      !!subject &&
      !!csrfToken &&
      caller.isReady() &&
      joinCandidate &&
      source.actions.participate === 'admitted' &&
      !attempt &&
      open &&
      current(),
    queryFn: async ({ signal }) => {
      const read = beginRealmMembershipRead(caller, signal, adviceKey);
      try {
        read.assertCurrent();
        const result = await readRealmJoinAdvice({ data: { realmId } });
        read.assertCurrent();
        return result;
      } finally {
        read.finish();
      }
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const canJoin =
    joinCandidate &&
    source.actions.participate === 'admitted' &&
    open &&
    !attempt &&
    !joinAdvice.isFetching &&
    !joinAdvice.isError &&
    joinAdvice.data?.state === 'current' &&
    joinAdvice.data.allowed &&
    caller.isCurrent() &&
    current();
  const action = attempt ? null : source.actions.leave === 'admitted' ? 'leave' : canJoin ? 'join' : null;
  const signIn =
    joinPolicy !== 'closed' &&
    session === 'signed-out' &&
    source.viewer.state === 'anonymous' &&
    source.actions.join === 'sign-in';
  const busyNow =
    !!busy && busy.attempt === attempt && busy.observation === source && busy.caller.isCurrent() && current();

  const pending = !!attempt && caller.store.nativeCommandAcknowledged(attempt);

  useEffect(() => {
    if (!subject || !attempt || !pending || attempt.observation === observationVersion) return;
    const accepted = acknowledged.current?.command === attempt ? acknowledged.current : null;
    // A same-source remount can paint before the replacement lifetime connects; wait rather than retire.
    if (!current() || !caller.isCurrent()) return;
    const owner = accepted?.caller ?? caller;
    const sameSource = attempt.source && attempt.source === sourceIdentity;
    const standing = source.viewer.state === 'member' ? source.viewer : null;
    const membership = standing?.membership;
    const membershipMatches =
      membership !== undefined &&
      (attempt.body.action === 'join' ? membership === 'member' || membership === 'pending' : membership === 'none') &&
      owner.isCurrent();
    if ((attempt.source && !sameSource) || !standing || !membershipMatches) {
      if (sameSource && owner.isCurrent()) return;
      acknowledged.current = null;
      accepted?.focus?.cancel();
      caller.store.retireNativeCommandAcknowledgement(attempt);
      setAttemptRevision((revision) => revision + 1);
      return;
    }
    acknowledged.current = null;
    caller.store.discardNativeCommand(realmId, subject, attempt);
    setAttemptRevision((revision) => revision + 1);
    setBusy(null);
    const receiptCurrent = () => owner.isCurrent() && current();
    const focus = accepted?.focus ?? {
      eligible: () => document.activeElement === document.body,
      restore(fallback: HTMLElement | null) {
        if (document.activeElement === document.body && fallback?.isConnected) fallback.focus({ preventScroll: true });
      },
      cancel() {},
    };
    setCompleted({
      receipt: {
        realmId,
        action: attempt.body.action,
        membership,
        current: receiptCurrent,
        focusEligible: () => receiptCurrent() && focus.eligible(),
      },
      focus,
    });
  }, [
    attempt,
    caller,
    lifetime,
    lifetimeCurrent,
    observationVersion,
    pending,
    realmId,
    source,
    sourceIdentity,
    subject,
  ]);

  useEffect(() => {
    if (!completed || attempt || !completed.receipt.current() || delivered.current.has(completed.receipt)) return;
    delivered.current.add(completed.receipt);
    setCompleted(null);
    const eligible = completed.receipt.focusEligible();
    if (subject && completed.receipt.action === 'join' && completed.receipt.membership === 'member')
      refreshFollow(completed.receipt.current);
    const handedOff = onCompleted?.(completed.receipt) === true;
    if (eligible && !handedOff && completed.receipt.current()) completed.focus.restore(summary.current);
    else completed.focus.cancel();
  }, [completed, attempt, onCompleted]);

  const standingMessage = (() => {
    if (source.viewer.state !== 'member') return null;
    if (source.viewer.membership === 'pending') return m.realm_state_pending();
    if (source.viewer.membership === 'member' && !compact) return m.realm_state_member();
    return null;
  })();
  const admissionMessage = (() => {
    if (source.viewer.state === 'banned' || source.actions.participate === 'banned') return m.realm_banned();
    if (source.viewer.state === 'orphaned' || source.actions.participate === 'orphaned')
      return m.realm_claim_orphaned();
    if (source.viewer.state === 'denied') return m.realm_native_access_denied();
    if (source.viewer.state === 'unavailable') return m.realm_membership_unavailable();
    if ((joinCandidate || source.viewer.state === 'anonymous') && !attempt) {
      if (joinPolicy === 'closed') return m.realm_policy_closed();
      if (byDecision)
        return canCheck ? null : joinPolicy === 'invite_only' ? m.realm_policy_invite() : m.realm_policy_approval();
    }
    if (source.actions.participate === 'denied') return m.realm_native_access_denied();
    if (source.actions.participate === 'unavailable') return m.realm_participation_unconfirmed();
    if (source.actions.participate === 'sign-in') return null;
    if (joinCandidate && !attempt) {
      if (visibility === 'protected') return m.realm_protected_admission();
      if (joinAdvice.isFetching || joinAdvice.isPending) return m.realm_membership_loading();
      if (joinAdvice.data?.state === 'refused') return m.realm_membership_advice_refused();
      if (joinAdvice.data?.state === 'current' && !joinAdvice.data.allowed) return m.rw_realm_public_join_denied();
      if (joinAdvice.data?.state === 'withheld') return m.realm_membership_unavailable();
      if (joinAdvice.isError || joinAdvice.data?.state === 'unavailable' || !caller.isReady())
        return m.realm_membership_unavailable();
    }
    return null;
  })();
  const [refusal, setRefusal] = useState<{
    owner: RealmMembershipCaller;
    observation: NativeRealmHomeObservation;
    recovery: RealmLeaveRecoveryState;
  } | null>(null);
  const [standingRead, setStandingRead] = useState<{
    caller: RealmMembershipCaller;
    source: NativeRealmHomeObservation;
    state: RealmLeaveCheck;
  } | null>(null);
  const check = standingRead?.caller === caller && standingRead.source === source ? standingRead.state : null;
  const refused =
    refusal?.owner === caller && refusal.observation === source && caller.isCurrent() && current()
      ? refusal.recovery
      : null;
  const progress = attempt && homeChecks.get(attempt);
  const delay =
    attempt &&
    progress &&
    progress.revision === caller.revision &&
    progress.accepted === pending &&
    !busyNow &&
    !check &&
    subject === attempt.actor &&
    current() &&
    caller.isCurrent() &&
    source.viewer.state === 'member' &&
    (attempt.observation === observationVersion || (attempt.source && attempt.source === sourceIdentity)) &&
    (pending || progress.count === 0)
      ? (membershipDelays[progress.count] ?? null)
      : null;
  useVisibleRead(progress, delay, () => {
    if (
      !attempt ||
      !progress ||
      homeChecks.get(attempt) !== progress ||
      caller.store.nativeCommand(realmId, attempt.actor) !== attempt ||
      caller.store.nativeCommandAcknowledged(attempt) !== progress.accepted ||
      !current() ||
      !caller.isCurrent()
    )
      return;
    homeChecks.set(attempt, { ...progress, count: progress.count + 1 });
    void checkStanding();
  });
  const checking = delay !== null || check === 'checking';
  const operationMessage = (() => {
    if (!attempt) return null;
    if (busyNow) return m.realm_state_pending();
    if (!pending) return checking ? m.realm_membership_loading() : m.realm_membership_command_uncertain();
    if (check === 'checking') return m.realm_membership_checking();
    if (check === 'unavailable') return m.realm_membership_pending_unavailable();
    return attempt.body.action === 'join' ? m.realm_membership_join_accepted() : m.realm_membership_still_pending();
  })();

  async function checkStanding(event?: MouseEvent<HTMLButtonElement>) {
    if (check === 'checking' || !current() || !caller.isCurrent()) return;
    if (event && pending) {
      if (caller.store.nativeCommand(realmId, attempt.actor) !== attempt) return;
      acknowledged.current = { command: attempt, caller, focus: captureFocus(event) };
    }
    setStandingRead({ caller, source, state: 'checking' });
    try {
      if (onCheckMembership) await onCheckMembership();
      else await router.invalidate();
      if (!current() || !caller.isCurrent()) return;
      setRefusal(null);
      setStandingRead(null);
    } catch {
      if (current() && caller.isCurrent()) {
        if (attempt) homeChecks.delete(attempt);
        setStandingRead({ caller, source, state: 'unavailable' });
      }
    }
  }

  async function submit(
    action: 'join' | 'leave' | null,
    event?: MouseEvent<HTMLButtonElement>,
    retry?: RealmMembershipCommandAttempt,
  ) {
    if (busyNow || !current() || !caller.isCurrent() || session !== 'signed-in' || !subject || !csrfToken) return;
    if (refused || pending) return;
    if (!retry && (!action || (action === 'join' ? !canJoin : source.actions.leave !== 'admitted'))) return;
    const command =
      retry ??
      caller.store.retainNativeCommand({
        realmId,
        actor: subject,
        credential: csrfToken,
        body: { realmId, action: action!, idempotencyKey: crypto.randomUUID() },
        observation: observationVersion,
        source: sourceIdentity,
      });
    if (retry && caller.store.nativeCommand(realmId, subject) !== retry) return;
    const focus = event ? captureFocus(event) : undefined;
    setAttemptRevision((revision) => revision + 1);
    setBusy({ attempt: command, caller, observation: source });
    const stillCurrent = () =>
      current() && caller.isCurrent() && caller.store.nativeCommand(realmId, subject) === command;
    try {
      const result = await changeRealmMembership({
        data: command.body,
        headers: { 'X-CSRF-Token': command.credential },
      });
      if (!stillCurrent()) return;
      if (result.outcome === 'accepted') {
        caller.store.acknowledgeNativeCommand(command, result.workflowId);
        acknowledged.current = { command, caller, focus };
        void client.invalidateQueries({ queryKey: ['my-realms'] });
      } else if (command.body.action === 'leave' && result.effect === 'not-applied') {
        caller.store.discardNativeCommand(realmId, subject, command);
        setAttemptRevision((revision) => revision + 1);
        setBusy(null);
        setStandingRead(null);
        setRefusal({ owner: caller, observation: source, recovery: classifyRealmLeaveFailure(result) });
      }
    } catch {
      // Keep the exact attempt available for a deliberate same-key retry or discard.
    } finally {
      if (stillCurrent()) {
        homeChecks.set(command, {
          revision: caller.revision,
          accepted: caller.store.nativeCommandAcknowledged(command),
          count: 0,
        });
        setStandingRead(null);
        setBusy(null);
        setAttemptRevision((revision) => revision + 1);
      }
    }
  }

  function discardAttempt() {
    if (!subject || !attempt) return;
    caller.store.discardNativeCommand(realmId, subject, attempt);
    acknowledged.current?.focus?.cancel();
    acknowledged.current = null;
    setAttemptRevision((revision) => revision + 1);
    setBusy(null);
  }

  function admissionCurrent() {
    return (
      !!admissionAccountId &&
      joinCandidate &&
      !attempt &&
      source.actions.participate === 'admitted' &&
      current() &&
      caller.isCurrent() &&
      !caller.store.nativeCommand(realmId, admissionAccountId)
    );
  }

  const adviceRetry =
    !attempt &&
    joinCandidate &&
    source.actions.participate === 'admitted' &&
    open &&
    (joinAdvice.isFetching || joinAdvice.isPending || joinAdvice.isError || joinAdvice.data?.state === 'unavailable');
  const adviceRetryDisabled = joinAdvice.isFetching || !caller.isReady() || !current();

  const joined =
    compact && session === 'signed-in' && source.viewer.state === 'member' && source.viewer.membership === 'member';
  const guideCurrent = () =>
    !!guide &&
    joined &&
    guide.reader === subject &&
    guide.realm.id === realmId &&
    guide.realm.nativeObservation === source &&
    guide.navigation.current() &&
    current() &&
    caller.isCurrent() &&
    !caller.store.nativeCommand(realmId, guide.reader);
  if (
    !standingMessage &&
    !admissionMessage &&
    !operationMessage &&
    !action &&
    !signIn &&
    !attempt &&
    !adviceRetry &&
    !canCheck &&
    !joined
  )
    return null;
  const membership = (
    <section
      ref={summary}
      tabIndex={-1}
      aria-label={m.realm_membership_label()}
      aria-busy={busyNow || joinAdvice.isFetching || checking}
      className={
        joined && !attempt && !refused && source.actions.participate === 'admitted'
          ? 'flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1 [overflow-wrap:anywhere]'
          : admissionAccountId && admissionCurrent()
            ? 'min-w-0 basis-full space-y-3 [overflow-wrap:anywhere]'
            : 'min-w-0 space-y-3 [overflow-wrap:anywhere]'
      }
      data-slot="realm-membership"
      data-member-state={source.viewer.state === 'member' ? source.viewer.membership : source.viewer.state}
      data-membership-feedback={refused || attempt ? true : undefined}
      data-native-advice={
        busyNow || pending
          ? 'pending'
          : refused
            ? 'refused'
            : attempt
              ? 'uncertain'
              : joinAdvice.isFetching
                ? 'pending'
                : joinAdvice.data?.state === 'current'
                  ? joinAdvice.data.allowed
                    ? 'admitted'
                    : 'denied'
                  : (joinAdvice.data?.state ?? source.actions.participate)
      }
    >
      <div data-slot="current-status" className="min-w-0 space-y-1 empty:hidden">
        {standingMessage ? (
          <p role="status" className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {standingMessage}
          </p>
        ) : null}
        {admissionMessage ? (
          <p role="status" className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {admissionMessage}
          </p>
        ) : null}
        {canCheck && admissions && (
          <MyAdmissionPanel
            key={JSON.stringify([realmId, observationVersion, caller.revision])}
            compact
            privateHome={visibility === 'protected'}
            owner={{ realmId, source: admissions, current: () => current() && caller.isCurrent() }}
            openRealm={() => void checkStanding()}
          />
        )}
        {admissionAccountId && admissionCurrent() ? (
          <RealmAdmissionAccount
            key={`${lifetime?.admission.readId}:${observationVersion}:${caller.revision}:${admissionAccountId}`}
            accountId={admissionAccountId}
            isCurrent={admissionCurrent}
            onCheck={canCheck ? undefined : onCheckMembership}
          />
        ) : null}
        {operationMessage ? (
          <p role="status" className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {operationMessage}
          </p>
        ) : null}
      </div>
      <div data-slot="actions" className="flex min-w-0 flex-wrap items-center gap-3 empty:hidden">
        {refused ? (
          <RealmLeaveRecovery
            realmId={realmId}
            recovery={refused}
            check={check}
            busy={check === 'checking'}
            ready={false}
            onCheck={() => void checkStanding()}
          />
        ) : checking ? null : pending ? (
          <Button
            className="ui-control"
            variant="outline"
            disabled={!caller.isCurrent() || !current()}
            onClick={(event) => void checkStanding(event)}
          >
            {m.realm_membership_retry()}
          </Button>
        ) : busyNow ? null : attempt ? (
          <>
            <Button
              className="ui-control text-start"
              disabled={!current() || !caller.isCurrent() || session !== 'signed-in' || !subject || !csrfToken}
              onClick={(event) => void submit(null, event, attempt)}
            >
              {m.realm_membership_command_retry()}
            </Button>
            <Button variant="outline" className="ui-control text-start" onClick={discardAttempt}>
              {m.realm_membership_command_discard()}
            </Button>
          </>
        ) : signIn ? (
          <AccountActionDialog
            returnTo={returnTo}
            trigger={<Button className="ui-control">{byDecision ? m.account_sign_in() : m.realm_join()}</Button>}
          />
        ) : joined ? (
          action === 'leave' ? (
            <RealmJoinedAction disabled={!subject || !csrfToken || !current()} onLeave={() => void submit('leave')} />
          ) : (
            <span className="text-sm">{m.realm_joined()}</span>
          )
        ) : action ? (
          <Button
            className={compact ? 'ui-control' : 'ui-control text-start'}
            disabled={
              session !== 'signed-in' || !subject || !csrfToken || !current() || (action === 'join' && !canJoin)
            }
            onClick={(event) => void submit(action, event)}
          >
            {action === 'join' ? m.realm_join() : m.realm_leave()}
          </Button>
        ) : null}
        {adviceRetry ? (
          <Button
            variant="outline"
            className="ui-control text-start"
            disabled={adviceRetryDisabled}
            onClick={() => void joinAdvice.refetch()}
          >
            {joinAdvice.isFetching ? m.realm_membership_loading() : m.realm_membership_retry()}
          </Button>
        ) : null}
      </div>
    </section>
  );
  return (
    <>
      {membership}
      {guide && !attempt && !refused && guideCurrent() ? (
        <RealmMemberGuide
          key={`${lifetime?.admission.readId}:${observationVersion}:${caller.revision}`}
          source={guide}
          initiallyOpen={
            completed?.receipt.action === 'join' &&
            completed.receipt.membership === 'member' &&
            completed.receipt.current()
          }
          current={guideCurrent}
          checkMembership={onCheckMembership}
        />
      ) : null}
    </>
  );
}

function PersonalMembership({
  realm,
  admissionAccountId,
  subject,
  csrfToken,
  memberLabel,
  admittedAction,
  onCompleted,
  compact,
}: {
  realm: Pick<RealmHome, 'id' | 'viewer'> & { visibility: RealmHome['visibility'] | 'unknown' };
  admissionAccountId: string | null;
  subject: string;
  csrfToken: string | null;
  memberLabel?: string | undefined;
  admittedAction?: 'join' | 'leave' | 'sign-in' | null | undefined;
  onCompleted?: RealmCompleted<RealmMembershipCompletion> | undefined;
  compact: boolean;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const caller = useRealmMembershipCaller(client, realm.id, subject, csrfToken);
  const refreshFollow = useJoinedFollow(caller);
  const lifetime = useRealmPageLifetime();
  const query = useQuery(realmMembershipQuery(realm.id, subject, caller));
  const [pending, setPending] = useState<{
    target?: 'member' | 'none' | undefined;
    cycle: number;
    caller: RealmMembershipCaller;
    focus?: MembershipFocus | null;
  } | null>(null);
  const [busy, setBusy] = useState<{ value: boolean; caller: RealmMembershipCaller } | null>(null);
  const [problem, setProblem] = useState<MembershipProblem>(null);
  const [refresh, setRefresh] = useState<{
    value: MembershipRefreshState;
    caller: RealmMembershipCaller;
  } | null>(null);
  const [verifyLeave, setVerifyLeave] = useState<MembershipOperation>();
  const [leaveRecovery, setLeaveRecovery] = useState<RealmLeaveRecoveryState | null>(null);
  const [leaveCheck, setLeaveCheck] = useState<{
    value: RealmLeaveCheck;
    caller: RealmMembershipCaller;
  } | null>(null);
  const inFlight = useRef<MembershipOperation | null>(null);
  const attempt = useRef<{ action: 'join' | 'leave'; idempotencyKey: string; csrfToken: string } | null>(null);
  const previousCaller = useRef(caller);
  const initialAuthority = useRef({ store: caller.store, revision: caller.revision });
  const summary = useRef<HTMLElement>(null);
  const activation = useRef<HTMLElement | null>(null);
  const resultFocus = useRef<MembershipFocus | null>(null);
  const [settledFocus, setSettledFocus] = useState<MembershipFocus | null>(null);
  const [completed, setCompleted] = useState<RealmMembershipCompletion | null>(null);
  const delivered = useRef(new WeakSet<RealmMembershipCompletion>());
  const standingIsCurrent = hasCurrentRealmMembership(client, realm.id, subject, caller);
  const viewer = standingIsCurrent
    ? (query.data ?? client.getQueryData<RealmViewer>(realmMembershipQuery(realm.id, subject).queryKey))
    : undefined;
  const fetchedRevision = useRef<number | null>(null);
  useEffect(() => {
    if (!caller.isReady()) return;
    if (fetchedRevision.current === caller.revision) return;
    if (hasCurrentRealmMembership(client, realm.id, subject, caller)) {
      fetchedRevision.current = caller.revision;
      return;
    }
    const state = client.getQueryState(realmMembershipQuery(realm.id, subject).queryKey);
    fetchedRevision.current = caller.revision;
    if (state?.fetchStatus === 'fetching') return;
    void client.fetchQuery(realmMembershipQuery(realm.id, subject, caller)).catch(() => {});
  }, [caller, client, realm.id, subject]);
  const currentPending = pending?.caller.isCurrent() ? pending : null;
  const currentBusy = busy?.caller.isCurrent() ? busy.value : false;
  const currentProblem = viewer || problem?.outcome === 'closed' ? problem : null;
  const currentRecovery = viewer ? leaveRecovery : null;
  const currentRefresh = refresh?.caller.isCurrent() ? refresh.value : null;
  const currentLeaveCheck = leaveCheck?.caller.isCurrent() ? leaveCheck.value : null;

  // Only the explicit operation may carry keyboard position through its existing settlement path.
  function captureActivation(event: MouseEvent<HTMLDivElement>) {
    resultFocus.current?.cancel();
    const control = (event.target as HTMLElement).closest<HTMLElement>('button');
    activation.current = event.detail === 0 && control?.ownerDocument.activeElement === control ? control : null;
  }

  function startResultFocus(owner: RealmMembershipCaller) {
    resultFocus.current?.cancel();
    const control = activation.current;
    activation.current = null;
    setSettledFocus(null);
    if (!control || !owner.isCurrent()) return null;
    const document = control.ownerDocument;
    const cancel = () => {
      if (resultFocus.current === handoff) resultFocus.current = null;
      document.removeEventListener('focusin', onFocus, true);
      document.removeEventListener('focusout', onBlur, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', onKey, true);
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target !== control) cancel();
    };
    const onBlur = (event: FocusEvent) => {
      // Removing or disabling the source is part of the transition, not a user focus move.
      if (event.target !== control) return;
      if (event.relatedTarget) cancel();
      else
        queueMicrotask(() => {
          if (control.isConnected && !control.hasAttribute('disabled') && document.activeElement !== control) cancel();
        });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab') cancel();
    };
    const handoff = { caller: owner, control, cancel };
    resultFocus.current = handoff;
    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('focusout', onBlur, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', onKey, true);
    return handoff;
  }

  useEffect(() => () => resultFocus.current?.cancel(), [caller]);

  useEffect(() => {
    if (!completed || !completed.current() || currentBusy || currentPending || query.isFetching || query.isError)
      return;
    if (delivered.current.has(completed)) return;
    delivered.current.add(completed);
    const eligible = completed.focusEligible();
    const handedOff = onCompleted?.(completed) === true;
    if (eligible && handedOff) resultFocus.current?.cancel();
  }, [completed, currentBusy, currentPending, query.isFetching, query.isError, onCompleted]);

  useEffect(() => {
    const handoff = resultFocus.current;
    if (!handoff) return;
    if (handoff.caller !== caller || !handoff.caller.isCurrent()) {
      handoff.cancel();
      return;
    }
    if (
      handoff !== settledFocus ||
      currentBusy ||
      currentPending ||
      currentProblem?.outcome === 'closed' ||
      query.isFetching ||
      query.isError ||
      !viewer ||
      viewer.state === 'pending'
    )
      return;
    if (currentProblem?.outcome === 'closed' && !handoff.control.isConnected) return;
    handoff.cancel();
    const document = handoff.control.ownerDocument;
    if (document.activeElement && document.activeElement !== document.body) return;
    if (handoff.control.isConnected) {
      if (!handoff.control.hasAttribute('disabled')) handoff.control.focus({ preventScroll: true });
    } else if (summary.current?.isConnected) summary.current.focus({ preventScroll: true });
  });

  useEffect(() => {
    const previous = previousCaller.current;
    previousCaller.current = caller;
    const operation = inFlight.current;
    if (
      operation?.caller === previous &&
      operation.kind === 'command' &&
      operation.action === 'leave' &&
      attempt.current?.action === 'leave'
    )
      setLeaveRecovery({ kind: 'uncertain', ownerReason: 'unavailable' });
  }, [caller]);

  useEffect(() => {
    const firstAuthority = initialAuthority.current;
    const isInitialAuthority = firstAuthority.store === caller.store && firstAuthority.revision === caller.revision;
    if (
      viewer?.state === 'pending' &&
      currentProblem?.outcome !== 'closed' &&
      !currentRecovery &&
      !currentPending &&
      isInitialAuthority
    )
      setPending({ cycle: 0, caller });
  }, [viewer?.state, currentProblem, currentRecovery, currentPending, caller]);

  useEffect(() => {
    if (!currentPending) return;
    const controller = new AbortController();
    const cycle = currentPending;
    const current = () => !controller.signal.aborted && cycle.caller.isCurrent();
    setRefresh({ value: 'checking', caller: cycle.caller });
    void refreshRealmMembership(
      async () => {
        if (!current()) throw new Error('Realm membership caller retired');
        const result = await client.fetchQuery(realmMembershipQuery(realm.id, subject, cycle.caller));
        if (!current()) throw new Error('Realm membership caller retired');
        return result;
      },
      cycle.target,
      { signal: controller.signal, guard: current },
    ).then(async (result) => {
      if (!current() || result.kind === 'cancelled') return;
      if (result.kind === 'settled' || result.kind === 'denied') {
        await client.invalidateQueries({ queryKey: ['my-realms'] });
        if (!current()) return;
        if (result.kind === 'settled' && cycle.target === 'member' && result.viewer?.state === 'member') {
          refreshFollow(() => cycle.caller.isCurrent());
        } else await client.invalidateQueries({ queryKey: ['follow-state', subject, realm.id] });
        if (!current()) return;
        await router.invalidate();
        if (!current()) return;
        if (result.kind === 'settled' && cycle.target && result.viewer && result.viewer.state !== 'pending') {
          const key = realmMembershipQuery(realm.id, subject, cycle.caller).queryKey;
          // Query's structural sharing may commit a different object from fetchQuery's returned value.
          const observed = client.getQueryData(key);
          const receiptCurrent = () =>
            cycle.caller.isCurrent() &&
            (!lifetime || lifetime.current()) &&
            observed?.state === cycle.target &&
            hasCurrentRealmMembership(client, realm.id, subject, cycle.caller) &&
            client.getQueryData(key) === observed;
          setCompleted({
            realmId: realm.id,
            action: cycle.target === 'member' ? 'join' : 'leave',
            membership: cycle.target,
            current: receiptCurrent,
            focusEligible: () =>
              receiptCurrent() &&
              !!cycle.focus &&
              resultFocus.current === cycle.focus &&
              (cycle.focus.control.ownerDocument.activeElement === cycle.focus.control ||
                cycle.focus.control.ownerDocument.activeElement === cycle.focus.control.ownerDocument.body),
          });
        }
        setSettledFocus(cycle.focus ?? null);
        setPending(null);
        setRefresh(null);
        // No standing read can confirm an interrupted command. Keep its key while an
        // unchanged nonmember still needs to decide whether to retry the same Join.
        if (!(
          currentProblem?.outcome === 'refused' &&
          result.viewer?.state === 'none' &&
          attempt.current?.action === 'join'
        )) {
          setProblem((previous) => (previous?.outcome === 'closed' ? previous : null));
          attempt.current = null;
        }
      } else setRefresh({ value: result.kind, caller: cycle.caller });
    });
    return () => controller.abort();
  }, [currentPending, client, realm.id, subject, router]);

  function isLocked() {
    return !!inFlight.current?.caller.isCurrent();
  }

  function startOperation(
    owner: RealmMembershipCaller,
    kind: MembershipOperation['kind'],
    action?: 'join' | 'leave',
    original?: MembershipOperation,
  ) {
    const focus = original ? original.focus : startResultFocus(owner);
    const operation: MembershipOperation = { caller: owner, kind, focus, ...(action ? { action } : {}) };
    inFlight.current = operation;
    setBusy({ value: true, caller: owner });
    return operation;
  }

  function finishOperation(operation: MembershipOperation) {
    if (inFlight.current === operation && operation.caller.isCurrent()) {
      inFlight.current = null;
      setBusy({ value: false, caller: operation.caller });
    }
  }

  async function checkJoinAdmission() {
    if (
      !caller.isReady() ||
      currentProblem?.outcome !== 'closed' ||
      currentRecovery ||
      currentPending ||
      isLocked() ||
      query.isFetching
    )
      return;
    const operation = startOperation(caller, 'check');
    const isCurrent = () => operation.caller.isCurrent() && inFlight.current === operation;
    setRefresh({ value: 'checking', caller });
    try {
      // One explicit read checks native membership and participation without submitting a command.
      const result = await query.refetch();
      if (!isCurrent()) return;
      if (result.isError || !result.data || !hasCurrentRealmMembership(client, realm.id, subject, caller)) {
        setRefresh({ value: 'unavailable', caller });
        return;
      }
      await client.invalidateQueries({ queryKey: ['my-realms'] });
      if (!isCurrent()) return;
      await client.invalidateQueries({ queryKey: ['follow-state', subject, realm.id] });
      if (!isCurrent()) return;
      // Refresh any page-supplied action admission before releasing the closed notice.
      await router.invalidate();
      if (!isCurrent()) return;
      attempt.current = null;
      setProblem(null);
      setRefresh(null);
      setSettledFocus(operation.focus);
      if (result.data.state === 'pending') setPending({ cycle: 0, caller, focus: operation.focus });
    } catch {
      if (isCurrent()) setRefresh({ value: 'unavailable', caller });
    } finally {
      finishOperation(operation);
    }
  }

  const verifying = verifyLeave?.caller === caller && currentRecovery?.kind === 'uncertain' && !currentLeaveCheck;
  useVisibleRead(verifyLeave, verifying ? 0 : null, () => {
    if (verifying) void checkLeave(verifyLeave);
  });

  async function checkLeave(original?: MembershipOperation) {
    if (!caller.isCurrent() || !currentRecovery || isLocked() || currentPending) return;
    setVerifyLeave(undefined);
    const operation = startOperation(caller, 'check', undefined, original);
    const isCurrent = () => operation.caller.isCurrent() && inFlight.current === operation;
    setLeaveCheck({ value: 'checking', caller });
    try {
      // This query reads both current membership and native participation admission.
      const result = await query.refetch();
      if (!isCurrent()) return;
      if (result.isError || !result.data || !hasCurrentRealmMembership(client, realm.id, subject, caller))
        setLeaveCheck({ value: 'unavailable', caller });
      else if (realmLeaveReadResolves(currentRecovery, result.data.state)) {
        await client.invalidateQueries({ queryKey: ['my-realms'] });
        if (!isCurrent()) return;
        await client.invalidateQueries({ queryKey: ['follow-state', subject, realm.id] });
        if (!isCurrent()) return;
        await router.invalidate();
        if (!isCurrent()) return;
        attempt.current = null;
        setSettledFocus(operation.focus);
        setLeaveRecovery(null);
        setLeaveCheck(null);
      } else {
        setLeaveCheck({ value: 'unchanged', caller });
        setSettledFocus(operation.focus);
      }
    } catch {
      if (!isCurrent()) return;
      setLeaveCheck({ value: 'unavailable', caller });
    } finally {
      finishOperation(operation);
    }
  }

  async function change(action: 'join' | 'leave', retryLeave = false) {
    if (
      !caller.isCurrent() ||
      !viewer ||
      !csrfToken ||
      isLocked() ||
      currentPending ||
      query.isError ||
      query.isPending ||
      (!viewer && query.isFetching) ||
      (currentRecovery && !(retryLeave && action === 'leave' && currentRecovery.kind === 'uncertain')) ||
      (action === 'join' && realm.visibility === 'protected') ||
      (admittedAction !== undefined && admittedAction !== action)
    )
      return;
    const operation = startOperation(caller, 'command', action);
    const current = () => operation.caller.isCurrent() && inFlight.current === operation;
    setProblem(null);
    setLeaveCheck(null);
    const input =
      attempt.current?.action === action
        ? attempt.current
        : { action, idempotencyKey: viewer.idempotencyKey, csrfToken };
    attempt.current = input;
    const recover = (result: NonNullable<MembershipProblem>) => {
      if (action === 'leave') {
        const recovery = classifyRealmLeaveFailure(result);
        setLeaveRecovery(recovery);
        if (recovery.kind === 'uncertain') setVerifyLeave(operation);
      } else {
        setProblem(result);
        if (result.outcome === 'refused') {
          setRefresh({ value: 'checking', caller });
          setPending({ cycle: 0, caller, focus: operation.focus });
        }
      }
    };
    try {
      if (!current()) return;
      const result = await changeRealmMembership({
        data: { realmId: realm.id, action: input.action, idempotencyKey: input.idempotencyKey },
        headers: { 'X-CSRF-Token': input.csrfToken },
      });
      if (!current()) return;
      if (result.outcome === 'accepted') {
        setLeaveRecovery(null);
        setRefresh({ value: 'checking', caller });
        setPending({ target: action === 'join' ? 'member' : 'none', cycle: 0, caller, focus: operation.focus });
      } else recover(result);
    } catch {
      if (current()) recover({ outcome: 'refused' });
    } finally {
      finishOperation(operation);
    }
  }

  function admissionCurrent() {
    if (!caller.isCurrent() || (lifetime && !lifetime.current()) || isLocked()) return false;
    const standing = client.getQueryState(realmMembershipQuery(realm.id, subject, caller).queryKey);
    return (
      standing?.status === 'success' &&
      standing.fetchStatus !== 'fetching' &&
      standing.dataUpdatedAt === query.dataUpdatedAt &&
      standing.data === viewer &&
      viewer?.state === 'none' &&
      hasCurrentRealmMembership(client, realm.id, subject, caller)
    );
  }

  return (
    <div className="contents" onClickCapture={captureActivation} onClick={() => (activation.current = null)}>
      <RealmParticipationView
        summaryRef={summary}
        compact={compact}
        memberLabel={memberLabel}
        admittedAction={admittedAction}
        admissionAccount={
          admissionAccountId && !query.isError && !query.isFetching && admissionCurrent() ? (
            <RealmAdmissionAccount
              key={`${lifetime?.admission.readId}:${caller.revision}:${query.dataUpdatedAt}:${admissionAccountId}`}
              accountId={admissionAccountId}
              isCurrent={admissionCurrent}
            />
          ) : null
        }
        leaveRecovery={!!currentRecovery}
        state={
          currentPending && !currentProblem
            ? 'pending'
            : currentRecovery && viewer
              ? viewer.state
              : currentRefresh === 'checking' || (!viewer && (!caller.isReady() || query.isPending || query.isFetching))
                ? 'loading'
                : !viewer || currentRefresh === 'unavailable'
                  ? 'unavailable'
                  : viewer.state
        }
        visibility={realm.visibility}
        busy={currentBusy}
        ready={!!csrfToken && caller.isCurrent()}
        refresh={currentRefresh}
        problem={currentProblem}
        retryJoin={
          currentProblem?.outcome === 'refused' &&
          !currentPending &&
          viewer?.state === 'none' &&
          !query.isFetching &&
          !query.isError &&
          currentRefresh === null &&
          attempt.current?.action === 'join'
            ? {
                retry: () => void change('join'),
                discard: () => {
                  attempt.current = null;
                  setProblem(null);
                },
              }
            : undefined
        }
        onChange={(action) => void change(action)}
        onRetry={() => {
          if (currentRecovery) void checkLeave();
          else if (currentProblem?.outcome === 'closed') void checkJoinAdmission();
          else {
            const focus = startResultFocus(caller);
            if (currentPending || currentProblem?.outcome === 'refused' || viewer?.state === 'pending')
              setPending({ target: currentPending?.target, cycle: (currentPending?.cycle ?? -1) + 1, caller, focus });
            else
              void query.refetch().then((result) => {
                if (!result.isError) setSettledFocus(focus);
              });
          }
        }}
      />
      {currentRecovery ? (
        <RealmLeaveRecovery
          key={currentRecovery.kind}
          realmId={realm.id}
          recovery={currentRecovery}
          check={verifying ? 'checking' : currentLeaveCheck}
          busy={currentBusy || !!verifying}
          ready={!!csrfToken && caller.isCurrent() && !query.isError && !query.isFetching}
          onCheck={() => void checkLeave()}
          onRetry={() => void change('leave', true)}
        />
      ) : null}
    </div>
  );
}
