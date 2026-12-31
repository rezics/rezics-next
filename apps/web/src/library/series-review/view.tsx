import { parseSeriesProposal, selectedSubject, type SeriesProposal } from '@rezics/client/series-review';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, LockKeyhole } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { subjectHref } from '../../subject/subject-href';
import { planCopy } from '../collections/plan/copy';
import { PlanOrder } from '../collections/plan/order';
import { shelfBooksHref } from '../reading-shelf/contract';
import { ChoiceLabel, Evidence, nameOf, OutsideLink } from './evidence';
import type { Receipt, Review, ReviewPort, Selection, Suggestion } from './contract';

const action = 'ui-control h-auto max-w-full whitespace-normal';
const targetId = (row: Suggestion) => selectedSubject(row.item);
type Round = { proposal: SeriesProposal; review: Review };

export function SeriesReviewer({ port, initial }: { port: ReviewPort; initial?: Round }) {
  const locale = getLocale();
  const [loaded, load] = useState(initial);
  const [proposal, select] = useState<SeriesProposal>();
  const [remaining, setRemaining] = useState(false);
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

  function reset(remainder?: SeriesProposal) {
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
        warn(
          review.kind === 'changed'
            ? m.series_review_missing()
            : review.wait
              ? m.curation_retry_after({ seconds: String(review.wait) })
              : m.subject_section_failed(),
        );
        return;
      }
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
      {loaded ? (
        <Choices {...loaded} port={port} reset={reset} />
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
}: Round & { port: ReviewPort; reset: (remaining?: SeriesProposal) => void }) {
  const locale = getLocale();
  const [order, arrange] = useState<Suggestion[]>([]);
  const [added, setAdded] = useState(0);
  const [uncertain, setUncertain] = useState<Selection>();
  const [stop, setStop] = useState<'changed' | 'recovered'>();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const status = useRef<HTMLDivElement>(null);
  const { title, rows, queue } = review;
  const peers = rows.map(targetId);
  const done = added > 0 && added === order.length;
  const locked = busy || !!added || !!uncertain || !!stop;
  const plan = (remaining: Suggestion[]): SeriesProposal => ({ ...proposal, items: remaining.map((row) => row.item) });

  async function append() {
    const active = () => status.current !== null && port.current();
    if (lock.current || !active() || done || stop || !order.length || !queue) return;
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
            {!busy && stop === 'changed' && <p role="alert">{m.series_review_changed()}</p>}
            <div className="flex flex-wrap gap-2">
              {!done &&
                (stop ? (
                  <Button className={action} onClick={() => reset(plan(order.slice(added)))}>
                    {planCopy[locale].reviewRest}
                  </Button>
                ) : (
                  <Button className={action} disabled={busy || !order.length} onClick={() => void append()}>
                    {uncertain ? m.library_collection_add_retry_action() : m.series_review_add({ count: order.length })}
                  </Button>
                ))}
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
