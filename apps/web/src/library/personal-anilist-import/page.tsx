import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ImportCleanupRecovery, ImportCleanupReceipts } from '../personal-list-import/cleanup';
import { ImportPageReadRecovery } from '../personal-list-import/page-navigation';
import { useEffect, useRef, useState } from 'react';
import { useOperation } from '../../kernel/exposure';
import { getLocale } from '../../paraglide/runtime.js';
import { AniListLabelAdoption } from './labels';
import { m } from '../../paraglide/messages.js';
import { createAniListJourney, type AniListJourney, type AniListJourneySnapshot } from './controller';
import { AniListConfirmPage } from './confirm';
import { ImportAction } from '../../features/import-review/controls';
import { ImportDeparture } from '../../features/import-review/departure';
import { aniListFailureLabel } from './meaning';
import { useAniListImportPort } from './port';
import { AniListResultPage } from './results';
import { AniListReviewPage } from './review';
import type { RowDraft } from './row';
import { ImportDetails, ImportReturn, ReviewedChoices } from '../personal-list-import/presentation';
import { AniListApplying, AniListCancelledNotice, AniListRemovedNotice, AniListSignedOut } from './states';
import { AniListUploadForm } from './upload';
import { useAniListVisit, type AniListVisit } from './visit';
import { AniListWorkspace } from './anilist-workspace';
import { buttonVariants } from '@rezics/ui/shadcn/button';

function noticeText(notice: AniListJourneySnapshot['notice']): string | null {
  if (!notice) return null;
  if (notice.kind === 'unknown') return m.library_anilist_uncertain();
  if (notice.kind === 'too-large') return m.library_anilist_too_large();
  if (notice.kind === 'empty') return m.library_anilist_invalid_empty();
  if (notice.kind === 'started-locked') return m.library_anilist_started_locked();
  return aniListFailureLabel(notice.kind, 'detail' in notice ? notice.detail : undefined);
}

export function PersonalAniListImportPage({ visit }: { visit?: AniListVisit | null }) {
  const observed = useAniListVisit();
  const current = visit === undefined ? observed : visit;
  useOperation('library_entry.put');
  if (!current) return <AniListSignedOut />;
  return (
    <AniListImportSession
      key={`${current.identity ?? ''}:${current.subject}:${current.csrfToken}:${getLocale()}`}
      visit={current}
    />
  );
}

