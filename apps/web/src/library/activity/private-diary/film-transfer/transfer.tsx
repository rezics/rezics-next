import { useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { useLibraryWorkspaceAdmission } from '../../../application';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { readDiaryFile, type Ticket } from './diary-file';
import { adoptViewing, type Outcome, type Reader, type Selection } from './adoption';
import { useFilmDeparture, type FilmDeparture } from './departure';
import { Match, Reference } from './match';
import { nextReview, queueWindow, initialView, Queue, Source } from './queue';
import { restoreProgress, targetOf, type Decisions, type Decision } from './progress-file';
import { ProgressDownload, ProgressUpload, SavedTarget } from './resume';
import { CheckViewing } from './check';

const operations = [
  'progress_session.list',
  'progress_session.create',
  'progress_session.complete',
  'progress_session.read',
  'progress_session_journal.read',
  'progress_session_journal.update',
] as const;
type Props = { departure: Ref<FilmDeparture>; viewer: string; csrfToken: string; leave: (href: string) => void };

export function FilmTransfer({ viewer, csrfToken, leave, departure }: Props) {
  const { store, value } = useLibraryWorkspaceAdmission(operations);
  const reader = useMemo(
    () => ({
      viewer,
      csrfToken,
      current: () => store.read() === value && store.headers(viewer)?.['x-csrf-token'] === csrfToken,
    }),
    [store, value, viewer, csrfToken],
  );
  if (value.subject !== viewer || !value.allowed.every(Boolean) || !reader.current()) return null;
  return (

      <Transfer key={value.dispatch.join('-')} owner={reader} leave={leave} departure={departure} />

  );
}

function Transfer({ owner, leave, departure }: Pick<Props,'leave'|'departure'> & { owner: Reader }) {
  const router = useRouter();
  const live = useRef(false);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const reader = useMemo(() => ({ ...owner, current: () => live.current && owner.current() }), [owner]);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Ticket[]>();
  const [name, setName] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [view, move] = useState(initialView);
  const [comparison, setComparison] = useState<Awaited<ReturnType<typeof restoreProgress>>>();
  const [resumeError, setResumeError] = useState(false);
  const [decisions, setDecisions] = useState<Decisions>(new Map());
  const [last, setLast] = useState<{ row: Ticket; selection: Selection }>();
  const [row, select] = useState<Ticket>();
  const [draft, setDraft] = useState<Selection>();
  const [review, setReview] = useState<Selection>();
  const [command, setCommand] = useState<ReturnType<typeof adoptViewing>>();
  const [result, setResult] = useState<Outcome>();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const queue = useMemo(() => queueWindow(rows ?? [], decisions, view), [rows, decisions, view]);
  const decision = row && decisions.get(row.number);
  const next = row && nextReview(queue.filtered, decisions, row, result === 'verified' || result === 'changed');
  const reuse =
    last &&
    row &&
    last.row.number !== row.number &&
    last.row.name === row.name &&
    last.row.year &&
    last.row.year === row.year
      ? { number: last.row.number, movie: last.selection.movie }
      : undefined;
  const written = useRef(false);
  useLayoutEffect(() => {
    if (!open) return;
    const target =
      !row && opener.current ? list.current?.querySelector('li[data-ticket="' + opener.current + '"] button') : null;
    if (!row) opener.current = null;
    const focus = target instanceof HTMLButtonElement ? target : heading.current;
    focus?.focus();
    focus?.scrollIntoView({ block: 'nearest' });
  }, [row, review, result, open, view.page]);
  const unresolved = !!command && (!result || result === 'uncertain');
  const progress = result === 'uncertain' && command && row && review
    ? new Map(decisions).set(row.number, { kind: 'inspect', sessionId: command.sessionId() || null, target: targetOf(review) })
    : decisions;
  function discard() {
    back();
    setRows(undefined);
    move(initialView);
    setName('');
    setDecisions(new Map());
    setLast(undefined);
    setComparison(undefined);
    setResumeError(false);
    opener.current = null;
  }
  const { ask, prompt } = useFilmDeparture({
    handle: departure, reader, name, rows, decisions, current: row,
    command: unresolved ? (busy ? 'pending' : 'uncertain') : null,
    progress, discard,
  });
  function clear() {
    function finish() {
      refreshHistory();
      heading.current?.focus();
    }
    if (ask('clear', finish)) return;
    discard();
    finish();
  }
  function skip(ticket: Ticket) {
    const replace = () => {
      record(ticket, { kind: 'skip' });
      advance();
    };
    if ((decision?.kind === 'draft' || decision?.kind === 'suggestion') && ask('skip', replace)) return;
    replace();
  }

  async function preview(file: File) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(false);
    const tickets = await readDiaryFile(file).catch(() => undefined);
    if (!reader.current()) return;
    setRows(tickets);
    setName(file.name);
    setError(!tickets);
    move(initialView);
    setDecisions(new Map());
    setComparison(undefined);
    setResumeError(false);
    setLast(undefined);
    setBusy(false);
    lock.current = false;
  }

  async function restore(file: File) {
    if (lock.current || decisions.size || !rows || !reader.current()) return;
    lock.current = true;
    setBusy(true);
    setResumeError(false);
    const restored = await restoreProgress(reader, rows, file).catch(() => undefined);
    if (!reader.current()) return;
    setResumeError(!restored);
    setComparison(restored);
    if (restored) {
      setDecisions(restored.decisions);
      move(initialView);
    }
    setBusy(false);
    lock.current = false;
  }
  function record(ticket: Ticket, choice: Decision) {
    setDecisions((current) => new Map(current).set(ticket.number, choice));
  }
  function choose(ticket: Ticket) {
    const item = decisions.get(ticket.number);
    opener.current = ticket.number;
    select(ticket);
    setDraft(undefined);
    setReview(item?.kind === 'draft' ? item.selection : undefined);
    setCommand(undefined);
    setResult(undefined);
  }
  function advance() {
    if (!next) return back();
    move({ ...view, page: next.page });
    choose(next.ticket);
  }
  function back() {
    setReview(undefined);
    setDraft(undefined);
    select(undefined);
    setCommand(undefined);
    setResult(undefined);
  }
  async function save(ticket: Ticket, choice: Selection) {
    if (
      lock.current ||
      !reader.current() ||
      !ticket.entry ||
      ticket.duplicate ||
      ticket.conflict ||
      (decision && 'sessionId' in decision)
    )
      return;
    lock.current = true;
    setBusy(true);
    const attempt = command ?? adoptViewing(reader, ticket.entry, choice);
    setCommand(attempt);
    const outcome = await attempt.resume();
    if (!reader.current()) return;
    setResult(outcome);
    if (outcome === 'verified' || outcome === 'changed') {
      written.current = true;
      record(ticket, { kind: outcome, sessionId: attempt.sessionId(), target: targetOf(choice) });
      if (outcome === 'verified') setLast({ row: ticket, selection: choice });
    }
    setBusy(false);
    lock.current = false;
  }
  const openSession = (id: string) => leave('/' + getLocale() + '/library/progress/' + id);
  const uncertain = result === 'uncertain';
  const title = m.library_diary_transfer_title();
  function refreshHistory() {
    if (written.current) void router.invalidate();
    written.current = false;
  }
  function changeOpen(next: boolean) {
    if (!next && busy) return;
    setOpen(next);
    if (!next && !uncertain) {
      back();
      opener.current = null;
      refreshHistory();
    }
  }
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger render={<Button className="ui-control" variant="ghost" />}>{title}</DialogTrigger>
      <DialogContent
        ref={list}
        showCloseButton={false}
        className="max-h-[90dvh] min-w-0 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto p-4 wrap-anywhere sm:max-w-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-2">
          <DialogTitle ref={heading} tabIndex={-1} className="pt-1 outline-none">
            {title}
          </DialogTitle>
          <Button className="ui-control" variant="outline" disabled={busy} onClick={() => changeOpen(false)}>
            {m.library_destination_close()}
          </Button>
        </div>
        <DialogDescription className={(!row && rows?.length) || (row && !review) ? 'sr-only' : ''}>
          {row ? m.library_diary_transfer_scope() : m.library_diary_transfer_file()}
        </DialogDescription>
        {!row ? (
          <>
            {rows?.length ? (
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <bdi className="font-medium">{name}</bdi>
                <Button
                  variant="outline"
                  className="ui-control"
                  disabled={busy}
                  onClick={clear}
                >
                  {m.library_progress_address_clear()}
                </Button>
              </div>
            ) : (
              <Input
                type="file"
                className="ui-control"
                accept=".csv,text/csv"
                aria-label="diary.csv"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void preview(file);
                }}
              />
            )}
            {error && (
              <p role="alert" className="text-destructive">
                {m.library_diary_transfer_invalid()}
              </p>
            )}
            {rows && (
              <>
                {rows.length > 0 &&
                  (decisions.size ? (
                    <ProgressDownload reader={reader} rows={rows} decisions={decisions} />
                  ) : (
                    <ProgressUpload busy={busy} restore={restore} />
                  ))}
                {resumeError && (
                  <p role="alert" className="text-destructive">
                    {m.library_film_queue_invalid()}
                  </p>
                )}
                {comparison && (
                  <p role="status">
                    {m.library_film_queue_located({
                      matched: comparison.total - comparison.missing - comparison.changed.size,
                      changed: comparison.changed.size,
                      missing: comparison.missing,
                    })}
                  </p>
                )}
                <Queue
                  queue={queue}
                  view={view}
                  move={move}
                  decisions={decisions}
                  changed={comparison?.changed}
                  choose={choose}
                  busy={busy}
                />
              </>
            )}
          </>
        ) : (
          <>
            <div className="border-y py-3">
              <Source row={row} detail />
              {row.logged && (
                <p className="text-muted-foreground">
                  {m.library_diary_transfer_logged()} · <bdi>{row.logged}</bdi>
                </p>
              )}
            </div>
            {decision && 'sessionId' in decision && rows && (
              <ProgressDownload reader={reader} rows={rows} decisions={decisions} />
            )}
            {decision && 'sessionId' in decision && !result ? (
              <>
                <CheckViewing
                  key={row.number}
                  reader={reader}
                  record={decision}
                  update={(item) => record(row, item)}
                  open={openSession}
                />
                <Button className="ui-control justify-self-start" variant="outline" onClick={back}>
                  {m.library_diary_transfer_rows()}
                </Button>
              </>
            ) : !review ? (
              <>
                {decision?.kind === 'suggestion' && (
                  <>
                    <p>{m.library_film_queue_suggestion()}</p>
                    <SavedTarget target={decision.target} />
                  </>
                )}
                <Match
                  key={row.number}
                  row={row}
                  reader={reader}
                  initial={draft}
                  review={setReview}
                  suggestion={decision?.kind === 'suggestion' ? decision.target.date : undefined}
                  reuse={reuse}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="ui-control"
                    variant="outline"
                    onClick={() => skip(row)}
                  >
                    {m.library_goodreads_skip()}
                  </Button>
                  <Button className="ui-control justify-self-start" variant="outline" onClick={back}>
                    {m.library_diary_transfer_rows()}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="grid gap-2">
                  <h3 className="font-semibold">{m.library_diary_film_heading()}</h3>
                  <Reference item={review.movie} />
                  {review.version ? <Reference item={review.version} /> : m.library_diary_film_none()}
                  <p>
                    {m.library_diary_film_date()} · {review.date || m.library_diary_reported_not_reported()}
                  </p>
                </div>
                <p role="status">
                  {busy
                    ? m.library_occurrence_lifecycle_pending()
                    : uncertain
                      ? m.library_occurrence_uncertain()
                      : result === 'changed'
                        ? m.library_diary_transfer_changed()
                        : result === 'verified'
                          ? m.library_diary_transfer_verified()
                          : result === 'refused'
                            ? m.library_diary_transfer_refused()
                            : m.library_diary_transfer_consent()}
                </p>
                {uncertain && !busy && command && rows && (
                  <ProgressDownload
                    reader={reader}
                    rows={rows}
                    decisions={progress}
                  />
                )}
                {command?.sessionId() && (
                  <ResourceIdentifier label={m.library_progress_address_session()} value={command.sessionId()} />
                )}
                <div className="flex flex-wrap gap-2">
                  {(!result || uncertain) && (
                    <Button className="ui-control" disabled={busy} onClick={() => save(row, review)}>
                      {uncertain ? m.library_occurrence_lifecycle_retry() : m.library_diary_transfer_save()}
                    </Button>
                  )}
                  {!result && (
                    <Button
                      className="ui-control"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        record(row, { kind: 'draft', selection: review });
                        setLast({ row, selection: review });
                        advance();
                      }}
                    >
                      {next ? m.library_film_queue_stage_next() : m.library_film_queue_stage()}
                    </Button>
                  )}
                  {(!result || result === 'refused') && (
                    <Button
                      variant="outline"
                      className="ui-control"
                      disabled={busy}
                      onClick={() => {
                        setDraft(review);
                        setReview(undefined);
                        setCommand(undefined);
                        setResult(undefined);
                      }}
                    >
                      {m.library_diary_return()}
                    </Button>
                  )}
                  {(result === 'verified' || result === 'changed') && command && (
                    <>
                      {next && (
                        <Button className="ui-control" onClick={advance}>
                          {m.library_film_queue_next({ number: next.ticket.number })}
                        </Button>
                      )}
                      <Button className="ui-control" variant="outline" onClick={back}>
                        {m.library_diary_transfer_rows()}
                      </Button>
                      <Button variant="outline" className="ui-control" onClick={() => openSession(command.sessionId())}>
                        {m.library_diary_open_occurrence()}
                      </Button>
                    </>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </DialogContent>
      {prompt}
    </Dialog>
  );
}
