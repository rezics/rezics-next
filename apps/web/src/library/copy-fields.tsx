import { useId } from 'react';
import { Alert } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { copyPurchaseChoices } from './copy-purchase';
import type { CopyItem } from './copies-read';
import { CalendarDayField } from './calendar-day-field';
import { copyFieldInputIsTooLong, copyTextFieldLimits, type CopyTextField } from './copy-field-input';
import {
  COPY_CONDITION_CLEAR,
  copyConditionChoices,
  copyConditionDisplayText,
  copyConditionDraftOf,
  type CopyConditionDraft,
} from './copy-condition';
import type { CopyConditionDisplay, CopyConditionEditing } from '@rezics/client';

export type CopyDraft = {
  platformId: string;
  externalItemId: string;
  platformAccount: string;
  status: string;
  location: string;
  source: string;
  purchase: string;
  acquiredOn: string;
  disposedOn: string;
  note: string;
  mediaCondition: string;
  packagingCondition: string;
};

export const copyDraftOf = (copy?: CopyItem): CopyDraft => ({
  status: copy?.status ?? '',
  platformId: copy?.platformId ?? '',
  externalItemId: copy?.externalItemId ?? '',
  platformAccount: copy?.platformAccount ?? '',
  location: copy?.location ?? '',
  source: copy?.source ?? '',
  purchase: copy?.purchase ?? '',
  acquiredOn: copy?.acquiredOn ?? '',
  disposedOn: copy?.disposedOn ?? '',
  note: copy?.note ?? '',
  mediaCondition: copyConditionDraftOf(copy?.mediaCondition),
  packagingCondition: copyConditionDraftOf(copy?.packagingCondition),
});

export function copyFieldLabel(field: CopyTextField): string {
  switch (field) {
    case 'location':
      return m.library_copy_location();
    case 'source':
      return m.library_copy_source();
    case 'note':
      return m.library_copy_note();
  }
}

function fieldMessage(field: CopyTextField, invalid: boolean): string {
  switch (field) {
    case 'location':
      return invalid ? m.library_copy_field_input_location_too_long() : m.library_copy_field_input_location_limit();
    case 'source':
      return invalid ? m.library_copy_field_input_source_too_long() : m.library_copy_field_input_source_limit();
    case 'note':
      return invalid ? m.library_copy_field_input_note_too_long() : m.library_copy_field_input_note_limit();
  }
}

export function invalidCopyFields(draft: CopyDraft): CopyTextField[] {
  return (['location', 'source', 'note'] as const).filter((field) => copyFieldInputIsTooLong(field, draft[field]));
}

/** Both the inline form and the dialog use the existing Unicode field grammar. */
export function CopyValidationSummary({
  fields,
  prefix,
  onFocusField,
}: {
  fields: CopyTextField[];
  prefix: string;
  onFocusField: (field: CopyTextField) => void;
}) {
  if (!fields.length) return null;
  return (
    <Alert variant="destructive" role="alert" aria-labelledby={`${prefix}-errors`} className="min-w-0">
      <h3 id={`${prefix}-errors`} className="font-medium">
        {m.library_copy_editor_correct_fields()}
      </h3>
      <ul className="list-inside list-disc">
        {fields.map((field) => (
          <li key={field}>
            <Button
              variant="link"
              size="sm"
              className="ui-control-sm justify-start px-0"
              nativeButton={false}
              render={
                <a
                  href={`#${prefix}-${field}`}
                  onClick={(event) => {
                    event.preventDefault();
                    onFocusField(field);
                  }}
                />
              }
            >
              {fieldMessage(field, true)}
            </Button>
          </li>
        ))}
      </ul>
    </Alert>
  );
}

