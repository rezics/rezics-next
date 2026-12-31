'use client';

import {
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type AriaAttributes,
  type ReactNode,
  type Ref,
} from 'react';
import { ResponsiveDialogHost } from '../components/responsive-dialog-host';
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
  /** Use this for draft and feedback changes. Selecting an item does not fire a native form change. */
  onValueChange?: ((value: Value) => void) | undefined;
  name?: string | undefined;
  form?: string | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  label?: ReactNode;
  id?: string | undefined;
  ref?: Ref<HTMLButtonElement> | undefined;
  className?: string | undefined;
  /** Keep the full selected label visible when the distinction may occur at the end. */
  wrap?: boolean | undefined;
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
  wrap,
  ...aria
}: ChoiceFieldProps<Value>) {
  const generatedId = useId();
  const triggerId = id ?? `${generatedId}-trigger`;
  const initial = defaultValue ?? items.find((item) => !item.disabled)?.value;
  const [draft, setDraft] = useState(initial);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useContext(ResponsiveDialogHost);
  useImperativeHandle(ref, () => trigger.current!, []);
  const controlled = value !== undefined;
  // Base UI serializes the current value into an input. Reset that value along with the visible label.
  useEffect(() => {
    const owner = trigger.current?.form;
    if (controlled || !owner) return;
    function reset(event: Event) {
      queueMicrotask(() => {
        if (!event.defaultPrevented) setDraft(initial);
      });
    }
    owner.addEventListener('reset', reset);
    return () => owner.removeEventListener('reset', reset);
  }, [controlled, form, initial]);
  const current = controlled ? value : items.some((item) => item.value === draft) ? draft : initial;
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
      value={current || null}
      onValueChange={(next) => {
        const selected = items.find((item) => item.value === (next ?? ''));
        if (!selected || selected.disabled) return;
        if (!controlled) setDraft(selected.value);
        onValueChange?.(selected.value);
      }}
    >
      <SelectTrigger
        ref={trigger}
        form={form}
        id={triggerId}
        aria-labelledby={label != null ? generatedId : undefined}
        {...aria}
        className={cn(
          'w-full min-w-0 max-w-full',
          wrap && 'ui-control data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none',
          !required && items.some((item) => item.value === '' && !item.disabled) && 'data-placeholder:text-foreground',
          className,
        )}
      >
        <SelectValue
          className={cn('block! min-w-0 text-start', wrap ? 'whitespace-normal wrap-anywhere' : 'truncate')}
        />
      </SelectTrigger>
      <SelectContent
        portalContainer={dialog}
        align="start"
        alignItemWithTrigger={false}
        className="max-w-(--available-width)"
      >
        <SelectGroup>
          {options.map((item) => (
            <SelectItem key={item.value ?? ''} value={item.value} disabled={item.disabled}>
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
