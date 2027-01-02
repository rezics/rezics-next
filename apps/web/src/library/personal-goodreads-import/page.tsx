import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { bookTransferBytes, libraryCsvRecords, parseBookTransfer } from '@rezics/client/book-transfer';
import { BookTransfer } from './books/transfer';
import { CustomShelves } from './custom-shelves';
import { ImportPageContent } from '../personal-list-import/catalogue-target';
import { PageContent } from '../../shell/page-content';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ImportFileField } from '../../features/import-review/file-field';
import { TransferBatch } from './batch';
import { ImportDeparture } from '../../features/import-review/departure';
import { useRouter } from '@tanstack/react-router';
import { ImportAction as Button } from '../../features/import-review/controls';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import {
  ImportPageCoordinates,
  ImportPageNavigation,
  importReviewPages,
  ImportPageReadRecovery,
  ImportReviewHeader,
  useImportPageFocus,
} from '../personal-list-import/page-navigation';
import { ImportJourney, ImportUploadPanel, ReviewedChoices } from '../personal-list-import/presentation';
import { ImportReturn } from '../personal-list-import/return';
import { ImportReviewJump } from '../personal-list-import/review-jump';
import { usePersonalImportVisit, type VndbVisit } from '../personal-list-import/visit';
import { GOODREADS_CSV_BYTES, GOODREADS_PAGE_SIZE } from './limits';
import type { GoodreadsOutcome, GoodreadsPreview, GoodreadsReply, GoodreadsRequest, GoodreadsRow } from './native';
import { useGoodreadsPort } from './port';
import { GoodreadsReviewRow, type GoodreadsChoice, type GoodreadsDisposition } from './row';

import {
  reconcile,
  remainingRows,
  reopen,
  reviewedItems,
  type Decisions,
  type Draft,
  type Reviewed,
} from './decisions';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { SaveProgress, SavedRows } from './resume';
import { ReadDate } from './read-date';
import { sourceEvidence, compareProgress, suggestion, type Comparison } from './progress-file';
import { TransferProgress } from './progress';

type ApplyCommand = Extract<GoodreadsRequest, { kind: 'apply' }>['body'];
type Confirmation = { items: Reviewed[]; body: ApplyCommand };
/** Partial, duplicated or unrelated results cannot settle a sealed confirmation. */
function matchesConfirmation(items: Reviewed[], rows: GoodreadsOutcome[]) {
  return (
    Array.isArray(rows) &&
    rows.length === items.length &&
    items.every((item) =>
      rows.some(
        (row) =>
          row?.ordinal === item.ordinal &&
          row.targetId === item.targetId &&
          row.state === item.stateId &&
          (row.outcome === 'applied' || row.outcome === 'stale'),
      ),
    )
  );
}

type Stage = 'upload' | 'review' | 'confirm' | 'results';
type Notice =
  | 'file'
  | 'size'
  | 'format'
  | 'denied'
  | 'preview'
  | 'review'
  | 'target'
  | 'apply'
  | 'uncertain'
  | 'conflict';

function noticeText(notice: Exclude<Notice, 'file'>) {
  switch (notice) {
    case 'size':
      return m.library_goodreads_file_size();
    case 'format':
      return m.library_goodreads_file_format();
    case 'denied':
      return m.library_goodreads_unavailable();
    case 'preview':
      return m.library_goodreads_preview_failed();
    case 'review':
      return m.library_goodreads_review_failed();
    case 'target':
      return m.library_goodreads_target_duplicate();
    case 'apply':
      return m.library_goodreads_apply_failed();
    case 'uncertain':
      return m.library_goodreads_apply_uncertain();
    case 'conflict':
      return m.library_goodreads_apply_conflict();
  }
}

export function GoodreadsUnavailable() {
  return (
    <PageContent className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6">
      <PageHeading>{m.library_goodreads_title()}</PageHeading>
      <p>{m.library_goodreads_unavailable()}</p>
      <ImportReturn />
    </PageContent>
  );
}

