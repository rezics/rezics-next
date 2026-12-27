import { useId, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import { GetChoiceField } from '../search/get-choice-field';
import { CalendarDayField, displayDay } from './calendar-day-field';
import { loanWeek, shiftLoanDay } from './loan-days';
import { loansFilterCopy } from './loans-filter-copy';
import { loansFirstSearch, type LoansAddress } from './loans-query';

export function LoanPlan({
  address,
  today,
  isCurrent,
}: {
  address: LoansAddress;
  today: string | undefined;
  isCurrent: () => boolean;
}) {
  const id = useId();
  const navigate = useNavigate();
  const { direction, dueThrough, filter, locale } = address;
  const copy = loansFilterCopy(locale);
  const open = filter === 'open';
  const current = isCurrent();
  const week = today && shiftLoanDay(today, 7);
  const previous = today && shiftLoanDay(today, -1);
  const apply = (direction: string, cutoff?: string) => {
    if (!isCurrent()) return;
    const search = loansFirstSearch({
      filter,
      ...(direction === 'lent' || direction === 'borrowed' ? { direction } : {}),
      ...(cutoff ? { dueThrough: cutoff } : {}),
    });
    void navigate({ to: '/library/loans', search });
  };
  const fallback = (field: ReactNode) => (
    <form method="get" action={`/${encodeURIComponent(locale)}/library/loans`}>
      {!open && <input type="hidden" name="filter" value="history" />}
      {dueThrough && <input type="hidden" name="dueThrough" value={dueThrough} />}
      {field}
      <Button className="ui-control" type="submit" variant="outline" disabled={!current}>
        {m.collection_filter_apply()}
      </Button>
    </form>
  );
  function shortcut(day: string | undefined, label: string) {
    const active = day === dueThrough;
    return (
      <Link
        to="/library/loans"
        search={loansFirstSearch({ filter, ...(direction ? { direction } : {}), ...(day ? { dueThrough: day } : {}) })}
        preload={false}
        aria-current={active ? 'true' : undefined}
        className={cn(buttonVariants({ size: 'sm', variant: active ? 'secondary' : 'ghost' }), 'ui-control-sm')}
        onClick={(event) => {
          if (!isCurrent()) event.preventDefault();
        }}
      >
        {label}
      </Link>
    );
  }
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
      <div
        className={cn(
          'grid w-full min-w-0 gap-3 text-sm',
          open ? 'grid-cols-2 @min-[44rem]/loans:w-[22rem]' : 'max-w-44',
        )}
      >
        <Field className="min-w-0">
          <FieldLabel htmlFor={id}>{m.library_loans_direction()}</FieldLabel>
          <GetChoiceField
            id={id}
            name="direction"
            defaultValue={direction ?? ''}
            disabled={!current}
            fallbackForm={fallback}
            onValueChange={(value) => apply(value, dueThrough)}
            items={[
              { value: '', label: m.library_copy_filter_any() },
              { value: 'borrowed', label: m.library_loans_borrowed() },
              { value: 'lent', label: m.library_loans_lent() },
            ]}
          />
        </Field>
        {open && (
          <CalendarDayField
            id={`${id}-due-through`}
            label={copy.dueThrough}
            value={dueThrough ?? ''}
            focusOn={today}
            disabled={!current}
            onChange={(day) => apply(direction ?? '', day)}
          />
        )}
      </div>
      {open && (
        <nav className="flex flex-wrap items-center gap-1" aria-label={copy.dueThrough}>
          {dueThrough && shortcut(undefined, copy.allDates)}
          {previous && shortcut(previous, copy.overdue)}
          {today && shortcut(today, copy.byToday)}
          {week && shortcut(week, copy.byDate.replace('{date}', displayDay(week, locale)))}
        </nav>
      )}
    </div>
  );
}

export function ExtensionPlan({
  locale,
  today,
  saved,
  min,
  cutoff,
  day,
  disabled,
  onChange,
}: {
  locale: string;
  today: string;
  saved: string;
  min: string;
  cutoff?: string | undefined;
  day: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const copy = loansFilterCopy(locale);
  const week = loanWeek(today, saved);
  const option = (date: string, label: string) => (
    <Button
      type="button"
      size="sm"
      className="ui-control-sm"
      variant={date === day ? 'secondary' : 'outline'}
      aria-pressed={date === day}
      disabled={disabled}
      onClick={() => onChange(date)}
    >
      {label} · {displayDay(date, locale)}
    </Button>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {cutoff && cutoff >= min && cutoff !== week && option(cutoff, copy.cutoff)}
        {week && option(week, copy.week)}
      </div>
      <div role="status" className="text-sm font-medium empty:hidden">
        {day && day < today && (
          <p className="text-destructive">
            {copy.stillOverdue} · {copy.today} {displayDay(today, locale)} UTC
          </p>
        )}
        {cutoff && day > cutoff && <p>{copy.outside.replace('{date}', displayDay(cutoff, locale))}</p>}
      </div>
    </div>
  );
}
