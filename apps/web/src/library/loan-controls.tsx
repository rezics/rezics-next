import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Loan } from '@rezics/client';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { shiftLoanDay } from './loan-days';
import { loansFilterCopy } from './loans-filter-copy';
import { ExtensionPlan } from './loan-plan';
import { CalendarDayField, displayDay } from './calendar-day-field';
import { CalendarCorrection, LoanEvent } from './loan-calendar-download';
import { loanCalendarDate } from './loan-calendar-export';
import { LoanCommandIntent, dispatchForCopy, type LoanCommand, type LoansOrigin } from './loan-intent';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { LoanConflict } from './loan-conflict';
import { LoanReceipt, type RecordedLoan } from './loan-receipt';
import type { CopyItem } from './copies-read';
import { useLoanHolding } from './loan-holding';
import { LoanFacts, LoanIdentity, SelectedCopyIdentity, type LoanItem, loanFailure } from './loan-reading';
import { loanVoidCopy } from './loans-void-copy';

// The picker includes its minimum. Only an undated loan may use the start day itself.
function firstExtensionDay(loan: Loan) {
  if (!loan.dueOn) return loan.startedOn;
  return shiftLoanDay(loan.dueOn, 1);
}

/** Mounted only for one selected copy/loan, never once per supplied row. */
export function LoanControls({
  item,
  inspectedCopy,
  copy,
  today,
  originating,
  disabled = false,
  visible = true,
  returnOnly = false,
  onRefresh,
  readVersion = 0,
  onLockChange,
  onSaved,
  onInvalidHolding,
  exactRefresh,
  hasReceipt = false,
  cutoff,
  restart,
  editorScopeId,
}: {
  inspectedCopy?: CopyItem;
  item?: LoanItem;
  copy?: CopyItem;
  today: string | null;
  originating: LoansOrigin;
  disabled?: boolean;
  visible?: boolean;
  returnOnly?: boolean;
  onRefresh: (trigger: HTMLButtonElement, reason?: 'holding') => void;
  readVersion?: number;
  onLockChange?: (locked: boolean) => void;
  onInvalidHolding?: (item: LoanItem) => void;
  onSaved?: (recorded: RecordedLoan) => void;
  cutoff?: string | undefined;
  restart?: boolean;
  exactRefresh?: boolean;
  hasReceipt?: boolean;
  editorScopeId?: string | undefined;
}) {
  const copyId = item?.loan.copyId ?? copy?.id;
  const [machine, setMachine] = useState(() => new LoanCommandIntent(originating, dispatchForCopy(copyId)));
  const state = useSyncExternalStore(machine.subscribe, machine.snapshot, machine.snapshot);
  const current = machine.current();
  const loan = item?.loan;
  const detail = useLoanHolding(current ? item : undefined, originating, inspectedCopy);
  const needsRefresh = detail === 'changed' || (detail === 'unavailable' && !!item?.copy.holding);
  useLayoutEffect(() => {
    if (needsRefresh && item) onInvalidHolding?.(item);
  }, [item, needsRefresh, onInvalidHolding]);
  const checking = detail === 'loading';
  const holding =
    detail === 'changed' ? (
      <p role="alert" className="font-medium">
        {m.library_loans_copy_changed()}
      </p>
    ) : checking || detail === 'unavailable' ? (
      <p role="status" className="text-sm text-muted-foreground">
        {checking
          ? m.library_copy_detail_loading()
          : needsRefresh
            ? m.library_loans_copy_unavailable_action()
            : m.library_copy_exact_unavailable()}
      </p>
    ) : (
      detail
    );
  const [operation, setOperation] = useState<LoanCommand['operation'] | null>(null);
  const [direction, setDirection] = useState<'lent' | 'borrowed'>('lent');
  const [name, setName] = useState('');
  const [startedOn, setStartedOn] = useState(today ?? '');
  const [dueOn, setDueOn] = useState('');
  const [day, setDay] = useState('');
  const id = useId();
  const formHeading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const notified = useRef<RecordedLoan['saved'] | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const receiptFocus = useRef(false);
  const previousReadVersion = useRef(readVersion);
  const locked = state.phase === 'pending' || state.phase === 'uncertain';
  useLayoutEffect(() => machine.mount(), [machine]);
  useEffect(() => {
    if (!current) machine.retire();
  }, [current, machine]);
  useEffect(() => {
    if (previousReadVersion.current === readVersion) return;
    previousReadVersion.current = readVersion;
    // A current read may clear resolved presentation, never a pending or unknown command.
    if ((state.phase === 'saved' || state.phase === 'refused') && machine.current()) {
      setMachine(new LoanCommandIntent(originating, dispatchForCopy(copyId)));
      trigger.current = null;
      setOperation(null);
    }
  }, [copyId, machine, originating, readVersion, state.phase]);
  useLayoutEffect(() => {
    onLockChange?.(locked);
  }, [locked, onLockChange]);
  useEffect(() => {
    const trackFocus = (event: FocusEvent) => {
      if (!receiptFocus.current || event.target === document.body || event.target === document.documentElement) return;
      if (!controls.current?.contains(event.target as Node)) receiptFocus.current = false;
    };
    document.addEventListener('focusin', trackFocus);
    return () => document.removeEventListener('focusin', trackFocus);
  }, []);
  useLayoutEffect(() => {
    if (operation) {
      const heading = formHeading.current;
      heading?.focus();
      heading?.closest('form')?.scrollIntoView({ block: operation === 'create' ? 'start' : 'nearest' });
    } else trigger.current?.focus();
  }, [operation]);
  useLayoutEffect(() => {
    if (state.phase !== 'saved' || notified.current === state.result || !machine.current()) return;
    notified.current = state.result;
    const region = controls.current;
    const focus = receiptFocus.current && !!region?.isConnected && !region.closest('[hidden]');
    receiptFocus.current = false;
    onSaved?.({ saved: state.result, previous: item, focus });
  }, [machine, state, item, onSaved]);
  if (!current || state.phase === 'retired') return null;

  const choose = (value: LoanCommand['operation'], button: HTMLButtonElement) => {
    if (disabled || checking || needsRefresh || !machine.current()) return;
    trigger.current = button;
    setDay(value === 'return' ? (today ?? '') : '');
    setOperation(value);
  };
  const back = () => {
    if (!machine.current()) return;
    if (state.phase === 'refused') machine.correct();
    setOperation(null);
  };
  const prepareReceiptFocus = () => {
    receiptFocus.current = true;
    const heading = formHeading.current;
    // Pending removes or disables the active control. Keep focus inside the form before that change.
    if (heading && controls.current?.contains(heading.ownerDocument.activeElement)) {
      heading.focus({ preventScroll: true });
    }
  };
  const voidCopy = loanVoidCopy(getLocale());
  const openLoan = loan && loan.state !== 'returned' && loan.state !== 'voided';
  const canUpdate = originating.isCurrent('copy.update');
  const extensionMin = openLoan ? firstExtensionDay(loan) : undefined;
  const canExtend = !returnOnly && openLoan && canUpdate && loan.actions.extend.allowed && !!extensionMin;
  const canReturn = openLoan && canUpdate && loan.actions.return.allowed;
  const canVoid = !returnOnly && openLoan && canUpdate && loan.actions.void?.allowed === true;
  const label =
    operation === 'create'
      ? m.library_loans_create()
      : operation === 'extend'
        ? m.library_loans_extend()
        : operation === 'void'
          ? voidCopy.voidLoan
          : m.library_loans_return();
  const canEdit = state.phase === 'idle' && !disabled;

  if (state.phase === 'saved')
    return (
      <div ref={controls}>
        {!onSaved && (
          <LoanReceipt
            recorded={{ saved: state.result, previous: item, focus: receiptFocus.current }}
            item={item}
            copy={copy}
          />
        )}
      </div>
    );

  return (
    <div ref={controls} className="min-w-0 space-y-4">
      {!operation && ((!inspectedCopy && !hasReceipt) || typeof detail === 'string') && holding}
      <div hidden={!!operation} className="space-y-3">
        <div className="flex flex-wrap gap-3">
          {copy && !loan ? (
            <Button
              type="button"
              className="ui-control"
              disabled={disabled || !today || !originating.isCurrent('copy.create')}
              onClick={(event) => choose('create', event.currentTarget)}
            >
              {m.library_loans_create()}
            </Button>
          ) : null}
          {!needsRefresh && canExtend ? (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={disabled || checking || !today || !originating.isCurrent('copy.update')}
              onClick={(event) => choose('extend', event.currentTarget)}
            >
              {m.library_loans_extend()}
            </Button>
          ) : null}
          {!needsRefresh && canReturn ? (
            <Button
              type="button"
              className="ui-control"
              disabled={disabled || checking || !today || !originating.isCurrent('copy.update')}
              onClick={(event) => choose('return', event.currentTarget)}
            >
              {m.library_loans_return()}
            </Button>
          ) : null}
          {!needsRefresh && canVoid ? (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={disabled || checking || !originating.isCurrent('copy.update')}
              onClick={(event) => choose('void', event.currentTarget)}
            >
              {voidCopy.voidLoan}
            </Button>
          ) : null}
          {loan && !canExtend && !canReturn && !canVoid && (!exactRefresh || openLoan) ? (
            <p className="text-sm text-muted-foreground">
              {loan.state === 'voided'
                ? voidCopy.voided
                : loan.state === 'returned'
                  ? m.library_loans_returned()
                  : !canUpdate || (exactRefresh && loan.actions.return.reason !== 'copy_unavailable')
                    ? m.library_loan_exact_read_only()
                    : m.library_loans_copy_unavailable_action()}
            </p>
          ) : null}
          {(exactRefresh && !hasReceipt && openLoan && !canExtend && !canReturn && !canVoid) ||
          (!inspectedCopy && (needsRefresh || detail === 'unavailable')) ? (
            <Button
              type="button"
              variant={needsRefresh ? 'default' : 'outline'}
              className="ui-control"
              disabled={!canEdit}
              onClick={(event) =>
                !disabled &&
                machine.snapshot().phase === 'idle' &&
                machine.current() &&
                onRefresh(event.currentTarget, 'holding')
              }
            >
              {restart
                ? loansFilterCopy(getLocale()).restart
                : exactRefresh
                  ? m.library_loan_exact_refresh()
                  : m.library_loans_refresh()}
            </Button>
          ) : null}
        </div>
        {!returnOnly &&
          !needsRefresh &&
          item &&
          loan?.dueOn &&
          originating.isCurrent('copy.list') &&
          (loanCalendarDate(loan) ? (
            <LoanEvent
              key={loan.id}
              onRefresh={!exactRefresh && !inspectedCopy ? onRefresh : undefined}
              item={item}
              origin={originating}
              disabled={disabled || checking}
            />
          ) : !hasReceipt && (loan.state === 'returned' || loan.state === 'voided') ? (
            <CalendarCorrection day={loan.dueOn} id={loan.id} />
          ) : null)}
      </div>
      {operation ? (
        <form
          data-slot="loan-command-form"
          className="min-w-0 max-w-2xl scroll-my-20 space-y-4 border-s-2 border-border ps-4 [overflow-wrap:anywhere] [[data-slot=bottom-sheet-body]_&]:scroll-my-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canEdit || needsRefresh || checking || !machine.current() || (operation === 'extend' && !day)) return;
            prepareReceiptFocus();
            if (operation === 'create' && copy)
              void machine.start({
                operation,
                input: {
                  copyId: copy.id,
                  copyRevision: copy.revision,
                  direction,
                  counterparty: { kind: 'name', name },
                  startedOn,
                  ...(dueOn === '' ? {} : { dueOn }),
                },
              });
            else if (operation === 'extend' && loan && canExtend)
              void machine.start({ operation, input: { loanId: loan.id, revision: loan.revision, dueOn: day } });
            else if (operation === 'return' && loan && canReturn)
              void machine.start({ operation, input: { loanId: loan.id, revision: loan.revision, returnedOn: day } });
            else if (operation === 'void' && loan && canVoid)
              void machine.start({ operation, input: { loanId: loan.id, revision: loan.revision } });
          }}
        >
          <h4
            ref={formHeading}
            tabIndex={-1}
            aria-describedby={
              [loan || copy ? `${id}-command-ids` : null, editorScopeId].filter(Boolean).join(' ') || undefined
            }
            className="font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label}
          </h4>
          {item ? (
            <LoanIdentity item={item} id={`${id}-command-ids`} confirmation>
              {holding}
            </LoanIdentity>
          ) : null}
          {loan?.dueOn && operation === 'extend' ? (
            <p className="text-sm">
              {m.library_loans_due()} ·{' '}
              <time className="font-medium" dateTime={loan.dueOn}>
                {displayDay(loan.dueOn, getLocale())}
              </time>
            </p>
          ) : null}
          {operation === 'create' && copy ? (
            <>
              <SelectedCopyIdentity copy={copy} id={`${id}-command-ids`} />
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <ChoiceField<'lent' | 'borrowed'>
                  label={m.library_loans_direction()}
                  value={direction}
                  disabled={!canEdit}
                  onValueChange={(value) => {
                    if (machine.current()) setDirection(value);
                  }}
                  items={[
                    { value: 'lent', label: m.library_loans_lent() },
                    { value: 'borrowed', label: m.library_loans_borrowed() },
                  ]}
                />
                <label className="min-w-0 space-y-1">
                  <span>{direction === 'lent' ? m.library_loans_borrower_name() : m.library_loans_lender_name()}</span>
                  <Input
                    value={name}
                    required
                    disabled={!canEdit}
                    onChange={(event) => machine.current() && setName(event.currentTarget.value)}
                  />
                </label>
                <CalendarDayField
                  id={`${id}-started`}
                  label={m.library_loans_started()}
                  value={startedOn}
                  required
                  disabled={!canEdit}
                  onChange={(value) => machine.current() && setStartedOn(value)}
                />
                <CalendarDayField
                  id={`${id}-due`}
                  label={m.library_loans_optional_due()}
                  value={dueOn}
                  focusOn={today ?? undefined}
                  min={startedOn}
                  disabled={!canEdit}
                  onChange={(value) => machine.current() && setDueOn(value)}
                />
              </div>
            </>
          ) : operation === 'void' ? (
            <p className="text-sm text-muted-foreground">{voidCopy.explanation}</p>
          ) : loan ? (
            <CalendarDayField
              id={`${id}-day`}
              label={
                operation === 'extend'
                  ? m.library_loans_due_new()
                  : loan.direction === 'lent'
                    ? m.library_loans_received_back_on()
                    : m.library_loans_gave_back_on()
              }
              value={day}
              focusOn={today ?? undefined}
              min={operation === 'extend' ? extensionMin : loan.startedOn}
              max={operation === 'return' ? (today ?? undefined) : undefined}
              required
              disabled={!canEdit}
              onChange={(value) => machine.current() && setDay(value)}
            />
          ) : null}
          {operation === 'extend' && loan && today && extensionMin && state.phase === 'idle' && (
            <ExtensionPlan
              locale={getLocale()}
              today={today}
              saved={loan.dueOn ?? loan.startedOn}
              min={extensionMin}
              cutoff={cutoff}
              day={day}
              disabled={!canEdit}
              onChange={(value) => machine.current() && setDay(value)}
            />
          )}
          {state.phase === 'pending' ? <p role="status">{m.library_loans_pending()}</p> : null}
          {state.phase === 'uncertain' ? (
            <div role="alert" className="space-y-2">
              <p>{m.library_loans_unknown()}</p>
              {state.refusal && state.refusal.reason !== 'unavailable' ? (
                <p>{m.library_loans_unknown_refusal()}</p>
              ) : null}
              <Button
                type="button"
                className="ui-control"
                disabled={disabled}
                onClick={() => {
                  prepareReceiptFocus();
                  void machine.retry();
                }}
              >
                {m.library_loans_retry_exact()}
              </Button>
            </div>
          ) : null}
          {state.phase === 'refused' ? (
            <div role="alert" className="space-y-3">
              <p>{loanFailure(state.result.reason)}</p>
              {state.result.reason === 'invalid' ? (
                <Button type="button" variant="outline" className="ui-control" onClick={() => machine.correct()}>
                  {m.library_loans_correct()}
                </Button>
              ) : null}
              {state.result.reason === 'conflict' &&
              state.intent.operation !== 'create' &&
              loan &&
              state.intent.input.loanId === loan.id &&
              state.intent.input.revision === loan.revision &&
              originating.viewer &&
              originating.isCurrent('copy.list') ? (
                <LoanConflict
                  key={JSON.stringify([originating.viewer, getLocale(), loan.id, loan.copyId, loan.revision])}
                  original={loan}
                  viewer={originating.viewer}
                  locale={getLocale()}
                  current={() => machine.current() && originating.isCurrent('copy.list')}
                  visible={visible && !disabled}
                  onDiscard={onRefresh}
                />
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  onClick={(event) => machine.current() && onRefresh(event.currentTarget)}
                >
                  {m.library_loans_refresh()}
                </Button>
              )}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-3">
            {state.phase === 'idle' ? (
              <Button
                type="submit"
                aria-describedby={editorScopeId}
                variant={operation === 'void' ? 'destructive' : 'default'}
                className="ui-control"
                disabled={
                  disabled ||
                  needsRefresh ||
                  checking ||
                  (operation === 'extend' && !day) ||
                  (operation === 'void' && !canVoid)
                }
              >
                {operation === 'create'
                  ? m.library_loans_submit()
                  : operation === 'void'
                    ? voidCopy.confirmVoid
                    : label}
              </Button>
            ) : null}
            {!locked ? (
              <Button type="button" variant="outline" className="ui-control" onClick={back}>
                {m.library_loans_back()}
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}
    </div>
  );
}