export function GoodreadsImportPage({ visit }: { visit?: VndbVisit | null }) {
  const observed = usePersonalImportVisit();
  const current = visit === undefined ? observed : visit;
  if (!current) return <GoodreadsUnavailable />;
  return <GoodreadsSession key={`${current.identity ?? ''}:${current.subject}:${current.csrfToken}`} visit={current} />;
}

function GoodreadsSession({ visit }: { visit: VndbVisit }) {
  const reviewListId = useId();
  const port = useGoodreadsPort();
  const router = useRouter({ warn: false });
  const source = useRef<string | null>(null);
  const [evidence, setEvidence] = useState<ReturnType<typeof sourceEvidence> | null>(null);
  const [savingFollowup, lockFollowup] = useState(false);
  const reading = useRef(false);
  const [sending, setBusy] = useState(false);
  const [refresh, setRefresh] = useState<{ page: GoodreadsPreview; focus: number | null } | null>(null);
  const busy = sending || !!refresh;
  const [stage, setStage] = useState<Stage>('upload');
  const [page, setPage] = useState<GoodreadsPreview | null>(null);
  const [revision, setRevision] = useState(0);
  const [positions] = useState(() => new ImportPageCoordinates(-1));
  const [failed, setFailed] = useState<{ after: number; focus: number | null } | null>(null);
  const focusRow = useRef<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [noticeRow, setNoticeRow] = useState<number | null>(null);
  const [decisions, setDecisions] = useState<Decisions>(() => new Map());
  const reviews = reviewedItems(decisions);
  const progress = remainingRows(page?.total ?? 0, decisions);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [outcomes, setOutcomes] = useState<GoodreadsOutcome[]>([]);
  const [uncertain, setUncertain] = useState(false);
  const [mustRefresh, setMustRefresh] = useState(false);
  const [books, setBooks] = useState<ReturnType<typeof parseBookTransfer> | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [savedFile, setSavedFile] = useState<File | null>(null);
  const [invalidProgress, setInvalidProgress] = useState(false);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const pageStatus = useImportPageFocus(revision);
  const progressInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recovery = useRef<HTMLDivElement>(null);
  const stageHeading = useRef<HTMLHeadingElement>(null);
  useLoadingFeedback(busy);

  useEffect(() => () => visit.retire(), [visit]);
  useEffect(() => {
    if (stage === 'confirm' || stage === 'results') stageHeading.current?.focus();
    if (stage === 'review') {
      if (focusRow.current === null) pageStatus.current?.focus();
      else focusSource(focusRow.current);
      focusRow.current = null;
    }
    if (stage === 'upload' && revision > 0) fileInput.current?.focus();
  }, [pageStatus, stage, revision]);

  useEffect(() => {
    if (failed) recovery.current?.querySelector('button')?.focus();
  }, [failed]);

  useVisibleRead(refresh, refresh && !sending ? 0 : null, () => {
    setRefresh(null);
    if (refresh && refresh.page === page && visit.current()) read(refresh.page.after, refresh.focus);
  });

  async function run(task: () => Promise<void>) {
    if (!visit.current() || reading.current) return;
    reading.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await task();
    } finally {
      reading.current = false;
      if (visit.current()) setBusy(false);
    }
  }

  function observe(current: GoodreadsPreview) {
    positions.observe(current.after);
    setPage(current);
    setDecisions((saved) => reconcile(saved, current, mustRefresh));
    setFailed(null);
    setConfirmation(null);
    setNoticeRow(null);
    setStage('review');
    setRevision((value) => value + 1);
  }

  function closeSource() {
    source.current = null;
    setRefresh(null);
    setBooks(null);
    setEvidence(null);
    positions.retire();
    setComparison(null);
    setSavedFile(null);
    setInvalidProgress(false);
    setFile(null);
    setStage('upload');
    setPage(null);
    setDecisions(new Map());
    focusRow.current = null;
    setConfirmation(null);
    setOutcomes([]);
    setFailed(null);
    setNotice(null);
    setUncertain(false);
    setMustRefresh(false);
  }

  function denied<T>(result: GoodreadsReply<T>): boolean {
    if (result.kind !== 'refused' || (result.status !== 401 && result.status !== 403)) return false;
    closeSource();
    setNotice('denied');
    return true;
  }

  function preview(event: FormEvent, bulk = false) {
    event.preventDefault();
    if (!file) return;
    const selected = file;
    void run(async () => {
      if (selected.size > (bulk ? bookTransferBytes : GOODREADS_CSV_BYTES)) {
        setNotice(bulk ? 'format' : 'size');
        return;
      }
      let csv: string;
      try {
        csv = new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer());
      } catch {
        if (visit.current()) setNotice('file');
        return;
      }
      if (!visit.current()) return;
      if (!csv.trim()) {
        setNotice('format');
        return;
      }
      try {
        if (bulk) {
          setBooks(parseBookTransfer(csv));
          setFile(null);
          return;
        }
        // Page-by-page review sends the entire Goodreads file to native preview.
        // Never send a StoryGraph export through that path.
        const header = libraryCsvRecords(csv, 64).next();
        if (header.done || header.value.some((name) => name.trim().toLowerCase() === 'read status')) {
          setNotice('format');
          return;
        }
      } catch {
        setNotice('format');
        return;
      }
      const result = await port.preview({ csv, after: -1 }, visit).catch(() => ({ kind: 'uncertain' as const }));
      if (!visit.current() || denied(result)) return;
      if (result.kind === 'ok' && result.value.after === -1) {
        if (savedFile) {
          try {
            const compared = await compareProgress(savedFile, visit.subject, csv, result.value.total);
            if (!visit.current()) return;
            setComparison(compared);
            setSavedFile(null);
          } catch {
            if (visit.current()) setInvalidProgress(true);
            return;
          }
        }
        source.current = csv;
        try {
          setEvidence(sourceEvidence(csv, result.value.total));
        } catch {
          // The optional local evidence must never prevent a native shelf import.
          setEvidence(null);
        }
        setFile(null);
        observe(result.value);
      } else {
        setNotice(
          result.kind === 'refused' && result.status === 413
            ? 'size'
            : result.kind === 'refused' && (result.status === 400 || result.status === 422)
              ? 'format'
              : 'preview',
        );
      }
    });
  }

  function focusSource(ordinal: number) {
    const heading = list.current?.querySelector<HTMLElement>(`[data-source-row="${ordinal}"] h3`);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'start' });
  }

  function locate(ordinal: number) {
    if (!page || busy || ordinal < 0 || ordinal >= page.total) return;
    if (stage === 'review' && page.rows.some((row) => row.ordinal === ordinal)) {
      focusSource(ordinal);
      return;
    }
    read(Math.floor(ordinal / GOODREADS_PAGE_SIZE) * GOODREADS_PAGE_SIZE - 1, ordinal);
  }

  function read(after: number | null, focus: number | null = null) {
    const csv = source.current;
    if (after === null || csv === null || (uncertain && !mustRefresh)) return;
    void run(async () => {
      const result = await port.preview({ csv, after }, visit).catch(() => ({ kind: 'uncertain' as const }));
      if (!visit.current() || denied(result)) return;
      if (
        result.kind === 'ok' &&
        result.value.after === after &&
        result.value.total === page?.total &&
        (focus === null || result.value.rows.some((row) => row.ordinal === focus))
      ) {
        focusRow.current = focus;
        if (mustRefresh) {
          setNotice('conflict');
          setConfirmation(null);
          setMustRefresh(false);
          setUncertain(false);
        }
        observe(result.value);
        if (stage === 'confirm' && !mustRefresh && focus !== null) {
          setDecisions((current) => {
            const item = current.get(focus);
            return item?.kind === 'reviewed' ? new Map(current).set(focus, reopen(item)) : current;
          });
        }
      } else if (mustRefresh) {
        setNotice('conflict');
      } else {
        setFailed({ after, focus });
      }
    });
  }

  function edit(row: GoodreadsRow, value: GoodreadsDisposition | Draft | null) {
    if (busy) return;
    setNotice(null);
    setNoticeRow(null);
    setDecisions((current) => {
      const next = new Map(current);
      if (value === null) next.delete(row.ordinal);
      else next.set(row.ordinal, { ordinal: row.ordinal, title: row.title, ...value });
      return next;
    });
  }

  function review(row: GoodreadsRow, { edition, stateLabel, ...body }: GoodreadsChoice) {
    if (
      stage !== 'review' ||
      reviews.length >= GOODREADS_PAGE_SIZE ||
      !row.rowToken ||
      row.rowToken !== body.rowToken ||
      !row.candidates.some(
        (candidate) =>
          candidate.id === body.targetId &&
          candidate.existingState === null &&
          candidate.states.some((state) => state.id === body.state),
      )
    )
      return;
    setNoticeRow(row.ordinal);
    if (reviews.some((item) => item.ordinal !== row.ordinal && item.targetId === body.targetId)) {
      setNotice('target');
      return;
    }
    void run(async () => {
      const result = await port.review(body, visit).catch(() => ({ kind: 'uncertain' as const }));
      if (!visit.current() || denied(result)) return;
      if (
        result.kind !== 'ok' ||
        !result.value.reviewToken ||
        result.value.ordinal !== row.ordinal ||
        result.value.targetId !== body.targetId ||
        result.value.state !== body.state
      ) {
        if (result.kind === 'refused' && result.status === 409 && page) {
          setDecisions((current) => {
            const saved = current.get(row.ordinal);
            return saved?.kind === 'draft' ? new Map(current).set(row.ordinal, { ...saved, recheck: true }) : current;
          });
          setRefresh({ page, focus: row.ordinal });
        } else setNotice('review');
        return;
      }
      const reviewed: Reviewed = {
        kind: 'reviewed',
        author: row.author,
        isbn: row.isbn,
        isbn13: row.isbn13,
        basis: row.basis,
        exclusiveShelf: row.exclusiveShelf,
        ordinal: row.ordinal,
        title: row.title || m.library_goodreads_untitled(),
        targetId: body.targetId,
        edition,
        state: stateLabel,
        stateId: body.state,
        token: result.value.reviewToken,
      };
      setDecisions((current) => new Map(current).set(row.ordinal, reviewed));
    });
  }

  function openConfirmation() {
    const items = reviews;
    if (!items.length) return;
    const body = { rows: items.map(({ token }) => Object.freeze({ reviewToken: token })) };
    Object.freeze(body.rows);
    setFailed(null);
    setConfirmation({ items, body: Object.freeze(body) });
    setNotice(null);
    setStage('confirm');
  }

  function apply() {
    if (stage !== 'confirm' || !confirmation || mustRefresh) return;
    void run(async () => {
      setFailed(null);
      const result = await port.apply(confirmation.body, visit).catch(() => ({ kind: 'uncertain' as const }));
      if (!visit.current() || denied(result)) return;
      if (
        result.kind === 'uncertain' ||
        (result.kind === 'ok' && !matchesConfirmation(confirmation.items, result.value?.rows))
      ) {
        setUncertain(true);
        setNotice('uncertain');
        return;
      }
      if (result.kind === 'refused') {
        if (result.status === 409) {
          setMustRefresh(true);
          if (page) setRefresh({ page, focus: null });
          setNotice('conflict');
        } else {
          setNotice(uncertain ? 'uncertain' : 'apply');
        }
        return;
      }
      setUncertain(false);
      setFailed(null);
      setOutcomes(result.value.rows);
      setDecisions((current) => {
        const next = new Map(current);
        for (const choice of confirmation.items) {
          const outcome = result.value.rows.find((row) => row.ordinal === choice.ordinal);
          next.set(
            choice.ordinal,
            outcome?.outcome === 'applied'
              ? {
                  kind: 'applied',
                  ordinal: choice.ordinal,
                  title: choice.title,
                  targetId: choice.targetId,
                  edition: choice.edition,
                  state: choice.state,
                  stateId: choice.stateId,
                }
              : reopen(choice),
          );
        }
        return next;
      });
      setStage('results');
    });
  }

  function returnToReview() {
    if (stage === 'results') {
      read(page?.after ?? null);
      return;
    }
    setConfirmation(null);
    setFailed(null);
    setNotice(null);
    setStage('review');
  }

  function dateReview(ordinal: number) {
    const item = decisions.get(ordinal);
    if (!evidence || !evidence.days.has(ordinal) || !item || (item.kind !== 'retained' && item.kind !== 'applied'))
      return null;
    return <ReadDate item={item} source={evidence} visit={visit} disabled={busy} lock={lockFollowup} />;
  }
  const shelves =
    evidence && evidence.shelves.size > 0 && (stage === 'results' || stage === 'review') ? (
      <CustomShelves source={evidence} decisions={decisions} visit={visit} disabled={busy} lock={lockFollowup} />
    ) : null;
  if (notice === 'denied') return <GoodreadsUnavailable />;
  if (books)
    return (
      <BookTransfer
        source={books}
        visit={visit}
        onClose={() => {
          closeSource();
          setRevision((value) => value + 1);
        }}
      />
    );
  const fileError =
    notice === 'file'
      ? m.library_vndb_file_read_error()
      : notice === 'size' || notice === 'format'
        ? noticeText(notice)
        : undefined;
  const conflict = noticeRow === null ? undefined : decisions.get(noticeRow);
  const conflictRow = conflict?.kind === 'draft' ? reviews.find((item) => item.targetId === conflict.targetId) : null;
  const retryPage = failed && (
    <div ref={recovery}>
      <ImportPageReadRecovery busy={busy} onRetry={() => read(failed.after, failed.focus)} />
    </div>
  );
  const position = positions.position();
  const pages =
    page &&
    importReviewPages({
      offset: page.after + 1,
      size: GOODREADS_PAGE_SIZE,
      shown: page.rows.length,
      total: page.total,
      nextOffset: page.next === null ? null : page.next + 1,
      busy,
      onOffset: (offset) => read(offset - 1),
    });
  return (
    <ImportPageContent
      upload={page ? String(revision) : null}
      className="mx-auto w-full min-w-0 max-w-4xl space-y-5 px-4 py-5 sm:py-6"
      aria-busy={busy}
    >
      <header className="space-y-4">
        <PageHeading>{m.library_goodreads_title()}</PageHeading>
        <ImportJourney stage={stage} allowSourceChange={!busy} help={m.book_transfer_help()} />
      </header>
      {notice && !fileError && notice !== 'file' && notice !== 'target' && notice !== 'review' ? (
        <p role="alert" className="border-l-2 border-primary pl-4 text-sm">
          {noticeText(notice)}
        </p>
      ) : null}
      {stage === 'upload' ? (
        <form onSubmit={(event) => preview(event, !savedFile)}>
          <ImportUploadPanel
            action={
              <>
                {!savedFile && (
                  <Button type="submit" disabled={!file || busy}>
                    {m.book_transfer_match()}
                  </Button>
                )}
                <Button
                  type="button"
                  variant={savedFile ? 'default' : 'outline'}
                  disabled={!file || busy}
                  onClick={(event) => preview(event)}
                >
                  {m.library_goodreads_preview()}
                </Button>
              </>
            }
          >
            <ImportFileField
              ref={fileInput}
              label={m.library_goodreads_file()}
              guidance={m.book_transfer_file()}
              accept=".csv,text/csv"
              disabled={busy}
              {...(fileError ? { error: fileError } : {})}
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null);
                setNotice(null);
              }}
            />
            <p className="text-sm text-muted-foreground">{m.book_transfer_manual()}</p>
            <NativeDisclosure label={savedFile?.name ?? m.library_goodreads_resume()} className="min-w-0 wrap-anywhere">
              <ImportFileField
                ref={progressInput}
                label={m.library_goodreads_progress_file()}
                guidance={m.library_goodreads_resume_help()}
                accept=".json,application/json"
                disabled={busy}
                onChange={(event) => {
                  setSavedFile(event.currentTarget.files?.[0] ?? null);
                  setInvalidProgress(false);
                }}
              />
            </NativeDisclosure>
            {invalidProgress && (
              <p role="alert" className="text-sm text-destructive">
                {m.library_goodreads_progress_invalid()}
              </p>
            )}
            {savedFile && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  if (progressInput.current) progressInput.current.value = '';
                  setSavedFile(null);
                  setInvalidProgress(false);
                }}
              >
                {m.library_goodreads_remove_file()}
              </Button>
            )}
          </ImportUploadPanel>
        </form>
      ) : null}
      {page && pages ? (
        <section hidden={stage !== 'review'} className="space-y-4">
          <ImportReviewHeader statusRef={pageStatus} status={pages.range} />
          {pages.numbered ? (
            pages.top
          ) : position.canFirst || page.next !== null ? (
            <ImportPageNavigation
              position={position}
              coordinate={page.after}
              next={page.next}
              help={m.library_goodreads_page_help()}
              busy={busy}
              onFirst={() => read(positions.first)}
              onPrevious={() => read(position.previous)}
              onNext={() => read(page.next)}
            />
          ) : null}
          {stage === 'review' && retryPage}
          {comparison && (
            <SavedRows
              decisions={decisions}
              comparison={comparison}
              busy={busy}
              onLocate={(ordinal) => read(Math.floor(ordinal / GOODREADS_PAGE_SIZE) * GOODREADS_PAGE_SIZE - 1, ordinal)}
            />
          )}
          {page.rows.length > 0 && (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <div className="flex items-center gap-1">
                  <ReviewedChoices count={reviews.length} />
                  <span className="text-sm text-muted-foreground">/ {GOODREADS_PAGE_SIZE}</span>
                </div>
                <Button type="button" disabled={busy || !reviews.length} onClick={openConfirmation}>
                  {m.library_anilist_continue_confirm()}
                </Button>
              </div>
              <div className="min-w-0 space-y-1">
                <TransferProgress
                  decisions={decisions}
                  remaining={progress.remaining}
                  added={progress.added}
                  busy={busy}
                  onLocate={locate}
                />
                {stage === 'review' && shelves}
                {decisions.size > 0 && (
                  <SaveProgress
                    reader={visit.subject}
                    source={source}
                    total={page.total}
                    decisions={decisions}
                    comparison={comparison}
                    busy={busy}
                    current={visit.current}
                  />
                )}
              </div>
            </div>
          )}
          {page.rows.length === 0 && (
            <p role="status" className="text-muted-foreground">
              {m.library_goodreads_empty()}
            </p>
          )}
          <ImportReviewJump
            key={revision}
            listId={reviewListId}
            offset={page.after + 1}
            busy={busy}
            rows={page.rows.map((row) => {
              const decision = decisions.get(row.ordinal);
              return {
                title: row.title || m.library_goodreads_untitled(),
                reviewed: !!decision && decision.kind !== 'draft',
              };
            })}
          />
          <ul ref={list} id={reviewListId} className="divide-y border-y">
            {page.rows.map((row) => (
              <GoodreadsReviewRow
                key={`${revision}:${row.ordinal}`}
                row={row}
                busy={busy}
                decision={decisions.get(row.ordinal)}
                saved={suggestion(row, comparison)}
                full={reviews.length >= GOODREADS_PAGE_SIZE}
                onLocate={locate}
                shelves={evidence?.shelves.get(row.ordinal)}
                dateReview={stage === 'review' ? dateReview(row.ordinal) : null}
                feedback={
                  noticeRow === row.ordinal && (notice === 'review' || notice === 'target') ? (
                    <div className="space-y-2">
                      <p role="alert" className="text-sm text-destructive">
                        {noticeText(notice)}
                      </p>
                      {notice === 'target' && conflictRow && (
                        <Button
                          type="button"
                          variant="link"
                          disabled={busy}
                          onClick={() => locate(conflictRow.ordinal)}
                        >
                          {m.rwimportjump_position({ position: conflictRow.ordinal + 1 })}
                        </Button>
                      )}
                      {notice === 'review' ? (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => read(page.after, row.ordinal)}
                        >
                          {m.library_goodreads_refresh()}
                        </Button>
                      ) : null}
                    </div>
                  ) : null
                }
                onEdit={(draft) => edit(row, draft)}
                onChoose={(choice) => review(row, choice)}
                onDisposition={(value) => edit(row, value)}
              />
            ))}
          </ul>
          {pages.bottom}
          {progress.remaining > 0 && page.total > page.rows.length && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => locate(progress.first)}>
              {m.library_goodreads_continue({ position: progress.first + 1 })}
            </Button>
          )}
        </section>
      ) : null}
      {stage === 'confirm' && confirmation ? (
        <section className="space-y-3">
          <h2 ref={stageHeading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
            {m.library_import_confirm()}
          </h2>
          <p className="text-sm text-muted-foreground">{m.library_goodreads_confirm_help()}</p>
          <TransferBatch items={confirmation.items} busy={busy} onLocate={uncertain || mustRefresh ? null : locate} />
          {retryPage}
          <div className="flex flex-wrap gap-2">
            {mustRefresh ? (
              <Button type="button" disabled={busy} onClick={() => read(page?.after ?? null)}>
                {m.library_goodreads_refresh()}
              </Button>
            ) : (
              <Button type="button" disabled={busy} onClick={apply}>
                {uncertain ? m.library_anilist_retry_command() : m.library_goodreads_apply()}
              </Button>
            )}
            {!uncertain && !mustRefresh ? (
              <Button type="button" variant="outline" disabled={busy} onClick={returnToReview}>
                {m.library_anilist_return_review()}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}
      {stage === 'results' && confirmation ? (
        <section className="space-y-3">
          <h2 ref={stageHeading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
            {m.library_import_results()}
          </h2>
          <p role="status" className="font-medium tabular-nums">
            {m.rw_portability_results({
              applied: outcomes.filter((row) => row.outcome === 'applied').length,
              total: confirmation.items.length,
            })}
          </p>
          {shelves}
          <TransferBatch
            items={confirmation.items}
            outcomes={outcomes}
            visit={visit}
            dateReview={dateReview}
            busy={busy}
            onLocate={null}
            onReopen={locate}
          />
          {retryPage}
          <div className="flex flex-wrap gap-2">
            {progress.remaining > 0 && (
              <Button type="button" disabled={busy} onClick={() => locate(progress.first)}>
                {m.library_goodreads_continue({ position: progress.first + 1 })}
              </Button>
            )}
            <Button type="button" variant="outline" disabled={busy} onClick={returnToReview}>
              {m.library_anilist_return_review()}
            </Button>
          </div>
        </section>
      ) : null}
      {router ? (
        <ImportDeparture
          title={m.rw_portability_leave_goodreads()}
          active={
            savingFollowup ||
            busy ||
            stage === 'review' ||
            stage === 'confirm' ||
            (stage === 'results' && progress.remaining > 0)
          }
          locked={savingFollowup || busy || uncertain}
          description={
            savingFollowup || busy || uncertain ? m.library_anilist_leave_pending() : m.library_anilist_leave_help()
          }
          stayLabel={m.library_anilist_stay()}
          leaveLabel={m.library_anilist_leave()}
          onDiscard={closeSource}
        />
      ) : null}
      {!uncertain ? (
        <footer className="flex flex-wrap items-center gap-2 border-t pt-4">
          {stage !== 'upload' && stage !== 'results' ? (
            <Button type="button" variant="outline" disabled={busy} onClick={closeSource}>
              {m.library_goodreads_discard()}
            </Button>
          ) : null}
          <ImportReturn />
          {stage === 'results' ? (
            <Button type="button" variant="outline" disabled={busy} onClick={closeSource}>
              {m.library_goodreads_discard()}
            </Button>
          ) : null}
        </footer>
      ) : null}
    </ImportPageContent>
  );
}
