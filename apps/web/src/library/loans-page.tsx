import { ResultEmptyState } from '../search/result-empty-state';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { Exposure } from '../kernel/exposure';
import type { LoansPageData } from './loans-read';
import { loansFirstSearch, sameLoansAddress, type LoansAddress } from './loans-query';
import { loansFilterCopy } from './loans-filter-copy';
import { loanVoidCopy } from './loans-void-copy';
import type { LoansOrigin } from './loan-intent';
import { LoanControls } from './loan-controls';
import { LoanFacts, LoanIdentity, loanButton, loanQuiet, type LoanItem } from './loan-reading';
import { CalendarDayField } from './calendar-day-field';
export type { LoansOrigin } from './loan-intent';

type Selection = { item: LoanItem; expanded: boolean; trigger: HTMLButtonElement };

export function LoansPage({
  page,
  address,
  originating,
  onRefresh,
}: {
  page: LoansPageData;
  address: LoansAddress;
  originating: LoansOrigin;
  onRefresh: () => void;
}) {
  const [source, setSource] = useState({ page, address, guard: originating.isCurrent });
  const [selected, setSelected] = useState<Selection | null>(null);
  const [locked, setLocked] = useState(false);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const refreshFocus = useRef<{
    trigger: HTMLButtonElement;
    page: LoansPageData;
    address: LoansAddress;
    guard: LoansOrigin['isCurrent'];
    moved: boolean;
  } | null>(null);
  const current = originating.isCurrent();
  if (source.page !== page || source.address !== address || source.guard !== originating.isCurrent) {
    setSource({ page, address, guard: originating.isCurrent });
    setSelected(null);
    setLocked(false);
  }
  if (!current && selected) {
    setSelected(null);
    setLocked(false);
  }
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
    if (
      pending.guard !== originating.isCurrent ||
      !sameLoansAddress(pending.address, address) ||
      !originating.isCurrent('copy.list')
    ) {
      refreshFocus.current = null;
      return;
    }
    if (pending.page === page) return;
    refreshFocus.current = null;
    if (pending.moved) return;
    listHeading.current?.focus();
  }, [address, originating, page]);
  const refreshCurrent = (trigger: HTMLButtonElement) => {
    if (!originating.isCurrent('copy.list')) return;
    refreshFocus.current = { trigger, page, address, guard: originating.isCurrent, moved: false };
    onRefresh();
  };
  const select = (item: LoanItem, trigger: HTMLButtonElement) => {
    if (!originating.isCurrent() || (locked && selected?.item !== item)) return;
    setSelected({ item, expanded: true, trigger });
  };
  const close = () => {
    if (!originating.isCurrent() || !selected) return;
    setSelected({ ...selected, expanded: false });
    selected.trigger.focus();
  };
  const lockChanged = useCallback((value: boolean) => setLocked(value), []);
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
  const firstSearch = loansFirstSearch(address);
  const canOpenCopy = () => originating.isCurrent('copy.list') && originating.isCurrent('copy.get');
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
    <div className="max-w-4xl space-y-6 text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <PageHeading>{m.library_loans_heading()}</PageHeading>
        <Link to="/library/copies" className={loanQuiet}>
          {m.library_loans_copies()}
        </Link>
      </header>
      <Exposure operation="copy.list">
        <nav className="flex flex-wrap gap-3" aria-label={m.library_loans_heading()}>
          <Link
            to="/library/loans"
            search={loansFirstSearch(address, 'open')}
            aria-current={address.filter === 'open' ? 'page' : undefined}
            className={address.filter === 'open' ? loanButton : loanQuiet}
            onClick={(event) => {
              if (!originating.isCurrent('copy.list')) event.preventDefault();
            }}
          >
            {m.library_loans_filter_open()}
          </Link>
          <Link
            to="/library/loans"
            search={loansFirstSearch(address, 'history')}
            aria-current={address.filter === 'history' ? 'page' : undefined}
            className={address.filter === 'history' ? loanButton : loanQuiet}
            onClick={(event) => {
              if (!originating.isCurrent('copy.list')) event.preventDefault();
            }}
          >
            {m.library_loans_filter_history()}
          </Link>
        </nav>
        {page.inventoryState !== 'forbidden' ? (
          <LoanFilterForm
            key={JSON.stringify(firstSearch)}
            address={address}
            isCurrent={() => originating.isCurrent('copy.list')}
          />
        ) : null}
      </Exposure>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          ref={listHeading}
          tabIndex={-1}
          className="font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {address.filter === 'history' ? m.library_loans_filter_history() : m.library_loans_open()}
        </h2>
        {address.filter === 'open' ? (
          <Link to="/library/copies" className={loanQuiet}>
            {m.library_loans_create()}
          </Link>
        ) : null}
      </div>
      {address.filter === 'open' ? (
        <p className="text-sm text-muted-foreground">{m.library_loans_select_copy()}</p>
      ) : null}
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
          className="h-auto min-h-7 max-w-full whitespace-normal"
          disabled={!current}
          onClick={(event) => refreshCurrent(event.currentTarget)}
        >
          {m.library_loans_refresh()}
        </Button>
      ) : null}
      {page.items.length ? (
        <ul className="m-0 list-none space-y-4 p-0">
          {page.items.map((item) => (
            <li key={item.loan.id} className="min-w-0 space-y-4 rounded-xl border border-border p-4 sm:p-5">
              <LoanIdentity item={item} />
              <LoanFacts loan={item.loan} today={page.boundary?.today ?? null} />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-7 max-w-full whitespace-normal"
                  aria-expanded={selected?.item === item && selected.expanded}
                  disabled={!current || (locked && selected?.item !== item)}
                  onClick={(event) => select(item, event.currentTarget)}
                >
                  {m.library_loans_inspect()}
                </Button>
                {copyLinksAllowed && item.copy.state === 'available' && item.copy.id === item.loan.copyId ? (
                  <Exposure operation="copy.get">
                    <Link
                      to="/library/copies/$id"
                      params={{ id: item.loan.copyId }}
                      search={copyReturnSearch}
                      preload={false}
                      className={loanQuiet}
                      onClick={guardCopyLink}
                      onAuxClick={guardCopyLink}
                      onContextMenu={guardCopyLink}
                    >
                      {m.library_copy_open_exact()}
                    </Link>
                  </Exposure>
                ) : null}
              </div>
              {selected?.item === item ? (
                <SelectedLoan
                  item={item}
                  expanded={selected.expanded}
                  onClose={close}
                  originating={originating}
                  today={page.boundary?.today ?? null}
                  onRefresh={refreshCurrent}
                  onLockChange={lockChanged}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {page.next || address.cursor ? (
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
      className="grid min-w-0 gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        if (!isCurrent()) event.preventDefault();
      }}
    >
      {address.filter === 'history' ? <input type="hidden" name="filter" value="history" /> : null}
      <Field className="min-w-0">
        <FieldLabel htmlFor={`${id}-direction`}>{m.library_loans_direction()}</FieldLabel>
        <NativeSelect
          id={`${id}-direction`}
          name="direction"
          defaultValue={address.direction ?? ''}
          disabled={!current}
          className="w-full"
        >
          <NativeSelectOption value="">{m.library_copy_filter_any()}</NativeSelectOption>
          <NativeSelectOption value="borrowed">{m.library_loans_borrowed()}</NativeSelectOption>
          <NativeSelectOption value="lent">{m.library_loans_lent()}</NativeSelectOption>
        </NativeSelect>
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
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" variant="outline" disabled={!current}>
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
  item,
  expanded,
  onClose,
  originating,
  today,
  onRefresh,
  onLockChange,
}: {
  item: LoanItem;
  expanded: boolean;
  onClose: () => void;
  originating: LoansOrigin;
  today: string | null;
  onRefresh: (trigger: HTMLButtonElement) => void;
  onLockChange: (locked: boolean) => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (expanded) heading.current?.focus();
  }, [expanded]);
  return (
    <section hidden={!expanded} aria-labelledby={id} className="min-w-0 space-y-4 border-t border-border pt-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h3
          id={id}
          ref={heading}
          tabIndex={-1}
          className="font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.library_loans_inspect()}
        </h3>
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-7 max-w-full whitespace-normal"
          onClick={onClose}
        >
          {m.library_loans_close()}
        </Button>
      </header>
      <LoanControls
        loan={item.loan}
        today={today}
        originating={originating}
        onRefresh={onRefresh}
        onLockChange={onLockChange}
      />
    </section>
  );
}
