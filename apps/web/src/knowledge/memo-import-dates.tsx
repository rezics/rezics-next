import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { interpretClock, validOffset, type ClockChoice } from './memo-import-clock';
import type { MemoImportVisit } from './memo-import-visit';
import { memoDate } from './memo-list';
import { knowledgeControl } from './workspace';

export function JournalTime({ choice, locale }: { choice: ClockChoice; locale: string }) {
  return (
    <span className="block text-xs font-medium text-foreground">
      <bdi>UTC{choice.offset}</bdi> → {m.notes_daily_journal()} ·{' '}
      <time dateTime={choice.instant}>{memoDate(choice.instant, locale)}</time>
    </span>
  );
}

export function ImportDates({ visit, locale, close }: { visit: MemoImportVisit; locale: string; close: () => void }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [offset, setOffset] = useState('');
  const { clocks } = visit.snapshot();
  const rows = visit.clockRows();
  // When adding another leg of a trip, leave earlier assignments alone.
  const [excluded, setExcluded] = useState(() =>
    rows.some((row) => !clocks.has(row.number))
      ? new Set(rows.filter((row) => clocks.has(row.number)).map((row) => row.number))
      : new Set<number>(),
  );
  const [changed, setChanged] = useState(false);
  useLayoutEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);
  const valid = validOffset(offset);
  const items = rows.map((row) => ({
    row,
    current: clocks.get(row.number),
    next: valid ? interpretClock(row.wallClock!, offset) : undefined,
    checked: !excluded.has(row.number),
  }));
  const selected = items.filter((item) => item.checked);
  function apply(reset: boolean) {
    if (!visit.assignClocks(selected, reset)) return setChanged(true);
    close();
  }
  return (
    <section className="min-w-0 space-y-3" aria-labelledby={id}>
      <h3 ref={heading} id={id} className="text-base font-semibold outline-none" tabIndex={-1}>
        {m.notes_import_clock_title()}
      </h3>
      <p className="text-sm">{m.notes_import_clock_hint()}</p>
      <Field className="gap-1">
        <FieldLabel htmlFor={id + '-offset'}>{m.notes_import_clock_offset()}</FieldLabel>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={id + '-offset'}
            className="ui-touch-target w-32 tabular-nums"
            placeholder="+05:45"
            autoComplete="off"
            dir="ltr"
            maxLength={12}
            value={offset}
            aria-invalid={!!offset && !valid}
            aria-describedby={id + '-help'}
            onChange={(event) => {
              setChanged(false);
              setOffset(event.currentTarget.value.replace('−', '-'));
            }}
          />
          <span
            id={id + '-help'}
            className={offset && !valid ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
          >
            −12:00 … +00:00 … +14:00
          </span>
        </div>
      </Field>
      <p className="text-xs text-muted-foreground">
        {m.notes_daily_journal()} · {Intl.DateTimeFormat().resolvedOptions().timeZone}
      </p>
      <ol className="divide-y divide-border border-t border-border" aria-live="polite">
        {items.map(({ row, current, next, checked }) => (
          <li key={row.number} className="py-1">
            <Field orientation="horizontal" className="items-center gap-3 pl-1">
              <Checkbox
                id={id + row.number}
                className="scroll-mb-40"
                checked={checked}
                onCheckedChange={(value) => {
                  const set = new Set(excluded);
                  if (value) set.delete(row.number);
                  else set.add(row.number);
                  setExcluded(set);
                }}
              />
              <FieldLabel htmlFor={id + row.number} className="min-h-11 min-w-0 flex-1 cursor-pointer py-2">
                <span className="grid min-w-0 flex-1 items-center gap-1 [overflow-wrap:anywhere] sm:grid-cols-2">
                  <span className="min-w-0">
                    <span className="line-clamp-2">
                      {row.number}. <bdi>{row.preview!.excerpt}</bdi>
                    </span>
                    <bdi className="text-xs font-normal text-muted-foreground">
                      {row.wallClock}
                      {current && checked && valid && current.offset !== offset && ' UTC' + current.offset}
                    </bdi>
                  </span>
                  {checked && valid ? (
                    next ? (
                      <JournalTime choice={next} locale={locale} />
                    ) : (
                      <span className="text-xs text-destructive">{m.notes_import_clock_invalid()}</span>
                    )
                  ) : current ? (
                    <JournalTime choice={current} locale={locale} />
                  ) : (
                    <span className="text-xs font-normal text-muted-foreground">{m.notes_import_clock_default()}</span>
                  )}
                </span>
              </FieldLabel>
            </Field>
          </li>
        ))}
      </ol>
      {changed && <p role="alert">{m.notes_import_clock_changed()}</p>}
      <footer className="sticky bottom-0 flex flex-wrap items-center justify-between gap-1 border-t border-border bg-popover py-2 shadow-[0_24px_0_var(--popover)]">
        <Button type="button" className={knowledgeControl} variant="ghost" onClick={close}>
          {m.action_cancel()}
        </Button>
        {selected.some((item) => item.current) && (
          <Button type="button" className={knowledgeControl} variant="outline" onClick={() => apply(true)}>
            {m.notes_import_clock_reset()}
          </Button>
        )}
        <Button
          type="button"
          className={knowledgeControl}
          disabled={!selected.length || selected.some((item) => !item.next)}
          onClick={() => apply(false)}
        >
          {m.notes_import_clock_apply({ count: selected.length })}
        </Button>
      </footer>
    </section>
  );
}