function AniListImportSession({ visit }: { visit: AniListVisit }) {
  const port = useAniListImportPort();
  const journey = useRef<AniListJourney | null>(null);
  if (!journey.current) journey.current = createAniListJourney({ port, visit });
  const [snap, setSnap] = useState<AniListJourneySnapshot>(() => journey.current!.snapshot());
  const questionReadStarted = useRef(false);
  useEffect(() => {
    if (!questionReadStarted.current) {
      questionReadStarted.current = true;
      void journey.current!.readQuestion().then(setSnap);
    }
    return () => visit.retire();
  }, [visit]);

  async function act(run: (current: AniListJourney) => Promise<AniListJourneySnapshot> | AniListJourneySnapshot) {
    if (!journey.current) return;
    const result = run(journey.current);
    // Publish in-flight custody before departure controls can allow the visit to leave.
    setSnap(journey.current.snapshot());
    const next = await result;
    if (journey.current.live()) setSnap(next);
  }

  async function saveReview(draft: RowDraft) {
    await act(async (current) => {
      current.choose(draft.ordinal, {
        target: draft.target,
        skip: draft.skip,
        replace: draft.replace,
        applyStatus: draft.applyStatus,
        scoreAction: draft.scoreAction,
        scoreUnits: draft.scoreUnits,
      });
      return current.review(draft.ordinal, draft.target);
    });
  }

  const [inspectCancelled, setInspectCancelled] = useState(false);
  const stageFocus = useRef<HTMLDivElement>(null);
  const previousStage = useRef(snap.stage);
  useEffect(() => {
    if (snap.stage !== previousStage.current && snap.stage !== 'cleanup') {
      stageFocus.current?.focus({ preventScroll: true });
      stageFocus.current?.scrollIntoView?.({ block: 'start' });
    }
    previousStage.current = snap.stage;
  }, [snap.stage]);
  const locked = snap.busy || snap.notice?.kind === 'unknown' || snap.cleanupPending;
  useLoadingFeedback(snap.busy);
  const reviewedRows = snap.meta.filter((row) => row.reviewId);
  const reviewedCount = reviewedRows.length;
  const canRetry = snap.outcomes.some((item) => item.status === 'failed');

  const primaryAction =
    snap.stage === 'review' ? (
      <>
        <ReviewedChoices count={reviewedCount} />
        <ImportAction
          type="button"
          disabled={locked || snap.cancelled || reviewedCount === 0}
          onClick={() => void act((current) => current.openConfirm())}
        >
          {m.library_anilist_continue_confirm()}
        </ImportAction>
      </>
    ) : snap.stage === 'confirm' ? (
      <ImportAction
        type="button"
        disabled={locked || reviewedRows.length === 0 || !snap.confirmPrivacy || !snap.confirmTimestamps}
        onClick={() => void act((current) => current.confirm())}
        aria-busy={locked}
      >
        {snap.busy ? m.library_anilist_confirming() : m.library_anilist_confirm()}
      </ImportAction>
    ) : snap.stage === 'results' ? (
      canRetry ? (
        <ImportAction type="button" disabled={locked} onClick={() => void act((current) => current.retryFailed())}>
          {m.library_anilist_retry_command()}
        </ImportAction>
      ) : (
        <ImportAction type="button" disabled={locked} onClick={() => void act((current) => current.backToReview())}>
          {m.library_anilist_return_review()}
        </ImportAction>
      )
    ) : null;

  const secondaryActions = (
    <>
      {snap.stage === 'confirm' ? (
        <ImportAction
          type="button"
          variant="outline"
          disabled={locked}
          onClick={() => void act((current) => current.backToReview())}
        >
          {m.library_anilist_return_review()}
        </ImportAction>
      ) : null}
      {snap.stage === 'results' ? (
        <>
          {canRetry ? (
            <ImportAction
              type="button"
              variant="outline"
              disabled={locked}
              onClick={() => void act((current) => current.backToReview())}
            >
              {m.library_anilist_return_review()}
            </ImportAction>
          ) : null}
          <ImportAction
            type="button"
            variant="outline"
            disabled={locked}
            onClick={() => void act((current) => current.refresh())}
          >
            {m.library_anilist_fresh_read()}
          </ImportAction>
          <a href={`/${getLocale()}/library`} className={buttonVariants({ variant: 'link' })}>
            {m.library_anilist_return_library()}
          </a>
        </>
      ) : null}
      {snap.importId && !snap.cleanupPending && snap.stage !== 'upload' && snap.stage !== 'removed' ? (
        <>
          {snap.stage !== 'applying' ? (
            <ImportAction
              type="button"
              variant="outline"
              disabled={locked}
              onClick={() => void act((current) => current.replaceSource())}
            >
              {m.library_import_replace()}
            </ImportAction>
          ) : null}
          {snap.stage === 'applying' || snap.stage === 'review' || snap.stage === 'confirm' ? (
            <ImportAction
              type="button"
              variant="outline"
              disabled={locked && snap.stage !== 'applying'}
              onClick={() => void act((current) => current.cancelAdmission())}
            >
              {snap.busy ? m.library_anilist_cancelling() : m.library_anilist_cancel()}
            </ImportAction>
          ) : null}
          <ImportAction
            type="button"
            variant="outline"
            disabled={locked}
            onClick={() => void act((current) => current.discard())}
          >
            {m.library_anilist_discard()}
          </ImportAction>
        </>
      ) : null}
      {snap.importId && snap.stage === 'upload' ? (
        <ImportAction
          type="button"
          variant="outline"
          disabled={locked}
          onClick={() => void act((current) => current.discard())}
        >
          {m.library_anilist_discard()}
        </ImportAction>
      ) : null}
      {snap.stage !== 'results' && snap.stage !== 'cancelled' && snap.stage !== 'removed' ? <ImportReturn /> : null}
    </>
  );

  return (
    <AniListWorkspace
      upload={snap.importId}
      stage={snap.stage}
      allowSourceChange={!locked && !snap.importId}
      focusRef={stageFocus}
      completeness={snap.completeness}
      primaryAction={primaryAction}
      secondaryActions={
        snap.stage === 'removed' || (snap.stage === 'cancelled' && !snap.importId) ? null : secondaryActions
      }
    >
      {noticeText(snap.notice) ? (
        <p role="status" aria-live="polite">
          {snap.cleanupPending && snap.notice?.kind === 'not-found'
            ? m.library_import_cleanup_missing()
            : noticeText(snap.notice)}
        </p>
      ) : null}
      {snap.notice?.kind === 'unknown' && !snap.cleanupPending ? (
        <ImportAction type="button" disabled={snap.busy} onClick={() => void act((current) => current.retryUnknown())}>
          {m.library_anilist_retry_command()}
        </ImportAction>
      ) : null}
      {snap.pageReadFailed ? (
        <ImportPageReadRecovery busy={locked} onRetry={() => void act((current) => current.retryPage())} />
      ) : null}
      <ImportCleanupReceipts count={snap.cleanupReceipts.length} />
      {snap.cleanupPending ? (
        <ImportCleanupRecovery
          provider="AniList"
          busy={snap.busy}
          replacementPending={snap.replacementPending}
          onRetry={() => void act((current) => current.retryUnknown())}
          onDiscardReplacement={() => void act((current) => current.discard())}
        />
      ) : null}
      {snap.stage === 'upload' || snap.stage === 'cleanup' ? (
        <section className="min-w-0" data-anilist-upload-stage>
          <AniListUploadForm
            busy={snap.cleanupPending ? false : snap.busy}
            disabled={!snap.cleanupPending && locked}
            onEdit={() => void act((current) => current.editReplacement())}
            onUpload={(upload, scoreFormat) => void act((current) => current.preview(upload, scoreFormat))}
            {...(snap.cleanupPending || snap.importId
              ? {}
              : { onReopen: (importId: string) => void act((current) => current.loadPage(importId, -1)) })}
          />
        </section>
      ) : null}
      {snap.importId && !snap.cleanupPending && snap.stage !== 'upload' && snap.stage !== 'removed' ? (
        <div hidden={snap.stage !== 'review' && !(snap.stage === 'cancelled' && inspectCancelled)}>
          <AniListReviewPage
            key={snap.importId}
            snap={snap}
            busy={locked}
            onSave={(draft) => void saveReview(draft)}
            onChoose={(draft) =>
              act((current) =>
                current.choose(draft.ordinal, {
                  target: draft.target,
                  skip: draft.skip,
                  replace: draft.replace,
                  applyStatus: draft.applyStatus,
                  scoreAction: draft.scoreAction,
                  scoreUnits: draft.scoreUnits,
                }),
              )
            }
            onRefreshQuestion={() => void act((current) => current.readQuestion())}
            onOffset={(offset) => void act((current) => current.movePage(offset - 1))}
            onNext={() => void act((current) => current.nextPage())}
            onPrevious={() => void act((current) => current.previousPage())}
            onFirst={() => void act((current) => current.firstPage())}
            renderLabels={(row, meta) =>
              row.labelEvidence && meta?.labels ? (
                <AniListLabelAdoption
                  row={row}
                  meta={meta}
                  busy={locked || snap.stage !== 'review'}
                  cancelled={snap.cancelled}
                  current={() => journey.current!.live()}
                  onChoose={(subjectId, selections) =>
                    void act((current) => current.chooseLabels(row.ordinal, subjectId, selections))
                  }
                  onReview={() => void act((current) => current.reviewLabels(row.ordinal))}
                  onConfirm={() => void act((current) => current.confirmLabels(row.ordinal))}
                  onRead={() => void act((current) => current.readLabels(row.ordinal))}
                  onSearch={(query, cursor) => journey.current!.labelTargets(query, cursor)}
                />
              ) : null
            }
          />
        </div>
      ) : null}
      {snap.stage === 'confirm' ? (
        <AniListConfirmPage
          rows={snap.meta}
          busy={locked}
          confirmPrivacy={snap.confirmPrivacy}
          confirmTimestamps={snap.confirmTimestamps}
          onConfirmSource={(choice) => act((current) => current.confirmSource(choice))}
          onVoteConsent={(ordinal, consent) => act((current) => current.confirmVoteEffect(ordinal, consent))}
        />
      ) : null}
      {snap.stage === 'applying' ? <AniListApplying applied={snap.applied} applying={snap.applying} /> : null}
      {snap.stage === 'results' ? (
        <AniListResultPage
          outcomes={snap.outcomes}
          remaining={snap.remaining}
          meta={snap.meta}
          cancelled={snap.cancelled}
          page={snap.page}
        />
      ) : null}
      {snap.stage === 'cancelled' ? <AniListCancelledNotice onReturn={() => setInspectCancelled(true)} /> : null}
      {snap.stage === 'removed' ? <AniListRemovedNotice /> : null}
      {snap.importId && snap.stage !== 'upload' && !snap.cleanupPending ? (
        <ImportDetails title={m.library_import_retained()}>
          <p>{m.library_import_reopen_help()}</p>
          <p className="break-all">
            {m.library_anilist_retained_id()}: {snap.importId}
          </p>
        </ImportDetails>
      ) : null}
      <ImportDeparture
        title={m.library_anilist_leave_title()}
        description={locked ? m.library_anilist_leave_pending() : m.library_anilist_leave_help()}
        stayLabel={m.library_anilist_stay()}
        leaveLabel={m.library_anilist_leave()}
        active={!!snap.importId && snap.stage !== 'removed'}
        locked={locked}
        onDiscard={() => void act((current) => current.discard())}
      />
    </AniListWorkspace>
  );
}