function CopyTextInput({
  field,
  value,
  prefix,
  showErrors,
  onChange,
}: {
  field: CopyTextField;
  value: string;
  prefix: string;
  showErrors: boolean;
  onChange: (value: string) => void;
}) {
  const id = `${prefix}-${field}`;
  const invalid = showErrors && copyFieldInputIsTooLong(field, value);
  const length = Array.from(value).length;
  const attributes = {
    id,
    name: field,
    value,
    'aria-invalid': invalid || undefined,
    'aria-describedby': `${id}-hint ${id}-count`,
    autoComplete: 'off',
  } as const;
  return (
    <Field>
      <FieldLabel htmlFor={id}>{copyFieldLabel(field)}</FieldLabel>
      {field === 'note' ? (
        <Textarea
          {...attributes}
          className="min-h-36 min-w-0 max-w-full resize-y [overflow-wrap:anywhere]"
          rows={6}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      ) : (
        <Input {...attributes} type="text" onChange={(event) => onChange(event.currentTarget.value)} />
      )}
      <div className="flex min-w-0 flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
        <p id={`${id}-hint`} className={invalid ? 'text-destructive' : 'text-muted-foreground'}>
          {fieldMessage(field, invalid)}
        </p>
        <p id={`${id}-count`} className="text-muted-foreground tabular-nums">
          {m.library_copy_editor_character_count({ count: String(length), limit: String(copyTextFieldLimits[field]) })}
        </p>
      </div>
    </Field>
  );
}

function CopyDateInput({
  field,
  value,
  prefix,
  onChange,
}: {
  field: 'acquiredOn' | 'disposedOn';
  value: string;
  prefix: string;
  onChange: (value: string) => void;
}) {
  return (
    <CalendarDayField
      id={`${prefix}-${field}`}
      name={field}
      label={field === 'acquiredOn' ? m.library_copy_acquired() : m.library_copy_disposed()}
      value={value}
      describedBy={`${prefix}-dates-hint`}
      onChange={onChange}
    />
  );
}

/** Disclosure never unmounts its fields, including invalid controls and their selection. */
export function CopyOptionalFields({
  draft,
  prefix,
  expanded,
  showErrors,
  onExpandedChange,
  onChange,
  platform,
  showPlatform,
  disabled,
  condition,
}: {
  platform?: React.ReactNode;
  showPlatform?: boolean;
  disabled: boolean;
  draft: CopyDraft;
  prefix: string;
  expanded: boolean;
  showErrors: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onChange: <K extends keyof CopyDraft>(field: K, value: CopyDraft[K]) => void;
  condition?:
    | {
        editing: CopyConditionEditing | undefined;
        media: CopyConditionDisplay | undefined;
        packaging: CopyConditionDisplay | undefined;
        disabled: boolean;
      }
    | undefined;
}) {
  return (
    <section className="min-w-0 space-y-4">
      <CopyTextInput
        field="location"
        value={draft.location}
        prefix={prefix}
        showErrors={showErrors}
        onChange={(value) => onChange('location', value)}
      />
      {showPlatform ? platform : null}
      <Button
        type="button"
        variant="link"
        size="sm"
        className="ui-control-sm min-w-8 justify-start px-0 text-left"
        aria-controls={`${prefix}-optional`}
        aria-expanded={expanded}
        onClick={() => onExpandedChange(!expanded)}
      >
        {expanded ? m.library_copy_less() : m.library_copy_more()}
      </Button>
      <div id={`${prefix}-optional`} hidden={!expanded} className="min-w-0 space-y-5">
        <h3 className="font-medium">{m.library_copy_editor_optional_title()}</h3>
        {!showPlatform ? platform : null}
        <CopyTextInput
          field="source"
          value={draft.source}
          prefix={prefix}
          showErrors={showErrors}
          onChange={(value) => onChange('source', value)}
        />
        <CopyChoiceField
          name="purchase"
          label={m.library_copy_purchase()}
          value={draft.purchase}
          choices={copyPurchaseChoices()}
          disabled={disabled}
          onChange={(value) => onChange('purchase', value)}
        />
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <CopyDateInput
            field="acquiredOn"
            value={draft.acquiredOn}
            prefix={prefix}
            onChange={(value) => onChange('acquiredOn', value)}
          />
          <CopyDateInput
            field="disposedOn"
            value={draft.disposedOn}
            prefix={prefix}
            onChange={(value) => onChange('disposedOn', value)}
          />
        </div>
        <p id={`${prefix}-dates-hint`} className="text-sm text-muted-foreground">
          {m.library_copy_editor_dates_hint()}
        </p>
        <CopyTextInput
          field="note"
          value={draft.note}
          prefix={prefix}
          showErrors={showErrors}
          onChange={(value) => onChange('note', value)}
        />
        {condition ? (
          <CopyConditionFields
            prefix={prefix}
            draft={draft}
            editing={condition.editing}
            media={condition.media}
            packaging={condition.packaging}
            disabled={condition.disabled}
            onChange={onChange}
          />
        ) : null}
      </div>
    </section>
  );
}

