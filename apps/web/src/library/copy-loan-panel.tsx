import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { CopyItem } from './copies-read';
import type { OpenCopyLoanRead } from './loans-actions';
import type { LoansOrigin } from './loan-intent';
import { Button } from '@rezics/ui/shadcn/button';
import { LoanControls } from './loan-controls';
import { LoanFacts } from './loan-reading';
import { CopyLabel } from './copy-reading-context/copy-label';
import { displayLibraryTitle } from './title';
import { loanAddressId, type loansReadQuery } from './loans-query';

const controlWrap = 'ui-control';
const compactWrap = 'ui-control-sm';

type PanelProps = {
  loanSearch?: ReturnType<typeof loansReadQuery> | undefined;
  copy: CopyItem;
  viewer?: string | undefined;
  originating: LoansOrigin;
  disabled: boolean;
  onLoanChange?: ((open: boolean) => void) | undefined;
  onCommandLock?: ((locked: boolean) => void) | undefined;
  standalone?: {
    open: boolean;
    onClose: () => void;
    onLockChange: (locked: boolean) => void;
  };
};

export function CopyLoanPanel(props: PanelProps) {
  const [scope, setScope] = useState({ guard: props.originating.isCurrent, generation: 0 });
  if (scope.guard !== props.originating.isCurrent)
    setScope({ guard: props.originating.isCurrent, generation: scope.generation + 1 });
  // A new exact copy revision or accepted source retires the old controls together.
  return <CopyLoanVisit key={`${props.copy.id}:${props.copy.revision}:${scope.generation}`} {...props} />;
}

