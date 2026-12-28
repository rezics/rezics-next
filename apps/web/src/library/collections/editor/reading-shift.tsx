import { readingDay } from '@rezics/operations/resource';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { CalendarClock } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { CollectionMember } from '../../reads';
import { memberHref, memberTitle } from '../collection-resource';
import { readingDate, readingTarget } from '../reading-schedule';
import { collectionTextIssue } from './collection-text-input';

const limit = 12;

function scheduled(members: readonly CollectionMember[]) {
  return members.flatMap((member, index) => {
    const note = member.note;
    const reading = readingTarget(note);
    if (!reading || !note || collectionTextIssue('note', note) || !memberHref(member, getLocale())) return [];
    const { day, chapter } = reading;
    return [{ id: member.id, position: index + 1, title: memberTitle(member), day, chapter, note }];
  });
}

type Schedule = ReturnType<typeof scheduled>;

function shiftDay(day: string, offset: number) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + offset);
  if (!(date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999)) return;
  const value = date.toISOString().slice(0, 10);
  return readingDay(value) ? value : undefined;
}

function preview(rows: Schedule, checked: ReadonlySet<string>, offset: number) {
  const dates = new Map<string, number[]>();
  const changes = [];
  for (const row of rows) {
    const chosen = checked.has(row.id);
    const day = chosen ? shiftDay(row.day, offset) : row.day;
    if (!day) return;
    if (chosen) {
      // Replace the validated header date only. Keep even CRLF, spaces and an empty final prompt.
      const note = row.note.replace(row.day, day);
      changes.push({ ...row, note, next: day });
    }
    const positions = dates.get(day) ?? [];
    positions.push(row.position);
    dates.set(day, positions);
  }
  return changes.map((row) => ({
    ...row,
    shared: dates.get(row.next)!.filter((position) => position !== row.position),
  }));
}

type Apply = (notes: ReadonlyMap<string, string>) => boolean;

