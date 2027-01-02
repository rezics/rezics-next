import { VisitedPageNavigation } from '../search/visited-page-navigation';
import type { PageTrail, PageMove } from '../search/visited-pages';
import { LoanCounter } from './loan-counter';
import { loanCounterCopy } from './loan-counter-copy';
import { LoanCalendar } from './loan-calendar';
import { LoanPlan } from './loan-plan';
import { ResultEmptyState } from '../search/result-empty-state';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { Exposure } from '../kernel/exposure';
import { useLoansAfterSave, type LoanRecheck } from './loans-after-save';
import { LoanEvent } from './loan-calendar-download';
import { loanCalendarDate } from './loan-calendar-export';
import { LoanReceipt, type RecordedLoan } from './loan-receipt';
import type { LoansPageData } from './loans-read';
import { loanAddressId, loansFirstSearch, loansReadQuery, sameLoansAddress, type LoansAddress } from './loans-query';
import { loansFilterCopy } from './loans-filter-copy';
import { loanVoidCopy } from './loans-void-copy';
import type { LoansOrigin } from './loan-intent';
import { LoanControls } from './loan-controls';
import {
  LoanFacts,
  LoanIdentity,
  LoanReferences,
  loanPeers,
  loanButton,
  loanQuiet,
  type LoanItem,
} from './loan-reading';
export type { LoansOrigin } from './loan-intent';

type Selection = { item: LoanItem; expanded: boolean; trigger: HTMLButtonElement };