export function CopyConditionFields({
  prefix,
  draft,
  editing,
  media,
  packaging,
  disabled,
  onChange,
}: {
  prefix: string;
  draft: CopyConditionDraft;
  editing: CopyConditionEditing | undefined;
  media: CopyConditionDisplay | undefined;
  packaging: CopyConditionDisplay | undefined;
  disabled: boolean;
  onChange: <K extends keyof CopyDraft>(field: K, value: CopyDraft[K]) => void;
}) {
  const supported = editing?.state === 'supported';
  if (!supported && (!media || media.state === 'not_recorded') && (!packaging || packaging.state === 'not_recorded'))
    return null;
  const choices = copyConditionChoices(
    supported && editing.choices.length ? editing.choices.map(({ id }) => id) : undefined,
  );
  return (
    <section className="min-w-0 space-y-4">
      <h3 className="font-medium">{m.library_copy_condition_title()}</h3>
      <CopyConditionSelect
        field="mediaCondition"
        label={m.library_copy_condition_media()}
        value={draft.mediaCondition}
        current={media}
        choices={choices}
        supported={supported}
        disabled={disabled}
        prefix={prefix}
        onChange={(value) => onChange('mediaCondition', value)}
      />
      <CopyConditionSelect
        field="packagingCondition"
        label={m.library_copy_condition_packaging()}
        value={draft.packagingCondition}
        current={packaging}
        choices={choices}
        supported={supported}
        disabled={disabled}
        prefix={prefix}
        onChange={(value) => onChange('packagingCondition', value)}
      />
    </section>
  );
}

function CopyConditionSelect({
  field,
  label,
  value,
  current,
  choices,
  supported,
  disabled,
  prefix,
  onChange,
}: {
  field: 'mediaCondition' | 'packagingCondition';
  label: string;
  value: string;
  current: CopyConditionDisplay | undefined;
  choices: { id: string; label: string }[];
  supported: boolean;
  disabled: boolean;
  prefix: string;
  onChange: (value: string) => void;
}) {
  const id = `${prefix}-${field}`;
  if (!supported) {
    if (!current || current.state === 'not_recorded') return null;
    return (
      <p className="text-sm">
        <span className="text-muted-foreground">{label}: </span>
        {copyConditionDisplayText(current)}
      </p>
    );
  }
  const hasObservation = current && current.state !== 'not_recorded';
  const conditionOptions = [
    { value: null, label: hasObservation ? m.library_copy_condition_omit() : m.library_copy_condition_not_recorded() },
    ...(hasObservation ? [{ value: COPY_CONDITION_CLEAR, label: m.library_copy_condition_cleared() }] : []),
    ...choices.map((choice) => ({ value: choice.id, label: choice.label })),
  ];
  return (
    <Field>
      <FieldLabel id={`${id}-label`} htmlFor={id}>
        {label}
      </FieldLabel>
      <Select<string, false>
        items={conditionOptions}
        name={field}
        disabled={disabled}
        value={value || null}
        onValueChange={(next) => onChange(next ?? copyConditionDraftOf(current))}
      >
        <SelectTrigger id={id} aria-labelledby={`${id}-label`} className="w-full min-w-0 max-w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {conditionOptions.map(({ value, label, ...itemProps }) => (
              <SelectItem key={value ?? ''} value={value} {...itemProps}>
                {label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

export function CopyChoiceField({
  name,
  disabled = false,
  label,
  value,
  choices,
  onChange,
}: {
  name: string;
  disabled?: boolean;
  label: string;
  value: string;
  choices: { id: string; label: string; labelLanguage?: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const selected = choices.find((choice) => choice.id === value);
  const profileChoiceOptions = choices.map((choice) => ({
    value: choice.id,
    label: choice.label,
    lang: choice.labelLanguage,
  }));
  return (
    <Field>
      <FieldLabel id={`${id}-label`} htmlFor={id}>
        {label}
      </FieldLabel>
      <Select<string, false>
        items={profileChoiceOptions}
        disabled={disabled}
        name={name}
        value={value}
        onValueChange={(next) => next !== null && onChange(next)}
      >
        <SelectTrigger
          id={id}
          aria-labelledby={`${id}-label`}
          lang={selected?.labelLanguage}
          className="w-full min-w-0 max-w-full"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {profileChoiceOptions.map(({ value, label, ...itemProps }) => (
              <SelectItem key={value ?? ''} value={value} {...itemProps}>
                {label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
