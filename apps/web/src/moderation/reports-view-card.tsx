import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ResourceIdentifier } from '../resource-identifier';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { reportTargetKind, submittedReason } from '../report/submission';
import { reportDecisionReason } from './actions';
import { CitedRule, ruleReferences } from './cited-rule';
import { RevisionScope } from './revision-scope';
import { createReportReviewAction, type ReportQueueAction, type ReportReviewResult } from './reports-view-action';
import type { Report, ReportTargetValue, ResolvedReportTarget } from './reports-read';
import type { ReportsBulkAction } from './reports-bulk-action';
import {
  canReviewReportedPost,
  moderationTargetContent,
  ModerationTargetName,
  reportedContent,
  reviewedModerationRevision,
} from './target-content';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { reportReviewDepartureMessages, reportReviewNavigationContext } from './reports-bulk-controls';
import {
  DismissReport,
  ModerationActionRegion,
  ModerationActionTarget,
  ModerationDisclosure,
  ModerationReference,
  moderationControl,
} from './presentation';

const projectionDelays = [1500, 3000, 6000];
type Restriction = 'public' | 'hard';
type Confirmation =
  | { action: 'dismiss' }
  | { action: 'take-down'; reason: string }
  | { action: 'restrict-revision'; mode: Restriction; revisionId: string; reason: string };
