import { parseSeriesProposal, selectedSubject, type SeriesProposal } from '@rezics/client/series-review';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, LockKeyhole } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Value } from 'typebox/value';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { subjectHref } from '../../subject/subject-href';
import { planCopy } from '../collections/plan/copy';
import { PlanOrder } from '../collections/plan/order';
import { shelfBooksHref } from '../reading-shelf/contract';
import { ChoiceLabel, Evidence, nameOf, OutsideLink } from './evidence';
import type { Check, Receipt, Review, ReviewPort, Selection, Suggestion } from './contract';

const action = 'ui-control h-auto max-w-full whitespace-normal';
const targetId = (row: Suggestion) => selectedSubject(row.item);
type Round = { proposal: SeriesProposal; review: Review };

function checkFailure(review: Extract<Check, { kind: string }>) {
  if (review.kind === 'changed') return m.series_review_missing();
  return review.wait ? m.curation_retry_after({ seconds: String(review.wait) }) : m.subject_section_failed();
}

export function SeriesReviewer({ port, initial }: { port: ReviewPort; initial?: Round }) {
  const locale = getLocale();
  const [loaded, load] = useState(initial);
  const [round, advance] = useState(0);
  const [proposal, select] = useState<SeriesProposal>();
  const [remaining, setRemaining] = useState(false);
  const [saved, setSaved] = useState<Suggestion[]>([]);
  const [changed, setChanged] = useState(false);
  const [issue, warn] = useState('');
  const [busy, setBusy] = useState(false);
  const attempt = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => attempt.current?.abort(), []);

  function cancel() {
    attempt.current?.abort();
    attempt.current = null;
    setBusy(false);
  }

  function reset(remainder?: SeriesProposal, added: Suggestion[] = [], conflict = false) {
    setSaved((current) => (remainder ? [...current, ...added] : []));
    setChanged(conflict);
    cancel();
    load(undefined);
    select(remainder);
    setRemaining(!!remainder);
    warn('');
    heading.current?.focus();
    if (remainder) void check(remainder);
  }

  async function open(file?: File) {
    cancel();
    select(undefined);
    warn('');
    if (!file || !port.current()) return;
    const request = new AbortController();
    attempt.current = request;
    try {
      if (!file.size || file.size >= 32768) throw new Error('Invalid proposal size');
      const contents = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      const value = parseSeriesProposal(JSON.parse(contents));
      if (port.current() && !request.signal.aborted) select(value);
    } catch {
      if (port.current() && !request.signal.aborted) warn(m.series_review_bad_file());
    }
  }

  async function check(file: SeriesProposal) {
    if (!port.current() || busy) return;
    attempt.current?.abort();
    const request = new AbortController();
    attempt.current = request;
    setBusy(true);
    warn('');
    try {
      const review = await port.check(file, request.signal);
      if (request.signal.aborted || !port.current()) return;
      if ('kind' in review) {
        warn(checkFailure(review));
        return;
      }
      advance((current) => current + 1);
      load({ proposal: file, review });
      heading.current?.focus();
    } catch {
      if (!request.signal.aborted && port.current()) warn(m.subject_section_failed());
    } finally {
      if (!request.signal.aborted && port.current()) setBusy(false);
    }
  }

  return (
    <article className={'mx-auto min-w-0 w-full space-y-5 text-sm ' + (loaded ? 'max-w-5xl' : 'max-w-2xl')}>
      <header className="space-y-2">
        <a
          className="ui-control-sm inline-flex items-center gap-1 text-muted-foreground hover:underline"
          href={'/' + locale + '/collections?view=plan'}
        >
          <ChevronLeft className="size-4" aria-hidden /> {planCopy[locale].plan}
        </a>
        <PageHeading ref={heading} tabIndex={-1}>
          {m.series_review_title()}
        </PageHeading>
      </header>
      {saved.length > 0 && (
        <section className="space-y-1">
          <h2 className="font-medium">{m.series_review_added()}</h2>
          <ol className="list-decimal space-y-1 ps-5">
            {saved.map((row) => (
              <li key={targetId(row)}>
                <ChoiceLabel row={row} peers={saved.map(targetId)} />
              </li>
            ))}
          </ol>
        </section>
      )}
      {changed && <p role="alert">{m.series_review_changed()}</p>}
      {loaded ? (
        <Choices key={round} {...loaded} port={port} reset={reset} />
      ) : (
        <div className="space-y-4">
          {remaining ? (
            <>
              <p>{planCopy[locale].reviewRest}</p>
              {issue && <p role="alert">{issue}</p>}
            </>
          ) : (
            <>
              <p className="max-w-prose leading-relaxed">{m.series_review_help()}</p>
              <ImportFileField
                label={m.series_review_file()}
                accept=".json,application/json"
                error={issue}
                disabled={busy}
                onChange={(event) => void open(event.currentTarget.files?.[0])}
              />
            </>
          )}
          {proposal && (
            <div className="flex flex-wrap items-center gap-2">
              <Button className={action} disabled={busy} onClick={() => void check(proposal)}>
                {busy ? m.discovery_loading() : m.series_review_check({ count: proposal.items.length })}
              </Button>
              {busy ? (
                <Button variant="ghost" className={action} onClick={cancel}>
                  {m.action_cancel()}
                </Button>
              ) : (
                remaining && (
                  <Button variant="outline" className={action} onClick={() => reset()}>
                    {m.series_review_another()}
                  </Button>
                )
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function Choices({
  proposal,
  review,
  port,
  reset,
}: Round & {
  port: ReviewPort;
  reset: (remaining?: SeriesProposal, added?: Suggestion[], conflict?: boolean) => void;
}) {
  const locale = getLocale();
  const [order, arrange] = useState<Suggestion[]>([]);
  const [added, setAdded] = useState(0);
  const [uncertain, setUncertain] = useState<Selection>();
  const [stop, setStop] = useState<'changed' | 'recovered'>();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const status = useRef<HTMLDivElement>(null);
  const { title, queue } = review;
  const [rows, refresh] = useState(review.rows);
  const [checking, setChecking] = useState<Suggestion>();
  const [failure, setFailure] = useState<{ row: Suggestion; message: string; restart: boolean; retryMs?: number }>();
  const [steps, setSteps] = useState(0);
  const [paused, setPaused] = useState(false);
  const seen = useRef(new Set<string>());
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const peers = rows.map(targetId);
  const done = added > 0 && added === order.length;
  const locked = busy || !!added || !!uncertain || !!stop;
  const plan = (remaining: Suggestion[]): SeriesProposal => ({ ...proposal, items: remaining.map((row) => row.item) });

  // A continuation is one exact item and a fresh proof. Check the proposed rows in order,
  // sharing a budget across the file, even when every next window is empty.
  const pending = rows.find((row) => row.orderNote?.kind === 'incomplete' && row.orderNote.next);
  const observing = !locked && !!pending && !paused && (!!checking || steps < 8);
  useVisibleRead(steps, observing && !checking ? (failure?.retryMs ?? (steps === 0 ? 0 : 350)) : null, () => {
    if (pending) void checkOrder(pending);
  });
  // A recovered add settles just that request. Show a fresh review of the untouched choices
  // with the known receipts above it, without selecting or adding the remaining entries.
  useVisibleRead(stop, stop && !busy ? 0 : null, () => {
    if (port.current()) reset(plan(order.slice(added)), order.slice(0, added), stop === 'changed');
  });

  function cancelOrder() {
    request.current?.abort();
    request.current = null;
    setChecking(undefined);
  }

  async function checkOrder(row: Suggestion) {
    if (locked || request.current || !port.current() || row.orderNote?.kind !== 'incomplete' || !row.orderNote.next)
      return;
    const task = new AbortController();
    request.current = task;
    setSteps((n) => n + 1);
    setChecking(row);
    setFailure(undefined);
    const cursor = failure?.row === row && failure.restart ? undefined : row.orderNote.next;
    const active = () => !task.signal.aborted && port.current();
    function fail(message: string, restart: boolean, wait?: number) {
      const delay = wait && Number.isFinite(wait) && wait > 0 ? wait * 1_000 : 0;
      setFailure({ row, message, restart, ...(delay && { retryMs: delay }) });
      if (!delay) setPaused(true);
    }
    try {
      const checked = await port.check(plan([row]), task.signal, cursor);
      if (!active()) return;
      if ('kind' in checked) {
        fail(checkFailure(checked), checked.kind === 'changed', checked.wait);
        return;
      }
      const fresh = checked.rows[0];
      if (cursor) seen.current.add(cursor);
      if (
        !fresh ||
        checked.rows.length !== 1 ||
        checked.unavailable ||
        fresh.cursor !== cursor ||
        !Value.Equal(checked.series, proposal.series) ||
        !Value.Equal(row.item, fresh.item) ||
        (fresh.orderNote?.kind === 'incomplete' && fresh.orderNote.next && seen.current.has(fresh.orderNote.next))
      ) {
        fail(m.series_review_missing(), true);
        return;
      }
      // Keep checked editions and the reader's order. Never replace an item with its new neighbor.
      const update = (items: Suggestion[]) => items.map((item) => (item === row ? fresh : item));
      refresh(update);
      arrange(update);
    } catch {
      if (active()) fail(m.subject_section_failed(), false);
    } finally {
      if (active()) cancelOrder();
    }
  }

  async function append() {
    const active = () => status.current !== null && port.current();
    if (lock.current || request.current || !active() || done || stop || !order.length || !queue) return;
    lock.current = true;
    setBusy(true);
    let target = queue;
    try {
      for (let index = added; index < order.length && active(); index++) {
        const row = order[index]!;
        const selection = uncertain ?? {
          proposal: plan([row]),
          queue: target,
          proof: row.proof,
          ...(row.cursor && { cursor: row.cursor }),
          idempotencyKey: crypto.randomUUID(),
        };
        let receipt: Receipt;
        try {
          receipt = await port.add(selection);
        } catch {
          receipt = { kind: 'unknown' };
        }
        if (!active()) return;
        if (receipt.kind !== 'saved') {
          // A refusal during a retry says nothing about the original request.
          if (uncertain || receipt.kind === 'unknown') setUncertain(selection);
          else setStop('changed');
          return;
        }
        target = receipt.queue;
        setAdded(index + 1);
        if (uncertain) {
          setUncertain(undefined);
          if (index + 1 < order.length) setStop('recovered');
          return;
        }
      }
    } finally {
      lock.current = false;
      if (active()) {
        setBusy(false);
        requestAnimationFrame(() => status.current?.focus());
      }
    }
  }

  const picker = (
    <section className="min-w-0 space-y-2">
      <h2 className="min-w-0 text-xl font-medium wrap-anywhere">
        <a
          target="_blank"
          rel="noopener noreferrer"
          className="hover:underline"
          href={subjectHref({ id: review.series.subjectId, label: title || m.subject_value_unlabelled() }, locale).href}
        >
          <bdi>{title || m.subject_value_unlabelled()}</bdi>
          <span className="sr-only">{m.books_catalogue_new_tab()}</span>
        </a>
      </h2>
      <p className="max-w-prose leading-relaxed text-muted-foreground">{m.series_review_limit()}</p>
      {!!review.unavailable && <p role="status">{m.series_review_missing()}</p>}
      <ul className="divide-y border-y">
        {rows.map((row) => (
          <Evidence
            key={targetId(row)}
            row={row}
            peers={peers}
            checked={order.includes(row)}
            disabled={locked || !queue}
            following={observing}
            toggleOrder={
              pending === row && !locked
                ? () => {
                    if (observing) {
                      cancelOrder();
                      setPaused(true);
                    } else {
                      seen.current.clear();
                      setSteps(0);
                      setPaused(false);
                    }
                  }
                : undefined
            }
            error={failure?.row === row ? failure.message : ''}
            choose={(checked) => {
              if (port.current() && !locked) arrange(checked ? [...order, row] : order.filter((item) => item !== row));
            }}
          />
        ))}
      </ul>
    </section>
  );

  const selection = (
    <section className="min-w-0 space-y-3">
      <h2 className="flex flex-wrap items-center gap-2 text-lg font-medium">
        <LockKeyhole className="size-4 text-muted-foreground" aria-hidden />
        {m.library_books_next()}
        {!locked && (
          <span className="text-sm font-normal text-muted-foreground">
            {m.library_collection_selection_count({ count: order.length })}
          </span>
        )}
      </h2>
      {!queue ? (
        rows.length > 0 && <p role="status">{planCopy[locale].blocked}</p>
      ) : (
        <>
          {!locked ? (
            <PlanOrder
              items={order}
              change={arrange}
              name={(row) => nameOf(row, peers)}
              render={(row) => <ChoiceLabel row={row} peers={peers} />}
            />
          ) : (
            <ol className="list-decimal space-y-2 ps-5">
              {order.map((row, i) => (
                <li key={targetId(row)}>
                  <ChoiceLabel row={row} peers={peers} />
                  {added > i && <span className="font-medium">{m.series_review_added()}</span>}
                </li>
              ))}
            </ol>
          )}
          {!locked && <p className="leading-relaxed text-muted-foreground">{m.series_review_confirm()}</p>}
          <div ref={status} tabIndex={-1} className="space-y-2">
            {done && (
              <p className="sr-only" role="status">
                {m.series_review_added()}
              </p>
            )}
            {busy && <p role="status">{m.library_collection_save_pending()}</p>}
            {!busy && uncertain && <p role="alert">{m.collection_save_unknown_help()}</p>}
            {!busy && stop && <p role="status">{m.discovery_loading()}</p>}
            <div className="flex flex-wrap gap-2">
              {!done && !stop && (
                <Button
                  className={action}
                  disabled={busy || !!checking || (observing && !!pending && order.includes(pending)) || !order.length}
                  onClick={() => void append()}
                >
                  {uncertain ? m.library_collection_add_retry_action() : m.series_review_add({ count: order.length })}
                </Button>
              )}
            </div>
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <OutsideLink href={shelfBooksHref(locale, { view: 'next' })} text={m.series_review_queue()} />
        {(!locked || done) && (
          <Button className={action} variant="outline" onClick={() => reset()}>
            {m.series_review_another()}
          </Button>
        )}
      </div>
    </section>
  );

  return (
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
      {picker}
      {selection}
    </div>
  );
}
