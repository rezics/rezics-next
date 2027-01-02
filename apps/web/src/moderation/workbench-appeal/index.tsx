import { ResourceIdentifier } from '../../resource-identifier';
import { useState, type MouseEvent, type ReactNode } from 'react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { AppealDate, AppealEvidence } from '../appeal-evidence';
import { AppealResolution, type AppealConflictProps } from '../appeal-resolution';
import { appealTarget, type Appeal, type AppealAppellantIdentity, type AppealTargetContext } from '../appeals-read';
import { workbenchAppealFromPage } from './read-model';
import {
  ModerationActionRegion,
  ModerationActionTarget,
  ModerationReadNotice,
  ModerationReference,
  moderationControl,
  moderationLink,
} from '../presentation';

export function WorkbenchAppeal({
  appealId,
  page,
  queueHref,
  isCurrent,
  onRetry,
  onRestart,
  onUnresolvedChange,
  nativeSession,
  conflict,
  onReturn,
}: {
  appealId: string;
  page: Parameters<typeof workbenchAppealFromPage>[0];
  queueHref: string;
  isCurrent?: () => boolean;
  onRetry?: (event?: MouseEvent<HTMLButtonElement>) => void;
  onRestart?: () => void;
  onUnresolvedChange?: (unresolved: boolean) => void;
  nativeSession?: string;
  conflict?: AppealConflictProps;
  onReturn?: (appealId: string, source: HTMLAnchorElement, event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const result = workbenchAppealFromPage(page, appealId);
  if (result.state !== 'ready') {
    return (
      <WorkbenchAppealStatus
        state={result.state}
        queueHref={queueHref}
        {...(onRetry ? { onRetry } : {})}
        {...(onRestart ? { onRestart } : {})}
      />
    );
  }
  return (
    <WorkbenchAppealDetail
      appeal={result.appeal}
      {...(nativeSession ? { nativeSession } : {})}
      queueHref={queueHref}
      {...(isCurrent ? { isCurrent } : {})}
      {...(conflict ? { conflict } : {})}
      {...(onUnresolvedChange ? { onUnresolvedChange } : {})}
      {...(onReturn ? { onReturn } : {})}
    />
  );
}

export function WorkbenchAppealDetail({
  appeal,
  queueHref,
  isCurrent,
  onUnresolvedChange,
  nativeSession,
  conflict,
  onReturn,
}: {
  appeal: Appeal;
  queueHref: string;
  isCurrent?: () => boolean;
  onUnresolvedChange?: (unresolved: boolean) => void;
  nativeSession?: string;
  conflict?: AppealConflictProps;
  onReturn?: (appealId: string, source: HTMLAnchorElement, event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <AppealReviewDetail
      appeal={appeal}
      originalTarget={appealTarget(appeal)}
      {...(isCurrent ? { isCurrent } : {})}
      {...(conflict ? { conflict } : {})}
      {...(onUnresolvedChange ? { onUnresolvedChange } : {})}
      {...(nativeSession ? { nativeSession } : {})}
      returnControl={
        <a
          className={moderationLink}
          href={queueHref}
          onClick={(event) => onReturn?.(appeal.id, event.currentTarget, event)}
        >
          {m.moderation_workbench_history_return()}
        </a>
      }
    />
  );
}

export type AppealReview = Pick<
  Appeal,
  'id' | 'decisionId' | 'createdAt' | 'statement' | 'appellantIdentity' | 'canResolve' | 'targetContext' | 'resolution'
> & {
  decision: Pick<Appeal['decision'], 'statement' | 'appeal' | 'revisionId' | 'postRestriction'>;
};

export function AppealReviewDetail({
  appeal,
  originalTarget,
  returnControl,
  isCurrent,
  onUnresolvedChange,
  onDraftChange,
  conflict,
  nativeSession,
}: {
  appeal: AppealReview;
  originalTarget: Appeal['decision']['target'] | { kind: 'manuscript'; id: string };
  returnControl: ReactNode;
  isCurrent?: () => boolean;
  onUnresolvedChange?: (unresolved: boolean) => void;
  onDraftChange?: (dirty: boolean) => void;
  conflict?: AppealConflictProps;
  nativeSession?: string;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const resolution = appeal.resolution !== undefined ? appeal.resolution : (appeal.decision.appeal ?? null);
  const resolved = confirmed || Boolean(resolution);
  const manuscript = originalTarget?.kind === 'manuscript';
  const mayResolve = appeal.canResolve === true && (!manuscript || (!!nativeSession && appeal.resolution === null));
  const attempt = conflict?.previousAttempt;
  return (
    <article className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
      {returnControl}
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <h2 className="text-2xl font-semibold">{m.moderation_appeals_tab()}</h2>
          <AppellantIdentity identity={appeal.appellantIdentity} />
          <p className="text-xs text-muted-foreground">
            {m.moderation_queue_submitted()} <AppealDate value={appeal.createdAt} />
          </p>
        </div>
        <Badge variant="secondary">
          {resolved ? m.moderation_filter_resolved() : m.moderation_appeal_resolution_pending()}
        </Badge>
      </header>
      <AppealEvidence
        appeal={appeal}
        currentTarget={<CurrentDestination context={manuscript ? undefined : appeal.targetContext} />}
      />
      <ModerationActionRegion title={m.moderation_appeal_review()}>
        {originalTarget ? (
          <ModerationActionTarget kind={targetKindLabel(originalTarget.kind)} id={originalTarget.id} />
        ) : (
          <p className="text-sm text-muted-foreground">{m.moderation_target_unavailable()}</p>
        )}
        {resolution ? (
          <p className="text-xs text-muted-foreground">
            {m.moderation_queue_resolved_at()} <AppealDate value={resolution.resolvedAt} />
          </p>
        ) : null}
        {manuscript && !resolved && appeal.canResolve ? (
          <p className="text-sm text-muted-foreground">{m.moderation_manuscript_appeal_erasure()}</p>
        ) : null}
        {attempt && !confirmed ? (
          <div className="space-y-1 border-s-2 ps-3 text-sm">
            <p role="status" data-appeal-change tabIndex={-1} className="scroll-mt-24 font-medium">
              {m.moderation_appeal_intent_conflict_recovery()}
            </p>
            <p>
              {m.moderation_appeal_intent_choice({
                action:
                  attempt.outcome === 'uphold'
                    ? m.moderation_appeal_uphold_action()
                    : m.moderation_appeal_reverse_action(),
              })}
            </p>
            {resolved || !mayResolve ? <p className="whitespace-pre-wrap wrap-anywhere">{attempt.statement}</p> : null}
          </div>
        ) : null}
        <AppealResolution
          {...conflict}
          appealId={appeal.id}
          {...(onDraftChange ? { onDraftChange } : {})}
          {...(nativeSession ? { nativeSession } : {})}
          mayResolve={mayResolve}
          resolution={resolution}
          onReceiptChange={setConfirmed}
          {...(isCurrent ? { isCurrent } : {})}
          {...(onUnresolvedChange ? { onUnresolvedChange } : {})}
        />
      </ModerationActionRegion>
      <ModerationReference
        label={m.moderation_workbench_case_reference()}
        fields={[
          { label: m.moderation_case_details_appeal_id(), value: appeal.id },
          { label: m.moderation_case_details_decision_id(), value: appeal.decisionId },
          ...(originalTarget
            ? [
                {
                  label: m.moderation_appeal_original_target_label(),
                  value: originalTarget.id,
                },
              ]
            : []),
        ]}
      />
    </article>
  );
}

function AppellantIdentity({ identity }: { identity: AppealAppellantIdentity | undefined }) {
  if (!identity || identity.state === 'unavailable') return <p>{m.moderation_appeal_appellant_unavailable()}</p>;
  if (identity.state === 'deleted') return <p>{m.moderation_appeal_appellant_deleted()}</p>;
  if (identity.state === 'concealed') return <p>{m.moderation_appeal_appellant_concealed()}</p>;
  const name = identity.displayName?.trim();
  const handle = identity.handle?.trim();
  return (
    <div className="space-y-1">
      <p className="wrap-anywhere">
        {name || handle ? (
          <>
            {name}
            {name && handle ? ' · ' : null}
            {handle ? `@${handle}` : null}
          </>
        ) : (
          m.moderation_appeal_appellant_unavailable()
        )}
      </p>
      {identity.automated ? <Badge variant="outline">{m.moderation_appeal_automated()}</Badge> : null}
    </div>
  );
}

function CurrentDestination({ context }: { context: AppealTargetContext | undefined }) {
  if (!context || context.state === 'unavailable') return <p>{m.moderation_target_unavailable()}</p>;
  if (context.state === 'concealed') return <p>{m.moderation_appeal_context_concealed()}</p>;
  const destination = context.destination;
  return (
    <div className="space-y-1 text-sm">
      <p className="wrap-anywhere">
        <Badge variant="outline">{targetKindLabel(destination.kind)}</Badge>{' '}
        <ResourceIdentifier label={targetKindLabel(destination.kind)} value={destination.id} />
      </p>
      {destination.kind === 'thread' ? (
        <p className="wrap-anywhere">
          {m.reporter_status_board()}{' '}
          <ResourceIdentifier label={m.reporter_status_board()} value={destination.boardId} />
        </p>
      ) : null}
    </div>
  );
}

function targetKindLabel(kind: 'board' | 'thread' | 'post' | 'manuscript') {
  if (kind === 'manuscript') return m.decision_manuscript();
  return kind === 'board'
    ? m.reporter_status_board()
    : kind === 'thread'
      ? m.reporter_status_thread()
      : m.reporter_status_post();
}

export function WorkbenchAppealStatus({
  state,
  queueHref,
  onRetry,
  onRestart,
}: {
  state: 'denied' | 'unavailable' | 'stale' | 'empty';
  queueHref: string;
  onRetry?: (event?: MouseEvent<HTMLButtonElement>) => void;
  onRestart?: () => void;
}) {
  const message =
    state === 'denied'
      ? m.moderation_workbench_denied()
      : state === 'stale'
        ? m.moderation_workbench_stale()
        : state === 'empty'
          ? m.moderation_appeals_empty()
          : m.moderation_workbench_appeal_unavailable();
  return (
    <article className="space-y-5">
      <a className={moderationLink} href={queueHref}>
        {m.moderation_workbench_history_return()}
      </a>
      <ModerationReadNotice message={message} role={state === 'empty' ? 'status' : 'alert'}>
        {state === 'stale' && onRestart ? (
          <Button className={moderationControl} variant="outline" onClick={onRestart}>
            {m.moderation_queue_restart()}
          </Button>
        ) : state === 'unavailable' && onRetry ? (
          <Button data-workbench-retry className={moderationControl} variant="outline" onClick={onRetry}>
            {m.moderation_queue_retry()}
          </Button>
        ) : null}
      </ModerationReadNotice>
    </article>
  );
}

export { workbenchAppealFromPage } from './read-model';
