import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ArrowRight, History } from 'lucide-react';
import { ManagementReference } from './members/management-ui';
import { claimAction } from './realm-claim-layout';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  type MouseEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { safeParse } from 'valibot';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import {
  containerLifecycleRecoveryHref,
  createContainerLifecycle,
  mayRetryLifecycle,
  offeredActions,
  type ContainerLifecycleAdapter,
  type ContainerTarget,
  type LifecycleAction,
  type LifecycleState,
} from './container-lifecycle';
import { readContainerLifecycle, changeContainerLifecycle, readContainerLifecycleDestination } from './realm-actions';
import {
  readContainerRecovery,
  restoreContainerRecovery,
  readContainerRecoveryDestination,
} from './container-lifecycle-recovery-actions';
import { lifecycleCommandSchema } from './container-lifecycle-input';
import { useCommunityManagementAdmission } from './community-management';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import {
  useDefaultContainerLifecycleCaller,
  useInjectedContainerLifecycleCaller,
  type ContainerLifecycleCallerLifetime,
} from './container-lifecycle-caller-lifetime';

const useLifecycleLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function createLiveLifecycleAdapter(csrfToken: string): ContainerLifecycleAdapter {
  return {
    read: (target, contextId) => readContainerLifecycle({ data: { target, contextId } }),
    change: (intent) => {
      const command = safeParse(lifecycleCommandSchema, intent);
      if (!command.success) return Promise.resolve({ kind: 'refused', status: 400, code: 'invalid_request' });
      return changeContainerLifecycle({
        data: command.output,
        headers: { 'X-CSRF-Token': csrfToken },
      });
    },
    destination: (target, contextId) => readContainerLifecycleDestination({ data: { target, contextId } }),
  };
}

function createRecoveryLifecycleAdapter(expectedReader: string, csrfToken: string): ContainerLifecycleAdapter {
  const headers = { 'X-CSRF-Token': csrfToken };
  return {
    read: (target) => readContainerRecovery({ data: { target, expectedReader }, headers }),
    change: (intent) => {
      const command = safeParse(lifecycleCommandSchema, intent);
      if (!command.success) return Promise.resolve({ kind: 'refused', status: 400, code: 'invalid_request' });
      return restoreContainerRecovery({ data: { intent: command.output, expectedReader }, headers });
    },
    destination: (target, _contextId, restored) =>
      restored
        ? readContainerRecoveryDestination({ data: { target, restored, expectedReader }, headers })
        : Promise.resolve({ kind: 'unavailable' }),
  };
}

function lifecycleDepartureMessages() {
  return {
    title: m.container_lifecycle_leave_title(),
    unsaved: m.container_lifecycle_leave_unsaved(),
    pending: m.container_lifecycle_leave_pending(),
  };
}

function readMessage(state: LifecycleState) {
  if (state.read.kind === 'loading') return m.container_lifecycle_loading();
  if (state.read.kind !== 'ready') return m.container_lifecycle_unavailable();
  switch (state.read.snapshot.state) {
    case 'active':
      return m.container_lifecycle_active();
    case 'removed':
      return m.container_lifecycle_removed_state();
    case 'orphaned':
      return m.container_lifecycle_orphaned();
  }
}

type ContainerLifecycleControlsProps = {
  target: ContainerTarget;
  title: string;
  recovery?: boolean;
  adapter?: ContainerLifecycleAdapter;
  onRestriction?: (restriction: 'removed' | 'orphaned') => void;
};

type Caller = {
  lifetime: ContainerLifecycleCallerLifetime;
  connectionRevision: number;
  ready: boolean;
};

type LifecycleFocusRequest = {
  targetKey: string;
  action: LifecycleAction;
  destination: 'confirmation' | 'action' | 'settlement';
  generation: number;
  control: object;
  callerLifetime: ContainerLifecycleCallerLifetime;
  callerLifetimeId: number;
  connectionRevision: number;
  source: HTMLElement;
  intentKey: string | null;
};

function isFocusDestination(element: HTMLElement | null): element is HTMLElement {
  return (
    !!element &&
    element.isConnected &&
    !(element as HTMLButtonElement).disabled &&
    !element.closest('[hidden], [inert]')
  );
}

