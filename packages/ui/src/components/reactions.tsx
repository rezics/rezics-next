import {
  ArrowBigDownIcon,
  ArrowBigUpIcon,
  FrownIcon,
  HeartIcon,
  LaughIcon,
  LightbulbIcon,
  SmilePlusIcon,
  ThumbsUpIcon,
  type LucideIcon,
} from 'lucide-react';
import React from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Menu } from './menu.tsx';
import { cn } from '../utils.ts';

/** One reaction slot per person and target. Order is the display order. */
export const reactionKinds = ['upvote', 'downvote', 'like', 'love', 'laugh', 'insightful', 'sad'] as const;

export type ReactionKind = (typeof reactionKinds)[number];

/** The two arrows around the score. Callers supply writable choices through kinds and allowedKinds. */
export const voteKinds = ['upvote', 'downvote'] as const;
const isVoteArrow = (kind: ReactionKind) => voteKinds.some((arrow) => arrow === kind);

function VoteArrow({ down, pressed }: { down: boolean; pressed: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className={cn('size-4', down && 'rotate-180')}
      fill={pressed ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <path d="M8 1.25 1.25 8h3.6v6.5h6.3V8h3.6L8 1.25Z" />
    </svg>
  );
}

export interface ReactionLabels {
  upvote: string;
  downvote: string;
  votesUnavailable: string;
  like: string;
  love: string;
  laugh: string;
  insightful: string;
  sad: string;
  /** Opens the list of reactions. */
  react: string;
  /** Names the row of counts. */
  reactions: string;
  /** Names the popover that lists every kind. */
  choose: string;
  /** Announced when saving a change fails. */
  failed: string;
}

export const reactionLabels: ReactionLabels = {
  upvote: 'Upvote',
  downvote: 'Downvote',
  votesUnavailable: 'Voting totals are unavailable.',
  like: 'Like',
  love: 'Love',
  laugh: 'Laugh',
  insightful: 'Insightful',
  sad: 'Sad',
  react: 'React',
  reactions: 'Reactions',
  choose: 'Choose a reaction',
  failed: 'Could not save your reaction. Try again.',
};

const reactionIcons: Record<ReactionKind, LucideIcon> = {
  upvote: ArrowBigUpIcon,
  downvote: ArrowBigDownIcon,
  like: ThumbsUpIcon,
  love: HeartIcon,
  laugh: LaughIcon,
  insightful: LightbulbIcon,
  sad: FrownIcon,
};

export interface ReactionsProps {
  /** Counts for the target. A kind appears only when its count is above zero. */
  counts: Partial<Record<ReactionKind, number>>;
  /** False when omitted kinds have no disclosed count. */
  completeCounts?: boolean | undefined;
  /** The viewer's own reaction, or null when they have none. */
  value: ReactionKind | null;
  /**
   * Persists the viewer's one reaction. Resolve when it is saved.
   * Return 'reconciled' when controlled counts and selection already contain the authoritative readback.
   * Reject to roll the optimistic counts and selection back.
   */
  onChange: (kind: ReactionKind | null) => Promise<void | 'reconciled'>;
  /** False blocks further selections while the original change settles, preserving its queue and optimistic view. */
  queueChanges?: boolean;
  /** Kind names and UI strings. Omitted strings keep the English defaults. */
  labels?: Partial<ReactionLabels>;
  /** Locale for compact counts. */
  locale: string;
  /** When set, the viewer is signed out: chips are read-only and React links here. */
  signInHref?: string;
  /** Display admitted counts and the viewer's selection without offering a write. */
  readOnly?: boolean;
  /** The kinds the target admits, in display order. Other kinds are neither shown nor offered. Defaults to all. */
  kinds?: readonly ReactionKind[];
  /** Native action advice. Counts and the selected kind remain visible independently. */
  allowedKinds?: readonly ReactionKind[];
  /**
   * Below the `sm` breakpoint the row shows only this many kinds, the most used ones, plus the viewer's own; the
   * other kinds stay in the picker, which lists the counts there. Wider screens show every kind.
   */
  collapse?: number;
  /** Turns the chips and the React trigger off, for example until the page has hydrated. */
  disabled?: boolean;
  /** Keep aggregate counts unchanged until the caller reconciles an authoritative read. */
  optimistic?: boolean;
  /** Render each admitted kind as an inline control, including known zero counts, without a picker. */
  inlineKinds?: boolean;
  /** The same one-slot queue, presented as up / score / down. Other admitted kinds keep their chips and picker. */
  presentation?: 'chips' | 'vote' | 'vote-plain';
}

interface ReactionView {
  counts: Partial<Record<ReactionKind, number>>;
  value: ReactionKind | null;
}

interface ReactionQueue {
  active: boolean;
  tail: Promise<void>;
  pendingJobs: number;
  overlay: ReactionView | null;
  failure: string | null;
}

interface QueueView {
  queue: ReactionQueue;
  overlay: ReactionView | null;
  failure: string | null;
  busy: boolean;
}

interface CurrentReactionProps {
  counts: Partial<Record<ReactionKind, number>>;
  completeCounts: boolean | undefined;
  value: ReactionKind | null;
  disabled: boolean | undefined;
  signInHref: string | undefined;
  kinds: readonly ReactionKind[] | undefined;
  allowedKinds: readonly ReactionKind[] | undefined;
  optimistic: boolean | undefined;
  queueChanges: boolean | undefined;
}

interface ReactionVisit {
  admission: AdmissionSignal;
  queue: ReactionQueue;
}

interface AdmissionSignal {
  disabled: boolean;
  signInHref: string | undefined;
  kinds: string;
  allowedKinds: string;
  optimistic: boolean;
}

function admittedKinds(kinds?: readonly ReactionKind[]): ReactionKind[] {
  return kinds === undefined ? [...reactionKinds] : reactionKinds.filter((kind) => kinds.includes(kind));
}

function admissionSignal(props: ReactionsProps): AdmissionSignal {
  return {
    disabled: props.disabled === true,
    signInHref: props.signInHref,
    kinds: admittedKinds(props.kinds).join('\u001f'),
    allowedKinds: admittedKinds(props.allowedKinds).join('\u001f'),
    optimistic: props.optimistic !== false,
  };
}

function sameAdmission(left: AdmissionSignal, right: AdmissionSignal): boolean {
  return (
    left.disabled === right.disabled &&
    left.signInHref === right.signInHref &&
    left.kinds === right.kinds &&
    left.allowedKinds === right.allowedKinds &&
    left.optimistic === right.optimistic
  );
}

function newReactionQueue(): ReactionQueue {
  return { active: true, tail: Promise.resolve(), pendingJobs: 0, overlay: null, failure: null };
}

const useClientLayoutEffect = typeof document === 'undefined' ? React.useEffect : React.useLayoutEffect;

/** Moves the viewer's one slot from `from` to `to`. */
export function applyReactionChange(
  counts: Partial<Record<ReactionKind, number>>,
  from: ReactionKind | null,
  to: ReactionKind | null,
  completeCounts = true,
): Partial<Record<ReactionKind, number>> {
  if (from === to) return counts;
  const next: Partial<Record<ReactionKind, number>> = { ...counts };
  if (from && (completeCounts || next[from] !== undefined)) next[from] = Math.max(0, (next[from] ?? 0) - 1);
  if (to && (completeCounts || next[to] !== undefined)) next[to] = (next[to] ?? 0) + 1;
  return next;
}

function resolveLabels(override?: Partial<ReactionLabels>): ReactionLabels {
  if (override === undefined) return reactionLabels;
  const resolved: ReactionLabels = { ...reactionLabels };
  for (const key of Object.keys(reactionLabels) as (keyof ReactionLabels)[]) {
    const value = override[key];
    if (value !== undefined) resolved[key] = value;
  }
  return resolved;
}

function formatCount(locale: string, count: number): string {
  return new Intl.NumberFormat(locale, { notation: 'compact' }).format(count);
}

function formatExactCount(locale: string, count: number): string {
  return new Intl.NumberFormat(locale).format(count);
}

function formatAccessibleCount(locale: string, count: number): string {
  const compact = formatCount(locale, count);
  const exact = formatExactCount(locale, count);
  return compact === exact ? compact : `${compact} (${exact})`;
}

// Pressed text uses the official primary token. Brand red is a mark and never colors text.
const pressedClass = 'border-primary text-primary hover:border-primary hover:text-primary';

/**
 * Reactions on a thread or post. shadcn has no reaction cluster (it offers `toggle-group` for exclusive choices and
 * `bubble` for chat reactions); this composes `button` chips and a `popover` and adds the one-slot rule on top.
 * Each person holds one kind: choosing another replaces it,
 * and choosing the current one clears it. Counts and the selection move at once, then roll
 * back if saving fails. Further choices wait until the one in flight settles.
 */
export const Reactions = (props: ReactionsProps) => {
  const labels = resolveLabels(props.labels);
  const signInHref = props.signInHref;
  const signedOut = signInHref !== undefined;
  const readOnly = props.readOnly === true;
  const kinds = admittedKinds(props.kinds);
  const disabled = props.disabled === true;
  const currentPropsRef = React.useRef<CurrentReactionProps>({
    counts: props.counts,
    completeCounts: props.completeCounts,
    value: props.value,
    disabled: props.disabled,
    signInHref: props.signInHref,
    kinds: props.kinds,
    allowedKinds: props.allowedKinds,
    optimistic: props.optimistic,
    queueChanges: props.queueChanges,
  });
  const failedLabelRef = React.useRef(labels.failed);

  const queueRef = React.useRef<ReactionQueue | null>(null);
  const [view, setView] = React.useState<QueueView | null>(null);
  const nextAdmission = admissionSignal(props);
  const [visit, setVisit] = React.useState<ReactionVisit>(() => ({
    admission: nextAdmission,
    queue: newReactionQueue(),
  }));
  if (!sameAdmission(visit.admission, nextAdmission)) {
    // Admission changes describe a new visit. Derive its empty queue during render so stale optimistic state is never
    // shown for the newly committed props; the layout cleanup below retires the predecessor before Promise jobs run.
    setVisit({ admission: nextAdmission, queue: newReactionQueue() });
  }
  const queue = visit.queue;

  useClientLayoutEffect(() => {
    currentPropsRef.current = {
      counts: props.counts,
      completeCounts: props.completeCounts,
      value: props.value,
      disabled: props.disabled,
      signInHref: props.signInHref,
      kinds: props.kinds,
      allowedKinds: props.allowedKinds,
      optimistic: props.optimistic,
      queueChanges: props.queueChanges,
    };
    failedLabelRef.current = labels.failed;
  }, [
    props.counts,
    props.completeCounts,
    props.value,
    props.disabled,
    props.signInHref,
    props.kinds,
    props.allowedKinds,
    props.optimistic,
    props.queueChanges,
    labels.failed,
  ]);

  const isCurrent = (candidate: ReactionQueue, kind?: ReactionKind) => {
    const current = currentPropsRef.current;
    if (
      !candidate.active ||
      queueRef.current !== candidate ||
      current.disabled === true ||
      current.signInHref !== undefined
    )
      return false;
    return (
      kind === undefined ||
      (admittedKinds(current.kinds).includes(kind) && admittedKinds(current.allowedKinds).includes(kind))
    );
  };

  const publish = (candidate: ReactionQueue) => {
    if (!isCurrent(candidate)) return;
    setView({
      queue: candidate,
      overlay: candidate.overlay,
      failure: candidate.failure,
      busy: candidate.pendingJobs > 0,
    });
  };

  useClientLayoutEffect(() => {
    // Retire the previous visit at commit, before another browser event or queued Promise job can use it.
    const previous = queueRef.current;
    if (previous && previous !== queue) previous.active = false;
    queueRef.current = queue;
    // Re-enable the current queue on Strict Mode's development-only effect replay.
    queue.active = true;
    return () => {
      queue.active = false;
      if (queueRef.current === queue) queueRef.current = null;
    };
  }, [queue]);

  const currentView: QueueView =
    view?.queue === queue
      ? view
      : { queue, overlay: queue.overlay, failure: queue.failure, busy: queue.pendingJobs > 0 };
  const { overlay, failure, busy } = currentView;
  const selectionDisabled = disabled || (props.queueChanges === false && busy);

  // Drop the optimistic view once the controlled props echo it and nothing is queued.
  React.useEffect(() => {
    if (!isCurrent(queue) || queue.pendingJobs > 0) return;
    const current = queue.overlay;
    if (current && current.value === props.value) {
      queue.overlay = null;
      publish(queue);
    }
  }, [busy, overlay, props.value, props.counts, queue]);

  const shown = overlay ?? { counts: props.counts, value: props.value };
  // The kinds that stay in the row on a phone: the most used (ties keep the display order) and the viewer's own.
  const phoneRow =
    props.collapse === undefined
      ? null
      : new Set<ReactionKind>([
          ...kinds
            .filter((kind) => (shown.counts[kind] ?? 0) > 0)
            .toSorted((a, b) => (shown.counts[b] ?? 0) - (shown.counts[a] ?? 0))
            .slice(0, props.collapse),
          ...(shown.value ? [shown.value] : []),
        ]);
  const phoneHidden = (kind: ReactionKind) => phoneRow !== null && !phoneRow.has(kind);

  const select = (kind: ReactionKind) => {
    if (!isCurrent(queue, kind) || (currentPropsRef.current.queueChanges === false && queue.pendingJobs > 0)) return;
    const onChange = props.onChange;
    queue.pendingJobs += 1;
    publish(queue);
    const job = queue.tail.then(async () => {
      if (!isCurrent(queue, kind)) return;
      const previous = queue.overlay;
      const current = currentPropsRef.current;
      const base = previous ?? { counts: current.counts, value: current.value };
      const next = base.value === kind ? null : kind;
      const pending =
        current.optimistic === false
          ? undefined
          : { counts: applyReactionChange(base.counts, base.value, next, current.completeCounts), value: next };
      queue.overlay = pending ?? previous;
      queue.failure = null;
      publish(queue);
      try {
        if ((await onChange(next)) === 'reconciled') {
          queue.overlay = null;
          publish(queue);
        }
      } catch {
        if (isCurrent(queue) && queue.overlay === (pending ?? previous)) {
          queue.overlay = previous;
          queue.failure = failedLabelRef.current;
          publish(queue);
        }
      }
    });
    // The next click chains onto this job, so it waits until the change settles.
    queue.tail = job.then(
      () => {
        queue.pendingJobs = Math.max(0, queue.pendingJobs - 1);
        publish(queue);
      },
      () => {
        queue.pendingJobs = Math.max(0, queue.pendingJobs - 1);
        publish(queue);
      },
    );
  };

  const votes =
    props.presentation !== undefined &&
    props.presentation !== 'chips' &&
    voteKinds.every((kind) => kinds.includes(kind));
  const pill = props.presentation === 'vote';
  const hasPickerKinds = kinds.some((kind) => !votes || !isVoteArrow(kind));
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const showInPicker = pickerOpen && hasPickerKinds && !props.inlineKinds && !readOnly && !signedOut;
  const error = failure !== null && (
    <p aria-label={failure} className="basis-full text-foreground text-sm" role="status">
      {failure}
    </p>
  );
  const pickerSize = votes ? 'icon-sm' : 'sm';
  const pickerClass = votes ? 'ui-touch-target' : 'ui-control-sm';
  const pickerLabel = votes ? (
    <>
      <SmilePlusIcon aria-hidden />
      <span className="sr-only">{labels.react}</span>
    </>
  ) : (
    labels.react
  );
  const countFor = (kind: ReactionKind) => shown.counts[kind] ?? (props.completeCounts === false ? undefined : 0);
  const upvotes = countFor('upvote');
  const downvotes = countFor('downvote');
  const score = upvotes === undefined || downvotes === undefined ? undefined : upvotes - downvotes;
  const voteArrow = (kind: (typeof voteKinds)[number]) => {
    const pressed = shown.value === kind;
    const icon = <VoteArrow down={kind === 'downvote'} pressed={pressed} />;
    const count = countFor(kind);
    const name = count === undefined ? labels[kind] : `${labels[kind]} ${formatExactCount(props.locale, count)}`;
    const variant = pressed && !pill ? 'secondary' : 'ghost';
    const arrowClass = cn(
      (!readOnly || pill) && 'ui-touch-target',
      pill
        ? 'rounded-full hover:bg-foreground/10 hover:text-inherit focus-visible:border-transparent focus-visible:ring-0 focus-visible:-outline-offset-4 focus-visible:outline-2 focus-visible:outline-current dark:hover:bg-foreground/10'
        : pressed && pressedClass,
    );
    const className = cn(buttonVariants({ variant, size: 'icon-sm' }), arrowClass);
    return readOnly ? (
      <span role="img" aria-label={name} className={className} data-slot="reaction-vote-button">
        {icon}
      </span>
    ) : signedOut ? (
      <a href={signInHref} aria-label={name} className={className} data-slot="reaction-vote-button">
        {icon}
      </a>
    ) : (
      <Button
        type="button"
        aria-label={name}
        aria-pressed={pressed}
        data-slot="reaction-vote-button"
        className={arrowClass}
        disabled={selectionDisabled || !admittedKinds(props.allowedKinds).includes(kind)}
        onClick={() => select(kind)}
        size="icon-sm"
        variant={variant}
      >
        {icon}
      </Button>
    );
  };

  return (
    <div
      aria-busy={busy}
      aria-label={labels.reactions}
      className="flex min-w-0 flex-wrap items-center gap-2"
      data-slot="reactions"
      role="group"
    >
      {votes ? (
        <div
          data-slot="vote-control"
          className={cn(
            'inline-flex items-center',
            pill && 'ui-action-pill text-foreground',
            pill && shown.value === 'upvote' && '[--action-fill:var(--vote-up)] text-background',
            pill && shown.value === 'downvote' && '[--action-fill:var(--vote-down)] text-background',
          )}
        >
          {voteArrow('upvote')}
          <output
            aria-label={score === undefined ? labels.votesUnavailable : formatAccessibleCount(props.locale, score)}
            aria-live="polite"
            className={cn('text-center font-semibold tabular-nums', pill ? 'min-w-3 text-xs' : 'min-w-8 px-1 text-sm')}
          >
            {score === undefined ? '—' : formatCount(props.locale, score)}
          </output>
          {voteArrow('downvote')}
        </div>
      ) : null}
      {kinds.map((kind) => {
        if (votes && isVoteArrow(kind)) return null;
        const count = countFor(kind);
        if ((count ?? 0) <= 0 && !props.inlineKinds && shown.value !== kind) return null;
        const pressed = shown.value === kind;
        const formatted = count === undefined ? undefined : formatCount(props.locale, count);
        const Icon = reactionIcons[kind];
        const name =
          count === undefined ? labels[kind] : `${labels[kind]} ${formatAccessibleCount(props.locale, count)}`;
        if (signedOut || readOnly) {
          if (props.inlineKinds && !readOnly) {
            return (
              <a
                aria-label={name}
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'sm' }),
                  'ui-control-sm',
                  pressed && pressedClass,
                  phoneHidden(kind) && 'max-sm:hidden',
                )}
                data-pressed={pressed ? 'true' : 'false'}
                data-slot="reaction-chip"
                href={signInHref}
                key={kind}
              >
                <Icon aria-hidden className={cn(pressed && 'fill-current')} />
                {formatted === undefined ? null : <span className="tabular-nums">{formatted}</span>}
              </a>
            );
          }
          return (
            <span
              aria-label={name}
              className={cn(
                buttonVariants({ variant: 'outline', size: 'sm' }),
                pressed && pressedClass,
                phoneHidden(kind) && 'max-sm:hidden',
              )}
              data-pressed={pressed ? 'true' : 'false'}
              data-slot="reaction-chip"
              key={kind}
              role="img"
            >
              <Icon aria-hidden className={cn(pressed && 'fill-current')} />
              {formatted === undefined ? null : (
                <span aria-hidden className="tabular-nums">
                  {formatted}
                </span>
              )}
            </span>
          );
        }
        return (
          <Button
            aria-label={name}
            aria-pressed={pressed}
            className={cn('ui-control-sm', pressed && pressedClass, phoneHidden(kind) && 'max-sm:hidden')}
            data-pressed={pressed ? 'true' : 'false'}
            data-slot="reaction-chip"
            disabled={selectionDisabled || !admittedKinds(props.allowedKinds).includes(kind)}
            key={kind}
            onClick={() => select(kind)}
            size="sm"
            variant="outline"
          >
            <Icon aria-hidden className={cn(pressed && 'fill-current')} />
            <span className="sr-only">{labels[kind]}</span>
            {formatted === undefined ? null : <span className="tabular-nums">{formatted}</span>}
          </Button>
        );
      })}
      {!hasPickerKinds || props.inlineKinds || readOnly ? null : signedOut ? (
        <a className={cn(buttonVariants({ variant: 'outline', size: pickerSize }), pickerClass)} href={signInHref}>
          {pickerLabel}
        </a>
      ) : (
        <Menu
          title={labels.choose}
          onOpenChange={setPickerOpen}
          trigger={
            <Button className={pickerClass} disabled={selectionDisabled} size={pickerSize} variant="outline">
              {pickerLabel}
            </Button>
          }
          content={
            <div className="flex w-64 max-w-full flex-col gap-1 p-3">
              {kinds.map((kind) => {
                const Icon = reactionIcons[kind];
                const pressed = shown.value === kind;
                const count = countFor(kind);
                const name =
                  count === undefined ? labels[kind] : `${labels[kind]} ${formatAccessibleCount(props.locale, count)}`;
                return (
                  <Button
                    aria-label={name}
                    aria-pressed={pressed}
                    className={cn('ui-control-sm w-full justify-start py-1 text-start', pressed && pressedClass)}
                    disabled={selectionDisabled || !admittedKinds(props.allowedKinds).includes(kind)}
                    key={kind}
                    onClick={() => select(kind)}
                    size="sm"
                    variant="ghost"
                  >
                    <Icon aria-hidden className={cn(pressed && 'fill-current')} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{labels[kind]}</span>
                    {phoneRow !== null && count !== undefined && count > 0 && (
                      <span className="ms-auto shrink-0 whitespace-nowrap tabular-nums sm:hidden">
                        {formatCount(props.locale, count)}
                      </span>
                    )}
                  </Button>
                );
              })}
              {showInPicker && error}
            </div>
          }
        />
      )}
      {!showInPicker && error}
    </div>
  );
};