export function LoansPage({
  pages,
  page: initial,
  carried,
  recheck,
  address,
  originating,
  onRefresh,
  refreshing: loading = false,
}: {
  page: LoansPageData;
  carried?: RecordedLoan | undefined;
  recheck?: LoanRecheck;
  address: LoansAddress;
  originating: LoansOrigin;
  onRefresh: () => void;
  refreshing?: boolean;
  pages?: { trail: PageTrail; stage: (target: string | undefined, move: PageMove) => string | undefined };
}) {
  const router = useRouter();
  const navigate = useNavigate();
  const { page, items, receipts, pending, remember, retry } = useLoansAfterSave(initial, originating, recheck, carried);
  const refreshing = loading || !!pending;
  const [source, setSource] = useState({ initial, address, guard: originating.isCurrent });
  const [selected, setSelected] = useState<Selection | null>(null);
  const [invalidCopies, setInvalidCopies] = useState<ReadonlySet<string>>(() => new Set());
  const invalidateHolding = useCallback(({ copy }: LoanItem) => {
    setInvalidCopies((previous) => (previous.has(copy.id) ? previous : new Set(previous).add(copy.id)));
  }, []);
  const [counter, setCounter] = useState(false);
  const counterTrigger = useRef<HTMLButtonElement>(null);
  const restoreCounter = useRef<LoansPageData | null>(null);
  useLayoutEffect(() => {
    if (counter || refreshing || !restoreCounter.current || restoreCounter.current === page) return;
    restoreCounter.current = null;
    const active = document.activeElement;
    if (active === document.body || active === counterTrigger.current?.closest('main'))
      (counterTrigger.current ?? listHeading.current)?.focus();
  }, [counter, refreshing, page]);
  const [locked, setLocked] = useState(false);
  const listId = useId();
  const listHeading = useRef<HTMLHeadingElement>(null);
  const returnId = useLocation({
    select: ({ state }) => ('loanReviewId' in state ? loanAddressId(state.loanReviewId) : undefined),
  });
  const returnTrigger = useRef<HTMLButtonElement>(null);
  const pendingReturn = useRef(returnId);
  // The loader can replace a cached row after we have already focused its Review button.
  const trackReturnTrigger = useCallback(
    (button: HTMLButtonElement | null) => {
      const previous = returnTrigger.current;
      if (!button && previous && previous.ownerDocument.activeElement === previous) pendingReturn.current = returnId;
      returnTrigger.current = button;
    },
    [returnId],
  );
  const refreshFocus = useRef<{
    trigger: HTMLButtonElement;
    page: LoansPageData;
    address: LoansAddress;
    moved: boolean;
    review?: HTMLButtonElement | undefined;
  } | null>(null);
  const current = originating.isCurrent();
  if (
    source.initial !== initial ||
    !sameLoansAddress(source.address, address) ||
    source.guard !== originating.isCurrent
  ) {
    setCounter(false);
    setSource({ initial, address, guard: originating.isCurrent });
    setInvalidCopies(new Set());
    setSelected(null);
    setLocked(false);
  }
  if (counter && !originating.isCurrent('copy.list')) setCounter(false);
  if (selected && (!current || !items.some((item) => item.loan.id === selected.item.loan.id))) {
    setSelected(null);
    setLocked(false);
  }
  // Router state only identifies a focus target on this visit. It cannot fetch or reopen a loan.
  useLayoutEffect(() => {
    const target = pendingReturn.current;
    pendingReturn.current = undefined;
    if (!target || target !== returnId || page.inventoryState || !originating.isCurrent('copy.list')) return;
    const trigger = returnTrigger.current;
    const destination = trigger ?? listHeading.current;
    if (!destination || destination.closest('[hidden]')) return;
    const doc = destination.ownerDocument;
    // Route loading may already have focused the shell before the rows arrive.
    const active = doc.activeElement;
    if (active !== doc.body && active !== doc.documentElement && active !== destination.closest('main')) return;
    destination.focus();
    trigger?.closest('li')?.scrollIntoView({ block: 'nearest' });
  }, [originating, page, returnId]);
  useEffect(() => {
    const trackFocus = (event: FocusEvent) => {
      const pending = refreshFocus.current;
      if (!pending || event.target === document.body || event.target === document.documentElement) return;
      if (event.target !== pending.trigger) pending.moved = true;
    };
    document.addEventListener('focusin', trackFocus);
    return () => document.removeEventListener('focusin', trackFocus);
  }, []);
  useLayoutEffect(() => {
    const pending = refreshFocus.current;
    if (!pending) return;
    if (!sameLoansAddress(pending.address, address) || !originating.isCurrent('copy.list')) {
      refreshFocus.current = null;
      return;
    }
    if (pending.page === page) return;
    refreshFocus.current = null;
    if (pending.moved) return;
    if (pending.review?.isConnected) pending.review.focus();
    else listHeading.current?.focus();
  }, [address, originating, page]);
  const refreshCurrent = (trigger: HTMLButtonElement, reason?: 'holding') => {
    if (!originating.isCurrent('copy.list')) return;
    if (address.cursor && receipts.size) {
      void navigate({ to: '/library/loans', search: loansFirstSearch(address) });
      return;
    }
    const review = reason === 'holding' ? selected?.trigger : undefined;
    refreshFocus.current = { trigger, page, address, moved: false, review };
    onRefresh();
  };
  const select = (item: LoanItem, trigger: HTMLButtonElement) => {
    if (!originating.isCurrent() || ((locked || refreshing) && selected?.item.loan.id !== item.loan.id)) return;
    setSelected({ item, expanded: true, trigger });
  };
  const close = () => {
    if (!originating.isCurrent() || !selected) return;
    setSelected({ ...selected, expanded: false });
  };
  useLayoutEffect(() => {
    if (!selected || selected.expanded) return;
    // Once the panel collapses, bring the binding and the result back alongside the trigger.
    selected.trigger.closest('li')?.scrollIntoView({ block: 'center' });
    selected.trigger.focus();
  }, [selected]);
  const lockChanged = useCallback((value: boolean) => setLocked(value), []);
  const emptyList = !page.items.length && !address.direction && !address.dueThrough && !address.cursor && !page.next;
  const empty =
    page.inventoryState === 'forbidden'
      ? m.library_loans_forbidden()
      : page.inventoryState === 'expired'
        ? loansFilterCopy(address.locale).expired
        : page.inventoryState === 'unavailable'
          ? m.library_loans_unavailable()
          : page.items.length
            ? null
            : address.cursor || page.next
              ? m.library_loans_page_empty()
              : address.direction || address.dueThrough
                ? loansFilterCopy(address.locale).noMatches
                : address.filter === 'history'
                  ? loanVoidCopy(address.locale).historyEmpty
                  : m.library_loans_empty();
  const canCreate =
    address.filter === 'open' &&
    !page.inventoryState &&
    current &&
    originating.isCurrent('copy.get') &&
    originating.isCurrent('copy.create');
  const firstSearch = loansFirstSearch(address);
  const pageLocation = (target: string | undefined) => ({
    to: '/library/loans' as const,
    search: target === undefined ? firstSearch : { ...firstSearch, cursor: target },
  });
  const canOpenCopy = () => originating.isCurrent('copy.list') && originating.isCurrent('copy.get');
  const peers = loanPeers(items);
  const copyLinksAllowed = !page.inventoryState && canOpenCopy();
  const cursor = receipts.size ? null : address.cursor;
  const initialReview = useRef(carried?.focus ? carried.saved.loan.id : undefined);
  const carriedButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = carriedButton.current;
    const item = items.find((candidate) => candidate.loan.id === initialReview.current);
    initialReview.current = undefined;
    if (button && item && current) setSelected({ item, expanded: true, trigger: button });
  }, [current, items]);
  const copyReturnSearch = {
    loanFilter: address.filter,
    ...(address.direction ? { loanDirection: address.direction } : {}),
    ...(address.dueThrough ? { loanDueThrough: address.dueThrough } : {}),
    ...(cursor ? { loanCursor: cursor } : {}),
  };
  const guardCopyLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!canOpenCopy()) event.preventDefault();
  };
  if (counter && originating.isCurrent('copy.list')) {
    return (
      <Exposure operation="copy.list">
        <LoanCounter
          origin={originating}
          locale={address.locale}
          onClose={() => {
            setCounter(false);
            restoreCounter.current = page;
            if (address.cursor) void navigate({ to: '/library/loans', search: firstSearch });
            else onRefresh();
          }}
        />
      </Exposure>
    );
  }
  return (
    <div className="@container/loans min-w-0 max-w-5xl space-y-2 sm:space-y-4 text-foreground [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-center gap-2">
        <div className="me-auto">
          <PageHeading>{m.library_loans_heading()}</PageHeading>
        </div>
        {address.filter === 'open' && !page.inventoryState && !!page.items.length && originating.viewer && current && (
          <Exposure operation="copy.list">
            <LoanCalendar
              address={receipts.size ? { ...address, cursor: null } : address}
              origin={originating}
              disabled={locked || refreshing}
            />
          </Exposure>
        )}
        <Link to="/library/copies" className={canCreate ? loanButton : loanQuiet} preload={false}>
          {canCreate ? m.library_loans_create() : m.library_loans_copies()}
        </Link>
      </header>
      <Exposure operation="copy.list">
        <nav
          className="flex flex-wrap gap-5 border-b border-border text-sm font-medium"
          aria-label={m.library_loans_heading()}
        >
          <Link
            to="/library/loans"
            search={loansFirstSearch(address, 'open')}
            activeOptions={{ exact: true }}
            aria-current={address.filter === 'open' ? 'page' : undefined}
            className="ui-control inline-flex items-center border-b-2 border-transparent text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground"
            onClick={(event) => {
              if (!originating.isCurrent('copy.list')) event.preventDefault();
            }}
          >
            {m.library_loans_filter_open()}
          </Link>
          <Link
            to="/library/loans"
            search={loansFirstSearch(address, 'history')}
            activeOptions={{ exact: true }}
            aria-current={address.filter === 'history' ? 'page' : undefined}
            className="ui-control inline-flex items-center border-b-2 border-transparent text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground"
            onClick={(event) => {
              if (!originating.isCurrent('copy.list')) event.preventDefault();
            }}
          >
            {m.library_loans_filter_history()}
          </Link>
          {address.filter === 'open' && page.boundary && (
            <span className="ms-auto self-center text-xs font-normal text-muted-foreground tabular-nums">
              {loansFilterCopy(address.locale).today} <time dateTime={page.boundary.today}>{page.boundary.today}</time>{' '}
              UTC
            </span>
          )}
        </nav>
        {page.inventoryState !== 'forbidden' && !emptyList ? (
          <LoanPlan
            key={JSON.stringify(firstSearch)}
            address={address}
            today={page.boundary?.today}
            isCurrent={() => !locked && originating.isCurrent('copy.list')}
          >
            {address.filter === 'open' && originating.viewer && (
              <Button
                type="button"
                className="ui-control-sm"
                variant="outline"
                size="sm"
                ref={counterTrigger}
                disabled={locked || refreshing || !current}
                onClick={() => {
                  if (locked || !originating.isCurrent('copy.list')) return;
                  setSelected(null);
                  setCounter(true);
                }}
              >
                {loanCounterCopy(address.locale).find}
              </Button>
            )}
          </LoanPlan>
        ) : null}
      </Exposure>
      <h2
        ref={listHeading}
        tabIndex={-1}
        className="sr-only focus:not-sr-only focus:font-medium focus:outline-2 focus:outline-ring"
      >
        {address.filter === 'history' ? m.library_loans_filter_history() : m.library_loans_open()}
      </h2>
      {canCreate && emptyList && !receipts.size ? (
        <p className="text-sm text-muted-foreground">{m.library_loans_select_copy()}</p>
      ) : null}
      {pending && <p role="status">{m.library_sort_preparing()}</p>}
      {empty && (!receipts.size || page.inventoryState) ? (
        page.inventoryState ? (
          <p role="status">{empty}</p>
        ) : (
          <ResultEmptyState locale={address.locale} title={empty} />
        )
      ) : null}
      {address.cursor && (page.inventoryState === 'expired' || page.inventoryState === 'unavailable') && (
        <Link
          to="/library/loans"
          search={firstSearch}
          className={loanQuiet}
          preload={false}
          onClick={(event) => {
            if (!originating.isCurrent('copy.list')) event.preventDefault();
          }}
        >
          {m.library_collections_first_page()}
        </Link>
      )}
      {page.inventoryState === 'unavailable' ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={!current || refreshing}
          onClick={(event) => (receipts.size ? retry() : refreshCurrent(event.currentTarget))}
        >
          {m.library_loans_refresh()}
        </Button>
      ) : null}
      {items.length ? (
        <ul role="list" className="m-0 min-w-0 list-none divide-y divide-border border-y border-border p-0">
          {items.map((item, index) => {
            const receipt = receipts.get(item.loan.id);
            const observed = receipt && item !== receipt.previous && item.loan.revision >= receipt.saved.loan.revision;
            const same = receipt && item.loan.revision === receipt.saved.loan.revision;
            const reviewLabel = receipt ? loansFilterCopy(address.locale).viewReceipt : m.library_loans_inspect();
            const chosen = selected?.item.loan.id === item.loan.id;
            const expanded = chosen && selected.expanded;
            const identityId = `${listId}-identity-${index}`;
            const factsId = `${listId}-facts-${index}`;
            return (
              <li key={item.loan.id} className="group/loan min-w-0 space-y-1 py-3 sm:py-4">
                <div className="grid min-w-0 items-start gap-1 @min-[44rem]/loans:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_9rem] @min-[44rem]/loans:gap-5">
                  {invalidCopies.has(item.copy.id) ? (
                    <LoanReferences loan={item.loan} id={identityId} />
                  ) : (
                    <LoanIdentity
                      item={item}
                      peers={peers.get(item.loan.id)}
                      reviewed={!receipt && expanded && originating.isCurrent('copy.get')}
                      id={identityId}
                    />
                  )}
                  <div id={factsId} className={expanded && receipt && (!observed || same) ? 'hidden' : 'min-w-0'}>
                    <LoanFacts
                      loan={receipt && !observed ? receipt.saved.loan : item.loan}
                      today={receipt && !observed ? receipt.saved.boundary.today : (page.boundary?.today ?? null)}
                      summary={!!receipt && (!observed || !!same)}
                    />
                  </div>
                  <div className="flex min-w-0 flex-wrap gap-2 @min-[44rem]/loans:col-start-3 @min-[44rem]/loans:justify-end">
                    {copyLinksAllowed && item.copy.state === 'available' && item.copy.id === item.loan.copyId ? (
                      <Exposure operation="copy.get">
                        <Link
                          to="/library/copies/$id"
                          params={{ id: item.loan.copyId }}
                          search={copyReturnSearch}
                          preload={false}
                          className="ui-control-sm inline-flex items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                          onClick={guardCopyLink}
                          onAuxClick={guardCopyLink}
                          onContextMenu={guardCopyLink}
                        >
                          {m.library_copy_open_exact()}
                        </Link>
                      </Exposure>
                    ) : null}
                  </div>
                </div>
                <Button
                  size="sm"
                  ref={
                    initialReview.current === item.loan.id
                      ? carriedButton
                      : returnId === item.loan.id
                        ? trackReturnTrigger
                        : undefined
                  }
                  type="button"
                  variant={expanded ? 'secondary' : 'outline'}
                  className="ui-control-sm"
                  aria-expanded={expanded}
                  aria-describedby={receipt ? `${identityId} ${factsId}` : identityId}
                  aria-controls={chosen ? listId : undefined}
                  disabled={!current || ((locked || refreshing) && !chosen)}
                  onClick={(event) => (expanded ? close() : select(item, event.currentTarget))}
                >
                  {reviewLabel}
                </Button>
                {chosen ? (
                  <SelectedLoan
                    panelId={listId}
                    receipt={receipt}
                    onSaved={remember}
                    reviewLabel={reviewLabel}
                    address={address}
                    restart={!!address.cursor && receipts.size > 0}
                    item={item}
                    expanded={selected.expanded}
                    onClose={close}
                    originating={originating}
                    today={page.boundary?.today ?? null}
                    onRefresh={refreshCurrent}
                    refreshing={refreshing}
                    onInvalidHolding={invalidateHolding}
                    onLockChange={lockChanged}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {!page.inventoryState && !pending && (page.next || address.cursor) ? (
        <div className="flex flex-wrap gap-3">
          <VisitedPageNavigation
            section={m.library_loans_heading()}
            current={address.cursor ?? undefined}
            offered={page.next}
            trail={pages?.trail}
            busy={locked || refreshing}
            locale={address.locale}
            href={(target) => router.buildLocation(pageLocation(target)).publicHref}
            onMove={(_, target, move) => {
              if (!originating.isCurrent('copy.list')) return;
              const loanVisit = pages?.stage(target, move);
              void navigate({ ...pageLocation(target), state: (previous) => ({ ...previous, loanVisit }) });
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function SelectedLoan({
  panelId,
  receipt,
  onSaved,
  reviewLabel,
  restart,
  address,
  item,
  expanded,
  onClose,
  originating,
  today,
  onRefresh,
  refreshing,
  onInvalidHolding,
  onLockChange,
}: {
  panelId: string;
  receipt: RecordedLoan | undefined;
  onSaved: (recorded: RecordedLoan) => void;
  reviewLabel: string;
  restart: boolean;
  address: LoansAddress;
  item: LoanItem;
  expanded: boolean;
  onClose: () => void;
  originating: LoansOrigin;
  today: string | null;
  onRefresh: (trigger: HTMLButtonElement, reason?: 'holding') => void;
  onInvalidHolding: (item: LoanItem) => void;
  onLockChange: (locked: boolean) => void;
  refreshing: boolean;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const guardLoanLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!originating.isCurrent('copy.list')) event.preventDefault();
  };
  useLayoutEffect(() => {
    if (!expanded) return;
    const target =
      heading.current?.closest('section')?.querySelector<HTMLElement>('[data-slot="loan-receipt"] [role="status"]') ??
      heading.current;
    target?.focus();
    target?.scrollIntoView({ block: 'center' });
  }, [expanded]);
  return (
    <section
      id={panelId}
      hidden={!expanded}
      aria-busy={refreshing}
      aria-labelledby={id}
      className="min-w-0 space-y-4 border-t border-border pt-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h3
          id={id}
          ref={heading}
          tabIndex={-1}
          className={receipt ? 'sr-only' : 'font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring'}
        >
          {reviewLabel}
        </h3>
        <div className="flex flex-wrap items-center gap-4">
          {loanAddressId(item.loan.id) && originating.isCurrent('copy.list') ? (
            <Link
              to="/library/loans/$id"
              params={{ id: item.loan.id }}
              search={loansReadQuery(restart ? { ...address, cursor: null } : address)}
              preload={false}
              className="ui-control inline-flex items-center text-sm text-primary underline underline-offset-4"
              onClick={guardLoanLink}
              onAuxClick={guardLoanLink}
              onContextMenu={guardLoanLink}
            >
              {m.library_loan_exact_heading()}
            </Link>
          ) : null}
          <Button type="button" variant="outline" className="ui-control" onClick={onClose}>
            {m.library_loans_close()}
          </Button>
        </div>
      </header>
      {receipt && <LoanReceipt recorded={receipt} />}
      {receipt && receipt.previous === item && !refreshing && loanCalendarDate(receipt.saved.loan) && (
        <LoanEvent item={{ ...item, loan: receipt.saved.loan }} origin={originating} disabled={false} />
      )}
      {(!receipt || (receipt.previous !== item && item.loan.revision >= receipt.saved.loan.revision)) && (
        <LoanControls
          visible={expanded}
          hasReceipt={receipt?.saved.loan.revision === item.loan.revision}
          restart={restart}
          cutoff={address.dueThrough}
          onSaved={onSaved}
          item={item}
          today={today}
          originating={originating}
          onRefresh={onRefresh}
          disabled={refreshing}
          onInvalidHolding={onInvalidHolding}
          onLockChange={onLockChange}
        />
      )}
    </section>
  );
}
