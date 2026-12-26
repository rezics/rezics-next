'use client';

import { useId, type AriaAttributes, type ReactNode, type Ref } from 'react';
import { Field, FieldLabel } from '../shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../shadcn/select';
import { cn } from '../utils';

export type ChoiceItem<Value extends string = string> = {
  value: Value;
  label: ReactNode;
  lang?: string | undefined;
  disabled?: boolean | undefined;
};

export type ChoiceFieldProps<Value extends string = string> = {
  items: readonly ChoiceItem<Value>[];
  value?: Value | undefined;
  defaultValue?: Value | undefined;
  onValueChange?: ((value: Value) => void) | undefined;
  name?: string | undefined;
  form?: string | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  label?: ReactNode;
  id?: string | undefined;
  ref?: Ref<HTMLButtonElement> | undefined;
  className?: string | undefined;
} & Pick<AriaAttributes, 'aria-label' | 'aria-labelledby' | 'aria-describedby' | 'aria-invalid'> &
  ({ label: NonNullable<ReactNode> } | { id: string } | { 'aria-label': string } | { 'aria-labelledby': string });

/**
 * Choose one string from a known list. Supply a label or connect the trigger to an existing label.
 * Give the empty choice its own translated item with value "". A named field submits that same string.
 */
export function ChoiceField<Value extends string>({
  items,
  value,
  defaultValue,
  onValueChange,
  name,
  form,
  required,
  disabled,
  label,
  id,
  ref,
  className,
  ...aria
}: ChoiceFieldProps<Value>) {
  const generatedId = useId();
  const triggerId = id ?? `${generatedId}-trigger`;
  const initial = defaultValue ?? items.find((item) => !item.disabled)?.value;
  const options = items.map((item) => ({
    ...item,
    value: item.value || null,
    label: item.lang ? <span lang={item.lang}>{item.label}</span> : item.label,
  }));
  const control = (
    <Select<Value, false>
      items={options}
      name={name}
      form={form}
      required={required}
      disabled={disabled}
      value={value === undefined ? undefined : value || null}
      defaultValue={initial || null}
      onValueChange={(next) => {
        const selected = items.find((item) => item.value === (next ?? ''));
        if (selected && !selected.disabled) onValueChange?.(selected.value);
      }}
    >
      <SelectTrigger
        ref={ref}
        id={triggerId}
        aria-labelledby={label != null ? generatedId : undefined}
        {...aria}
        className={cn('w-full min-w-0 max-w-full', className)}
      >
        <SelectValue className="min-w-0 truncate" />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false} className="max-w-(--available-width)">
        <SelectGroup>
          {options.map((item) => (
            <SelectItem
              key={item.value ?? ''}
              value={item.value}
              disabled={item.disabled}
              className="[&>span:first-child]:min-w-0 [&>span:first-child]:shrink [&>span:first-child]:wrap-anywhere [&>span:first-child]:whitespace-normal"
            >
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
  if (label == null) return control;
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel id={generatedId} htmlFor={triggerId}>
        {label}
      </FieldLabel>
      {control}
    </Field>
  );
}
