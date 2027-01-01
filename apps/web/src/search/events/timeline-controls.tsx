import { useId, useRef, useState, type ReactNode } from 'react';
import { EVENT_LIMITS, type EventScope, type EventSelection, type EventRelationFilter } from '@rezics/filter';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Input } from '@rezics/ui/shadcn/input';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { m } from '../../paraglide/messages.js';
import { diagnoseText, type TextDiagnostic, TEXT_LIMITS } from '../../../../../packages/search-text/src/index.ts';
import { queryTextDiagnosis } from '../query-text-recovery';
import { periodDraft, readPeriod, type PeriodDraft } from './bounds';
import { eventLocale, unitLabel } from '../../subject/event-time';

type Controls = {
  locale: string;
  scope: EventScope;
  selection: EventSelection;
  apply(selection: EventSelection): void;
};

export function EventOrder({ locale, scope, selection, apply }: Controls) {
  const options = eventLocale(locale);
  const order =
    selection.order === 'reveal'
      ? selection.direction === 'desc'
        ? 'reveal-desc'
        : 'reveal'
      : (selection.direction ?? 'asc');
  return (
    <ChoiceField
      aria-label={m.search_sort_label({}, options)}
      className="w-auto max-w-full"
      value={order}
      items={
        scope.axis === 'calendar'
          ? [
              { value: 'asc', label: m.event_earliest({}, options) },
              { value: 'desc', label: m.event_latest({}, options) },
            ]
          : [
              { value: 'asc', label: m.event_chronology({}, options) },
              { value: 'desc', label: m.event_latest({}, options) },
              { value: 'reveal', label: m.event_reveal({}, options) },
              { value: 'reveal-desc', label: m.event_reveal_desc({}, options) },
            ]
      }
      onValueChange={(value) => {
        const { direction: _direction, order: _order, ...rest } = selection;
        apply({
          ...rest,
          ...(value.startsWith('reveal') ? { order: 'reveal' } : {}),
          ...(value.endsWith('desc') ? { direction: 'desc' } : {}),
        });
      }}
    />
  );
}

export function ProgressControl({ scope, selection, locale, apply }: Controls) {
  const id = useId();
  const [raw, setRaw] = useState(String(selection.through ?? 1));
  const [invalid, setInvalid] = useState(false);
  if (scope.axis !== 'story') return null;
  const options = eventLocale(locale);
  const limit = scope.maxThrough;
  const label = m.event_progress({}, options);
  function choose(value: string) {
    const through = Number(value);
    if (!/^[0-9]+$/.test(value) || through < 1 || through > limit) {
      setInvalid(true);
      return;
    }
    // A later name or an option selected at a larger cut must not survive moving the cut backwards.
    const { text: _text, relations: _relations, ...order } = selection;
    apply({ ...(through < (selection.through ?? 1) ? order : selection), through });
  }
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {limit <= 48 ? (
          <ChoiceField
            id={id}
            items={Array.from({ length: limit }, (_, i) => ({
              value: String(i + 1),
              label: unitLabel(scope, i + 1, locale),
            }))}
            value={raw}
            onValueChange={choose}
            className="w-auto max-w-full"
          />
        ) : (
          <form
            className="flex min-w-0 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              choose(raw.trim());
            }}
          >
            <Input
              id={id}
              className="w-28"
              inputMode="numeric"
              maxLength={10}
              value={raw}
              aria-invalid={invalid}
              aria-describedby={id + '-hint'}
              onChange={(event) => {
                setRaw(event.target.value);
                setInvalid(false);
              }}
            />
            <Button type="submit" variant="secondary">
              {m.search_apply({}, options)}
            </Button>
          </form>
        )}
        {limit > 48 && (
          <span id={id + '-hint'} className={invalid ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
            {invalid
              ? m.event_progress_error({ last: limit }, options)
              : unitLabel(scope, selection.through ?? 1, locale)}
          </span>
        )}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{m.event_warning({}, options)}</p>
    </div>
  );
}

type RelationEditor = (props: {
  value: EventRelationFilter[];
  onChange(next: EventRelationFilter[]): void;
  limit: number;
}) => ReactNode;

