import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResultEmptyState } from '../search/result-empty-state';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { GetChoiceField } from '../search/get-choice-field';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { Exposure } from '../kernel/exposure';
import type { LoanSaved, LoansPageData } from './loans-read';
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
import { CalendarDayField } from './calendar-day-field';
export type { LoansOrigin } from './loan-intent';

type Selection = { item: LoanItem; expanded: boolean; trigger: HTMLButtonElement };

export function LoansPage({
  page,
  address,
  originating,
  onRefresh,
  refreshing = false,
}: {
  page: LoansPageData;
  address: LoansAddress;
  originating: LoansOrigin;
  onRefresh: () => void;
  refreshing?: boolean;
}) {
  const [source, setSource] = useState({ page, address, guard: originating.isCurrent });
  const [selected, setSelected] = useState<Selection | null>(null);
  // Only the accepted page owns these results. Never derive new command advice from a receipt.
  const [receipts, setReceipts] = useState<ReadonlyMap<LoanItem, LoanSaved>>(() => new Map());
  const rememberReceipt = useCallback((item: LoanItem, result: LoanSaved) => {
    setReceipts((previous) => (previous.get(item) === result ? previous : new Map(previous).set(item, result)));
  }, []);
  const [invalidCopies, setInvalidCopies] = useState<ReadonlySet<string>>(() => new Set());
  const invalidateHolding = useCallback(({ copy }: LoanItem) => {
    setInvalidCopies((previous) => (previous.has(copy.id) ? previous : new Set(previous).add(copy.id)));
  }, []);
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
  if (source.page !== page || source.address !== address || source.guard !== originating.isCurrent) {
    setSource({ page, address, guard: originating.isCurrent });
    setInvalidCopies(new Set());
    setReceipts(new Map());
    setSelected(null);
    setLocked(false);
  }
  if (!current && (selected || receipts.size)) {
    setReceipts(new Map());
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
    const review = reason === 'holding' ? selected?.trigger : undefined;
    refreshFocus.current = { trigger, page, address, moved: false, review };
    onRefresh();
  };
  const select = (item: LoanItem, trigger: HTMLButtonElement) => {
    if (!originating.isCurrent() || (locked && selected?.item !== item)) return;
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
  const canOpenCopy = () => originating.isCurrent('copy.list') && originating.isCurrent('copy.get');
  const peers = loanPeers(page.items);
  const copyLinksAllowed = !page.inventoryState && canOpenCopy();
  const copyReturnSearch = {
    loanFilter: address.filter,
    ...(address.direction ? { loanDirection: address.direction } : {}),
    ...(address.dueThrough ? { loanDueThrough: address.dueThrough } : {}),
    ...(address.cursor ? { loanCursor: address.cursor } : {}),
  };
  const guardCopyLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!canOpenCopy()) event.preventDefault();
  };
  return (
    <div className="@container/loans min-w-0 max-w-5xl space-y-4 text-foreground [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <PageHeading>{m.library_loans_heading()}</PageHeading>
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
        </nav>
        {page.inventoryState !== 'forbidden' && !emptyList ? (
          <NativeDisclosure
            label={m.library_shelf_filters()}
            open={!!(address.direction || address.dueThrough)}
            className="text-sm"
          >
            <LoanFilterForm
              key={JSON.stringify(firstSearch)}
              address={address}
              isCurrent={() => originating.isCurrent('copy.list')}
            />
          </NativeDisclosure>
        ) : null}
      </Exposure>
      <h2
        ref={listHeading}
        tabIndex={-1}
        className="sr-only focus:not-sr-only focus:font-medium focus:outline-2 focus:outline-ring"
      >
        {address.filter === 'history' ? m.library_loans_filter_history() : m.library_loans_open()}
      </h2>
      {canCreate && emptyList ? <p className="text-sm text-muted-foreground">{m.library_loans_select_copy()}</p> : null}
      {empty ? (
        page.inventoryState ? (
          <p role="status">{empty}</p>
        ) : (
          <ResultEmptyState locale={address.locale} title={empty} />
        )
      ) : null}
      {page.inventoryState === 'unavailable' ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={!current}
          onClick={(event) => refreshCurrent(event.currentTarget)}
        >
          {m.library_loans_refresh()}
        </Button>
      ) : null}
      {!page.inventoryState && page.items.length ? (
        <ul role="list" className="m-0 min-w-0 list-none divide-y divide-border border-y border-border p-0">
          {page.items.map((item, index) => {
            const receipt = receipts.get(item);
            const reviewLabel = receipt ? loansFilterCopy(address.locale).viewReceipt : m.library_loans_inspect();
            const expanded = selected?.item === item && selected.expanded;
            const identityId = `${listId}-identity-${index}`;
            const factsId = `${listId}-facts-${index}`;
            return (
              <li key={item.loan.id} className="group/loan min-w-0 space-y-4 py-4">
                <div className="grid min-w-0 items-start gap-1 @min-[44rem]/loans:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_9rem] @min-[44rem]/loans:gap-5">
                  {invalidCopies.has(item.copy.id) ? (
                    <LoanReferences loan={item.loan} id={identityId} />
                  ) : (
                    <LoanIdentity
                      item={item}
                      peers={peers.get(item.loan.id)}
                      reviewed={expanded && originating.isCurrent('copy.get')}
                      id={identityId}
                    />
                  )}
                  <div
                    id={factsId}
                    className="min-w-0 group-has-[section:not([hidden])>[data-slot=loan-receipt]]/loan:hidden"
                  >
                    <LoanFacts
                      loan={receipt?.loan ?? item.loan}
                      today={receipt?.boundary.today ?? page.boundary?.today ?? null}
                      summary={!!receipt}
                    />
                  </div>
                  <div className="flex min-w-0 flex-wrap gap-2 @min-[44rem]/loans:col-start-3 @min-[44rem]/loans:justify-end">
                    <Button
                      size="sm"
                      ref={returnId === item.loan.id ? trackReturnTrigger : undefined}
                      type="button"
                      variant={expanded ? 'secondary' : 'outline'}
                      className="ui-control-sm"
                      aria-expanded={expanded}
                      aria-describedby={receipt ? `${identityId} ${factsId}` : identityId}
                      aria-controls={selected?.item === item ? listId : undefined}
                      disabled={!current || (locked && selected?.item !== item)}
                      onClick={(event) => (expanded ? close() : select(item, event.currentTarget))}
                    >
                      {reviewLabel}
                    </Button>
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
                {selected?.item === item ? (
                  <SelectedLoan
                    panelId={listId}
                    receipt={receipt}
                    onSaved={rememberReceipt}
                    reviewLabel={reviewLabel}
                    address={address}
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
      {!page.inventoryState && (page.next || address.cursor) ? (
        <nav className="flex flex-wrap gap-3" aria-label={m.library_loans_more()}>
          {address.cursor ? (
            <Link
              to="/library/loans"
              search={firstSearch}
              className={loanQuiet}
              onClick={(event) => {
                if (!originating.isCurrent('copy.list')) event.preventDefault();
              }}
            >
              {m.library_collections_first_page()}
            </Link>
          ) : null}
          {page.next ? (
            <Link
              to="/library/loans"
              search={{ ...firstSearch, cursor: page.next }}
              className={loanQuiet}
              onClick={(event) => {
                if (!originating.isCurrent('copy.list')) event.preventDefault();
              }}
            >
              {m.library_loans_more()}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function LoanFilterForm({ address, isCurrent }: { address: LoansAddress; isCurrent: () => boolean }) {
  const id = useId();
  const [dueThrough, setDueThrough] = useState(address.dueThrough ?? '');
  const current = isCurrent();
  return (
    <form
      method="get"
      action={`/${encodeURIComponent(address.locale)}/library/loans`}
      aria-label={m.collection_filter_apply()}
      className="grid min-w-0 items-end gap-3 @min-[20rem]/loans:grid-cols-2 @min-[44rem]/loans:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
      onSubmit={(event) => {
        if (!isCurrent()) event.preventDefault();
      }}
    >
      {address.filter === 'history' ? <input type="hidden" name="filter" value="history" /> : null}
      <Field className="min-w-0">
        <FieldLabel htmlFor={`${id}-direction`}>{m.library_loans_direction()}</FieldLabel>
        <GetChoiceField
          id={`${id}-direction`}
          name="direction"
          defaultValue={address.direction ?? ''}
          disabled={!current}
          items={[
            { value: '', label: m.library_copy_filter_any() },
            { value: 'borrowed', label: m.library_loans_borrowed() },
            { value: 'lent', label: m.library_loans_lent() },
          ]}
        />
      </Field>
      {address.filter === 'open' ? (
        <CalendarDayField
          id={`${id}-due-through`}
          name="dueThrough"
          label={loansFilterCopy(address.locale).dueThrough}
          value={dueThrough}
          disabled={!current}
          onChange={(value) => {
            if (isCurrent()) setDueThrough(value);
          }}
        />
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2 @max-[44rem]/loans:col-span-full">
        <Button className="ui-control" type="submit" variant="outline" disabled={!current}>
          {m.collection_filter_apply()}
        </Button>
        {address.direction || address.dueThrough ? (
          <Link
            to="/library/loans"
            search={loansFirstSearch({ filter: address.filter })}
            className={loanQuiet}
            onClick={(event) => {
              if (!isCurrent()) event.preventDefault();
            }}
          >
            {m.collection_filter_clear()}
          </Link>
        ) : null}
      </div>
    </form>
  );
}

function SelectedLoan({
  panelId,
  receipt,
  onSaved,
  reviewLabel,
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
  receipt: LoanSaved | undefined;
  onSaved: (item: LoanItem, result: LoanSaved) => void;
  reviewLabel: string;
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
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'center' });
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
          className="font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {reviewLabel}
        </h3>
        <div className="flex flex-wrap items-center gap-4">
          {loanAddressId(item.loan.id) && originating.isCurrent('copy.list') ? (
            <Link
              to="/library/loans/$id"
              params={{ id: item.loan.id }}
              search={loansReadQuery(address)}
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
      <LoanControls
        savedReceipt={receipt}
        onSaved={onSaved}
        item={item}
        today={today}
        originating={originating}
        onRefresh={onRefresh}
        disabled={refreshing}
        onInvalidHolding={onInvalidHolding}
        onLockChange={onLockChange}
      />
    </section>
  );
}