function CopyLoanVisit({
  loanSearch,
  copy,
  viewer,
  originating,
  disabled,
  standalone,
  onLoanChange,
  onCommandLock,
}: PanelProps) {
  const [read, setRead] = useState<OpenCopyLoanRead | null>(null);
  const [failed, setFailed] = useState(false);
  const [searching, setSearching] = useState(true);
  const [request, setRequest] = useState<{ cursor: string | null; sequence: number }>({ cursor: null, sequence: 0 });
  const sequence = useRef(0);
  const [readVersion, setReadVersion] = useState(0);
  const [expanded, setExpanded] = useState(!!standalone);
  const [retired, setRetired] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const availability = useRef<HTMLParagraphElement>(null);
  const focusAfterExpansion = useRef<'heading' | 'trigger' | null>(null);
  const refreshFocus = useRef<{ trigger: HTMLButtonElement; moved: boolean } | null>(null);
  const id = useId();
  const panelTitle = useRef<HTMLHeadingElement>(null);
  const onLockChange = standalone?.onLockChange ?? onCommandLock;
  useLayoutEffect(() => {
    if (standalone?.open) panelTitle.current?.focus();
  }, [standalone?.open]);
  useLayoutEffect(() => () => onLockChange?.(false), [onLockChange]);
  const [source] = useState(originating);
  const current = !retired && source.isCurrent('copy.list');
  useLayoutEffect(() => {
    const destination = focusAfterExpansion.current;
    focusAfterExpansion.current = null;
    if (!current) return;
    if (destination === 'heading' && expanded) heading.current?.focus();
    if (destination === 'trigger' && !expanded) trigger.current?.focus();
  }, [current, expanded]);
  useEffect(() => {
    if (!current) setRetired(true);
  }, [current]);
  useEffect(() => {
    let active = true;
    if (!source.isCurrent('copy.list')) return;
    void (async () => {
      let result: OpenCopyLoanRead;
      try {
        const { readOpenCopyLoan } = await import('./loans-actions');
        result = await readOpenCopyLoan({
          data: { copyId: copy.id, ...(request.cursor !== null ? { cursor: request.cursor } : {}) },
        });
      } catch {
        if (active && sequence.current === request.sequence && source.isCurrent('copy.list')) {
          setFailed(true);
          setSearching(false);
        }
        return;
      }
      if (!active || sequence.current !== request.sequence || !source.isCurrent('copy.list')) return;
      setRead(result);
      setFailed(false);
      setSearching(false);
      if (request.sequence > 0) setReadVersion((value) => value + 1);
    })();
    return () => {
      active = false;
    };
  }, [copy.id, request, source]);
  useEffect(() => {
    const trackFocus = (event: FocusEvent) => {
      const pending = refreshFocus.current;
      if (!pending || event.target === document.body || event.target === document.documentElement) return;
      if (event.target !== pending.trigger) pending.moved = true;
    };
    document.addEventListener('focusin', trackFocus);
    return () => document.removeEventListener('focusin', trackFocus);
  }, []);
  const pageCursor = read ? (read.page.requestedCursor ?? null) : null;
  const readCursor = read ? (read.requestedCursor === undefined ? pageCursor : read.requestedCursor) : null;
  const outcome = read?.outcome;
  const found = outcome?.kind === 'found' ? outcome.item : outcome === undefined && read?.item ? read.item : null;
  const unavailable =
    !!read &&
    (!read.page.signedIn ||
      (viewer !== undefined && read.sessionSubject !== viewer) ||
      read.copyId !== copy.id ||
      (found && (found.loan.copyId !== copy.id || found.copy.id !== copy.id)) ||
      (!searching && (readCursor !== request.cursor || pageCursor !== request.cursor)) ||
      !!read.page.inventoryState ||
      !read.page.boundary ||
      read.outcome === null);
  useLayoutEffect(() => {
    const pending = refreshFocus.current;
    if (!pending || searching) return;
    refreshFocus.current = null;
    if (pending.moved || standalone?.open === false || !source.isCurrent('copy.list')) return;
    (failed || unavailable
      ? retry.current
      : (trigger.current ?? more.current ?? availability.current ?? panelTitle.current)
    )?.focus();
  }, [failed, read, searching, source, standalone?.open, unavailable]);
  const startSearch = (cursor: string | null, button?: HTMLButtonElement) => {
    if (!source.isCurrent('copy.list')) return;
    refreshFocus.current = button ? { trigger: button, moved: false } : null;
    const nextSequence = sequence.current + 1;
    sequence.current = nextSequence;
    setFailed(false);
    setSearching(true);
    setRequest({ cursor, sequence: nextSequence });
  };
  const refresh = (button: HTMLButtonElement) => {
    startSearch(null, button);
  };
  const retryPage = (button: HTMLButtonElement) => {
    startSearch(request.cursor, button);
  };
  const inspect = () => {
    if (!source.isCurrent() || expanded) return;
    focusAfterExpansion.current = 'heading';
    setExpanded(true);
  };
  const close = () => {
    if (!source.isCurrent() || !expanded) return;
    focusAfterExpansion.current = 'trigger';
    setExpanded(false);
  };
  const loanId = found?.loan.copyId === copy.id ? loanAddressId(found.loan.id) : undefined;
  const guardLoanLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!source.isCurrent('copy.list')) event.preventDefault();
  };
  const exhausted = outcome?.kind === 'exhausted' || (outcome === undefined && !!read && !read.item);
  const continuation = outcome?.kind === 'continuation' ? outcome.cursor : null;
  useLayoutEffect(() => {
    if (!current || searching || failed || unavailable || (!found && !exhausted)) return;
    onLoanChange?.(!!found);
  }, [current, searching, failed, unavailable, found, exhausted, onLoanChange]);
  if (!current) return null;
  const controlsDisabled = disabled || searching || failed;
  const copyCanStartLoan = copy.status === 'owned' && copy.disposedOn === null && copy.kind !== null;
  const title = copy.subject ? displayLibraryTitle(copy.subject.label, getLocale()) : undefined;
  return (
    <section className="group/loan min-w-0 space-y-4 border-t border-border pt-4" aria-labelledby={`${id}-title`}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h3
          id={`${id}-title`}
          ref={standalone ? panelTitle : undefined}
          tabIndex={-1}
          className="font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {standalone ? m.library_loans_inspect() : m.library_loans_heading()}
        </h3>
        {standalone ? (
          <Button type="button" variant="outline" size="sm" className={compactWrap} onClick={standalone.onClose}>
            {m.library_loans_close()}
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className={compactWrap}
            nativeButton={false}
            render={<Link to="/library/loans" />}
          >
            {m.library_copy_loans()}
          </Button>
        )}
      </header>
      <CopyLabel
        copyId={copy.id}
        title={title?.text}
        showId={!standalone && !onLoanChange}
        canDownload={() => source.isCurrent('copy.list')}
        disabled={disabled}
      />
      {failed || unavailable ? (
        <div className="space-y-3">
          <p role="status">
            {read?.page.inventoryState === 'forbidden' ? m.library_loans_forbidden() : m.library_loans_unavailable()}
          </p>
          <Button
            ref={retry}
            type="button"
            variant="outline"
            className={controlWrap}
            disabled={disabled || searching}
            onClick={(event) => retryPage(event.currentTarget)}
          >
            {m.library_loans_refresh()}
          </Button>
          {request.cursor !== null ? (
            <Button
              type="button"
              variant="outline"
              className={controlWrap}
              disabled={disabled || searching}
              onClick={(event) => refresh(event.currentTarget)}
            >
              {m.library_collections_first_page()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {searching ? <p role="status">{m.candidate_loading()}</p> : null}
      {read && !unavailable ? (
        <>
          {found ? (
            <>
              <div className="space-y-3 group-has-[section:not([hidden])>[data-slot=loan-receipt]]/loan:hidden">
                {!searching && !failed ? <p className="text-sm">{m.library_loans_open_copy()}</p> : null}
                <LoanFacts loan={found.loan} today={read.page.boundary?.today ?? null} />
              </div>
              {loanId && !searching && !failed ? (
                <Link
                  to="/library/loans/$id"
                  params={{ id: loanId }}
                  search={loanSearch ?? {}}
                  preload={false}
                  className="ui-control inline-flex items-center text-sm text-primary underline underline-offset-4"
                  onClick={guardLoanLink}
                  onAuxClick={guardLoanLink}
                  onContextMenu={guardLoanLink}
                >
                  {m.library_loan_exact_heading()}
                </Link>
              ) : null}
            </>
          ) : exhausted ? (
            !searching && !failed ? (
              <p
                ref={availability}
                tabIndex={-1}
                className="rounded-sm text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring group-has-[section:not([hidden])>[data-operation=create]]/loan:hidden"
              >
                {copyCanStartLoan ? m.library_loans_no_open_copy() : m.library_loans_copy_unavailable_action()}
              </p>
            ) : null
          ) : (
            <Button
              ref={more}
              type="button"
              variant="outline"
              className={controlWrap}
              disabled={controlsDisabled || continuation === null}
              onClick={(event) => continuation !== null && startSearch(continuation, event.currentTarget)}
            >
              {m.library_loans_more()}
            </Button>
          )}
          {found || (exhausted && copyCanStartLoan) ? (
            <>
              {!standalone ? (
                <Button
                  ref={trigger}
                  type="button"
                  variant="outline"
                  className={controlWrap}
                  aria-expanded={expanded}
                  aria-controls={`${id}-controls`}
                  disabled={controlsDisabled}
                  onClick={inspect}
                >
                  {m.library_loans_inspect()}
                </Button>
              ) : null}
              <section
                id={`${id}-controls`}
                hidden={!expanded}
                aria-labelledby={standalone ? `${id}-title` : `${id}-selected`}
                className="space-y-4 border-t border-border pt-4"
              >
                {!standalone ? (
                  <header className="flex flex-wrap items-center justify-between gap-3">
                    <h4
                      id={`${id}-selected`}
                      ref={heading}
                      tabIndex={-1}
                      className="font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {m.library_loans_inspect()}
                    </h4>
                    <Button type="button" variant="outline" size="sm" className={compactWrap} onClick={close}>
                      {m.library_loans_close()}
                    </Button>
                  </header>
                ) : null}
                <LoanControls
                  {...(found ? { item: found, inspectedCopy: copy } : {})}
                  {...(exhausted ? { copy: { id: copy.id, revision: copy.revision } } : {})}
                  today={read.page.boundary?.today ?? null}
                  originating={source}
                  disabled={controlsDisabled}
                  onRefresh={refresh}
                  readVersion={readVersion}
                  {...(onLockChange ? { onLockChange } : {})}
                  onCreated={onLoanChange}
                />
              </section>
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
