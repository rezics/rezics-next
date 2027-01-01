import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { LoanReceipt, type RecordedLoan } from './loan-receipt';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { LoanControls } from './loan-controls';
import { loanCounterCopy } from './loan-counter-copy';
import type { LoansOrigin } from './loan-intent';
import { LoanFacts, LoanIdentity, LoanReferences, loanPeers, type LoanItem } from './loan-reading';
import { loansFilterCopy } from './loans-filter-copy';
import { loansReadQuery, sameLoansAddress, type LoansAddress } from './loans-query';
import type { ExactLoanResult, LoansPageData } from './loans-read';

type Visit = { origin: LoansOrigin; locale: string };
const limit = 20;

function normalized(name: string, locale: string) {
  return name.normalize().trim().replace(/\s+/gu, ' ').toLocaleLowerCase(locale);
}

function matches({ loan }: LoanItem, query: string, locale: string) {
  if (!query) return true;
  const person = loan.counterparty;
  const name = person.kind === 'name' ? person.name : person.state === 'available' ? person.displayName : undefined;
  return !!name && normalized(name, locale).includes(query);
}

/** A name narrows one window. Only loan IDs carry a choice across windows. */
export function LoanCounter({ origin, locale, onClose }: Visit & { onClose: () => void }) {
  const { viewer, isCurrent } = origin;
  const copy = loanCounterCopy(locale);
  const [query, setQuery] = useState('');
  const [request, setRequest] = useState<LoansAddress>({ locale, filter: 'open', cursor: null });
  const [pages, setPages] = useState(() => firstCursorPage(request.cursor ?? undefined));
  const [page, setPage] = useState<LoansPageData>();
  const [kept, setKept] = useState(new Map<string, LoanItem>());
  const [review, setReview] = useState(false);
  const [selected, setSelected] = useState<LoanItem>();
  const [denied, setDenied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const deny = useCallback(() => {
    setDenied(true);
    setSelected(undefined);
    setKept(new Map());
    setPage(undefined);
    setQuery('');
  }, []);
  useLayoutEffect(() => {
    if (!selected) (review || denied ? heading.current : field.current)?.focus();
  }, [review, selected, denied, request]);

  useEffect(() => {
    if (review || denied) return;
    const controller = new AbortController();
    const { signal } = controller;
    const active = () => !signal.aborted && isCurrent('copy.list');
    void (async () => {
      try {
        const { readLoansCurrent } = await import('./loans-actions');
        if (!active()) return;
        const result = await readLoansCurrent({ data: loansReadQuery(request), signal });
        if (!active()) return;
        const next = result.page;
        if (!viewer || result.sessionSubject !== viewer || !next.signedIn || next.inventoryState === 'forbidden') {
          deny();
          return;
        }
        if (
          !sameLoansAddress(request, result.requested) ||
          next.filter !== 'open' ||
          next.direction ||
          next.dueThrough ||
          next.requestedCursor !== request.cursor
        )
          throw new Error('Unexpected loan window');
        setPage(next);
      } catch {
        if (active())
          setPage({
            ...request,
            signedIn: true,
            requestedCursor: request.cursor,
            items: [],
            next: null,
            boundary: null,
            inventoryState: 'unavailable',
          });
      }
    })();
    return () => controller.abort();
  }, [request, viewer, isCurrent, review, denied, deny]);

  const read = (next: CursorPage[]) => {
    const cursor = next.at(-1)?.cursor ?? null;
    if (!isCurrent('copy.list')) return;
    setPages(next);
    setPage(undefined);
    setRequest({ ...request, cursor });
    setReview(false);
  };
  const toggle = (item: LoanItem) => {
    if (!isCurrent('copy.list')) return;
    const next = new Map(kept);
    if (!next.delete(item.loan.id) && next.size < limit) next.set(item.loan.id, item);
    setKept(next);
    if (!next.size && review) read(firstCursorPage());
    else if (review) heading.current?.focus();
  };

  if (selected)
    return (
      <CounterReview
        onDenied={deny}
        original={selected}
        origin={origin}
        locale={locale}
        onBack={(current) => {
          if (current) setKept(new Map(kept).set(current.loan.id, current));
          else toggle(selected);
          setSelected(undefined);
        }}
      />
    );
  const term = normalized(query, locale);
  const items = review ? [...kept.values()] : (page?.items.filter((item) => matches(item, term, locale)) ?? []);
  const peers = loanPeers(items);
  const unavailable = page?.inventoryState;
  return (
    <div className="@container/loans min-w-0 max-w-5xl space-y-3 text-foreground [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <PageHeading ref={heading} tabIndex={-1}>
          {review ? copy.review : copy.find}
        </PageHeading>
        <Button variant="outline" className="ui-control" onClick={onClose}>
          {m.library_loans_close()}
        </Button>
      </header>
      {denied ? (
        <p role="alert">{m.library_loans_forbidden()}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{review ? copy.hint : copy.scope}</p>
          {review ? (
            <Button variant="outline" className="ui-control" onClick={() => read(firstCursorPage())}>
              {copy.find}
            </Button>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 max-w-lg basis-52 grow space-y-1 text-sm font-medium">
                  <span>{copy.name}</span>
                  <Input
                    ref={field}
                    type="search"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={600}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <Button className="ui-control" disabled={!kept.size} onClick={() => setReview(true)}>
                  {copy.review} · {kept.size}/{limit}
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {!page ? (
                  <p role="status">{m.candidate_loading()}</p>
                ) : unavailable ? (
                  <p role="alert">
                    {unavailable === 'expired' ? loansFilterCopy(locale).expired : m.library_loans_unavailable()}
                  </p>
                ) : (
                  <p role="status" className="me-auto">
                    {copy.matches} · {items.length}
                  </p>
                )}
                {unavailable === 'unavailable' && (
                  <Button className="ui-control" variant="outline" onClick={() => read([...pages])}>
                    {m.subject_view_retry()}
                  </Button>
                )}
                {page &&
                  (unavailable && request.cursor ? (
                    <Button className="ui-control" variant="outline" onClick={() => read(firstCursorPage())}>
                      {m.library_collections_first_page()}
                    </Button>
                  ) : (
                    <VisitedPageNavigation
                      section={copy.find}
                      locale={locale}
                      {...cursorPageNavigation(pages, page.next, read)}
                    />
                  ))}
              </div>
            </>
          )}
          <ul className="divide-y divide-border border-y border-border">
            {items.map((item, index) => {
              const key = item.loan.id;
              const checked = kept.has(key);
              const row = id + '-' + index;
              return (
                <li
                  key={key}
                  className="grid min-w-0 items-start gap-2 py-3 @min-[44rem]/loans:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_10rem] @min-[44rem]/loans:gap-5"
                >
                  <LoanIdentity item={item} id={row} peers={peers.get(key)} exact />
                  <div id={row + '-facts'}>
                    <LoanFacts loan={item.loan} today={review ? null : (page?.boundary?.today ?? null)} />
                  </div>
                  <div className="flex flex-wrap gap-2 @min-[44rem]/loans:justify-end">
                    {review && (
                      <Button
                        className="ui-control"
                        aria-describedby={row + ' ' + row + '-facts'}
                        onClick={() => isCurrent('copy.list') && setSelected(item)}
                      >
                        {m.library_loans_inspect()}
                      </Button>
                    )}
                    <Button
                      className="ui-control"
                      variant={checked ? 'secondary' : 'outline'}
                      aria-describedby={row + ' ' + row + '-facts'}
                      disabled={!checked && kept.size >= limit}
                      onClick={() => toggle(item)}
                    >
                      {checked ? copy.remove : copy.keep}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function CounterReview({
  original,
  origin,
  locale,
  onBack,
  onDenied,
}: Visit & { onDenied: () => void; original: LoanItem; onBack: (current?: LoanItem) => void }) {
  const { isCurrent, viewer } = origin;
  const copy = loanCounterCopy(locale);
  const [result, setResult] = useState<ExactLoanResult>();
  const [version, setVersion] = useState(0);
  const [locked, setLocked] = useState(false);
  const [recorded, setRecorded] = useState<RecordedLoan>();
  useVisibleRead(recorded, recorded ? 0 : null, () => {
    if (isCurrent('copy.list')) setVersion((current) => current + 1);
  });
  const [invalid, setInvalid] = useState(false);
  const invalidate = useCallback(() => setInvalid(true), []);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (!recorded) heading.current?.focus();
  }, [version, recorded]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const active = () => !signal.aborted && isCurrent('copy.list');
    const id = original.loan.id;
    void (async () => {
      try {
        const { readExactLoanCurrent } = await import('./loans-actions');
        if (!active()) return;
        const value = await readExactLoanCurrent({ data: { id }, signal });
        if (!active()) return;
        const next = value.result;
        if (!viewer || value.sessionSubject !== viewer) {
          onDenied();
          return;
        }
        if (
          value.id !== id ||
          value.locale !== locale ||
          (next.state === 'ready' && (next.item.loan.id !== id || next.item.loan.copyId !== original.loan.copyId))
        ) {
          setResult({ state: 'forbidden' });
          return;
        }
        if (next.state === 'closed') return onDenied();
        setResult(next);
      } catch {
        if (active()) setResult({ state: 'unavailable' });
      }
    })();
    return () => controller.abort();
  }, [original, viewer, locale, isCurrent, version, onDenied]);
  const refresh = () => {
    setInvalid(false);
    setResult(undefined);
    setVersion(version + 1);
  };
  const item = result?.state === 'ready' ? result.item : undefined;
  const stale = recorded && item && item.loan.revision < recorded.saved.loan.revision;
  const same = recorded && item?.loan.revision === recorded.saved.loan.revision;
  const closed = item?.loan.state === 'returned' || item?.loan.state === 'voided';
  const changed =
    item && (original.loan.revision !== item.loan.revision || original.copy.revision !== item.copy.revision);
  return (
    <div className="group/loan min-w-0 max-w-4xl space-y-4 [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <PageHeading ref={heading} tabIndex={-1}>
          {m.library_loans_inspect()}
        </PageHeading>
        <Button
          variant="outline"
          className="ui-control"
          disabled={locked}
          onClick={() =>
            onBack(recorded || closed || invalid || result?.state === 'forbidden' ? undefined : (item ?? original))
          }
        >
          {copy.review}
        </Button>
      </header>
      {recorded && result?.state !== 'forbidden' && (
        <LoanReceipt recorded={recorded} item={item ?? (!result ? recorded.previous : undefined)} />
      )}
      {!result ? (
        <p role="status">{m.library_loan_exact_loading()}</p>
      ) : result.state === 'ready' && item && !stale ? (
        <>
          {!same && (
            <div className="space-y-3 border-y border-border py-4 group-has-[[data-slot=loan-command-form]]/loan:hidden">
              {closed ? (
                <p role="status">{copy.closed}</p>
              ) : changed ? (
                <p role="status" className="font-medium">
                  {copy.changed}{' '}
                  {original.loan.dueOn !== item.loan.dueOn && (
                    <span className="mt-1 block tabular-nums">
                      {original.loan.dueOn ?? m.library_loans_undated()} →{' '}
                      {item.loan.dueOn ?? m.library_loans_undated()}
                    </span>
                  )}
                </p>
              ) : null}
              {invalid ? (
                <LoanReferences loan={item.loan} />
              ) : (
                <LoanIdentity item={item} exact reviewed={!closed && isCurrent('copy.get')} />
              )}
              <LoanFacts loan={item.loan} today={result.boundary.today} />
            </div>
          )}
          {!closed && !recorded && (
            <LoanControls
              key={version}
              item={item}
              today={result.boundary.today}
              originating={origin}
              returnOnly
              onLockChange={setLocked}
              onSaved={(receipt) => {
                setRecorded(receipt);
                setResult(undefined);
              }}
              onInvalidHolding={invalidate}
              onRefresh={refresh}
              exactRefresh
            />
          )}
        </>
      ) : (
        <div className="space-y-3">
          <p role="alert">
            {result.state === 'forbidden' ? m.library_loan_exact_forbidden() : m.library_loans_unavailable()}
          </p>
          <Button className="ui-control" variant="outline" onClick={refresh}>
            {m.subject_view_retry()}
          </Button>
        </div>
      )}
    </div>
  );
}
