import { downloadLocalBlob } from '../../shell/local-download';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ImportCleanupRecovery, ImportCleanupReceipts } from './cleanup';
import { ImportDetails, ImportJourney } from './presentation';
import { ImportReturn } from './return';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLibraryWorkspaceAdmission } from '../workspace/library-workspace-admission';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { createVndbJourney, type VndbJourney, type VndbJourneySnapshot } from './controller';
import { VndbConfirmPage } from './confirm';
import { ImportAction } from '../../features/import-review/controls';
import { ImportDeparture } from '../../features/import-review/departure';
import { useVndbImportPort } from './port';
import { sameVndbResultRows, vndbResultJson, vndbResultRows, type VndbResultRow } from './result-export';
import { VndbResultPage } from './results';
import { VNDB_PAGE } from './contract';
import { VndbReviewPage } from './review';
import { VndbApplying, VndbRemoved, VndbSignedOut, VndbUnavailable } from './states';
import { VndbUploadForm } from './upload';
import { useVndbVisit, type VndbVisit } from './visit';
import type { VndbNotice } from './controller';
import { CurrentImportLibrary } from '../showcase-import-return/current';
import { vndbReviewHref, type VndbReviewAddress } from './address';
import { VndbLabels } from './labels';
import { VndbWorkspace } from './vndb-workspace';

function noticeText(notice: VndbNotice): string | null {
  if (!notice) return null;
  if (notice.kind === 'unknown') return m.library_import_uncertain();
  if (notice.kind === 'file-too-large') return m.library_vndb_bounds();
  if (notice.kind === 'file-read') return m.library_vndb_file_read_error();
  if (notice.kind === 'admission') return m.library_vndb_admission_error({ code: notice.code ?? 'HTTP 400' });
  if (notice.kind === 'wire-too-large') return m.library_vndb_wire_error({ code: notice.code ?? 'HTTP 413' });
  if (notice.kind === 'denied') return m.library_import_denied();
  if (notice.kind === 'not-found') return m.library_import_missing_upload();
  if (notice.kind === 'conflict') return m.library_import_conflict_upload();
  if (notice.kind === 'idempotency') return m.library_import_idempotency();
  if (notice.kind === 'rejected') return m.library_vndb_rejected({ status: notice.status, code: notice.code ?? '' });
  return m.library_vndb_unavailable();
}

function download(content: string, filename: string, type: string) {
  downloadLocalBlob(new Blob([content], { type }), filename);
}

export function PersonalVndbImportPage({
  visit,
  libraryReturn = false,
  address,
  onAddressChange,
}: {
  visit?: VndbVisit | null;
  libraryReturn?: boolean;
  address?: VndbReviewAddress;
  onAddressChange?: (address: VndbReviewAddress) => void;
}) {
  const observed = useVndbVisit();
  const current = visit === undefined ? observed : visit;
  useEffect(() => () => current?.retire(), [current]);
  if (!current) return <VndbSignedOut />;
  return (
    <VndbImportAccess
      visit={current}
      libraryReturn={libraryReturn}
      {...(address ? { address } : {})}
      {...(onAddressChange ? { onAddressChange } : {})}
    />
  );
}

const importOperations = ['library_entry.put', 'library_vndb.preview'] as const;

type VndbSessionProps = {
  visit: VndbVisit;
  libraryReturn: boolean;
  address?: VndbReviewAddress;
  onAddressChange?: (address: VndbReviewAddress) => void;
};

function VndbImportAccess({ visit, libraryReturn, address, onAddressChange }: VndbSessionProps) {
  const { store, value } = useLibraryWorkspaceAdmission(importOperations);
  const [entryVersion, importVersion] = value.dispatch;
  const scoped = useMemo<VndbVisit>(() => {
    const controller = new AbortController();
    return {
      subject: visit.subject,
      csrfToken: visit.csrfToken,
      controller,
      retire: () => controller.abort(),
      current: (signal) => {
        const access = store.read();
        if (
          !visit.current(signal) ||
          !access.allowed.every(Boolean) ||
          access.dispatch[0] !== entryVersion ||
          access.dispatch[1] !== importVersion
        )
          controller.abort();
        return !controller.signal.aborted;
      },
    };
  }, [visit, store, entryVersion, importVersion]);
  const identity = [visit.identity, visit.subject, visit.csrfToken, getLocale(), entryVersion, importVersion].join(':');
  if (!value.allowed.every(Boolean)) return <VndbUnavailable />;
  return (
    <VndbImportSession
      key={identity}
      visit={scoped}
      libraryReturn={libraryReturn}
      {...(address ? { address } : {})}
      {...(onAddressChange ? { onAddressChange } : {})}
    />
  );
}

