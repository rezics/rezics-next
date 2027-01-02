import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { LoanReceipt, type RecordedLoan } from './loan-receipt';
import { Link } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { CopyItem } from './copies-read';
import type { OpenCopyLoanRead } from './loans-actions';
import type { LoansOrigin } from './loan-intent';
import { Button } from '@rezics/ui/shadcn/button';
import { LoanControls } from './loan-controls';
import { LoanFacts, LoanReferences, SelectedCopyIdentity } from './loan-reading';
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
  editor?: { onReview: () => void; scopeId: string; inline: boolean };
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
  editor,
  onLoanChange,
  onCommandLock,
}: PanelProps) {
  const [recorded, setRecorded] = useState<RecordedLoan>();
  const [read, setRead] = useState<OpenCopyLoanRead | null>(null);
  const [failed, setFailed] = useState(false);
  const [searching, setSearching] = useState(true);
  const [request, setRequest] = useState(0);
  const sequence = useRef(0);
  const [readVersion, setReadVersion] = useState(0);
  const [expanded, setExpanded] = useState(!!standalone);
  const [retired, setRetired] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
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
  useVisibleRead(recorded, recorded && current ? 0 : null, () => {
    if (source.isCurrent('copy.list')) setRequest(++sequence.current);
  });
  useLayoutEffect(() => {
    const destination = focusAfterExpansion.current;
    focusAfterExpansion.current = null;
    if (!current) return;
    if (destination === 'heading' && expanded) {
      panelTitle.current?.focus();
      panelTitle.current?.closest('section')?.scrollIntoView?.({ block: 'start' });
    }
    if (destination === 'trigger' && !expanded) {
      trigger.current?.focus();
      trigger.current?.scrollIntoView?.({ block: 'center' });
    }
  }, [current, expanded]);
  useEffect(() => {
    if (!current) setRetired(true);
  }, [current]);
  useEffect(() => {
    const controller = new AbortController();
    if (!source.isCurrent('copy.list')) return;
    void (async () => {
      let result: OpenCopyLoanRead;
      try {
        const { readOpenCopyLoan } = await import('./loans-actions');
        if (controller.signal.aborted || !source.isCurrent('copy.list')) return;
        result = await readOpenCopyLoan({ data: { copyId: copy.id }, signal: controller.signal });
      } catch {
        if (!controller.signal.aborted && sequence.current === request && source.isCurrent('copy.list')) {
          setFailed(true);
          setSearching(false);
        }
        return;
      }
      if (controller.signal.aborted || sequence.current !== request || !source.isCurrent('copy.list')) return;
      if ('error' in result ? result.error === 'forbidden' : viewer !== undefined && result.sessionSubject !== viewer)
        setRecorded(undefined);
      setRead(result);
      setFailed(false);
      setSearching(false);
      if (request > 0) setReadVersion((value) => value + 1);
    })();
    return () => controller.abort();
  }, [copy.id, request, source, viewer]);
  useEffect(() => {
    const trackFocus = (event: FocusEvent) => {
      const pending = refreshFocus.current;
      if (!pending || event.target === document.body || event.target === document.documentElement) return;
      if (event.target !== pending.trigger) pending.moved = true;
    };
    document.addEventListener('focusin', trackFocus);
    return () => document.removeEventListener('focusin', trackFocus);
  }, []);
  const answer = read && !('error' in read) ? read : null;
  const found = answer?.item;
  const savedRevision = recorded && found?.loan.id === recorded.saved.loan.id ? recorded.saved.loan.revision : null;
  const sameRevision = savedRevision !== null && found?.loan.revision === savedRevision;
  const unavailable =
    !!read &&
    (!answer ||
      (viewer !== undefined && answer.sessionSubject !== viewer) ||
      answer.copyId !== copy.id ||
      !answer.boundary ||
      (savedRevision !== null && !!found && found.loan.revision < savedRevision) ||
      !!(found && (found.loan.copyId !== copy.id || found.copy.id !== copy.id)));
  useLayoutEffect(() => {
    const pending = refreshFocus.current;
    if (!pending || searching) return;
    refreshFocus.current = null;
    if (pending.moved || standalone?.open === false || !source.isCurrent('copy.list')) return;
    if (failed || unavailable) retry.current?.focus();
    else (trigger.current ?? availability.current ?? panelTitle.current)?.focus();
  }, [failed, read, searching, source, standalone?.open, unavailable]);
  const refresh = (button: HTMLButtonElement) => {
    if (!source.isCurrent('copy.list')) return;
    refreshFocus.current = { trigger: button, moved: false };
    setFailed(false);
    setSearching(true);
    setRequest(++sequence.current);
  };
  const inspect = () => {
    if (!source.isCurrent() || expanded) return;
    focusAfterExpansion.current = 'heading';
    editor?.onReview();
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
  useLayoutEffect(() => {
    if (current && !searching && !failed && !unavailable && answer) onLoanChange?.(!!found);
  }, [current, searching, failed, unavailable, answer, found, onLoanChange]);
  if (!current) return null;
  const controlsDisabled = disabled || searching || failed;
  const copyCanStartLoan = copy.status === 'owned' && copy.disposedOn === null && copy.kind !== null;
  const title = copy.subject ? displayLibraryTitle(copy.subject.label, getLocale()) : undefined;
  return (
    <section
      data-loan-review={expanded ? 'open' : 'closed'}
      className="group/loan min-w-0 space-y-4 border-t border-border pt-4"
      aria-labelledby={expanded ? `${id}-title` : `${id}-link`}
    >
      {!standalone && (
        <Link
          id={`${id}-link`}
          to="/library/loans"
          className="ui-control-sm inline-flex items-center font-semibold underline underline-offset-4"
        >
          {m.library_loans_heading()}
        </Link>
      )}
      <header className="flex flex-wrap items-center justify-between gap-3 empty:hidden">
        {expanded && (
          <h3
            id={`${id}-title`}
            aria-describedby={editor?.scopeId}
            ref={panelTitle}
            tabIndex={-1}
            className="font-semibold focus-visible:outline-2 focus-visible:outline-ring"
          >
            {m.library_loans_inspect()}
          </h3>
        )}
        {expanded ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={compactWrap}
            onClick={standalone?.onClose ?? close}
          >
            {editor ? m.library_copy_loan_back() : m.library_loans_close()}
          </Button>
        ) : !failed && !unavailable && answer && (found || copyCanStartLoan) ? (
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
      </header>
      {expanded && editor?.inline && (
        <p id={editor.scopeId} className="text-sm text-muted-foreground">
          {m.library_copy_loan_scope()}
        </p>
      )}
      {recorded && (
        <div hidden={!expanded}>
          <LoanReceipt recorded={recorded} copy={copy} />
        </div>
      )}
      {expanded && !recorded && !failed && !unavailable && answer && (
        <div className="group-has-[[data-slot=loan-command-form]]/loan:hidden">
          {found &&
          (found.copy.revision !== copy.revision ||
            found.copy.state !== 'available' ||
            (found.copy.holding?.subject && found.copy.holding.subject.id !== copy.subject?.id)) ? (
            <LoanReferences loan={found.loan} />
          ) : (
            <SelectedCopyIdentity id={`${id}-copy`} copy={copy} {...(found ? { loan: found.loan } : {})} />
          )}
        </div>
      )}
      {failed || unavailable ? (
        <div className="space-y-3">
          <p role="status">
            {read && 'error' in read && read.error === 'forbidden'
              ? m.library_loans_forbidden()
              : m.library_loans_unavailable()}
          </p>
          <Button
            ref={retry}
            type="button"
            variant="outline"
            className={controlWrap}
            disabled={disabled || searching}
            onClick={(event) => refresh(event.currentTarget)}
          >
            {m.library_loans_refresh()}
          </Button>
        </div>
      ) : null}
      {searching ? <p role="status">{m.candidate_loading()}</p> : null}
      {answer && !unavailable && !failed ? (
        <>
          {found ? (
            <>
              <div className="space-y-2 group-has-[[data-slot=loan-command-form]]/loan:hidden">
                {!searching && !failed ? <p className="text-sm">{m.library_loans_open_copy()}</p> : null}
                {expanded && !sameRevision && <LoanFacts loan={found.loan} today={answer.boundary.today} />}
              </div>
              {expanded && loanId && !searching && !failed ? (
                <Link
                  to="/library/loans/$id"
                  params={{ id: loanId }}
                  search={loanSearch ?? {}}
                  preload={false}
                  className="ui-control inline-flex items-center text-sm text-primary underline underline-offset-4 group-has-[[data-slot=loan-command-form]]/loan:hidden"
                  onClick={guardLoanLink}
                  onAuxClick={guardLoanLink}
                  onContextMenu={guardLoanLink}
                >
                  {m.library_loan_exact_heading()}
                </Link>
              ) : null}
            </>
          ) : !searching && !failed ? (
            <p
              ref={availability}
              tabIndex={-1}
              className="rounded-sm text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring group-has-[[data-slot=loan-command-form]]/loan:hidden"
            >
              {copyCanStartLoan ? m.library_loans_no_open_copy() : m.library_loans_copy_unavailable_action()}
            </p>
          ) : null}
          {found || copyCanStartLoan ? (
            <section
              id={`${id}-controls`}
              hidden={!expanded}
              aria-labelledby={`${id}-title`}
              className="space-y-4 border-t border-border pt-4"
            >
              <LoanControls
                {...(found ? { item: found, inspectedCopy: copy } : { copy })}
                today={answer.boundary.today}
                originating={viewer ? { ...source, viewer } : source}
                disabled={controlsDisabled}
                onRefresh={refresh}
                readVersion={readVersion}
                editorScopeId={expanded ? editor?.scopeId : undefined}
                {...(onLockChange ? { onLockChange } : {})}
                hasReceipt={!!sameRevision}
                onSaved={(receipt) => {
                  // A new loan blocks disposal immediately. Only a current lookup can release it.
                  if (!receipt.previous) onLoanChange?.(true);
                  setRecorded(receipt);
                  setRead(null);
                  setSearching(true);
                }}
              />
            </section>
          ) : null}
        </>
      ) : null}
      <div className="group-has-[[data-slot=loan-command-form]]/loan:hidden">
        <CopyLabel
          copyId={copy.id}
          title={title?.text}
          showId={!standalone && !onLoanChange}
          canDownload={() => source.isCurrent('copy.list')}
          disabled={disabled}
        />
      </div>
    </section>
  );
}