export function TimelineControls({
  locale,
  scope,
  selection,
  apply,
  editRelations,
}: Controls & { editRelations?: RelationEditor }) {
  const id = useId();
  const options = eventLocale(locale);
  const [raw, setRaw] = useState(selection.text ?? '');
  const [period, setPeriod] = useState<PeriodDraft>(() => periodDraft(selection.range));
  const [estimates, setEstimates] = useState(selection.includeApproximate ?? false);
  const [relations, setRelations] = useState(selection.relations ?? []);
  const [error, setError] = useState<'invalid' | 'reversed' | TextDiagnostic>();
  const textField = useRef<HTMLInputElement>(null);
  const boundFields = useRef<HTMLDivElement>(null);
  const dateMode = period.mode;
  const periodOptions = [
    { value: 'all', label: m.event_all_dates({}, options) },
    { value: 'year', label: m.event_one_year({}, options) },
    { value: 'century', label: m.event_century({}, options) },
    { value: 'range', label: m.event_range({}, options) },
  ] as const;
  const order = {
    ...(selection.direction ? { direction: selection.direction } : {}),
    ...(selection.order ? { order: selection.order } : {}),
    ...(selection.through ? { through: selection.through } : {}),
  };
  const hint = dateMode === 'century' ? m.event_century_hint({}, options) : m.event_year_hint({}, options);
  const isRange = dateMode === 'range';
  function submit() {
    const text = raw.trim();
    const diagnostic = text && diagnoseText(text, 'literal');
    if (diagnostic) {
      setError(diagnostic);
      textField.current?.focus();
      textField.current?.setSelectionRange(diagnostic.start, diagnostic.end);
      return;
    }
    const value = readPeriod(period);
    if (value.error) {
      setError(value.error);
      boundFields.current?.querySelector('input')?.focus();
      return;
    }
    setError(undefined);
    apply({
      ...order,
      ...(text ? { text } : {}),
      ...(relations.length ? { relations } : {}),
      ...(scope.axis === 'calendar' && value.range
        ? { range: value.range, ...(estimates && { includeApproximate: true }) }
        : {}),
    });
  }
  function input(field: 'from' | 'to', label: string) {
    return (
      <div className="min-w-0 space-y-1">
        <label htmlFor={id + field} className="text-sm font-medium">
          {label}
        </label>
        <Input
          id={id + field}
          type="text"
          dir="ltr"
          value={period[field]}
          maxLength={23}
          autoComplete="off"
          aria-invalid={typeof error === 'string'}
          aria-describedby={id + 'hint' + (typeof error === 'string' ? ' ' + id + 'error' : '')}
          onChange={(e) => {
            setError(undefined);
            setPeriod({ ...period, [field]: e.target.value });
          }}
        />
      </div>
    );
  }
  return (
    <form
      aria-label={m.search_filters({}, options)}
      className="min-w-0 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="space-y-1">
        <label className="text-sm font-medium" htmlFor={id + 'text'}>
          {m.event_text({}, options)}
        </label>
        <Input
          id={id + 'text'}
          type="search"
          value={raw}
          ref={textField}
          autoComplete="off"
          maxLength={TEXT_LIMITS.bytes}
          aria-invalid={typeof error === 'object'}
          aria-describedby={typeof error === 'object' ? id + 'error' : undefined}
          onChange={(e) => {
            setRaw(e.target.value);
            setError(undefined);
          }}
        />
      </div>
      {scope.axis === 'calendar' && (
        <>
          <ChoiceField
            label={m.event_time({}, options)}
            value={dateMode}
            items={periodOptions}
            onValueChange={(value) => {
              setPeriod({ mode: value, from: '', to: '' });
              setError(undefined);
            }}
          />
          {dateMode !== 'all' && (
            <div ref={boundFields} className="space-y-2">
              <div className="flex gap-2">
                {input(
                  'from',
                  isRange
                    ? m.event_from({}, options)
                    : dateMode === 'year'
                      ? m.event_one_year({}, options)
                      : m.event_century({}, options),
                )}
                {isRange && input('to', m.event_to({}, options))}
              </div>
              <p id={id + 'hint'} className="text-xs leading-relaxed text-muted-foreground">
                {isRange ? m.event_range_hint({}, options) + ' ' : ''}
                {hint}
              </p>
              <label className="ui-touch-target flex cursor-pointer items-center gap-2 text-sm">
                <NativeCheckbox checked={estimates} onChange={(e) => setEstimates(e.target.checked)} />
                {m.event_approximate({}, options)}
              </label>
            </div>
          )}
        </>
      )}
      {editRelations?.({
        value: relations,
        onChange: setRelations,
        limit: EVENT_LIMITS.relations - (scope.relations?.length ?? 0),
      })}
      {error && (
        <p role="alert" id={id + 'error'} className="text-sm text-destructive">
          {typeof error === 'object'
            ? queryTextDiagnosis(error, options)
            : error === 'reversed'
              ? m.condition_calendar_reversed({}, options)
              : m.condition_calendar_invalid({}, options)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit">{m.search_apply({}, options)}</Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setRaw('');
            setPeriod(periodDraft());
            setEstimates(false);
            setError(undefined);
            setRelations([]);
            apply(order);
          }}
        >
          {m.refinement_clear({}, options)}
        </Button>
      </div>
    </form>
  );
}
