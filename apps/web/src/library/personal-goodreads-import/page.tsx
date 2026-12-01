import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import {
  ImportPageCoordinates,
  ImportPageNavigation,
  ImportPageReadRecovery,
  useImportPageFocus,
} from '../personal-list-import/page-navigation';
import { ImportFileInput, ImportJourney, ImportUploadPanel } from '../personal-list-import/presentation';
import { usePersonalImportVisit, type VndbVisit } from '../personal-list-import/visit';
import { GOODREADS_CSV_BYTES, GOODREADS_MAX_ROWS } from './limits';
import type { GoodreadsOutcome, GoodreadsPreview, GoodreadsReply, GoodreadsRequest, GoodreadsRow } from './native';
import { useGoodreadsPort } from './port';
import { GoodreadsReviewRow, type GoodreadsChoice, type GoodreadsDisposition } from './row';

type Reviewed = { ordinal: number; title: string; targetId: string; edition: string; state: string; token: string };
type ApplyCommand = Extract<GoodreadsRequest, { kind: 'apply' }>['body'];
type Confirmation = { items: Reviewed[]; body: ApplyCommand };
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

function noticeText(notice: Notice) {
  switch (notice) {
    case 'file':
      return m.library_vndb_file_read_error();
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

function LibraryReturn() {
  return (
    <a className={buttonVariants({ variant: 'link' })} href={`/${getLocale()}/library`}>
      {m.library_anilist_return_library()}
    </a>
  );
}

export function GoodreadsUnavailable() {
  return (
    <main className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6">
      <PageHeading>{m.library_goodreads_title()}</PageHeading>
      <p>{m.library_goodreads_unavailable()}</p>
      <LibraryReturn />
    </main>
  );
}

export function GoodreadsImportPage({ visit }: { visit?: VndbVisit | null }) {
  const observed = usePersonalImportVisit();
  const current = visit === undefined ? observed : visit;
  if (!current) return <GoodreadsUnavailable />;
  return <GoodreadsSession key={`${current.identity ?? ''}:${current.subject}:${current.csrfToken}`} visit={current} />;
}

function GoodreadsSession({ visit }: { visit: VndbVisit }) {
  const port = useGoodreadsPort();
  const source = useRef<string | null>(null);
  const reading = useRef(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage>('upload');
  const [page, setPage] = useState<GoodreadsPreview | null>(null);
  const [revision, setRevision] = useState(0);
  const [positions] = useState(() => new ImportPageCoordinates(-1));
  const [failedAfter, setFailedAfter] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [reviews, setReviews] = useState<Map<number, Reviewed>>(() => new Map());
  const [dispositions, setDispositions] = useState<Map<number, GoodreadsDisposition>>(() => new Map());
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [outcomes, setOutcomes] = useState<GoodreadsOutcome[]>([]);
  const [uncertain, setUncertain] = useState(false);
  const [mustRefresh, setMustRefresh] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const fileId = useId();
  const fileHelpId = useId();
  const pageStatus = useImportPageFocus(revision);
  const stageHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => visit.retire(), [visit]);
  useEffect(() => {
    if (stage === 'confirm' || stage === 'results') stageHeading.current?.focus();
    if (stage === 'review') pageStatus.current?.focus();
  }, [pageStatus, stage]);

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
      const result = await port.preview({ csv, after: -1 }, visit);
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
      const result = await port.preview({ csv, after }, visit);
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

  function review(row: GoodreadsRow, { editionLabel, stateLabel, ...body }: GoodreadsChoice) {
    removeReview(row.ordinal);
    if ([...reviews.values()].some((item) => item.ordinal !== row.ordinal && item.targetId === body.targetId)) {
      setNotice('target');
      return;
    }
    void run(async () => {
      const result = await port.review(body, visit);
      if (!visit.current() || denied(result)) return;
      if (
        result.kind !== 'ok' ||
        result.value.ordinal !== row.ordinal ||
        result.value.targetId !== body.targetId ||
        result.value.state !== body.state
      ) {
        setNotice('review');
        return;
      }
      const reviewed = {
        ordinal: row.ordinal,
        title: row.title,
        targetId: body.targetId,
        edition: editionLabel,
        state: stateLabel,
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
    if (!confirmation) return;
    void run(async () => {
      const result = await port.apply(confirmation.body, visit);
      if (!visit.current() || denied(result)) return;
      if (result.kind === 'uncertain') {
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
      setOutcomes(result.value.rows);
      setDispositions((current) => {
        const next = new Map(current);
        for (const item of result.value.rows) {
          if (item.outcome === 'applied') next.set(item.ordinal, 'applied');
        }
        return next;
      });
      setStage('results');
    });
  }

  function returnToReview() {
    setConfirmation(null);
    setNotice(null);
    if (stage === 'results') read(page?.after ?? null);
    setStage('review');
  }

  const position = positions.position();
  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl space-y-5 px-4 py-5 sm:py-6" aria-busy={busy}>
      <header className="space-y-4">
        <PageHeading>{m.library_goodreads_title()}</PageHeading>
        <ImportJourney stage={stage} help={m.library_goodreads_private_help()} />
      </header>
      {notice ? (
        <p role="alert" className="rounded-md border p-3 text-sm">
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
            <Field>
              <FieldLabel htmlFor={fileId}>{m.library_goodreads_file()}</FieldLabel>
              <ImportFileInput
                id={fileId}
                accept=".csv,text/csv"
                aria-describedby={fileHelpId}
                disabled={busy}
                onChange={(event) => {
                  setFile(event.currentTarget.files?.[0] ?? null);
                  setNotice(null);
                }}
              />
              <p id={fileHelpId} className="text-sm text-muted-foreground">
                {m.library_goodreads_file_help({ rows: GOODREADS_MAX_ROWS })}
              </p>
            </Field>
          </ImportUploadPanel>
        </form>
      ) : null}
      {page ? (
        <section hidden={stage !== 'review'} className="space-y-4">
          <p ref={pageStatus} tabIndex={-1} role="status">
            {m.library_goodreads_page({ shown: page.rows.length, total: page.total })}
          </p>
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
          {failedAfter !== null ? <ImportPageReadRecovery busy={busy} onRetry={() => read(failedAfter)} /> : null}
          <ul className="space-y-3">
            {page.rows.map((row) => (
              <GoodreadsReviewRow
                key={`${revision}:${row.ordinal}`}
                row={row}
                busy={busy}
                disposition={dispositions.get(row.ordinal)}
                reviewed={reviews.has(row.ordinal)}
                onEdit={() => removeReview(row.ordinal)}
                onChoose={(choice) => review(row, choice)}
                onDisposition={(value) => dispose(row.ordinal, value)}
              />
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={busy || !reviews.size} onClick={openConfirmation}>
              {m.library_anilist_continue_confirm()}
            </Button>
            {notice === 'review' ? (
              <Button type="button" variant="outline" disabled={busy} onClick={() => read(page.after)}>
                {m.library_goodreads_refresh()}
              </Button>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">{m.library_import_page_confirm_local()}</p>
        </section>
      ) : null}
      {stage === 'confirm' && confirmation ? (
        <section className="space-y-3">
          <h2 ref={stageHeading} tabIndex={-1} className="text-lg font-semibold">
            {m.library_import_confirm()}
          </h2>
          <p className="text-sm text-muted-foreground">{m.library_goodreads_confirm_help()}</p>
          <ul className="divide-y rounded-md border">
            {confirmation.items.map((item) => (
              <li key={item.ordinal} className="p-3 [overflow-wrap:anywhere]">
                <p className="font-medium">{item.title}</p>
                <p>
                  {item.edition} · {item.state}
                </p>
                <p className="text-sm text-muted-foreground">{m.library_goodreads_edition_id({ id: item.targetId })}</p>
              </li>
            ))}
          </ul>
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
          <ul className="divide-y rounded-md border">
            {confirmation.items.map((item) => {
              const outcome = outcomes.find((row) => row.ordinal === item.ordinal);
              return (
                <li key={item.ordinal} className="p-3 [overflow-wrap:anywhere]">
                  <p className="font-medium">{item.title}</p>
                  <p>
                    {item.edition} · {item.state}
                  </p>
                  <p>{outcome?.outcome === 'applied' ? m.library_goodreads_applied() : m.library_goodreads_stale()}</p>
                </li>
              );
            })}
          </ul>
          <Button type="button" variant="outline" disabled={busy} onClick={returnToReview}>
            {m.library_anilist_return_review()}
          </Button>
        </section>
      ) : null}
      {!uncertain ? (
        <footer className="flex flex-wrap items-center gap-2 border-t pt-4">
          {stage !== 'upload' ? (
            <Button type="button" variant="outline" disabled={busy} onClick={closeSource}>
              {m.library_goodreads_discard()}
            </Button>
          ) : null}
          <LibraryReturn />
        </footer>
      ) : null}
    </main>
  );
}
