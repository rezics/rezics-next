import { ButtonGroup } from '@rezics/ui/shadcn/button-group';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { RecordAudienceField, useRecordDefault, type RecordAudience } from './record-audience';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { EllipsisIcon, RotateCwIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { locales } from '../paraglide/runtime.js';
export type { FollowState, FollowWriteInput, FollowWriteResult } from './follow-records';
import { m } from '../paraglide/messages.js';
import type { FollowState, FollowWriteInput, FollowWriteResult } from './follow-records';
import { createFollowIntent, type FollowIntentOwner } from './mine-following-intent';

/** Removal is independent of create and of the ability to read the target or the own edge. */
export function followAction(state: FollowState, canFollow: boolean, canRemove: boolean): 'follow' | 'remove' | null {
  if (state.state === 'signed-out' || (state.state === 'pending' && canFollow)) return null;
  if (state.state !== 'ready') return canRemove ? 'remove' : null;
  return state.following ? (canRemove ? 'remove' : null) : canFollow ? 'follow' : null;
}

export type FollowActionPresentation = {
  following: boolean;
  entry: MenuEntry | null;
};

export type FollowControlProps = {
  locale?: (typeof locales)[number];
  labelContext?: string;
  targetId: string;
  initial: FollowState;
  canFollow: boolean;
  canRemove: boolean;
  ready: boolean;
  write: (input: FollowWriteInput) => Promise<FollowWriteResult>;
  idempotencyKey?: string;
  menuTitle?: string;
  renderAction?: (presentation: FollowActionPresentation) => ReactNode;
  onChange?: (following: boolean) => void;
  onRemovalUnsettledChange?: (unsettled: boolean) => void;
  onRetry?: () => void;
  /** A lost reply can leave a previously displayed edge out of date. Preserve the command for exact retry. */
  unavailableOnUnknownWrite?: boolean;
  /** Explicit, permitted own-edge or current-list review; never a target read or a write. */
  onReview?: () => Promise<FollowState | null>;
  /** Routed controls bind callbacks to actual mounted viewer and directional write admission. */
  isCurrent?: (following: boolean) => boolean;
  readLifetime?: string | null;
  onAccepted?: (following: boolean, input: FollowWriteInput) => boolean;
  /** A mounted visit can retain the existing command owner while replacing row presentation. */
  intentOwner?: FollowIntentOwner;
};

/** The same presenter serves a target button and a Following row's responsive menu. */
export function FollowControl(props: FollowControlProps) {
  const create = () => ({
    targetId: props.targetId,
    active: true,
    mounted: false,
    put: { active: true, allowed: false },
    remove: { active: true, allowed: false },
  });
  const ref = useRef(create());
  if (ref.current.targetId !== props.targetId) {
    ref.current.active = false;
    ref.current = create();
  }
  const origin = ref.current;
  for (const [name, allowed] of [
    ['put', props.ready && props.initial.state !== 'signed-out' && props.canFollow],
    ['remove', props.ready && props.initial.state !== 'signed-out' && props.canRemove],
  ] as const) {
    if (origin[name].allowed !== allowed) {
      origin[name].active = false;
      origin[name] = { active: true, allowed };
    }
  }
  const { put, remove } = origin;
  useLayoutEffect(() => {
    if (origin.active) origin.mounted = true;
    return () => {
      origin.mounted = false;
    };
  }, [origin]);
  return (
    <FollowControlState
      key={props.targetId}
      {...props}
      {...(props.onRetry
        ? {
            onRetry: () => {
              if (origin.active && origin.mounted) props.onRetry?.();
            },
          }
        : {})}
      {...(props.onReview
        ? {
            onReview: async () => {
              if (!origin.active || !origin.mounted) return null;
              const result = await props.onReview?.();
              return origin.active && origin.mounted ? (result ?? null) : null;
            },
          }
        : {})}
      {...(props.onRemovalUnsettledChange
        ? {
            onRemovalUnsettledChange: (unsettled: boolean) => {
              if (origin.active && origin.mounted) props.onRemovalUnsettledChange?.(unsettled);
            },
          }
        : {})}
      isCurrent={(next) =>
        origin.active &&
        origin.mounted &&
        (next ? put : remove).active &&
        (next ? put : remove).allowed &&
        (props.isCurrent?.(next) ?? true)
      }
    />
  );
}

function FollowControlState({
  locale,
  labelContext,
  targetId,
  initial,
  canFollow,
  canRemove,
  ready,
  write,
  idempotencyKey,
  menuTitle,
  renderAction,
  onChange,
  onRemovalUnsettledChange,
  onRetry,
  unavailableOnUnknownWrite,
  onReview,
  isCurrent,
  readLifetime,
  onAccepted,
  intentOwner,
}: FollowControlProps) {
  const preferred = useRecordDefault('follow');
  const [selected, setSelected] = useState<RecordAudience>();
  const [choosing, setChoosing] = useState(false);
  const options = locale ? { locale } : {};
  const accessibleLabel = (label: string) => (labelContext ? `${label}: ${labelContext}` : label);
  const [current, setCurrent] = useState(initial);
  const [pendingState, setPending] = useState(false);
  const localIntent = useRef<FollowIntentOwner | null>(null);
  if (!intentOwner && !localIntent.current) localIntent.current = createFollowIntent();
  const intent = intentOwner ?? localIntent.current!;
  const [failure, setFailure] = useState<Exclude<FollowWriteResult, { ok: true }>['reason'] | null>(
    intent.conflicted ? 'conflict' : null,
  );
  const [removed, setRemoved] = useState(false);
  const conflict = useRef(intent.conflicted);
  const review = useRef<{ readLifetime: FollowControlProps['readLifetime'] } | null>(null);
  const [reviewState, setReviewState] = useState<'idle' | 'pending' | 'failed' | 'ready'>('idle');
  const inFlight = useRef<{
    input: FollowWriteInput;
    isCurrent: FollowControlProps['isCurrent'];
    readLifetime: FollowControlProps['readLifetime'];
    onAccepted: FollowControlProps['onAccepted'];
    onChange: FollowControlProps['onChange'];
  } | null>(null);
  const committed = useRef<Pick<
    FollowControlProps,
    | 'ready'
    | 'canFollow'
    | 'canRemove'
    | 'write'
    | 'onChange'
    | 'onRemovalUnsettledChange'
    | 'isCurrent'
    | 'readLifetime'
    | 'onAccepted'
  > | null>(null);
  const runningCurrent = (
    running: NonNullable<typeof inFlight.current>,
    currentCheck = committed.current?.isCurrent ?? running.isCurrent,
  ) => !currentCheck || currentCheck(running.input.following);
  const reportedRemoval = useRef(false);
  const signedOut = initial.state === 'signed-out';
  const following = initial.state === 'ready' ? initial.following : undefined;
  const initialKey = JSON.stringify([readLifetime, initial.state, following]);
  const [observed, setObserved] = useState(initialKey);
  if (observed !== initialKey) {
    // Adjust before commit: a retired/unavailable read must never leave a ready frame behind.
    setObserved(initialKey);
    setCurrent(initial);
    setRemoved(false);
  }
  if (review.current && (!onReview || signedOut || review.current.readLifetime !== readLifetime)) {
    review.current = null;
    setReviewState('failed');
  }
  const running = inFlight.current;
  if (
    running &&
    (!ready || signedOut || !(running.input.following ? canFollow : canRemove) || !runningCurrent(running, isCurrent))
  ) {
    inFlight.current = null;
    setPending(false);
    setFailure('unavailable');
  }
  // Callback identities may refresh without starting a new request lifetime.
  useLayoutEffect(() => {
    committed.current = {
      ready: ready && !signedOut,
      canFollow,
      canRemove,
      write,
      ...(readLifetime !== undefined ? { readLifetime } : {}),
      ...(onChange ? { onChange } : {}),
      ...(onRemovalUnsettledChange ? { onRemovalUnsettledChange } : {}),
      ...(isCurrent ? { isCurrent } : {}),
      ...(onAccepted ? { onAccepted } : {}),
    };
  });
  useLayoutEffect(
    () => () => {
      committed.current = null;
      inFlight.current = null;
      review.current = null;
    },
    [],
  );
  const pending = pendingState && inFlight.current !== null;
  const action = signedOut
    ? null
    : intent.current
      ? intent.current.following
        ? canFollow
          ? 'follow'
          : null
        : canRemove
          ? 'remove'
          : null
      : followAction(current, canFollow, canRemove);
  const reviewing = reviewState === 'pending';
  const disabled = !ready || pending || conflict.current || reviewing;
  function recover(input: FollowWriteInput, edge: FollowState) {
    if (!committed.current || !conflict.current || intent.current !== input) return;
    intent.reject(input);
    conflict.current = false;
    if (!input.following) reportRemovalUnsettled(false);
    setFailure(null);
    setCurrent(edge);
    setRemoved(false);
  }
  function reportRemovalUnsettled(unsettled: boolean) {
    if (reportedRemoval.current === unsettled) return;
    reportedRemoval.current = unsettled;
    committed.current?.onRemovalUnsettledChange?.(unsettled);
  }
  async function reviewConflict() {
    const input = intent.current;
    if (!input || !conflict.current || !onReview || review.current) return;
    const request = { readLifetime };
    review.current = request;
    setReviewState('pending');
    let edge: FollowState | null = null;
    try {
      edge = await onReview();
    } catch {
      // Failed review leaves the rejected command locked; it supplies no edge knowledge.
    }
    if (review.current !== request || !committed.current) return;
    review.current = null;
    if (edge?.state === 'ready') {
      recover(input, edge);
      setReviewState('ready');
    } else setReviewState('failed');
  }
  const audience = intent.current?.audience ?? selected ?? preferred;
  // A preference arriving after interaction must not change what this action will submit.
  function holdAudience() {
    if (action === 'follow' && !intent.current) setSelected((choice) => choice ?? audience);
  }
  function choose() {
    holdAudience();
    if (action === 'follow' && !intent.current) setChoosing(true);
    else void submit();
  }
  async function submit() {
    const live = committed.current;
    if (!live?.ready || disabled || conflict.current || inFlight.current || !action) return;
    const next = intent.current?.following ?? action === 'follow';
    if (
      !(next ? live.canFollow : live.canRemove) ||
      (isCurrent && !isCurrent(next)) ||
      (live.isCurrent && !live.isCurrent(next))
    )
      return;
    setChoosing(false);
    const input = intent.begin(targetId, next, idempotencyKey, audience);
    if (!next) reportRemovalUnsettled(true);
    const running = {
      input,
      isCurrent: live.isCurrent,
      readLifetime: live.readLifetime,
      onAccepted: live.onAccepted,
      onChange: live.onChange,
    };
    inFlight.current = running;
    setPending(true);
    setFailure(null);
    setReviewState('idle');
    if (current.state === 'pending') setCurrent({ state: 'unavailable' });
    let result: FollowWriteResult;
    try {
      result = await live.write(input);
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    if (inFlight.current !== running || !runningCurrent(running)) return;
    try {
      if (result.ok) {
        intent.confirm(input);
        setSelected(undefined);
        if (!input.following) reportRemovalUnsettled(false);
        // Reconcile through the originating reader when a GET was replaced during this command.
        const onAccepted =
          committed.current?.readLifetime === running.readLifetime
            ? (committed.current?.onAccepted ?? running.onAccepted)
            : running.onAccepted;
        const accepted = onAccepted?.(result.following, input) ?? true;
        if (!runningCurrent(running)) return;
        if (accepted && committed.current?.readLifetime === running.readLifetime) {
          setCurrent({ state: 'ready', following: result.following });
          setRemoved(!result.following);
        }
        if (!onAccepted) (committed.current?.onChange ?? running.onChange)?.(result.following);
      } else {
        conflict.current = result.reason === 'conflict';
        if (conflict.current) intent.markConflicted(input);
        if (unavailableOnUnknownWrite && result.reason === 'unavailable') {
          setCurrent({ state: 'unavailable' });
          setRemoved(false);
        }
        setFailure(result.reason);
      }
    } finally {
      if (inFlight.current === running && runningCurrent(running)) {
        inFlight.current = null;
        setPending(false);
      }
    }
  }
  const label = action === 'follow' ? m.library_follow({}, options) : m.library_follow_unfollow({}, options);
  const unconfirmed = failure === 'unavailable' && !!action && !!intent.current;
  const error =
    failure === 'conflict'
      ? m.library_follow_conflict({}, options)
      : failure === 'forbidden' || failure === 'unauthorized' || failure === 'closed'
        ? m.library_follow_forbidden({}, options)
        : unconfirmed
          ? m.library_follow_unconfirmed({ action: label }, options)
          : failure
            ? m.error_message({}, options)
            : '';
  const descriptions = {
    private: m.library_follow_private_help({}, options),
    public: m.library_follow_public_help({}, options),
  };
  const field = (
    <RecordAudienceField
      value={audience}
      label={accessibleLabel(m.library_follow_visibility({}, options))}
      descriptions={descriptions}
      onChange={setSelected}
      disabled={disabled || !!intent.current}
    />
  );
  const directButton = (
    <Button
      className="ui-control"
      type="button"
      variant="outline"
      disabled={disabled}
      aria-label={accessibleLabel(label)}
      focusableWhenDisabled={pending}
      aria-description={action === 'follow' ? descriptions[audience] : undefined}
      onClick={() => void submit()}
    >
      {unconfirmed && <RotateCwIcon aria-hidden="true" />}
      {label}
    </Button>
  );
  return (
    <div
      data-slot="follow-control"
      onFocusCapture={holdAudience}
      onPointerDownCapture={holdAudience}
      className="flex min-w-0 flex-wrap items-center gap-2"
      aria-busy={pending || reviewing || current.state === 'pending'}
    >
      {current.state === 'ready' && current.following && !menuTitle && !renderAction ? (
        <span className="text-sm text-muted-foreground">{m.library_following({}, options)}</span>
      ) : null}
      {action === 'follow' && (renderAction || menuTitle) && (
        <Dialog open={choosing} onOpenChange={setChoosing}>
          <DialogContent className="max-w-sm">
            <DialogTitle>{accessibleLabel(label)}</DialogTitle>
            {field}
            <p className="text-sm text-muted-foreground">{descriptions[audience]}</p>
            <Button disabled={disabled} onClick={() => void submit()}>
              {label}
            </Button>
          </DialogContent>
        </Dialog>
      )}
      {renderAction ? (
        renderAction({
          following: current.state === 'ready' && current.following,
          entry: action ? { type: 'item', label, disabled, onSelect: choose } : null,
        })
      ) : action ? (
        menuTitle ? (
          <Menu
            title={menuTitle}
            trigger={
              <Button
                className="ui-touch-target"
                variant="ghost"
                size="icon-sm"
                aria-label={menuTitle}
                disabled={disabled}
              >
                <EllipsisIcon aria-hidden="true" />
              </Button>
            }
            entries={[{ type: 'item', label, disabled, onSelect: choose }]}
          />
        ) : (
          <ButtonGroup
            className="max-w-full"
            aria-label={accessibleLabel(action === 'follow' ? m.library_follow_visibility({}, options) : label)}
          >
            {directButton}
            {action === 'follow' && field}
          </ButtonGroup>
        )
      ) : null}
      {unconfirmed && (renderAction || menuTitle) ? (
        <Button
          className="ui-control max-w-full whitespace-normal"
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => void submit()}
          aria-description={action === 'follow' ? descriptions[audience] : undefined}
        >
          <RotateCwIcon aria-hidden="true" />
          {label}
          {action === 'follow' && (
            <span className="text-muted-foreground">
              {audience === 'private'
                ? m.library_visibility_private({}, options)
                : m.library_visibility_public({}, options)}
            </span>
          )}
        </Button>
      ) : null}
      {pending ? (
        <p role="status" className="text-sm">
          {m.library_follow_pending({}, options)}
        </p>
      ) : current.state === 'pending' ? (
        <>
          {!action && !renderAction && <Skeleton aria-hidden className={menuTitle ? 'size-11' : 'h-11 w-22'} />}
          <span role="status" className="sr-only">
            {m.library_follow_loading({}, options)}
          </span>
        </>
      ) : null}
      {current.state !== 'ready' && current.state !== 'pending' && current.state !== 'signed-out' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.library_follow_unavailable({}, options)}
        </p>
      ) : null}
      {conflict.current ? (
        <>
          {onReview ? (
            <Button
              className="ui-control"
              type="button"
              variant="ghost"
              disabled={reviewing}
              aria-label={accessibleLabel(m.library_follow_conflict_recovery_review({}, options))}
              onClick={() => void reviewConflict()}
            >
              {m.library_follow_conflict_recovery_review({}, options)}
            </Button>
          ) : null}
          {!onReview || reviewState === 'failed' ? (
            <>
              <p role="status" className="text-sm text-muted-foreground">
                {m.library_follow_conflict_recovery_unavailable({}, options)}
              </p>
              {canRemove ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="ghost"
                  aria-label={accessibleLabel(m.library_follow_conflict_recovery_remove({}, options))}
                  disabled={reviewing}
                  onClick={() => {
                    if (intent.current) recover(intent.current, { state: 'unavailable' });
                    setReviewState('idle');
                  }}
                >
                  {m.library_follow_conflict_recovery_remove({}, options)}
                </Button>
              ) : (
                <a
                  href=""
                  aria-label={accessibleLabel(m.library_follow_conflict_recovery_reload({}, options))}
                  className={buttonVariants({ variant: 'ghost' })}
                >
                  {m.library_follow_conflict_recovery_reload({}, options)}
                </a>
              )}
            </>
          ) : null}
        </>
      ) : onRetry &&
        !(unavailableOnUnknownWrite && intent.current) &&
        current.state !== 'ready' &&
        current.state !== 'pending' ? (
        <Button className="ui-control" type="button" variant="ghost" disabled={pending} onClick={onRetry}>
          {m.library_follow_retry({}, options)}
        </Button>
      ) : null}
      {reviewState === 'ready' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.library_follow_conflict_recovery_ready({}, options)}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm">
          {error}
        </p>
      ) : null}
      {removed ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.library_follow_removed({}, options)}
        </p>
      ) : null}
    </div>
  );
}
