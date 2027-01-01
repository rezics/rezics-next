import { fallbackFieldName } from './field-name';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useContributionResultFocus } from './contribution-result-focus';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { ResourceIdentifier } from '../../resource-identifier';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { m } from '../../paraglide/messages.js';
import {
  AuthoringDepartureBoundary,
  useAuthoringDeparture,
  type AuthoringLocation,
} from '../../threads/authoring-departure';
import { confirmedContributionOperation } from './contribution-lifecycle';
import type {
  ContributionAddress,
  ContributionAvailability,
  ContributionCommand,
  ContributionFailure,
  ContributionTransport,
} from './contribution-lifecycle';

/** Both native operations recheck the exact candidate's original author and current grants. */
export const ContributionLifecycle = catalogueEditor(ContributionLifecycleWorkspace);

// The review may request departure. Only this holder owns and can retry the sealed command.
export type ContributionActivity = 'sending' | ((proceed: () => void) => void) | null;

const contributionAddress = (location: AuthoringLocation) => JSON.stringify([location.pathname, location.search]);

function ContributionLifecycleWorkspace(props: Parameters<typeof ContributionLifecycleLive>[0]) {
  return (
    <AuthoringDepartureBoundary
      sessionBound={false}
      navigationContext={contributionAddress}
      fallbackFocus={props.localReview?.fallbackFocus}
    >
      <ContributionLifecycleLive {...props} />
    </AuthoringDepartureBoundary>
  );
}