/** A lifecycle region has no shadcn equivalent; fields and confirmation use existing shadcn controls. */
function LifecycleControlsView({
  target,
  title,
  recovery = false,
  adapter,
  caller,
  onRestriction,
}: ContainerLifecycleControlsProps & { adapter: ContainerLifecycleAdapter; caller: Caller }) {
  const id = useId();
  const control = useMemo(
    () => createContainerLifecycle(target, adapter, undefined, caller.lifetime, recovery),
    [target.kind, target.id, adapter, caller.lifetime, recovery],
  );
  const state = useSyncExternalStore(control.subscribe, control.getSnapshot, control.getSnapshot);
  useLoadingFeedback(recovery && state.busy && caller.ready && caller.lifetime.current(), 'activity');
  const reasonBaseline = useRef({ control, value: state.reason });
  if (reasonBaseline.current.control !== control) reasonBaseline.current = { control, value: state.reason };
  const [confirmation, setConfirmation] = useState<LifecycleAction | null>(null);
  const actionButtonRefs = useRef(new Map<LifecycleAction, HTMLButtonElement>());
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const resultBoundaryRef = useRef<HTMLElement>(null);
  const readStatusRef = useRef<HTMLParagraphElement>(null);
  const focusRequestRef = useRef<LifecycleFocusRequest | null>(null);
  const focusGenerationRef = useRef(0);
  const [settlementRevision, setSettlementRevision] = useState(0);
  const targetKey = `${target.kind}:${target.id}`;
  const requestFocus = (
    destination: LifecycleFocusRequest['destination'],
    action: LifecycleAction,
    source: HTMLElement,
    intentKey: string | null = null,
  ) => {
    const generation = ++focusGenerationRef.current;
    focusRequestRef.current = {
      targetKey,
      action,
      destination,
      generation,
      control,
      callerLifetime: caller.lifetime,
      callerLifetimeId: caller.lifetime.id,
      connectionRevision: caller.connectionRevision,
      source,
      intentKey,
    };
    return generation;
  };
  useLifecycleLayoutEffect(() => {
    if (state.outcome === 'confirmed' && state.intent?.action === 'remove')
      reasonBaseline.current.value = state.intent.reason;
  }, [control, state.outcome, state.intent]);
  function submitChange(event: MouseEvent<HTMLButtonElement>, command: LifecycleAction | 'retry') {
    const before = control.getSnapshot();
    const retry = command === 'retry';
    const action = retry ? state.intent?.action : command;
    if (!action || before.busy || (retry && (before.intent !== state.intent || !mayRetryLifecycle(before)))) return;
    const generation =
      event.detail === 0
        ? requestFocus(
            'settlement',
            action,
            event.currentTarget,
            retry ? (before.intent?.idempotencyKey ?? null) : null,
          )
        : null;
    setConfirmation(null);
    const submission = retry ? control.retry() : control.submit(action);
    const intent = control.getSnapshot().intent;
    if (
      generation !== null &&
      focusRequestRef.current?.generation === generation &&
      intent?.action === action &&
      intent.idempotencyKey !== before.intent?.idempotencyKey
    )
      focusRequestRef.current.intentKey = intent.idempotencyKey;
    void submission.then(() => {
      if (generation !== null && focusRequestRef.current?.generation === generation)
        setSettlementRevision((revision) => revision + 1);
    });
  }
  const canRetry = !state.followUp && mayRetryLifecycle(state);
  const visible = useCommunityManagementAdmission('realm-lifecycle', caller.ready && caller.lifetime.current());
  useVisibleRead(state, visible && state.followUp && !state.busy ? 0 : null, () => {
    if (caller.ready && caller.lifetime.current() && control.getSnapshot() === state) void control.refresh();
  });
  const actions = offeredActions(state);
  useEffect(() => {
    setConfirmation(null);
    if (caller.ready && caller.lifetime.current()) void control.refresh();
  }, [control, caller.lifetime, caller.connectionRevision, caller.ready]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const cancelSettlementFocus = () => {
      if (focusRequestRef.current?.destination === 'settlement') focusRequestRef.current = null;
    };
    const keepCurrentFocus = (event: FocusEvent) => {
      const request = focusRequestRef.current;
      if (
        !request ||
        event.target === request.source ||
        event.target === document.body ||
        event.target === document.documentElement
      )
        return;
      focusRequestRef.current = null;
    };
    const cancelOnPointer = () => cancelSettlementFocus();
    const cancelOnActivation = (event: Event) => {
      if (event.type === 'keydown') {
        const key = (event as KeyboardEvent).key;
        if (key === 'Tab' || key === 'Enter' || key === ' ') cancelSettlementFocus();
      } else cancelSettlementFocus();
    };
    document.addEventListener('focusin', keepCurrentFocus, true);
    document.addEventListener('pointerdown', cancelOnPointer, true);
    document.addEventListener('keydown', cancelOnActivation, true);
    document.addEventListener('click', cancelOnActivation, true);
    return () => {
      document.removeEventListener('focusin', keepCurrentFocus, true);
      document.removeEventListener('pointerdown', cancelOnPointer, true);
      document.removeEventListener('keydown', cancelOnActivation, true);
      document.removeEventListener('click', cancelOnActivation, true);
      focusRequestRef.current = null;
    };
  }, []);
  useLifecycleLayoutEffect(() => {
    const request = focusRequestRef.current;
    if (!request) return;
    if (
      request.generation !== focusGenerationRef.current ||
      request.targetKey !== targetKey ||
      request.control !== control ||
      request.callerLifetime !== caller.lifetime ||
      request.callerLifetimeId !== caller.lifetime.id ||
      request.connectionRevision !== caller.connectionRevision ||
      !caller.ready ||
      !caller.lifetime.current() ||
      !visible
    ) {
      focusRequestRef.current = null;
      return;
    }
    const ownerDocument = request.source.ownerDocument;
    const active = ownerDocument.activeElement;
    if (active !== request.source && active !== ownerDocument.body && active !== ownerDocument.documentElement) {
      focusRequestRef.current = null;
      return;
    }
    let destination: HTMLElement | null = null;
    if (request.destination === 'confirmation') {
      if (confirmation === request.action && actions.includes(request.action)) destination = cancelButtonRef.current;
      else if (confirmation !== request.action) {
        focusRequestRef.current = null;
        return;
      } else destination = resultBoundaryRef.current ?? readStatusRef.current;
    } else if (request.destination === 'action') {
      if (confirmation !== null) return;
      const actionButton = actions.includes(request.action)
        ? (actionButtonRefs.current.get(request.action) ?? null)
        : null;
      destination = isFocusDestination(actionButton)
        ? actionButton
        : (resultBoundaryRef.current ?? readStatusRef.current);
    } else {
      const intent = state.intent;
      if (request.intentKey && (intent?.action !== request.action || intent.idempotencyKey !== request.intentKey)) {
        focusRequestRef.current = null;
        return;
      }
      if (state.busy || state.outcome === 'sending') return;
      if (request.intentKey && !['confirmed', 'uncertain', 'conflict', 'refused'].includes(state.outcome)) {
        focusRequestRef.current = null;
        return;
      }
      destination = resultBoundaryRef.current ?? readStatusRef.current;
    }
    if (!isFocusDestination(destination)) {
      focusRequestRef.current = null;
      return;
    }
    focusRequestRef.current = null;
    destination.focus();
  }, [
    targetKey,
    control,
    caller.lifetime,
    caller.lifetime.id,
    caller.connectionRevision,
    caller.ready,
    visible,
    confirmation,
    actions,
    state.intent,
    state.busy,
    state.outcome,
    settlementRevision,
  ]);
  useEffect(() => {
    if (
      state.read.kind !== 'ready' ||
      state.read.snapshot.state === 'orphaned' ||
      (confirmation && !state.read.snapshot.actions.includes(confirmation))
    )
      setConfirmation(null);
  }, [state.read, confirmation]);
  useEffect(() => {
    if (!caller.ready || !caller.lifetime.current()) return;
    if (state.outcome === 'confirmed' && state.intent?.action === 'remove') onRestriction?.('removed');
    else if (state.read.kind === 'ready' && state.read.snapshot.state !== 'active')
      onRestriction?.(state.read.snapshot.state);
  }, [state, onRestriction, caller.lifetime, caller.connectionRevision, caller.ready]);
  const readOnly = !state.busy && state.read.kind === 'ready' && state.read.snapshot.actions.length === 0 && !canRetry;
  const problem = state.problem ?? (state.read.kind === 'refused' ? state.read : null);
  const locked = state.busy || state.intent !== null;
  // A removal receipt can stay visible while the fresh native read offers its own restore action.
  const restoreAfterRemoval =
    state.outcome === 'confirmed' && state.intent?.action === 'remove' && state.reviewed && actions.includes('restore');
  const showFreshActions = (state.outcome === 'none' && actions.length > 0) || restoreAfterRemoval;
  const reasonCanBeSubmitted =
    showFreshActions &&
    state.read.kind === 'ready' &&
    state.read.snapshot.state === 'active' &&
    state.read.snapshot.actions.includes('remove');
  const changedReason = state.reason !== reasonBaseline.current.value;
  const reasonDraft = changedReason && (state.read.kind !== 'ready' || reasonCanBeSubmitted);
  const showRetainedReason =
    Boolean(state.reason) &&
    !reasonCanBeSubmitted &&
    (state.intent?.action === 'remove' ||
      (state.intent?.action === 'restore' && !changedReason) ||
      (state.intent === null && (state.read.kind !== 'ready' || state.read.snapshot.state === 'active')));
  const reviewedConfirmation =
    showFreshActions &&
    confirmation !== null &&
    state.read.kind === 'ready' &&
    state.read.snapshot.state !== 'orphaned' &&
    state.read.snapshot.actions.includes(confirmation);
  const confirmingRestore = reviewedConfirmation && confirmation === 'restore';
  const unresolvedIntent = state.intent !== null && (state.outcome === 'sending' || state.outcome === 'uncertain');
  const acknowledgement = state.outcome === 'confirmed' ? (state.intent?.idempotencyKey ?? '') : '';
  const canReviewRestore =
    state.read.kind === 'ready' &&
    state.read.snapshot.state === 'removed' &&
    state.read.snapshot.actions.includes('restore');
  const reviewAvailable =
    (!recovery || canReviewRestore) &&
    !state.busy &&
    state.reviewed &&
    state.read.kind === 'ready' &&
    (state.outcome === 'refused' ||
      state.outcome === 'conflict' ||
      (state.outcome === 'confirmed' && actions.length > 0 && !restoreAfterRemoval));
  const departureActive = caller.ready && caller.lifetime.current();
  useAuthoringDeparture(
    departureActive && (reasonDraft || reviewedConfirmation || unresolvedIntent),
    departureActive && unresolvedIntent,
    JSON.stringify([target.kind, target.id, caller.lifetime.id, acknowledgement]),
    undefined,
    caller.lifetime.retire,
    'container-lifecycle',
    lifecycleDepartureMessages(),
  );
  if (!visible || !caller.ready || !caller.lifetime.current()) return null;
  const removed =
    recovery && state.read.kind === 'ready' && state.read.snapshot.state === 'removed' && state.outcome === 'none';
  // A pending command leaves the pre-command snapshot in place until a separate refresh.
  const showRead = !unresolvedIntent || state.reviewed || state.read.kind !== 'ready';
  const restored = recovery && state.outcome === 'confirmed' && state.intent?.action === 'restore';
  const removalTarget =
    !recovery && state.outcome === 'confirmed' && state.intent?.action === 'remove' ? state.intent.target : null;
  const realmTitle = (
    <p dir="auto" className="min-w-0 text-lg font-medium [overflow-wrap:anywhere]">
      {title}
    </p>
  );
  const recoveryId = recovery && state.read.kind === 'ready' ? state.read.snapshot.target.id : undefined;
  const referenceId = removalTarget?.id ?? recoveryId;
  const realmReference = referenceId ? (
    <dl className="flex min-w-0 flex-wrap items-baseline gap-x-3">
      <dt className="text-sm text-muted-foreground">{m.realm_review_realm()}</dt>
      <dd className="min-w-0">
        <ManagementReference full label={m.realm_resource_label()}>
          {referenceId}
        </ManagementReference>
      </dd>
    </dl>
  ) : null;
  const unconfirmedRestore = recovery && state.outcome === 'uncertain';
  const retry = canRetry ? (
    <Button
      className="ui-control"
      variant={recovery ? 'outline' : 'default'}
      onClick={(event) => submitChange(event, 'retry')}
    >
      {m.container_lifecycle_retry()}
    </Button>
  ) : null;
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className={`min-w-0 [overflow-wrap:anywhere] ${recovery ? 'border-t pt-5' : ''}`}
    >
      <ContentItemFrame as="div" data-slot="content-item-frame" className="w-full min-w-0 space-y-4">
        {recovery ? (
          <header className="min-w-0 space-y-3">
            <ContentItemHeading
              level={2}
              id={`${id}-heading`}
              className="flex items-center gap-2 text-lg font-semibold"
            >
              <History aria-hidden="true" className="size-5 shrink-0" />
              {restored
                ? m.container_lifecycle_restored()
                : removed
                  ? m.container_lifecycle_removed_realm()
                  : m.container_lifecycle_realm()}
            </ContentItemHeading>
            {!confirmingRestore && realmReference}
            {!removed && showRead && (
              <p ref={readStatusRef} role="status" tabIndex={-1} className="text-sm leading-6">
                {restored && state.busy
                  ? m.rw_claims_checking_destination()
                  : state.read.kind === 'unavailable' || state.read.kind === 'refused'
                    ? m.rw_claims_recovery_unavailable()
                    : readMessage(state)}
              </p>
            )}

            {readOnly && !restored && showRead ? (
              <p role="status" className="text-sm text-muted-foreground">
                {m.container_lifecycle_read_only()}
              </p>
            ) : null}
          </header>
        ) : (
          <header className="min-w-0 space-y-3">
            <div className="min-w-0 space-y-1">
              <ContentItemHeading level={2} id={`${id}-heading`} className="text-lg font-semibold">
                {m.container_lifecycle_realm()}
              </ContentItemHeading>
              {!removalTarget && realmTitle}
            </div>
            <div className="min-w-0 space-y-2 text-sm leading-6 text-muted-foreground">
              <p
                ref={readStatusRef}
                tabIndex={-1}
                role="status"
                className="text-sm font-medium [overflow-wrap:anywhere]"
              >
                {state.outcome === 'confirmed' && state.busy ? m.container_lifecycle_working() : readMessage(state)}
              </p>
              {readOnly ? <p className="text-sm text-muted-foreground">{m.container_lifecycle_read_only()}</p> : null}
            </div>
          </header>
        )}
        {state.outcome !== 'none' || problem ? (
          <div
            ref={(element) => {
              resultBoundaryRef.current = element;
            }}
            tabIndex={-1}
            role={state.outcome === 'confirmed' && !recovery ? 'status' : undefined}
            className="min-w-0 scroll-mt-[var(--shell-header-height)] space-y-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {state.outcome === 'sending' && state.intent ? (
              <div role="status" className="space-y-1 rounded-xl bg-muted p-4 text-sm">
                <p className="font-medium [overflow-wrap:anywhere]">
                  {state.intent.action === 'remove' ? m.container_lifecycle_remove() : m.container_lifecycle_restore()}{' '}
                  · {title}
                </p>
                <p>{m.container_lifecycle_working()}</p>
              </div>
            ) : null}
            {restored ? (
              <div role="status" className="text-sm leading-6" aria-labelledby={`${id}-heading`}>
                {state.destination ? (
                  <a className={buttonVariants({ className: claimAction })} href={state.destination}>
                    {m.container_lifecycle_open()} <ArrowRight aria-hidden="true" className="rtl:rotate-180" />
                  </a>
                ) : state.busy ? null : (
                  <p>{m.container_lifecycle_recovery_link_unavailable()}</p>
                )}
              </div>
            ) : removalTarget ? (
              <div className="min-w-0 space-y-2 border-t pt-3 text-sm leading-6">
                <p className="font-medium">{m.container_lifecycle_removed()}</p>
                {realmTitle}
                {realmReference}
                <p className="max-w-prose">{m.container_lifecycle_recovery_keep()}</p>
                <a
                  href={containerLifecycleRecoveryHref(getLocale(), removalTarget)}
                  className="inline-flex ui-control max-w-full items-center gap-2 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {m.container_lifecycle_recovery_open()}
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
                </a>
              </div>
            ) : state.outcome === 'confirmed' && state.intent?.action === 'restore' ? (
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-3 text-sm leading-6">
                <p className="font-medium [overflow-wrap:anywhere]">{m.container_lifecycle_restored()}</p>
                {state.destination ? (
                  <a href={state.destination} className={buttonVariants({ className: claimAction })}>
                    {m.container_lifecycle_open()} <ArrowRight aria-hidden="true" className="rtl:rotate-180" />
                  </a>
                ) : (
                  <p className="w-full text-muted-foreground">
                    {state.busy ? m.rw_claims_checking_destination() : m.container_lifecycle_link_unavailable()}
                  </p>
                )}
              </div>
            ) : null}
            {state.outcome === 'uncertain' ? (
              <div role="alert" className="space-y-1 border-s-2 border-foreground ps-4 text-sm leading-6">
                {state.intent ? (
                  <p className="font-medium [overflow-wrap:anywhere]">
                    {recovery
                      ? m.container_lifecycle_restore_unconfirmed()
                      : state.intent.action === 'remove'
                        ? m.container_lifecycle_remove()
                        : m.container_lifecycle_restore()}
                    {!recovery && <> · {title}</>}
                  </p>
                ) : null}
                <p>{m.container_lifecycle_uncertain()}</p>
              </div>
            ) : null}
            {state.outcome === 'conflict' ? (
              <div role="alert" className="space-y-1 border-s-2 border-foreground ps-4 text-sm leading-6">
                {state.intent ? (
                  <p className="font-medium [overflow-wrap:anywhere]">
                    {state.intent.action === 'remove'
                      ? m.container_lifecycle_remove()
                      : m.container_lifecycle_restore()}
                    {!recovery && <> · {title}</>}
                  </p>
                ) : null}
                <p>{m.container_lifecycle_conflict()}</p>
              </div>
            ) : null}
            {problem ? (
              <div className="min-w-0 space-y-2 text-sm">
                {state.outcome !== 'conflict' ? <p role="alert">{m.container_lifecycle_refused()}</p> : null}
                <details className="min-w-0">
                  <NativeDisclosureSummary className="cursor-pointer font-medium underline underline-offset-4">
                    {m.community_management_details_problem_summary()}
                  </NativeDisclosureSummary>
                  <dl className="grid min-w-0 gap-2 pt-2 sm:grid-cols-2">
                    <div className="min-w-0 space-y-1">
                      <dt className="text-muted-foreground">{m.community_management_details_status()}</dt>
                      <dd className="select-all font-mono">{problem.status}</dd>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <dt className="text-muted-foreground">{m.community_management_details_code()}</dt>
                      <dd className="select-all break-all font-mono">{problem.code}</dd>
                    </div>
                    {problem.detail ? (
                      <div className="min-w-0 space-y-1 sm:col-span-2">
                        <dt className="text-muted-foreground">{m.community_management_details_explanation()}</dt>
                        <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{problem.detail}</dd>
                      </div>
                    ) : null}
                  </dl>
                </details>
              </div>
            ) : null}
          </div>
        ) : null}
        {!recovery && retry}
        {reviewAvailable ? (
          <div className="flex flex-wrap gap-2">
            <Button
              className="ui-control"
              variant="outline"
              onClick={() => {
                setConfirmation(null);
                control.review();
              }}
            >
              {m.container_lifecycle_review()}
            </Button>
          </div>
        ) : null}
        {showFreshActions ? (
          <div className="min-w-0 space-y-4">
            {actions.includes('remove') ? (
              <Field>
                <FieldLabel htmlFor={`${id}-reason`}>{m.container_lifecycle_reason()}</FieldLabel>
                <Textarea
                  id={`${id}-reason`}
                  className="min-w-0 [overflow-wrap:anywhere]"
                  value={state.reason}
                  readOnly={locked || !reasonCanBeSubmitted}
                  aria-describedby={`${id}-reason-help`}
                  onChange={(event) => control.setReason(event.target.value)}
                />
                <p id={`${id}-reason-help`} className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {m.container_lifecycle_reason_help()}
                </p>
              </Field>
            ) : null}
            {!confirmingRestore && (
              <div className="flex flex-wrap gap-2">
                {actions.map((action) => (
                  <Button
                    key={action}
                    className="ui-control"
                    ref={(element) => {
                      if (element) actionButtonRefs.current.set(action, element);
                      else actionButtonRefs.current.delete(action);
                    }}
                    variant={action === 'remove' ? 'destructive' : 'default'}
                    disabled={action === 'remove' && !state.reason.trim()}
                    onClick={(event) => {
                      requestFocus('confirmation', action, event.currentTarget);
                      setConfirmation(action);
                    }}
                  >
                    {action === 'remove' ? m.container_lifecycle_remove() : m.container_lifecycle_restore()}
                  </Button>
                ))}
              </div>
            )}
            {reviewedConfirmation ? (
              <div
                role="group"
                aria-labelledby={`${id}-confirm`}
                aria-description={recoveryId}
                className="space-y-3 border-s-2 ps-4"
              >
                {recovery && (
                  <>
                    {realmReference}
                    <p id={`${id}-match`} className="text-sm font-medium">
                      {m.container_lifecycle_recovery_match()}
                    </p>
                  </>
                )}
                <p id={`${id}-confirm`} className="text-sm [overflow-wrap:anywhere]">
                  {recovery
                    ? m.rw_claims_confirm_restore()
                    : confirmation === 'remove'
                      ? m.container_lifecycle_confirm_remove({ title })
                      : m.container_lifecycle_confirm_restore({ title })}
                </p>
                {recovery ? null : (
                  <p className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                    <ManagementReference label={m.realm_resource_label()}>{target.id}</ManagementReference>
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="ui-control"
                    variant={confirmation === 'remove' ? 'destructive' : 'default'}
                    aria-description={recoveryId}
                    onClick={(event) => submitChange(event, confirmation)}
                  >
                    {recovery ? m.container_lifecycle_restore_realm() : m.container_lifecycle_confirm()}
                  </Button>
                  <Button
                    className="ui-control"
                    ref={cancelButtonRef}
                    aria-describedby={recovery ? `${id}-match` : undefined}
                    variant="outline"
                    onClick={(event) => {
                      requestFocus('action', confirmation, event.currentTarget);
                      setConfirmation(null);
                    }}
                  >
                    {m.container_lifecycle_cancel()}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
        {showRetainedReason ? (
          <details className="min-w-0">
            <NativeDisclosureSummary
              id={`${id}-saved-reason`}
              className="min-h-11 w-fit max-w-full cursor-pointer content-center text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {m.container_lifecycle_reason()}
            </NativeDisclosureSummary>
            <Textarea
              aria-labelledby={`${id}-saved-reason`}
              className="min-w-0 [overflow-wrap:anywhere]"
              value={state.reason}
              readOnly
            />
          </details>
        ) : null}
        {confirmingRestore ? null : (
          <div
            className={unconfirmedRestore ? 'flex flex-wrap gap-2' : 'flex flex-wrap justify-end gap-2 border-t pt-4'}
          >
            <Button
              className="ui-control"
              variant={unconfirmedRestore ? 'default' : 'outline'}
              disabled={state.busy || state.followUp}
              onClick={() => {
                setConfirmation(null);
                void control.refresh();
              }}
            >
              {state.busy || state.followUp ? m.container_lifecycle_working() : m.container_lifecycle_refresh()}
            </Button>
            {recovery && retry}
          </div>
        )}
      </ContentItemFrame>
    </section>
  );
}

function DefaultLifecycleControls(props: ContainerLifecycleControlsProps) {
  const caller = useDefaultContainerLifecycleCaller(props.target);
  const adapter = useMemo(
    () =>
      props.recovery
        ? createRecoveryLifecycleAdapter(caller.subject ?? '', caller.csrfToken ?? '')
        : createLiveLifecycleAdapter(caller.csrfToken ?? ''),
    [caller.lifetime, caller.csrfToken, caller.subject, props.recovery],
  );
  return <LifecycleControlsView {...props} adapter={adapter} caller={caller} />;
}

function InjectedLifecycleControls(props: ContainerLifecycleControlsProps & { adapter: ContainerLifecycleAdapter }) {
  const caller = useInjectedContainerLifecycleCaller(props.target, props.adapter);
  return <LifecycleControlsView {...props} caller={caller} />;
}

/** Default callers bind credentials and cache revision; injected adapters keep their isolated fixture contract. */
export function ContainerLifecycleControls(props: ContainerLifecycleControlsProps) {
  return (
    <AuthoringDepartureBoundary sessionBound={false} navigationMessages={lifecycleDepartureMessages()}>
      {props.adapter ? (
        <InjectedLifecycleControls {...props} adapter={props.adapter} />
      ) : (
        <DefaultLifecycleControls {...props} />
      )}
    </AuthoringDepartureBoundary>
  );
}

/** Session presence allows preparation only; it conveys no lifecycle permission. */
export function ContainerLifecyclePanel(props: ContainerLifecycleControlsProps) {
  const { state, subject } = useSession();
  return state === 'signed-in' && subject ? (
    <ContainerLifecycleControls key={`${props.target.kind}:${props.target.id}:${subject}`} {...props} />
  ) : null;
}