export function ReadingShift({
  members,
  selected,
  disabled,
  onApply,
}: {
  members: readonly CollectionMember[];
  selected: ReadonlySet<string>;
  disabled: boolean;
  onApply: Apply;
}) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [basis, setBasis] = useState<readonly CollectionMember[]>();
  const rows = scheduled(members);
  if (!rows.length) return null;
  const open = basis === members && !disabled;
  return (
    <>
      <Button
        type="button"
        ref={opener}
        className="ui-control"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setBasis(members)}
      >
        <CalendarClock aria-hidden />
        {m.collection_shift_title()}
      </Button>
      <ResponsiveDialog
        id={id}
        open={open}
        onOpenChange={(next) => {
          if (!next) setBasis(undefined);
        }}
        title={m.collection_shift_title()}
        description={m.collection_shift_scope()}
        closeLabel={m.library_collection_cancel()}
        finalFocus={() => opener.current ?? false}
      >
        {open && (
          <ShiftForm
            rows={rows}
            skipped={members.length - rows.length}
            selected={selected}
            apply={(notes) => {
              if (basis !== members || disabled || !onApply(notes)) return false;
              setBasis(undefined);
              return true;
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function ShiftForm({
  rows,
  skipped,
  selected,
  apply,
}: {
  rows: Schedule;
  skipped: number;
  selected: ReadonlySet<string>;
  apply: Apply;
}) {
  const [checked, setChecked] = useState(
    () => new Set(rows.filter((row) => selected.has(row.id)).map((row) => row.id)),
  );
  const [days, setDays] = useState('7');
  const [direction, setDirection] = useState('later');
  const [step, setStep] = useState<'choose' | 'review' | 'edit'>('choose');
  const firstChoice = useRef<HTMLSpanElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const amount = Number(days);
  const changes =
    Number.isSafeInteger(amount) && amount > 0 && checked.size <= limit
      ? preview(rows, checked, direction === 'earlier' ? -amount : amount)
      : undefined;
  const firstChecked = rows.find((row) => checked.has(row.id));
  const locale = getLocale();
  useEffect(() => {
    if (step === 'choose') return;
    const target = step === 'review' ? heading.current : firstChoice.current;
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  }, [step]);
  if (step === 'review' && changes?.length)
    return (
      <div className="min-w-0 space-y-3 text-sm">
        <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">
          {m.collection_shift_review({ count: changes.length })}
        </h3>
        <ol className="divide-y border-y">
          {changes.map((row) => (
            <li key={row.id} className="grid gap-1 py-3 wrap-anywhere">
              <span className="font-medium">
                {row.position}. {row.chapter} · {row.title}
              </span>
              <span className="tabular-nums">
                <time className="text-muted-foreground" dateTime={row.day}>
                  {readingDate(row.day, locale)}
                </time>
                {' → '}
                <time className="font-semibold" dateTime={row.next}>
                  {readingDate(row.next, locale)}
                </time>
              </span>
              {row.shared.length > 0 && (
                <p className="text-sm font-medium">
                  {m.collection_shift_shared({ positions: row.shared.map((position) => `#${position}`).join(', ') })}
                </p>
              )}
            </li>
          ))}
        </ol>
        <p className="text-muted-foreground">{m.collection_shift_draft()}</p>
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" className="ui-control" variant="outline" onClick={() => setStep('edit')}>
            {m.collection_shift_edit()}
          </Button>
          <Button
            type="button"
            className="ui-control"
            onClick={() => apply(new Map(changes.map((row) => [row.id, row.note])))}
          >
            {m.collection_shift_apply()}
          </Button>
        </div>
      </div>
    );
  return (
    <form
      method="post"
      className="min-w-0 space-y-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (changes?.length) setStep('review');
      }}
    >
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <label className="grid gap-1 font-medium">
          {m.collection_shift_days()}
          <Input
            type="number"
            required
            min={1}
            step={1}
            className="w-24"
            value={days}
            onChange={(event) => setDays(event.target.value)}
          />
        </label>
        <RadioGroup
          aria-label={m.collection_shift_title()}
          className="flex w-auto flex-wrap gap-x-4"
          value={direction}
          onValueChange={(value) => setDirection(value === 'earlier' ? 'earlier' : 'later')}
        >
          {(['later', 'earlier'] as const).map((value) => (
            <label key={value} className="ui-control flex cursor-pointer items-center gap-2">
              <RadioGroupItem value={value} />
              {value === 'later' ? m.collection_shift_later() : m.collection_shift_earlier()}
            </label>
          ))}
        </RadioGroup>
      </div>
      {skipped > 0 && <p className="text-muted-foreground">{m.collection_shift_skipped({ count: skipped })}</p>}
      <ol className="divide-y border-t">
        {rows.map((row) => (
          <li key={row.id}>
            <label className="ui-control flex cursor-pointer items-center gap-3 py-2 wrap-anywhere">
              <Checkbox
                ref={row === firstChecked ? firstChoice : undefined}
                className="scroll-mb-32"
                checked={checked.has(row.id)}
                disabled={checked.size >= limit && !checked.has(row.id)}
                onCheckedChange={(value) =>
                  setChecked((current) => {
                    const next = new Set(current);
                    if (value) next.add(row.id);
                    else next.delete(row.id);
                    return next;
                  })
                }
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {row.position}. {row.chapter}
                </span>
                <span className="text-muted-foreground">{row.title}</span>
              </span>
              <time dateTime={row.day} className="shrink-0 tabular-nums">
                {readingDate(row.day, locale)}
              </time>
            </label>
          </li>
        ))}
      </ol>
      <div className="sticky bottom-0 space-y-2 border-t bg-popover pt-3 after:absolute after:inset-x-0 after:top-full after:h-[max(1.5rem,env(safe-area-inset-bottom))] after:bg-popover">
        {checked.size >= limit && <p>{m.collection_plan_limit()}</p>}
        {!changes && checked.size <= limit && <p role="alert">{m.collection_shift_invalid()}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" className="ui-control" disabled={!changes?.length}>
            {m.collection_shift_review({ count: checked.size })}
          </Button>
          {rows.length > limit && (
            <Button
              type="button"
              variant="ghost"
              className="ui-control"
              disabled={!checked.size}
              onClick={() => {
                firstChoice.current?.focus();
                setChecked(new Set());
              }}
            >
              {m.collection_workbench_clear_selection()}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