function VndbImportSession({ visit, libraryReturn, address, onAddressChange }: VndbSessionProps) {
  const router = useRouter();
  const currentAddress = useLocation({ select: (location) => location.publicHref.split('#', 1)[0] });
  const port = useVndbImportPort(visit);
  const journey = useRef<VndbJourney | null>(null);
  const main = useRef<HTMLElement>(null);
  const [focusRequest, setFocusRequest] = useState<{
    kind: 'stage' | 'window' | 'notice';
    stage: VndbJourneySnapshot['stage'];
    trigger: HTMLElement | null;
  } | null>(null);
  if (!journey.current) journey.current = createVndbJourney({ port, visit, onProgress: (state) => setSnap(state) });
  const [snap, setSnap] = useState<VndbJourneySnapshot>(() => journey.current!.snapshot());
  useEffect(() => () => journey.current?.retire(), [visit]);
  useEffect(() => {
    const current = journey.current!;
    const snapshot = current.snapshot();
    if (address) {
      if (snapshot.page?.uploadId !== address.uploadId || snapshot.offset !== address.offset)
        void act((value) => value.reopen(address));
    } else if (snapshot.uploadId) {
      setSnap(current.replaceSource());
    }
  }, [address?.uploadId, address?.offset]);
  useEffect(() => {
    if (!focusRequest) return;
    const active = document.activeElement;
    if (active !== focusRequest.trigger && active !== document.body) {
      setFocusRequest(null);
      return;
    }
    const target =
      focusRequest.kind === 'notice'
        ? main.current?.querySelector<HTMLElement>('[data-import-notice]')
        : focusRequest.kind === 'window'
          ? (main.current?.querySelector<HTMLElement>('[data-import-review-status]') ??
            main.current?.querySelector<HTMLElement>(`[data-vndb-stage="${focusRequest.stage}"]`))
          : focusRequest.stage === 'cleanup'
            ? main.current?.querySelector<HTMLElement>('[data-import-cleanup]')
            : main.current?.querySelector<HTMLElement>(`[data-vndb-stage="${focusRequest.stage}"]`);
    const destination =
      focusRequest.kind === 'stage' && snap.retryCommand
        ? (main.current?.querySelector<HTMLElement>('[data-import-notice]') ?? target)
        : target;
    destination?.focus({ preventScroll: true });
    destination?.scrollIntoView?.({ block: 'start' });
    setFocusRequest(null);
  }, [focusRequest]);

  async function act(
    run: (current: VndbJourney) => Promise<VndbJourneySnapshot> | VndbJourneySnapshot,
    focus?: 'stage' | 'window' | 'notice',
  ) {
    if (!journey.current) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const result = run(journey.current);
    setSnap(journey.current.snapshot());
    const next = await result;
    setSnap(next);
    if (next.page && next.reviewCurrent && !next.busy)
      onAddressChange?.({ uploadId: next.page.uploadId, offset: next.offset });
    if (focus && (focus !== 'notice' || next.notice)) setFocusRequest({ kind: focus, stage: next.stage, trigger });
  }

  function downloadResults(rows: readonly VndbResultRow[]): boolean {
    const current = () => visit.current() && router.history.location.href.split('#', 1)[0] === currentAddress;
    if (!current() || snap.stage !== 'results' || !snap.uploadId || rows.length === 0) return false;
    const latest = journey.current?.snapshot();
    if (
      latest?.stage !== 'results' ||
      latest.uploadId !== snap.uploadId ||
      latest.offset !== snap.offset ||
      latest.stopped !== snap.stopped ||
      !sameVndbResultRows(rows, vndbResultRows(latest))
    )
      return false;
    try {
      const json = vndbResultJson(rows, snap.stopped);
      if (!current()) return false;
      download(json, 'vndb-import-results.json', 'application/json');
      return true;
    } catch {
      return false;
    }
  }

  const opening = snap.stage === 'review' && !snap.page && snap.busy;
  const [labelHold, setLabelHold] = useState(false);
  const sourceLocked = snap.busy || !!snap.retryCommand || snap.cleanupPending;
  const locked = sourceLocked || labelHold;
  useLoadingFeedback(snap.busy);
  const showSourceRetry = snap.notice?.kind === 'unknown' && snap.notice.command.kind === 'source';
  const notice =
    snap.cleanupPending && snap.notice?.kind === 'not-found'
      ? m.library_import_cleanup_missing()
      : noticeText(snap.notice);
  const hasRecovery =
    !!notice ||
    (!!snap.retryCommand && !snap.cleanupPending) ||
    showSourceRetry ||
    !!snap.cleanupReceipts.length ||
    snap.cleanupPending;
  return (
    <VndbWorkspace
      upload={snap.uploadId}
      mainRef={main}
      stage={snap.stage}
      heading={<PageHeading>{m.library_vndb_title()}</PageHeading>}
      journey={<ImportJourney stage={snap.stage} allowSourceChange={!locked && !snap.uploadId && !libraryReturn} />}
      {...(hasRecovery
        ? {
            recovery: (
              <>
                {notice ? (
                  <p role="status" aria-live="polite" tabIndex={-1} data-import-notice className="scroll-mt-24">
                    {notice}
                  </p>
                ) : null}
                {snap.retryCommand && !snap.cleanupPending ? (
                  <ImportAction
                    type="button"
                    disabled={snap.busy}
                    onClick={() => void act((current) => current.retryUnknown(), 'stage')}
                  >
                    {m.library_bangumi_retry_command()}
                  </ImportAction>
                ) : null}
                {showSourceRetry ? <p className="text-sm">{m.library_vndb_source_retry_help()}</p> : null}
                <ImportCleanupReceipts count={snap.cleanupReceipts.length} />
                {snap.cleanupPending ? (
                  <ImportCleanupRecovery
                    provider="VNDB"
                    busy={snap.busy}
                    replacementPending={snap.replacementPending}
                    onRetry={() => void act((current) => current.retryUnknown(), 'stage')}
                    onDiscardReplacement={() => void act((current) => current.discard(), 'stage')}
                  />
                ) : null}
              </>
            ),
          }
        : {})}
      footer={
        <>
          {snap.page && snap.reviewCurrent ? (
            <ImportDetails title={m.library_import_retained()}>
              <p className="text-sm">
                <a
                  className="underline underline-offset-2"
                  href={vndbReviewHref({ uploadId: snap.page.uploadId, offset: snap.offset })}
                  target="_blank"
                  rel="noreferrer"
                >
                  {m.library_vndb_reopen_review()}
                </a>{' '}
                {m.library_vndb_reopen_help()}
              </p>
            </ImportDetails>
          ) : null}
          {snap.sourceVisible && snap.sourceXML !== null ? (
            <ImportAction
              type="button"
              variant="outline"
              onClick={() => download(snap.sourceXML!, 'vndb-export.xml', 'application/xml')}
            >
              {m.library_vndb_download_source()}
            </ImportAction>
          ) : null}
          {snap.uploadId && !opening && !snap.cleanupPending && snap.stage !== 'removed' ? (
            <div className="flex min-w-0 flex-wrap gap-3">
              {snap.stage === 'review' || snap.stage === 'results' ? (
                <ImportAction
                  type="button"
                  variant="outline"
                  disabled={locked}
                  onClick={() => void act((current) => current.replaceSource(), 'stage')}
                >
                  {m.library_vndb_replace_source()}
                </ImportAction>
              ) : null}
              {snap.stage !== 'results' || !snap.cancelled ? (
                <ImportAction
                  type="button"
                  variant="outline"
                  disabled={snap.stopping || (locked && snap.stage !== 'applying')}
                  onClick={() => void act((current) => current.cancelAdmission(), 'stage')}
                >
                  {snap.stopping ? m.library_bangumi_cancelling() : m.library_bangumi_cancel()}
                </ImportAction>
              ) : null}
              {snap.stage !== 'results' ? (
                <ImportAction
                  type="button"
                  variant="outline"
                  disabled={locked}
                  onClick={() => void act((current) => current.discard(), 'stage')}
                >
                  {m.library_bangumi_discard()}
                </ImportAction>
              ) : null}
            </div>
          ) : null}
          {snap.stage !== 'results' ? <ImportReturn currentLibrary /> : null}
          <ImportDeparture
            title={m.library_vndb_leave_title()}
            description={locked ? m.library_vndb_leave_pending() : m.library_vndb_leave_help()}
            stayLabel={m.library_bangumi_stay()}
            leaveLabel={m.library_bangumi_leave()}
            leavingLabel={m.library_vndb_stopping()}
            active={!!snap.uploadId && snap.stage !== 'removed' && (snap.stage !== 'results' || locked)}
            locked={locked}
            onLeave={async () => {
              if (locked) return false;
              journey.current?.retire();
              return true;
            }}
          />
        </>
      }
    >
      {libraryReturn && snap.stage === 'upload' ? <CurrentImportLibrary visit={visit} returned /> : null}
      {snap.stage === 'upload' || snap.stage === 'cleanup' ? (
        <VndbUploadForm
          busy={snap.cleanupPending ? false : snap.busy}
          onEdit={() => void act((current) => current.editReplacement())}
          disabled={!snap.cleanupPending && locked}
          onUpload={(xml) => void act((current) => current.preview(xml), 'stage')}
          onReadFailure={() => void act((current) => current.fileReadFailed(), 'stage')}
        />
      ) : null}
      {opening ? (
        <p role="status">{m.library_vndb_loading_review()}</p>
      ) : snap.stage === 'review' ? (
        <>
          {snap.limits ? (
            <ImportDetails>
              <p className="text-sm text-muted-foreground">
                {m.library_vndb_native_limits({
                  xml: snap.limits.bytes,
                  wire: snap.limits.wireBytes,
                  rows: snap.limits.rows,
                  page: snap.limits.page,
                })}
              </p>
            </ImportDetails>
          ) : null}
          {snap.uploadId && snap.page && !snap.cancelled ? (
            <VndbLabels
              key={snap.uploadId}
              visit={visit}
              uploadId={snap.uploadId}
              disabled={sourceLocked || !snap.reviewCurrent}
              onHold={setLabelHold}
              rows={snap.rows}
              visible={snap.page.rows}
            />
          ) : null}
          <VndbReviewPage
            snap={snap}
            busy={snap.busy || locked}
            onReview={(body) => void act((current) => current.review(body), 'notice')}
            onOffset={(offset) => void act((current) => current.loadPage(offset), 'window')}
            onNext={() => void act((current) => current.loadPage(snap.page?.next ?? 0), 'window')}
            onPrevious={() => void act((current) => current.loadPage(Math.max(0, snap.offset - VNDB_PAGE)), 'window')}
            onRefresh={() => void act((current) => current.loadPage(snap.offset), 'window')}
            onConfirm={() => void act((current) => current.openConfirm(), 'stage')}
            onSource={() => void act((current) => current.source())}
            onHideSource={() => void act((current) => current.hideSource())}
          />
        </>
      ) : null}
      {snap.stage === 'confirm' ? (
        <VndbConfirmPage
          snap={snap}
          busy={snap.busy || locked}
          onBack={() => void act((current) => current.backToReview(), 'stage')}
          onConfirm={() => void act((current) => current.confirm(), 'stage')}
        />
      ) : null}
      {snap.stage === 'applying' ? (
        <VndbApplying
          applied={snap.applied}
          applying={snap.applying}
          total={snap.outcomes.length + snap.unattemptedEffects.length}
        />
      ) : null}
      {snap.stage === 'results' ? (
        <>
          <VndbResultPage
            snap={snap}
            busy={locked}
            onResume={() => void act((current) => current.resume(), 'stage')}
            onReview={() => void act((current) => current.backToReview(), 'window')}
            onDiscard={() => void act((current) => current.discard(), 'stage')}
            onDownload={downloadResults}
          />
          <CurrentImportLibrary
            key={`${snap.uploadId}:${snap.outcomes.map((row) => `${'scoreReviewId' in row ? `score:${row.scoreReviewId}` : `entry-state:${row.reviewId}`}:${row.status}`).join(',')}`}
            visit={visit}
            returned={libraryReturn}
          />
        </>
      ) : null}
      {snap.stage === 'removed' ? <VndbRemoved outcomes={snap.outcomes} effects={snap.settledEffects} /> : null}
    </VndbWorkspace>
  );
}
