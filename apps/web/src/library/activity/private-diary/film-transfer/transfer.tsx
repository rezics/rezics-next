import { useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { PrivateJournalDraftNavigation } from '../draft-navigation';
import { usePublicationNoteDraftNavigation } from '../../../publication-note-draft-navigation';
import { Match, Reference } from './match';

const operations = [
  'progress_session.list',
  'progress_session.create',
  'progress_session.complete',
  'progress_session.read',
  'progress_session_journal.read',
  'progress_session_journal.update',
] as const;
const pageSize = 8;
type Props = { viewer: string; csrfToken: string; leave: (href: string) => void };

export function FilmTransfer({ viewer, csrfToken, leave }: Props) {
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
    <PrivateJournalDraftNavigation>
      <Transfer key={value.dispatch.join('-')} owner={reader} leave={leave} />
    </PrivateJournalDraftNavigation>
  );
}

function Source({ row, detail = false }: { row: Ticket; detail?: boolean }) {
  return (
    <div className="min-w-0 text-start">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-muted-foreground">#{row.number}</span>
        <bdi className="font-semibold">{row.name}</bdi>
        {row.year}
      </div>
      <div className="text-muted-foreground">
        {detail && <>{m.library_diary_film_date()} · </>}
        <bdi>{row.watched || m.library_diary_reported_not_reported()}</bdi>
        {row.rewatch && <> · {m.library_diary_transfer_rewatch()}</>}
        {!row.entry ? (
          <> · {m.library_diary_transfer_no_link()}</>
        ) : row.duplicate ? (
          <> · {m.library_diary_transfer_duplicate({ row: row.duplicate })}</>
        ) : row.similar ? (
          <> · {m.library_diary_transfer_similar({ row: row.similar })}</>
        ) : null}
      </div>
    </div>
  );
}