function ContributionLifecycleLive({
  address,
  locale,
  transport,
  onClear,
  onVisibilityChange,
  landmarkLabel,
  restoreOnly = false,
  subjectLabel,
  candidatePeers,
  recoveryLinks,
  onClose,
  localReview,
}: {
  address: ContributionAddress;
  locale: string;
  transport: ContributionTransport;
  onClear: () => void | Promise<void>;
  onVisibilityChange?: (visible: boolean) => void;
  landmarkLabel?: string;
  restoreOnly?: boolean;
  subjectLabel?: string | null;
  candidatePeers?: readonly string[];
  recoveryLinks?: ReactNode;
  onClose?: () => void;
  localReview?: {
    report: (activity: ContributionActivity) => void;
    canChange: () => boolean;
    blocked: boolean;
    fallbackFocus: () => HTMLElement | null;
  };
}) {
  const lifetime = useEditorLifetime();
  const resultFocus = useContributionResultFocus();
  const recoveryHintId = useId();
  const o = { locale: locale as never };
  const [state, setState] = useState<'active' | 'deleted' | 'restored' | 'expired'>('active');
  const [confirmation, setConfirmation] = useState<{ operation: ContributionCommand['operation'] } | null>(null);
  const [failure, setFailure] = useState<ContributionFailure['reason']>();
  const [current, setCurrent] = useState<ContributionAvailability>();
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<ContributionCommand | null>(null);
  const running = useRef(false);
  const session = useRef(address.session);
  const terminal = useRef<'denied' | 'expired' | null>(null);
  function availableOperation(observation: ContributionAvailability) {
    const admitted = confirmedContributionOperation(observation);
    return restoreOnly && admitted !== 'restore' ? null : admitted;
  }
  const operation = pending.current?.operation ?? (current ? availableOperation(current) : null);
  // Only a current restore operation can offer the author a recovery handoff.
  const recoverable = state === 'deleted' && !busy && !failure && !pending.current && operation === 'restore';
  // An unconfirmed change may already have invalidated the last observation.
  const unsettled = pending.current !== null;
  const withdrawalSummary = restoreOnly && state === 'deleted' && !current?.selected;
  // Captured controls must consult the latest observation, including a retired confirmation.
  const controls = useRef({ operation, confirmation });
  controls.current = { operation, confirmation };
  const report = localReview?.report;
  useLayoutEffect(() => () => report?.(null), [report]);
  // Reads and open confirmations carry no unresolved mutation. The sealed command alone owns recovery.
  const unresolved = () => lifetime.active() && pending.current !== null;
  const departure = useAuthoringDeparture(
    unresolved,
    unresolved,
    pending.current?.key ?? 'settled',
    undefined,
    () => {
      lifetime.retire();
      pending.current = null;
      running.current = false;
      controls.current.confirmation = null;
    },
    undefined,
    localReview
      ? {
          title: m.container_lifecycle_leave_title({}, o),
          pending: m.container_lifecycle_leave_pending({}, o),
          unsaved: m.container_lifecycle_leave_unsaved({}, o),
        }
      : undefined,
    contributionAddress,
  );
  function settle() {
    pending.current = null;
    departure.release();
  }
  function requestReplacement(proceed: () => void) {
    if (unresolved() && !running.current) departure.requestNavigation(proceed);
  }
  function clearConfirmation(expected?: { operation: ContributionCommand['operation'] }) {
    if (expected && controls.current.confirmation !== expected) return;
    controls.current.confirmation = null;
    setConfirmation(null);
  }
  const action = operation === 'delete' ? m.contribution_withdraw({}, o) : m.contribution_restore({}, o);

  function observe(next: ContributionAvailability, effect?: ContributionCommand['operation']) {
    session.current = next.session ?? session.current;
    setCurrent(next);
    onVisibilityChange?.(next.subject === 'available' && next.candidate === 'available');
    const nextOperation = availableOperation(next);
    controls.current.operation = nextOperation;
    clearConfirmation();
    if (!terminal.current) {
      if (nextOperation) setFailure(undefined);
      // A fresh read replaces old action assumptions. Only a confirmed command
      // can report restoration; availability alone says nothing about selection.
      setState(
        effect === 'restore'
          ? 'restored'
          : next.subject === 'available' && next.candidate === 'deleted'
            ? 'deleted'
            : 'active',
      );
    }
  }

  async function change(
    event: MouseEvent<HTMLButtonElement>,
    admission:
      | { kind: 'confirm'; confirmation: { operation: ContributionCommand['operation'] } }
      | { kind: 'retry'; command: ContributionCommand },
  ) {
    if (!lifetime.active()) return;
    const latest = controls.current;
    if (running.current || terminal.current || (localReview && !localReview.canChange())) return;
    let command: ContributionCommand;
    if (admission.kind === 'retry') {
      if (pending.current !== admission.command) return;
      command = admission.command;
    } else {
      if (
        !latest.operation ||
        latest.operation !== admission.confirmation.operation ||
        latest.confirmation !== admission.confirmation ||
        pending.current
      )
        return;
      command = Object.freeze({
        ...address,
        operation: admission.confirmation.operation,
        key: crypto.randomUUID(),
        ...(session.current ? { session: session.current } : {}),
      });
      pending.current = command;
      clearConfirmation(admission.confirmation);
    }
    const focusIntent = resultFocus.start(event, lifetime.active);
    if (admission.kind === 'confirm') resultFocus.suppressCloseFocus.current = focusIntent !== null;
    running.current = true;
    report?.('sending');
    onVisibilityChange?.(false);
    setBusy(true);
    setFailure(undefined);
    try {
      const result = await transport.change(command);
      if (!lifetime.active()) return;
      if (!result.ok) {
        setFailure(result.reason);
        if (result.reason !== 'unavailable') {
          settle();
          setConfirmation(null);
        }
        if (result.reason === 'expired' || result.reason === 'denied') terminal.current = result.reason;
        if (result.reason === 'expired') setState('expired');
        if (result.reason === 'conflict') {
          setConflict(true);
          observe({ subject: 'unavailable', candidate: 'unconfirmed', selected: null });
        }
        if (result.reason === 'denied') {
          setCurrent(undefined);
          await onClear();
          if (!lifetime.active()) return;
        }
        return;
      }
      settle();
      setConfirmation(null);
      session.current = result.session ?? session.current;
      observe(result.current, result.operation);
      if (result.operation === 'delete') await onClear();
      if (!lifetime.active()) return;
    } catch {
      if (!lifetime.active()) return;
      // Callback failures after a confirmed effect/refusal cannot turn it into an uncertain command.
      if (pending.current) setFailure('unavailable');
    } finally {
      resultFocus.complete(focusIntent);
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
      report?.(pending.current ? requestReplacement : null);
    }
  }

  async function refresh(afterConflict = false) {
    if (!lifetime.active()) return;
    if (running.current || pending.current) return;
    setConflict(false);
    if (!afterConflict) resultFocus.cancel();
    running.current = true;
    onVisibilityChange?.(false);
    setBusy(true);
    controls.current.confirmation = null;
    setConfirmation(null);
    try {
      const next = await transport.read({ ...address, ...(session.current ? { session: session.current } : {}) });
      if (!lifetime.active()) return;
      observe(next);
      // A new observation can offer another confirmation, never settle a rejected change.
      if (afterConflict) setFailure('conflict');
    } catch {
      if (!lifetime.active()) return;
      observe({ subject: 'unavailable', candidate: 'unconfirmed', selected: null });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }

  useVisibleRead(current, conflict && !busy ? 0 : null, () => void refresh(true));
  useEffect(() => {
    void refresh();
  }, []);

  return (
    <section aria-label={landmarkLabel ?? m.contribution_title({}, o)} aria-busy={busy} className="min-w-0">
      <ContentItemFrame
        as="div"
        className={
          restoreOnly
            ? 'flex min-w-0 flex-col gap-3 border-t pt-3 wrap-anywhere'
            : 'flex min-w-0 flex-col gap-5 rounded-xl bg-card p-4 [overflow-wrap:anywhere] sm:p-6'
        }
      >
        <header className={restoreOnly ? 'sr-only' : 'flex min-w-0 flex-col gap-2'}>
          <ContentItemHeading level={2} className="text-xl font-semibold leading-snug">
            {m.contribution_title({}, o)}
          </ContentItemHeading>
        </header>
        {busy && (
          <p role="status" className="text-sm leading-relaxed">
            {m.contribution_loading({}, o)}
          </p>
        )}
        {!unsettled && state !== 'active' && (
          <p
            ref={failure ? undefined : resultFocus.boundaryRef}
            tabIndex={-1}
            role="status"
            className="font-medium leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {state === 'deleted'
              ? m.contribution_deleted({}, o)
              : state === 'expired'
                ? m.contribution_expired({}, o)
                : m.contribution_restored({}, o)}
          </p>
        )}
        {current && !unsettled && !withdrawalSummary && (
          <div data-content-item-slot="state" className="grid min-w-0 gap-4 sm:grid-cols-2">
            <ContentItemHeading level={3} className="min-w-0 text-sm font-medium leading-relaxed">
              {current.subject === 'available'
                ? m.contribution_subject_available({}, o)
                : m.contribution_read_unavailable({}, o)}
            </ContentItemHeading>
            <ContentItemHeading level={3} className="min-w-0 text-sm font-medium leading-relaxed">
              {current.candidate === 'deleted'
                ? m.contribution_tombstone({}, o)
                : current.candidate === 'available'
                  ? m.contribution_candidate_available({}, o)
                  : m.contribution_candidate_unconfirmed({}, o)}
            </ContentItemHeading>
            {current.selected === true && (
              <ContentItemHeading level={3} className="min-w-0 text-sm font-medium leading-relaxed sm:col-span-2">
                {m.candidate_selected({}, o)}
              </ContentItemHeading>
            )}
            {state === 'restored' && current.selected === false && (
              <ContentItemHeading level={3} className="min-w-0 text-sm font-medium leading-relaxed sm:col-span-2">
                {m.contribution_unselected({}, o)}
              </ContentItemHeading>
            )}
          </div>
        )}
        {restoreOnly && !unsettled && recoveryLinks}
        <div data-content-item-slot="actions" className="flex min-w-0 flex-col gap-3">
          {recoverable && (
            <p className="text-sm leading-relaxed text-muted-foreground">{m.contribution_window({}, o)}</p>
          )}
          {current?.actions?.state === 'unavailable' && !pending.current && (
            <p role="status" className="text-sm leading-relaxed">
              {m.ctxw_actions_unavailable({}, o)}
            </p>
          )}
          {failure && (
            <p
              ref={resultFocus.boundaryRef}
              tabIndex={-1}
              role="alert"
              className="text-sm font-medium leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {failure === 'denied'
                ? m.contribution_denied({}, o)
                : failure === 'expired'
                  ? m.contribution_expired({}, o)
                  : failure === 'invalid'
                    ? m.contribution_invalid({}, o)
                    : failure === 'conflict'
                      ? m.contribution_conflict({}, o)
                      : m.contribution_unavailable({}, o)}
            </p>
          )}
          <div className="flex min-w-0 flex-col gap-3 max-md:gap-y-5 pointer-coarse:gap-y-5 sm:flex-row sm:flex-wrap">
            {operation && state !== 'expired' && failure !== 'denied' && (
              <Button
                type="button"
                className="ui-control text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                variant={operation === 'delete' ? 'destructive' : 'default'}
                data-contribution-action={pending.current ? 'retry' : operation}
                disabled={busy || !!localReview?.blocked}
                onClick={(event) => {
                  const expectedOperation = operation;
                  const retryCommand = pending.current;
                  if (!lifetime.active() || running.current || !expectedOperation || terminal.current) return;
                  if (localReview && !localReview.canChange()) return;
                  if (retryCommand) {
                    if (pending.current === retryCommand) void change(event, { kind: 'retry', command: retryCommand });
                  } else if (controls.current.operation === expectedOperation) {
                    resultFocus.cancel();
                    resultFocus.suppressCloseFocus.current = false;
                    const admitted = { operation: expectedOperation };
                    controls.current.confirmation = admitted;
                    setConfirmation(admitted);
                  }
                }}
              >
                {pending.current ? m.contribution_retry({}, o) : action}
              </Button>
            )}
            {!pending.current && (
              <Button
                type="button"
                variant="outline"
                className="ui-control text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                disabled={busy}
                onClick={() => void refresh()}
              >
                {m.contribution_refresh({}, o)}
              </Button>
            )}
            {onClose && (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={busy || pending.current !== null || confirmation !== null}
                onClick={() => {
                  if (lifetime.active() && !running.current && !pending.current && !controls.current.confirmation)
                    onClose();
                }}
              >
                {m.proposal_recovery_close({}, o)}
              </Button>
            )}
          </div>
          {recoverable && !restoreOnly && (
            <div className="min-w-0 border-t pt-3 text-sm leading-relaxed">
              <p id={recoveryHintId}>{m.rwlifecyclepath_match({}, o)}</p>
              <div className="flex min-w-0 flex-wrap items-start gap-x-5">
                <ResourceIdentifier
                  label={m.rwproposalback_id({}, o)}
                  value={address.candidate}
                  peers={candidatePeers}
                  locale={locale}
                />
                <a
                  href={`/${locale}/my/withdrawn-proposals`}
                  aria-describedby={recoveryHintId}
                  className="inline-flex ui-touch-target min-h-9 max-w-full items-center py-2 font-medium wrap-anywhere underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:pointer-fine:min-h-9"
                  onClick={(event) => {
                    if (
                      !lifetime.active() ||
                      running.current ||
                      pending.current ||
                      terminal.current ||
                      controls.current.confirmation ||
                      controls.current.operation !== 'restore'
                    )
                      event.preventDefault();
                  }}
                >
                  {m.proposal_recovery_find({}, o)}
                </a>
              </div>
            </div>
          )}
        </div>
        <AlertDialog
          open={confirmation !== null}
          onOpenChange={(open) => lifetime.active() && !open && clearConfirmation(confirmation ?? undefined)}
        >
          <AlertDialogContent
            className="max-h-[92dvh] overflow-y-auto"
            initialFocus={() => lifetime.active()}
            finalFocus={() => lifetime.active() && !resultFocus.suppressCloseFocus.current}
          >
            <AlertDialogHeader className="min-w-0 justify-items-stretch text-start sm:text-start">
              <AlertDialogTitle className="min-w-0 [overflow-wrap:anywhere]">{action}</AlertDialogTitle>
              <AlertDialogDescription className="min-w-0 [overflow-wrap:anywhere]">
                {restoreOnly && (
                  <span className="mb-3 grid min-w-0 gap-1 text-foreground">
                    {subjectLabel ? (
                      <bdi className="font-medium">{subjectLabel}</bdi>
                    ) : (
                      <ResourceIdentifier
                        value={address.id}
                        label={m.specialist_identity_subject_id({}, o)}
                        locale={locale}
                      />
                    )}
                    <span>
                      {m.candidate_field({}, o)} <bdi>{fallbackFieldName(address.property, locale)}</bdi>
                    </span>
                    <ResourceIdentifier
                      value={address.candidate}
                      peers={candidatePeers}
                      label={m.rwproposalback_id({}, o)}
                      locale={locale}
                    />
                  </span>
                )}
                {confirmation?.operation === 'delete'
                  ? m.contribution_confirm_delete({}, o)
                  : m.contribution_confirm_restore({}, o)}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="min-w-0 max-md:gap-y-5 pointer-coarse:gap-y-5 sm:flex-wrap">
              <AlertDialogCancel className="ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                {m.candidate_cancel({}, o)}
              </AlertDialogCancel>
              <AlertDialogAction
                className="ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                variant={confirmation?.operation === 'delete' ? 'destructive' : 'default'}
                disabled={busy || !!localReview?.blocked}
                onClick={(event) => confirmation && void change(event, { kind: 'confirm', confirmation })}
              >
                {m.contribution_confirm({}, o)}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </ContentItemFrame>
    </section>
  );
}
