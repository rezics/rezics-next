import { useId } from 'react';
import { EVENT_LIMITS, EVENT_PERIODS, isStoryDate } from '@rezics/filter';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { eventPeriodLabel } from '../../subject/event-time';
import type { SnakInput } from './statement-editor-contract';

const reveal = 'rezics:revealAt';
const order = 'rezics:storyPosition';
const date = 'rezics:storyDate';
const period = 'rezics:storyPeriod';
const approximate = 'rezics:approximate';
const storyFields = [reveal, order, date, period];

type Part = {
  property: { id: string; data_type: 'quantity' | 'string' };
  value: { type: 'value'; content: string | { amount: string; unit: '1' } };
};

export function eventFields(property: string, admitted: readonly string[] = []) {
  if (property === 'rezics:storyWork' && storyFields.every((id) => admitted.includes(id))) return storyFields;
  if (['wdt:P585', 'schema:startDate', 'schema:endDate'].includes(property) && admitted.includes(approximate))
    return [approximate];
  return [];
}

function text(parts: readonly SnakInput[], property: string) {
  const value = parts.find((part) => part.property.id === property)?.value;
  if (value?.type !== 'value') return '';
  const content = value.content;
  if (typeof content === 'string') return content;
  return content && typeof content === 'object' && 'amount' in content && typeof content.amount === 'string'
    ? content.amount.replace(/^\+/, '')
    : '';
}

function position(value: string) {
  return /^[1-9]\d{0,9}$/.test(value) && Number(value) <= EVENT_LIMITS.progress;
}

export function invalidStory(parts: readonly SnakInput[]) {
  const day = text(parts, date);
  const when = text(parts, period);
  const index = text(parts, order);
  return (
    !position(text(parts, reveal)) ||
    (!!index && !position(index)) ||
    (!!day && !isStoryDate(day)) ||
    (!!when && (!day || !EVENT_PERIODS.some((value) => value === when)))
  );
}

/** Story progress and chronology always edit the same assertion. Keep new qualifiers absent until filled. */
export function EventFields<T extends SnakInput>({
  property,
  parts,
  locale,
  label,
  make,
  change,
  disabled,
}: {
  property: string;
  parts: readonly T[];
  locale: string;
  label: (id: string) => string;
  make: (part: Part) => T;
  change: (parts: T[]) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const o = { locale: locale as never };
  function set(key: string, value: string, numeric = false) {
    if (disabled) return;
    const next = parts.filter((part) => part.property.id !== key);
    if (value)
      next.push(
        make({
          property: { id: key, data_type: numeric ? 'quantity' : 'string' },
          value: { type: 'value', content: numeric ? { amount: '+' + value, unit: '1' } : value },
        }),
      );
    change(next);
  }
  if (property !== 'rezics:storyWork')
    return (
      <Field orientation="horizontal">
        <Checkbox
          id={id}
          checked={text(parts, approximate) === 'circa'}
          disabled={disabled}
          onCheckedChange={(checked) => set(approximate, checked ? 'circa' : '')}
        />
        <FieldLabel htmlFor={id}>{m.catalogue_event_approximate({}, o)}</FieldLabel>
      </Field>
    );
  const day = text(parts, date);
  const when = text(parts, period);
  const invalidDate = (!!day && !isStoryDate(day)) || (!!when && !day);
  return (
    <fieldset className="min-w-0 space-y-3" disabled={disabled}>
      <p id={id + '-progress'} className="text-sm text-muted-foreground">
        {m.catalogue_event_reveal_hint({}, o)}
      </p>
      <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
        {[reveal, order].map((key) => {
          const value = text(parts, key);
          const invalid = !!value && !position(value);
          const control = id + key;
          return (
            <Field key={key}>
              <FieldLabel htmlFor={control}>
                {label(key)}
                {key === reveal && (
                  <span className="font-normal text-muted-foreground">{m.catalogue_event_required({}, o)}</span>
                )}
              </FieldLabel>
              <Input
                id={control}
                inputMode="numeric"
                aria-required={key === reveal}
                value={value}
                aria-invalid={invalid}
                aria-describedby={invalid ? control + '-error' : id + '-progress'}
                onChange={(event) => set(key, event.target.value.replace(/^\+/, ''), true)}
              />
              {invalid && (
                <FieldDescription id={control + '-error'}>
                  {m.event_progress_error({ last: EVENT_LIMITS.progress }, o)}
                </FieldDescription>
              )}
            </Field>
          );
        })}
        <Field>
          <FieldLabel htmlFor={id + '-day'}>{label(date)}</FieldLabel>
          <Input
            id={id + '-day'}
            placeholder="08-30"
            value={day}
            maxLength={5}
            aria-invalid={invalidDate}
            aria-describedby={id + '-hint'}
            onChange={(event) => set(date, event.target.value)}
          />
          <FieldDescription id={id + '-hint'}>{m.catalogue_event_date_hint({}, o)}</FieldDescription>
        </Field>
        <ChoiceField
          label={label(period)}
          value={when}
          disabled={!!disabled || (!when && !isStoryDate(day))}
          items={[
            { value: '', label: m.correction_choose({}, o) },
            ...EVENT_PERIODS.map((value) => ({
              value,
              label: eventPeriodLabel(value, locale),
            })),
          ]}
          onValueChange={(value) => set(period, value)}
        />
      </div>
    </fieldset>
  );
}