type SettlementFocus = { generation: unknown; confirmation?: Confirmation; cancel: () => void };
function keyboardSource(event: { detail: number; currentTarget: HTMLButtonElement }) {
  return event.detail === 0 ? event.currentTarget : null;
}
const utcSuffix = /Z$/;
// Keep the supplied UTC precision, including fractions finer than JavaScript Date's milliseconds.
const date = (value: string) => value.replace('T', ' ').replace(utcSuffix, ' UTC');
/** The report, ordinary revision read and current target remain separate disclosure surfaces. */
export function ReportReviewCard({
  report,
  target,
  revision,
  takenDown,
  onAction,
  onTakenDown,
  onConfirmed,
  observe,
  onRefresh,
  refreshScope = 'report',
  intentOwner,
  bulkBlocked = false,
  actionAdvice,
  reportedRevisionState,
  currentContext,
  coordination,
  continuation,
}: {
  currentContext?: ReactNode;
  coordination?: ReactNode;
  continuation?: ReactNode;
  intentOwner?: ReportsBulkAction;
  bulkBlocked?: boolean;
  actionAdvice?: Readonly<{ dismiss: boolean; takeDown: boolean; restrictRevision?: boolean }>;
  reportedRevisionState?: 'available' | 'taken-down' | 'erased' | 'withheld' | 'unavailable' | null;
  report: Report;
  target: ResolvedReportTarget | undefined;
  revision: ReportTargetValue | null;
  takenDown: boolean;
  onAction: ReportQueueAction;
  onTakenDown: () => void;
  onConfirmed?: () => boolean;
  observe?: () => Promise<Report['outcome']>;
  onRefresh?: () => Promise<void>;
  refreshScope?: 'report' | 'queue';
}) {
  const id = useId();
  const targetType = report.target.kind;
  const contentTarget = targetType === 'thread' || targetType === 'post';
  const expectedRevisionId =
    target?.key === `${targetType}:${report.target.id}` && (targetType === 'post' || targetType === 'thread')
      ? reviewedModerationRevision(target)
      : null;
  const takeDownTarget =
    (targetType === 'post' || targetType === 'thread') && expectedRevisionId
      ? { targetKind: targetType, expectedRevisionId }
      : null;
  const restrictable =
    actionAdvice?.restrictRevision === true &&
    actionAdvice.takeDown &&
    reportedRevisionState === 'available' &&
    !!takeDownTarget &&
    canReviewReportedPost(report, revision);
  const [selection, setSelection] = useState<Restriction | 'whole' | null>(null);
  const choice = restrictable ? selection : 'whole';
  const [reason, setReason] = useState('');
  const currentOwner = useRef(intentOwner);
  currentOwner.current = intentOwner;
  const [reviewAction] = useState(() =>
    createReportReviewAction(
      () => currentOwner.current?.isCurrent() ?? true,
      () => currentOwner.current?.generation(),
    ),
  );
  useLayoutEffect(() => {
    // A page-data refresh retires bulk state without discarding an individual draft or uncertain intent.
    if (reviewAction.input) intentOwner?.claimIndividual(report.id);
  }, [intentOwner, report.id, reviewAction]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState<Extract<ReportReviewResult, { ok: false }>['state'] | null>(null);
  const [confirmed, setConfirmed] = useState<Confirmation | null>(null);
  const [projection, setProjection] = useState<'checking' | 'failed' | number | null>(null);
  const checking = useRef(false);
  const delay = typeof projection === 'number' ? (projectionDelays[projection] ?? null) : null;
  useVisibleRead(confirmed, delay, () => {
    if (typeof projection === 'number') void observeReceipt(projection + 1);
  });
  const [failedRead, setFailedRead] = useState<{ generation: unknown; read: () => Promise<void> } | null>(null);
  useAuthoringDeparture(
    () => reviewAction.unresolved || (!reviewAction.receipt && reason !== ''),
    () => reviewAction.unresolved,
    JSON.stringify([report.id, reason, pending, failure, confirmed]),
    undefined,
    reviewAction.retire,
    undefined,
    reportReviewDepartureMessages(),
    reportReviewNavigationContext,
  );
  const confirmationRef = useRef<HTMLDivElement>(null);
  const settlementFocus = useRef<SettlementFocus | null>(null);
  const submitSource = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => () => settlementFocus.current?.cancel(), [report, intentOwner]);
  useEffect(() => {
    const focus = settlementFocus.current;
    if (!confirmed || focus?.confirmation !== confirmed) return;
    focus.cancel();
    if (intentOwner && (!intentOwner.isCurrent() || intentOwner.generation() !== focus.generation)) return;
    confirmationRef.current?.focus();
  }, [confirmed, intentOwner]);

  function beginSettlement(source: HTMLButtonElement | null): SettlementFocus | null {
    settlementFocus.current?.cancel();
    if (!source || source.ownerDocument.activeElement !== source) return null;
    const document = source.ownerDocument;
    const view = document.defaultView;
    const events = ['focusin', 'pointerdown', 'click', 'keydown'] as const;
    let unsubscribe: (() => void) | undefined;
    const focus: SettlementFocus = {
      generation: intentOwner?.generation(),
      cancel() {
        if (settlementFocus.current === focus) settlementFocus.current = null;
        for (const event of events) document.removeEventListener(event, focus.cancel, true);
        view?.removeEventListener('blur', focus.cancel);
        unsubscribe?.();
      },
    };
    settlementFocus.current = focus;
    // Listen only for this handoff; moving away and back cannot restore it.
    for (const event of events) document.addEventListener(event, focus.cancel, true);
    view?.addEventListener('blur', focus.cancel);
    unsubscribe = intentOwner?.subscribe(() => {
      if (!intentOwner.isCurrent() || intentOwner.generation() !== focus.generation) focus.cancel();
    });
    return focus;
  }
  const status =
    report.outcome === 'actioned'
      ? m.moderation_actioned()
      : report.outcome === 'dismissed'
        ? m.moderation_dismissed()
        : report.outcome === 'withdrawn'
          ? m.reporter_status_withdrawn()
          : m.moderation_queue_open();

  // Exact cases require explicit action advice and keep the admitted evidence open.
  const inspection = currentContext !== undefined;

  async function act(action: 'dismiss' | 'take-down', source: HTMLButtonElement | null) {
    if (
      bulkBlocked ||
      pending ||
      confirmed ||
      report.outcome ||
      failure ||
      ((!takeDownTarget || takenDown || !choice) && action === 'take-down') ||
      ((inspection || actionAdvice !== undefined) && !actionAdvice?.[action === 'dismiss' ? 'dismiss' : 'takeDown'])
    )
      return;
    setMessage('');
    let confirmation: Confirmation;
    try {
      if (action === 'dismiss') confirmation = { action };
      else if (choice === 'whole') confirmation = { action, reason: reportDecisionReason(reason) };
      else if (choice && restrictable && report.revisionId)
        confirmation = {
          action: 'restrict-revision',
          mode: choice,
          revisionId: report.revisionId,
          reason: reportDecisionReason(reason),
        };
      else return;
    } catch {
      setMessage(m.moderation_queue_reason_invalid());
      return;
    }
    const intent =
      confirmation.action === 'dismiss'
        ? { action: confirmation.action, reportId: report.id }
        : confirmation.action === 'restrict-revision'
          ? { ...confirmation, reportId: report.id, targetId: report.target.id }
          : takeDownTarget
            ? {
                action: confirmation.action,
                reportId: report.id,
                ...takeDownTarget,
                targetId: report.target.id,
                reason: confirmation.reason,
              }
            : null;
    if (!intent) return;
    if (intentOwner && !intentOwner.claimIndividual(report.id)) return;
    const focus = beginSettlement(source);
    setPending(true);
    try {
      await finish(await reviewAction.submit(intent, onAction), confirmation, focus);
    } finally {
      setPending(false);
    }
  }

  async function finish(
    result: ReportReviewResult | undefined,
    confirmation: Confirmation,
    focus: SettlementFocus | null,
  ) {
    if (!result) {
      focus?.cancel();
      return;
    }
    if (!result.ok) {
      focus?.cancel();
      setFailure(result.state);
      // An injected multi-report read could retire another draft, selection or unresolved command.
      if (
        !result.wait &&
        (observe || (onRefresh && refreshScope === 'report')) &&
        (result.state === 'conflict' || result.state === 'unavailable')
      )
        await refresh(result.state);
      return;
    }
    setFailure(null);
    if (focus && settlementFocus.current === focus) focus.confirmation = confirmation;
    setConfirmed(confirmation);
    if (confirmation.action === 'take-down') onTakenDown();
    if (onConfirmed?.()) return;
    if (observe) await observeReceipt(0);
    else if (onRefresh) void refreshReceipt(onRefresh);
  }

  async function observeReceipt(attempt: number) {
    if (!observe || checking.current || !reviewAction.receipt || intentOwner?.isCurrent() === false) return;
    checking.current = true;
    setProjection('checking');
    try {
      const outcome = await observe();
      if (intentOwner?.isCurrent() !== false) setProjection(outcome === null ? attempt : null);
    } catch {
      if (intentOwner?.isCurrent() !== false) setProjection('failed');
    } finally {
      checking.current = false;
    }
  }

  const canRetryRead = () => intentOwner?.canRetryRead(report.id) ?? false;
  function readBlocked() {
    if (pending) return true;
    if (intentOwner && !intentOwner.isCurrent()) return !canRetryRead();
    return bulkBlocked;
  }

  async function refreshReceipt(read: () => Promise<void>) {
    const generation = intentOwner?.generation();
    const refreshed = await reviewAction.refreshReceipt(read, canRetryRead);
    if (refreshed !== undefined) setFailedRead(refreshed ? null : { generation, read });
  }

  async function retryRead() {
    if (!onRefresh || readBlocked() || !failedRead || intentOwner?.generation() !== failedRead.generation) return;
    setPending(true);
    try {
      await refreshReceipt(failedRead.read);
    } finally {
      setPending(false);
    }
  }

  async function retry(source: HTMLButtonElement | null) {
    const input = reviewAction.input;
    if (bulkBlocked || pending || !input) return;
    const focus = beginSettlement(source);
    setPending(true);
    setMessage('');
    try {
      await finish(await reviewAction.retry(onAction), input, focus);
    } finally {
      setPending(false);
    }
  }

  async function refresh(refusal?: 'conflict' | 'unavailable') {
    const read = observe
      ? async () => {
          await observe();
        }
      : onRefresh;
    if (readBlocked() || !read) return;
    setPending(true);
    setMessage('');
    try {
      // A successful injected read can replace the queue controller before its promise resolves.
      // Only a card still mounted for the same immutable report and visit keeps this review.
      const renewed = await reviewAction.refresh(read, {
        canRetryRead,
        replacedPage: () => !!intentOwner && !!currentOwner.current && currentOwner.current !== intentOwner,
      });
      if (!renewed) return;
      if (observe) setSelection(null);
      setFailure(null);
      currentOwner.current?.releaseIndividual(report.id);
      setMessage(
        refusal === 'conflict'
          ? m.moderation_queue_conflict()
          : refusal === 'unavailable'
            ? m.moderation_bulk_unavailable()
            : m.moderation_queue_refreshed(),
      );
    } catch {
      setMessage(m.moderation_queue_error());
    } finally {
      setPending(false);
    }
  }

  const blocked = bulkBlocked || pending || !!failure;
  const failureMessage =
    failure === 'conflict'
      ? m.moderation_queue_conflict()
      : failure === 'forbidden'
        ? m.moderation_queue_denied()
        : failure === 'sign-in'
          ? m.moderation_queue_sign_in_required()
          : failure === 'unavailable'
            ? m.moderation_target_unavailable()
            : failure === 'uncertain'
              ? m.moderation_queue_uncertain()
              : m.moderation_action_failed();

  const targetKind = {
    board: m.moderation_queue_board,
    post: m.moderation_queue_post,
    thread: m.moderation_queue_thread,
    realm: m.reporter_status_realm,
  }[targetType]();

  const hasRevision = !!report.revisionId;
  const canReview = inspection
    ? actionAdvice?.dismiss || (actionAdvice?.takeDown && !!takeDownTarget)
    : targetType !== 'realm' || actionAdvice?.dismiss;
  const showTakedownReason = contentTarget && (!inspection || (takeDownTarget && actionAdvice?.takeDown));
  const showComparison = contentTarget || (targetType === 'board' && target?.value);
  const restrictedCurrent = confirmed?.action === 'restrict-revision' && confirmed.revisionId === expectedRevisionId;
  const removing = confirmed?.action === 'take-down' && !report.outcome;
  const comparison = showComparison ? (
    <div
      className={`grid min-w-0 border-t ${inspection ? 'gap-3 pt-3 sm:gap-6 sm:pt-5' : 'gap-6 pt-5'} ${hasRevision ? 'lg:grid-cols-2' : ''}`}
    >
      {hasRevision ? (
        <section aria-labelledby={`${id}-revision`} className="min-w-0 space-y-3">
          <ContentItemHeading id={`${id}-revision`} level={3} className="text-sm font-semibold">
            {m.moderation_reported_revision_label()}
          </ContentItemHeading>
          {removing ? (
            <p className="text-sm">{m.moderation_target_unavailable()}</p>
          ) : confirmed?.action === 'restrict-revision' ? (
            <p className="text-sm">{m.modversion_restricted()}</p>
          ) : reportedRevisionState && reportedRevisionState !== 'available' ? (
            <p role="status" className="text-sm text-muted-foreground">
              {reportedRevisionState === 'taken-down'
                ? m.moderation_target_taken_down()
                : reportedRevisionState === 'erased'
                  ? m.moderation_target_deleted()
                  : reportedRevisionState === 'withheld'
                    ? m.moderation_target_withheld()
                    : m.moderation_target_unavailable()}
            </p>
          ) : (
            <div className="min-w-0 border-s-2 ps-3 text-sm leading-7 wrap-anywhere">
              {reportedContent(report, revision)}
            </div>
          )}
        </section>
      ) : null}
      <section aria-labelledby={`${id}-current`} className="min-w-0 space-y-3">
        <ContentItemHeading id={`${id}-current`} level={3} className="text-sm font-semibold">
          {m.moderation_current_target_label()}
        </ContentItemHeading>
        {removing ? (
          <p className="text-sm">{m.moderation_target_taken_down()}</p>
        ) : restrictedCurrent ? (
          <p className="text-sm">{m.modversion_restricted()}</p>
        ) : target?.value || !currentContext ? (
          <div className="min-w-0 border-s-2 ps-3 text-sm leading-7 wrap-anywhere">
            {moderationTargetContent(target)}
          </div>
        ) : null}
        {removing || restrictedCurrent ? null : currentContext}
      </section>
    </div>
  ) : null;
  return (
    <ContentItemFrame
      as="article"
      className={
        inspection ? 'min-w-0 space-y-4 border-t pt-4 sm:space-y-6 wrap-anywhere' : 'min-w-0 space-y-6 p-4 sm:p-6'
      }
      aria-labelledby={`${id}-title`}
    >
      <header
        className={
          inspection
            ? 'flex min-w-0 flex-wrap justify-between gap-2'
            : 'grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]'
        }
      >
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-medium text-muted-foreground">{targetKind}</p>
          <ContentItemHeading id={`${id}-title`} level={2} className="text-xl font-semibold [overflow-wrap:anywhere]">
            {submittedReason(report.reason)}
          </ContentItemHeading>
          <p className="text-xs leading-6 text-muted-foreground">
            {m.moderation_queue_submitted()}{' '}
            <time
              dateTime={report.createdAt}
              dir="ltr"
              className="inline-block max-w-full select-text tabular-nums [overflow-wrap:anywhere]"
            >
              {date(report.createdAt)}
            </time>
          </p>
        </div>
        {!confirmed || report.outcome ? (
          <Badge variant="secondary" className="h-auto w-fit max-w-full self-start whitespace-normal wrap-anywhere">
            {status}
          </Badge>
        ) : null}
      </header>
      {inspection && !takenDown && confirmed?.action !== 'restrict-revision' ? <CitedRule report={report} /> : null}
      {!contentTarget && currentContext ? (
        <section aria-labelledby={`${id}-current-context`} className="min-w-0 space-y-3 border-t pt-5">
          <ContentItemHeading id={`${id}-current-context`} level={3} className="text-sm font-semibold">
            {m.moderation_current_target_label()}
          </ContentItemHeading>
          {currentContext}
        </section>
      ) : null}
      {report.evidence ? (
        inspection ? (
          <section aria-labelledby={`${id}-evidence`} className="min-w-0 space-y-2">
            <ContentItemHeading id={`${id}-evidence`} level={3} className="text-sm font-semibold">
              {m.moderation_submitted_evidence_label()}
            </ContentItemHeading>
            <blockquote className="max-w-prose border-s-2 ps-4 leading-7 whitespace-pre-wrap wrap-anywhere">
              {report.evidence}
            </blockquote>
          </section>
        ) : (
          <ModerationDisclosure label={m.moderation_submitted_evidence_label()}>
            <p className="mt-1 max-w-prose whitespace-pre-wrap text-sm leading-7 wrap-anywhere">{report.evidence}</p>
          </ModerationDisclosure>
        )
      ) : null}
      {comparison}
      {report.outcome || confirmed ? (
        <ModerationActionRegion title={m.decision_current_outcome()}>
          <div
            ref={confirmationRef}
            role="status"
            tabIndex={-1}
            className="space-y-2 text-sm focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {confirmed ? (
              <p className="font-medium">
                {confirmed.action === 'dismiss'
                  ? m.moderation_dismissed()
                  : confirmed.action === 'restrict-revision'
                    ? m.modversion_restricted()
                    : m.moderation_queue_takedown_confirmed()}
              </p>
            ) : null}
            {report.resolvedAt ? (
              <p className="text-muted-foreground">
                {m.moderation_queue_resolved_at()}{' '}
                <time
                  dateTime={report.resolvedAt}
                  dir="ltr"
                  className="inline-block max-w-full select-text tabular-nums [overflow-wrap:anywhere]"
                >
                  {date(report.resolvedAt)}
                </time>
              </p>
            ) : null}
            {confirmed?.action === 'restrict-revision' ? (
              <RevisionScope decision={{ revisionId: confirmed.revisionId, postRestriction: confirmed.mode }} />
            ) : null}
            {confirmed && confirmed.action !== 'dismiss' ? (
              <>
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{confirmed.reason}</p>
                {!report.outcome ? (
                  <p className="text-muted-foreground">{m.moderation_queue_projection_pending()}</p>
                ) : null}
              </>
            ) : null}
          </div>
          {projection === 'checking' ? (
            <p role="status" className="text-sm">
              {m.decision_refreshing()}
            </p>
          ) : null}
          {projection === 'failed' ? (
            <p role="alert" className="text-sm">
              {m.moderation_queue_error()}
            </p>
          ) : null}
          {observe && (projection === 'failed' || (typeof projection === 'number' && delay === null)) ? (
            <Button
              type="button"
              variant="outline"
              className={moderationControl}
              disabled={readBlocked()}
              onClick={() => void observeReceipt(projectionDelays.length)}
            >
              {m.reporter_status_refresh()}
            </Button>
          ) : null}
          {confirmed && failedRead && intentOwner?.generation() === failedRead.generation ? (
            <div className="space-y-2 text-sm" aria-busy={pending}>
              {pending ? (
                <p role="status">{m.moderation_queue_loading()}</p>
              ) : (
                <p role="alert">{m.moderation_queue_error()}</p>
              )}
              {onRefresh ? (
                <Button
                  type="button"
                  variant="outline"
                  className={moderationControl}
                  disabled={readBlocked()}
                  onClick={() => void retryRead()}
                >
                  {m.moderation_queue_refresh()}
                </Button>
              ) : null}
            </div>
          ) : null}
        </ModerationActionRegion>
      ) : canReview ? (
        <ReviewPanel inspection={inspection} disabled={bulkBlocked || pending}>
          <form
            className="max-w-2xl space-y-4"
            aria-label={m.moderation_queue_review()}
            aria-busy={pending}
            onSubmit={(event) => {
              event.preventDefault();
              const source = submitSource.current;
              submitSource.current = null;
              void act('take-down', (event.nativeEvent as SubmitEvent).submitter === source ? source : null);
            }}
          >
            <ModerationActionTarget
              kind={reportTargetKind(targetType)}
              title={
                !takenDown && targetType === 'thread' && target ? (
                  <ModerationTargetName target={target} id={report.target.id} />
                ) : null
              }
              id={report.target.id}
            />
            {continuation}
            {!inspection || actionAdvice?.dismiss ? (
              <DismissReport
                disabled={blocked || actionAdvice?.dismiss === false}
                onClick={(event) => void act('dismiss', keyboardSource(event))}
              />
            ) : null}
            {restrictable && showTakedownReason ? (
              <RadioGroup
                aria-label={m.moderation_action_target()}
                value={choice ?? ''}
                disabled={blocked}
                className="gap-1"
                onValueChange={(value) => {
                  if (!blocked && (value === 'whole' || value === 'public' || value === 'hard')) {
                    setSelection(value);
                    reviewAction.changed();
                  }
                }}
              >
                {(['public', 'hard', 'whole'] as const).map((mode) => (
                  <Field key={mode} orientation="horizontal" className="min-h-11">
                    <RadioGroupItem id={id + mode} value={mode} />
                    <FieldLabel className="min-h-11 cursor-pointer" htmlFor={id + mode}>
                      {mode === 'whole'
                        ? m.modversion_whole()
                        : mode === 'public'
                          ? m.modversion_public()
                          : m.modversion_hard()}
                    </FieldLabel>
                  </Field>
                ))}
              </RadioGroup>
            ) : null}
            {takeDownTarget && showTakedownReason && choice ? (
              <p className="text-sm text-muted-foreground">
                {choice === 'whole' ? m.rw_casework_current_revision() : m.moderation_reported_revision_label()}{' '}
                {choice === 'whole' || report.revisionId ? (
                  <ResourceIdentifier
                    label={
                      choice === 'whole' ? m.rw_casework_current_revision() : m.moderation_reported_revision_label()
                    }
                    value={choice === 'whole' ? takeDownTarget.expectedRevisionId : report.revisionId!}
                    peers={[takeDownTarget.expectedRevisionId, ...(report.revisionId ? [report.revisionId] : [])]}
                  />
                ) : null}
              </p>
            ) : null}
            {showTakedownReason ? (
              <Field>
                <FieldLabel htmlFor={`${id}-reason`}>{m.moderation_reason_label()}</FieldLabel>
                <Textarea
                  id={`${id}-reason`}
                  name="reason"
                  required
                  maxLength={1024}
                  rows={3}
                  value={reason}
                  disabled={!takeDownTarget || bulkBlocked || pending || failure === 'uncertain'}
                  aria-invalid={message === m.moderation_queue_reason_invalid()}
                  aria-describedby={`${id}-hint`}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (message === m.moderation_queue_reason_invalid()) setMessage('');
                    reviewAction.changed();
                  }}
                />
                <FieldDescription id={`${id}-hint`}>
                  {restrictable ? m.modversion_reason() : m.moderation_queue_reason_hint()}
                </FieldDescription>
              </Field>
            ) : null}
            {takenDown ? (
              <p className="text-sm text-muted-foreground">{m.moderation_queue_takedown_confirmed()}</p>
            ) : null}
            {showTakedownReason ? (
              <Button
                type="submit"
                variant="destructive"
                className={moderationControl}
                disabled={!takeDownTarget || !choice || blocked || takenDown || actionAdvice?.takeDown === false}
                onClick={(event) => {
                  submitSource.current = keyboardSource(event);
                }}
              >
                {choice === 'whole'
                  ? restrictable
                    ? m.modversion_whole()
                    : m.moderation_take_down()
                  : choice
                    ? m.modversion_apply()
                    : m.modversion_choose()}
              </Button>
            ) : null}
            {pending ? (
              <p role="status" className="text-sm">
                {failure && failure !== 'uncertain' ? m.moderation_queue_loading() : m.moderation_queue_pending()}
              </p>
            ) : null}
            {failure && !pending ? (
              <div role="alert" className="space-y-3 border-l-2 border-border pl-3 text-sm">
                {failure === 'uncertain' && reviewAction.input ? (
                  <p className="font-medium">
                    {reviewAction.input.action === 'dismiss'
                      ? m.moderation_dismiss()
                      : reviewAction.input.action === 'restrict-revision'
                        ? m.modversion_apply()
                        : m.moderation_take_down()}
                  </p>
                ) : null}
                <p>{failureMessage}</p>
                <p className="text-muted-foreground">
                  {failure === 'uncertain'
                    ? m.moderation_queue_retry_hint()
                    : reason
                      ? m.moderation_queue_refresh_hint()
                      : null}
                </p>
                {failure === 'uncertain' ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={moderationControl}
                    disabled={bulkBlocked || pending}
                    onClick={(event) => void retry(keyboardSource(event))}
                  >
                    {m.moderation_queue_retry_action()}
                  </Button>
                ) : onRefresh || observe ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={moderationControl}
                    disabled={readBlocked()}
                    onClick={() => void refresh()}
                  >
                    {m.moderation_queue_refresh()}
                  </Button>
                ) : null}
                {failure === 'sign-in' ? (
                  <a
                    className="inline-flex items-center underline"
                    href={`/auth/sign-in?return_to=${encodeURIComponent(window.location.pathname + window.location.search)}`}
                  >
                    {m.moderation_queue_sign_in()}
                  </a>
                ) : null}
              </div>
            ) : null}
            {message ? (
              <p role={message === m.moderation_queue_refreshed() ? 'status' : 'alert'} className="text-sm">
                {message}
              </p>
            ) : null}
          </form>
        </ReviewPanel>
      ) : null}
      {!confirmed && message && (!canReview || report.outcome) ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
      {!confirmed && reason && (!canReview || report.outcome || !showTakedownReason) ? (
        <Field>
          <FieldLabel htmlFor={`${id}-reason`}>{m.moderation_reason_label()}</FieldLabel>
          <Textarea id={`${id}-reason`} value={reason} readOnly rows={3} />
        </Field>
      ) : null}
      {coordination}
      <ModerationReference
        label={m.moderation_queue_details_reference()}
        fields={[
          { label: m.moderation_queue_details_report_id(), value: report.id },
          { label: m.moderation_case_details_target_id(), value: report.target.id },
          ...(report.revisionId ? [{ label: m.moderation_reported_revision_label(), value: report.revisionId }] : []),
          ...ruleReferences(report.ruleRef),
        ]}
      />
    </ContentItemFrame>
  );
}

function ReviewPanel({
  inspection,
  disabled,
  children,
}: {
  inspection: boolean;
  disabled: boolean;
  children: ReactNode;
}) {
  if (inspection)
    return <ModerationActionRegion title={m.moderation_queue_review()}>{children}</ModerationActionRegion>;
  return (
    <Collapsible className="min-w-0 border-t pt-5">
      <CollapsibleTrigger render={<Button variant="outline" className={moderationControl} />} disabled={disabled}>
        {m.moderation_queue_review()}
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-5" keepMounted>
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