type Receipt = { id: string; verified: boolean };
function Transfer({ owner, leave }: { owner: Reader; leave: Props['leave'] }) {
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
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState('');
  const [row, select] = useState<Ticket>();
  const [draft, setDraft] = useState<Selection>();
  const [review, setReview] = useState<Selection>();
  const [command, setCommand] = useState<ReturnType<typeof adoptViewing>>();
  const [result, setResult] = useState<Outcome>();
  const [receipts, setReceipts] = useState(new Map<number, Receipt>());
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const lock = useRef(false);
  const filtered = useMemo(
    () =>
      rows?.filter((item) =>
        [item.name, item.year, item.watched, '#' + item.number]
          .join(' ')
          .toLowerCase()
          .includes(filter.trim().toLowerCase()),
      ) ?? [],
    [rows, filter],
  );
  useLayoutEffect(() => {
    if (!open) return;
    const target =
      !row && opener.current ? list.current?.querySelector('li[data-ticket="' + opener.current + '"] button') : null;
    if (!row) opener.current = null;
    const focus = target instanceof HTMLButtonElement ? target : heading.current;
    focus?.focus();
    focus?.scrollIntoView({ block: 'nearest' });
  }, [row, review, result, open, offset]);
  const unresolved = !!command && (!result || result === 'uncertain');
  usePublicationNoteDraftNavigation({
    identity: reader,
    state: {
      active: unresolved,
      dirty: unresolved,
      locked: unresolved && busy,
      journal: unresolved ? (busy ? 'pending' : 'uncertain') : undefined,
    },
    discard: back,
  });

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
    setFilter('');
    setOffset(0);
    setReceipts(new Map());
    setBusy(false);
    lock.current = false;
  }

  function back() {
    setReview(undefined);
    setDraft(undefined);
    select(undefined);
    setCommand(undefined);
    setResult(undefined);
  }
  async function save(ticket: Ticket, choice: Selection) {
    if (lock.current || !reader.current() || receipts.has(ticket.number)) return;
    lock.current = true;
    setBusy(true);
    const attempt = command ?? adoptViewing(reader, ticket.entry, choice);
    setCommand(attempt);
    const outcome = await attempt.resume();
    if (!reader.current()) return;
    setResult(outcome);
    if (outcome === 'verified' || outcome === 'changed') {
      setReceipts(new Map(receipts).set(ticket.number, { id: attempt.sessionId(), verified: outcome === 'verified' }));
    }
    setBusy(false);
    lock.current = false;
  }
  const openSession = (id: string) => leave('/' + getLocale() + '/library/progress/' + id);
  const uncertain = result === 'uncertain';
  const title = m.library_diary_transfer_title();
  function changeOpen(next: boolean) {
    if (!next && busy) return;
    setOpen(next);
    if (!next && !uncertain) {
      back();
      opener.current = null;
      if (receipts.size) void router.invalidate();
    }
  }
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger render={<Button className="ui-control" variant="ghost" />}>{title}</DialogTrigger>
      <DialogContent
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
                  onClick={() => {
                    setRows(undefined);
                    setName('');
                    setReceipts(new Map());
                    if (receipts.size) void router.invalidate();
                    heading.current?.focus();
                  }}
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
                <Input
                  type="search"
                  maxLength={512}
                  className="ui-control"
                  placeholder={m.library_diary_transfer_filter()}
                  aria-label={m.library_diary_transfer_filter()}
                  value={filter}
                  onChange={(event) => {
                    setFilter(event.target.value);
                    setOffset(0);
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span role="status">
                    {filtered.length ? offset + 1 : 0}–{Math.min(offset + pageSize, filtered.length)} /{' '}
                    {filtered.length}
                  </span>
                  {filtered.length > pageSize && (
                    <div className="flex gap-2">
                      <Button
                        className="ui-control"
                        variant="outline"
                        disabled={!offset}
                        onClick={() => setOffset(offset - pageSize)}
                      >
                        {m.library_progress_index_previous()}
                      </Button>
                      <Button
                        className="ui-control"
                        variant="outline"
                        disabled={offset + pageSize >= filtered.length}
                        onClick={() => setOffset(offset + pageSize)}
                      >
                        {m.library_diary_next()}
                      </Button>
                    </div>
                  )}
                </div>
                {!filtered.length && <p>{m.library_diary_transfer_empty()}</p>}
                <ol ref={list} className="divide-y border-t">
                  {filtered.slice(offset, offset + pageSize).map((ticket) => {
                    const receipt = receipts.get(ticket.number);
                    return (
                      <li
                        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"
                        key={ticket.number}
                        data-ticket={ticket.number}
                      >
                        <Source row={ticket} />
                        {receipt ? (
                          <Button className="ui-control" variant="outline" onClick={() => openSession(receipt.id)}>
                            {receipt.verified ? m.library_diary_transfer_verified() : m.library_diary_open_occurrence()}
                          </Button>
                        ) : (
                          ticket.entry &&
                          !ticket.duplicate && (
                            <Button
                              className="ui-control"
                              variant="outline"
                              onClick={() => {
                                opener.current = ticket.number;
                                select(ticket);
                              }}
                            >
                              {m.library_diary_transfer_match()}
                            </Button>
                          )
                        )}
                      </li>
                    );
                  })}
                </ol>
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
            {!review ? (
              <>
                <Match row={row} reader={reader} initial={draft} review={setReview} />
                <Button className="ui-control justify-self-start" variant="outline" onClick={back}>
                  {m.library_diary_transfer_rows()}
                </Button>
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
                {command?.sessionId() && (
                  <ResourceIdentifier label={m.library_progress_address_session()} value={command.sessionId()} />
                )}
                <div className="flex flex-wrap gap-2">
                  {(!result || uncertain) && (
                    <Button className="ui-control" disabled={busy} onClick={() => save(row, review)}>
                      {uncertain ? m.library_occurrence_lifecycle_retry() : m.library_diary_transfer_save()}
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
                      <Button className="ui-control" onClick={back}>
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
    </Dialog>
  );
}
