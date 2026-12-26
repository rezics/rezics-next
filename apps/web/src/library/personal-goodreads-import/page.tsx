import { ImportPageContent } from '../personal-list-import/catalogue-target';
import { PageContent } from '../../shell/page-content';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ImportFileField } from '../../features/import-review/file-field';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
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
import {
  ImportEmpty,
  ImportJourney,
  ImportReturn,
  ImportUploadPanel,
  ReviewedChoices,
} from '../personal-list-import/presentation';
import { ImportReviewJump } from '../personal-list-import/review-jump';
import { usePersonalImportVisit, type VndbVisit } from '../personal-list-import/visit';
import { GOODREADS_CSV_BYTES, GOODREADS_MAX_ROWS, GOODREADS_PAGE_SIZE } from './limits';
import type { GoodreadsOutcome, GoodreadsPreview, GoodreadsReply, GoodreadsRequest, GoodreadsRow } from './native';
import { useGoodreadsPort } from './port';
import { GoodreadsReviewRow, ReviewedEdition, type GoodreadsChoice, type GoodreadsDisposition } from './row';

type Reviewed = {
  ordinal: number;
  title: string;
  targetId: string;
  edition: GoodreadsChoice['edition'];
  state: string;
  stateId: string;
  token: string;
};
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
  const reading = useRef(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage>('upload');
  const [page, setPage] = useState<GoodreadsPreview | null>(null);
  const [revision, setRevision] = useState(0);
  const [positions] = useState(() => new ImportPageCoordinates(-1));
  const [failedAfter, setFailedAfter] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [noticeRow, setNoticeRow] = useState<number | null>(null);
  const [reviews, setReviews] = useState<Map<number, Reviewed>>(() => new Map());
  const [dispositions, setDispositions] = useState<Map<number, GoodreadsDisposition>>(() => new Map());
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [outcomes, setOutcomes] = useState<GoodreadsOutcome[]>([]);
  const [uncertain, setUncertain] = useState(false);
  const [mustRefresh, setMustRefresh] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const pageStatus = useImportPageFocus(revision);
  const fileInput = useRef<HTMLInputElement>(null);
  const stageHeading = useRef<HTMLHeadingElement>(null);
  useLoadingFeedback(busy);

  useEffect(() => () => visit.retire(), [visit]);
  useEffect(() => {
    if (stage === 'confirm' || stage === 'results') stageHeading.current?.focus();
    if (stage === 'review') pageStatus.current?.focus();
    if (stage === 'upload' && revision > 0) fileInput.current?.focus();
  }, [pageStatus, stage, revision]);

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
    setReviews(new Map());
    setFailedAfter(null);
    setConfirmation(null);
    setNoticeRow(null);
    setStage('review');
    setRevision((value) => value + 1);
  }

  function closeSource() {
    source.current = null;
    positions.retire();
    setFile(null);
    setStage('upload');
    setPage(null);
    setReviews(new Map());
    setDispositions(new Map());
    setConfirmation(null);
    setOutcomes([]);
    setFailedAfter(null);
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

  function preview(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    const selected = file;
    void run(async () => {
      if (selected.size > GOODREADS_CSV_BYTES) {
        setNotice('size');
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
      const result = await port.preview({ csv, after: -1 }, visit).catch(() => ({ kind: 'uncertain' as const }));
      if (!visit.current() || denied(result)) return;
      if (result.kind === 'ok' && result.value.after === -1) {
        source.current = csv;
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

  function read(after: number | null) {
    const csv = source.current;
    if (after === null || csv === null || (uncertain && !mustRefresh)) return;
    void run(async () => {
      const result = await port.preview({ csv, after }, visit).catch(() => ({ kind: 'uncertain' as const }));
      if (!visit.current() || denied(result)) return;
      if (result.kind === 'ok' && result.value.after === after) {
        if (mustRefresh) {
          setConfirmation(null);
          setMustRefresh(false);
          setUncertain(false);
        }
        observe(result.value);
      } else if (mustRefresh) {
        setNotice('conflict');
      } else {
        setFailedAfter(after);
      }
    });
  }

  function removeReview(ordinal: number) {
    if (noticeRow === ordinal) {
      setNotice(null);
      setNoticeRow(null);
    }
    setReviews((current) => {
      const next = new Map(current);
      next.delete(ordinal);
      return next;
    });
  }

  function dispose(ordinal: number, value: GoodreadsDisposition | null) {
    removeReview(ordinal);
    setDispositions((current) => {
      const next = new Map(current);
      if (value === null) next.delete(ordinal);
      else next.set(ordinal, value);
      return next;
    });
  }

  function review(row: GoodreadsRow, { edition, stateLabel, ...body }: GoodreadsChoice) {
    if (
      stage !== 'review' ||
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
    removeReview(row.ordinal);
    setNoticeRow(row.ordinal);
    if ([...reviews.values()].some((item) => item.ordinal !== row.ordinal && item.targetId === body.targetId)) {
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
        setNotice('review');
        return;
      }
      const reviewed = {
        ordinal: row.ordinal,
        title: row.title || m.library_goodreads_untitled(),
        targetId: body.targetId,
        edition,
        state: stateLabel,
        stateId: body.state,
        token: result.value.reviewToken,
      };
      setReviews((current) => new Map(current).set(row.ordinal, reviewed));
    });
  }

  function openConfirmation() {
    const items = page?.rows.flatMap((row) => reviews.get(row.ordinal) ?? []) ?? [];
    if (!items.length) return;
    const body = { rows: items.map(({ token }) => Object.freeze({ reviewToken: token })) };
    Object.freeze(body.rows);
    setConfirmation({ items, body: Object.freeze(body) });
    setNotice(null);
    setStage('confirm');
  }

  function apply() {
    if (stage !== 'confirm' || !confirmation || mustRefresh) return;
    void run(async () => {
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
          setNotice('conflict');
        } else {
          setNotice(uncertain ? 'uncertain' : 'apply');
        }
        return;
      }
      setUncertain(false);
      setReviews(new Map());
      setFailedAfter(null);
      setOutcomes(result.value.rows);
      setDispositions((current) => {
        const next = new Map(current);
        for (const item of result.value.rows) {
          const choice = confirmation.items.find((review) => review.ordinal === item.ordinal);
          if (item.outcome === 'applied' && choice)
            next.set(item.ordinal, {
              kind: 'applied',
              targetId: choice.targetId,
              edition: choice.edition,
              state: choice.state,
            });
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
    setNotice(null);
    setStage('review');
  }

  if (notice === 'denied') return <GoodreadsUnavailable />;
  const fileError =
    notice === 'file'
      ? m.library_vndb_file_read_error()
      : notice === 'size' || notice === 'format'
        ? noticeText(notice)
        : undefined;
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
        <ImportJourney stage={stage} allowSourceChange={!busy} help={m.library_goodreads_private_help()} />
      </header>
      {notice && !fileError && notice !== 'file' && notice !== 'target' && notice !== 'review' ? (
        <p role="alert" className="border-l-2 border-primary pl-4 text-sm">
          {noticeText(notice)}
        </p>
      ) : null}
      {stage === 'upload' ? (
        <form onSubmit={preview}>
          <ImportUploadPanel
            action={
              <Button type="submit" disabled={!file || busy}>
                {m.library_goodreads_preview()}
              </Button>
            }
          >
            <ImportFileField
              ref={fileInput}
              label={m.library_goodreads_file()}
              guidance={m.library_goodreads_file_help({ rows: GOODREADS_MAX_ROWS })}
              accept=".csv,text/csv"
              disabled={busy}
              {...(fileError ? { error: fileError } : {})}
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null);
                setNotice(null);
              }}
            />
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
              hasNext={page.next !== null}
              nextLabel={m.library_goodreads_next()}
              help={m.library_goodreads_page_help()}
              busy={busy}
              onFirst={() => read(positions.first)}
              onPrevious={() => read(position.previous)}
              onNext={() => read(page.next)}
            />
          ) : null}
          {failedAfter !== null ? <ImportPageReadRecovery busy={busy} onRetry={() => read(failedAfter)} /> : null}
          {page.rows.length === 0 ? <ImportEmpty /> : null}
          <ImportReviewJump
            key={revision}
            listId={reviewListId}
            offset={page.after + 1}
            busy={busy}
            rows={page.rows.map((row) => {
              const disposition = dispositions.get(row.ordinal);
              return {
                title: row.title || m.library_goodreads_untitled(),
                reviewed: reviews.has(row.ordinal) || !!disposition,
              };
            })}
          />
          <ul id={reviewListId} className="divide-y border-y">
            {page.rows.map((row) => (
              <GoodreadsReviewRow
                key={`${revision}:${row.ordinal}`}
                row={row}
                busy={busy}
                disposition={dispositions.get(row.ordinal)}
                reviewed={reviews.has(row.ordinal)}
                feedback={
                  noticeRow === row.ordinal && (notice === 'review' || notice === 'target') ? (
                    <div className="space-y-2">
                      <p role="alert" className="text-sm text-destructive">
                        {noticeText(notice)}
                      </p>
                      {notice === 'review' ? (
                        <Button type="button" variant="outline" disabled={busy} onClick={() => read(page.after)}>
                          {m.library_goodreads_refresh()}
                        </Button>
                      ) : null}
                    </div>
                  ) : null
                }
                onEdit={() => removeReview(row.ordinal)}
                onChoose={(choice) => review(row, choice)}
                onDisposition={(value) => dispose(row.ordinal, value)}
              />
            ))}
          </ul>
          {pages.bottom}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="min-w-0 flex-1 basis-60 space-y-1">
              <ReviewedChoices count={reviews.size} />
              <p className="text-sm text-muted-foreground">{m.library_import_page_confirm_local()}</p>
            </div>
            <Button type="button" disabled={busy || !reviews.size} onClick={openConfirmation}>
              {m.library_anilist_continue_confirm()}
            </Button>
          </div>
        </section>
      ) : null}
      {stage === 'confirm' && confirmation ? (
        <section className="space-y-3">
          <h2 ref={stageHeading} tabIndex={-1} className="text-lg font-semibold">
            {m.library_import_confirm()}
          </h2>
          <p className="text-sm text-muted-foreground">{m.library_goodreads_confirm_help()}</p>
          <ImportBatchList>
            {confirmation.items.map((item) => (
              <ImportBatchItem key={item.ordinal} title={item.title}>
                <ReviewedEdition item={item} />
              </ImportBatchItem>
            ))}
          </ImportBatchList>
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
          <h2 ref={stageHeading} tabIndex={-1} className="text-lg font-semibold">
            {m.library_import_results()}
          </h2>
          <p role="status" className="font-medium tabular-nums">
            {m.rw_portability_results({
              applied: outcomes.filter((row) => row.outcome === 'applied').length,
              total: confirmation.items.length,
            })}
          </p>
          <ImportBatchList>
            {confirmation.items.map((item) => {
              const outcome = outcomes.find((row) => row.ordinal === item.ordinal);
              return (
                <ImportBatchItem key={item.ordinal} title={item.title}>
                  <ReviewedEdition item={item} />
                  <p>{outcome?.outcome === 'applied' ? m.library_goodreads_applied() : m.library_goodreads_stale()}</p>
                </ImportBatchItem>
              );
            })}
          </ImportBatchList>
          {failedAfter !== null ? (
            <ImportPageReadRecovery busy={busy} onRetry={() => read(failedAfter)} />
          ) : (
            <Button type="button" variant="outline" disabled={busy} onClick={returnToReview}>
              {m.library_anilist_return_review()}
            </Button>
          )}
        </section>
      ) : null}
      {router ? (
        <ImportDeparture
          title={m.rw_portability_leave_goodreads()}
          active={busy || stage === 'review' || stage === 'confirm'}
          locked={busy || uncertain}
          description={busy || uncertain ? m.library_anilist_leave_pending() : m.library_anilist_leave_help()}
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
