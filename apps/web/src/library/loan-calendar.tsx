import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { loanCalendarCopy } from './loan-calendar-copy';
import { eventRef, eventTitle, useLoanCalendarDownload } from './loan-calendar-download';
import { calendarLimit, loanCalendarDate } from './loan-calendar-export';
import type { LoansOrigin } from './loan-intent';
import { loanTitle, LoanReferences, type LoanItem } from './loan-reading';
import { loansFilterCopy } from './loans-filter-copy';
import { loansReadQuery, sameLoansAddress, type LoansAddress } from './loans-query';
import type { LoansPageData } from './loans-read';

type Props = { origin: LoansOrigin; address: LoansAddress };

export function LoanCalendar({ origin, address, disabled }: Props & { disabled: boolean }) {
  const [step, setStep] = useState<'choose' | 'review'>();
  const open = !!step;
  const review = step === 'review';
  const [visit, setVisit] = useState(origin);
  const trigger = useRef<HTMLButtonElement>(null);
  const copy = loanCalendarCopy(address.locale);
  if (visit.isCurrent !== origin.isCurrent) {
    setVisit(origin);
    setStep(undefined);
  }
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="ui-control"
        ref={trigger}
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => origin.isCurrent('copy.list') && setStep('choose')}
      >
        {copy.calendar}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => setStep(next ? 'choose' : undefined)}
        title={review ? copy.review : copy.calendar}
        description={review ? copy.privacy : copy.choose}
        closeLabel={m.library_loans_close()}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-2xl gap-3"
      >
        {open && (
          <Selection
            origin={origin}
            address={address}
            review={review}
            setReview={(next) => setStep(next ? 'review' : 'choose')}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

type Choice = { item: LoanItem; title: string };

function Selection({
  origin,
  address,
  review,
  setReview,
}: Props & { review: boolean; setReview: (next: boolean) => void }) {
  const copy = loanCalendarCopy(address.locale);
  const [request, setRequest] = useState(address);
  const [pages, setPages] = useState(() => firstCursorPage(request.cursor ?? undefined));
  const [page, setPage] = useState<LoansPageData>();
  const [choices, setChoices] = useState(new Map<string, Choice>());
  const { busy, changed, download, message, reset } = useLoanCalendarDownload(origin);
  const list = useRef<HTMLDivElement>(null);
  const { viewer, isCurrent } = origin;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const active = () => !signal.aborted && isCurrent('copy.list');
    const fail = () =>
      setPage({
        ...request,
        signedIn: true,
        requestedCursor: request.cursor,
        items: [],
        next: null,
        boundary: null,
        inventoryState: 'unavailable',
      });
    void (async () => {
      try {
        const { readLoansCurrent } = await import('./loans-actions');
        if (!active() || !viewer) return;
        const result = await readLoansCurrent({ data: loansReadQuery(request), signal });
        if (!active()) return;
        const next = result.page;
        if (
          result.sessionSubject !== viewer ||
          !sameLoansAddress(request, result.requested) ||
          !next.signedIn ||
          next.filter !== 'open' ||
          next.direction !== request.direction ||
          next.dueThrough !== request.dueThrough ||
          next.requestedCursor !== request.cursor
        )
          return fail();
        setPage(next);
      } catch {
        if (active()) fail();
      }
    })();
    return () => controller.abort();
  }, [request, viewer, isCurrent]);

  useLayoutEffect(() => {
    if (page && list.current) {
      list.current.scrollTop = 0;
      list.current.focus({ preventScroll: true });
    }
  }, [page, review, changed]);

  const read = (next: CursorPage[]) => {
    const cursor = next.at(-1)?.cursor ?? null;
    if (!isCurrent('copy.list')) return;
    setPages(next);
    setPage(undefined);
    setRequest({ ...address, cursor });
  };
  const update = (item: LoanItem, title?: string) => {
    if (busy || !isCurrent('copy.list')) return;
    const next = new Map(choices);
    if (title === undefined) next.delete(item.loan.id);
    else if (next.has(item.loan.id) || next.size < calendarLimit) next.set(item.loan.id, { item, title });
    if (!next.size) setReview(false);
    setChoices(next);
    if (!changed || ![...next.keys()].some((id) => changed.has(id))) reset();
  };
  const selected = [...choices.values()];
  const items = review ? selected.map(({ item }) => item) : (page?.items ?? []);
  const unavailable = page?.inventoryState;
  const filter = loansFilterCopy(address.locale);

  return (
    <form
      className="min-w-0 text-sm text-foreground wrap-anywhere"
      onSubmit={(event) => {
        event.preventDefault();
        if (review && !changed && !busy && choices.size && isCurrent('copy.list'))
          void download(event.currentTarget, selected);
      }}
    >
      <div
        ref={list}
        tabIndex={-1}
        className="min-w-0 max-h-[48dvh] overflow-y-auto overscroll-contain outline-none sm:max-h-[54dvh]"
      >
        {!review && (
          <>
            {(request.direction || request.dueThrough) && (
              <p className="flex flex-wrap gap-x-3 pb-2 font-medium">
                {request.direction && (
                  <span>{request.direction === 'lent' ? m.library_loans_lent() : m.library_loans_borrowed()}</span>
                )}
                {request.dueThrough && (
                  <span>
                    {filter.dueThrough} {request.dueThrough}
                  </span>
                )}
              </p>
            )}
            {!page && <p role="status">{m.candidate_loading()}</p>}
            {unavailable && (
              <p role="alert">
                {unavailable === 'expired'
                  ? filter.expired
                  : unavailable === 'forbidden'
                    ? m.library_loans_forbidden()
                    : m.library_loans_unavailable()}
              </p>
            )}
            {unavailable === 'unavailable' && (
              <Button type="button" className="ui-control" variant="outline" onClick={() => read([...pages])}>
                {m.subject_view_retry()}
              </Button>
            )}
            {page && !unavailable && !items.length && <p role="status">{filter.noMatches}</p>}
          </>
        )}
        <ul className="divide-y divide-border border-t border-border">
          {items.map((item) => {
            const { loan } = item;
            const choice = choices.get(loan.id);
            const { title, holding } = loanTitle(item);
            const eligible = !!loanCalendarDate(loan);
            const stale = changed?.has(loan.id);
            const renewed = changed?.get(loan.id);
            return (
              <li key={loan.id} className="min-w-0 py-1 pe-2">
                <label className="flex min-h-11 items-start gap-3 py-1">
                  <input
                    type="checkbox"
                    checked={!!choice}
                    className="mt-1 size-4 shrink-0 accent-primary"
                    disabled={busy || !eligible || (!choice && choices.size >= calendarLimit)}
                    onChange={(event) => update(item, event.currentTarget.checked ? eventTitle(item) : undefined)}
                  />
                  <span className="grid min-w-0 flex-1 gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <span className="grid min-w-0 gap-0.5">
                      <strong>
                        <bdi>{title.text}</bdi>
                      </strong>
                      {holding?.note && <span className="line-clamp-2">{holding.note}</span>}
                      {holding?.location && (!review || !holding.note) && (
                        <span className="line-clamp-1 text-muted-foreground">{holding.location}</span>
                      )}
                    </span>
                    <span className="flex flex-wrap items-baseline gap-x-2 tabular-nums sm:flex-col sm:items-end">
                      <strong>{eligible ? loan.dueOn : m.library_loans_undated()}</strong>
                      <span>{loan.direction === 'lent' ? m.library_loans_lent() : m.library_loans_borrowed()}</span>
                      <span className="text-muted-foreground">{eventRef(loan.id)}</span>
                    </span>
                  </span>
                </label>
                <div className="ms-7">
                  <LoanReferences loan={loan} />
                  {stale && (
                    <p className="font-medium text-destructive">
                      {copy.changed}{' '}
                      {renewed && (
                        <span>
                          {loan.dueOn} → {renewed}
                        </span>
                      )}
                    </p>
                  )}
                  {review && choice && !stale && (
                    <label className="mt-1 grid gap-1">
                      <span className="text-xs font-medium">
                        {m.library_loans_calendar_title()} <span className="sr-only">{eventRef(loan.id)}</span>
                      </span>
                      <Input
                        required
                        maxLength={120}
                        pattern=".*\S.*"
                        value={choice.title}
                        disabled={busy}
                        onChange={(event) => update(item, event.currentTarget.value)}
                      />
                    </label>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!review &&
          page &&
          (unavailable && request.cursor ? (
            <Button type="button" variant="outline" className="ui-control" onClick={() => read(firstCursorPage())}>
              {m.library_collections_first_page()}
            </Button>
          ) : (
            <VisitedPageNavigation
              section={copy.calendar}
              locale={address.locale}
              busy={busy}
              {...cursorPageNavigation(pages, page.next, read)}
            />
          ))}
      </div>
      <div className="space-y-2 border-t border-border pt-3">
        {message && <p role="status">{message}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span role="status" className="me-auto tabular-nums">
            {copy.selected} · {choices.size}
          </span>
          {changed ? (
            <Button
              type="button"
              className="ui-control"
              onClick={() => {
                const retained = new Map(choices);
                for (const id of changed.keys()) retained.delete(id);
                setChoices(retained);
                reset();
                setReview(false);
                read(firstCursorPage());
              }}
            >
              {m.library_loans_refresh()}
            </Button>
          ) : review ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={busy}
                onClick={() => {
                  setReview(false);
                  reset();
                }}
              >
                {m.library_loans_back()}
              </Button>
              <Button type="submit" className="ui-control" aria-disabled={busy} disabled={!choices.size}>
                {copy.download}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              className="ui-control"
              disabled={!choices.size || !page}
              onClick={() => setReview(true)}
            >
              {copy.review}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
