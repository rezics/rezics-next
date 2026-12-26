import { ChoiceField } from '@rezics/ui/choice-field';
import { cn } from '@rezics/ui/utils';
import { useHydrated } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

type GetChoiceProps = {
  id: string;
  name: string | undefined;
  items: readonly { value: string; label: string }[];
  defaultValue: string;
  disabled?: boolean;
  className?: string;
  'aria-describedby'?: string;
  onValueChange?: (value: string) => void;
  /** A directory that applies changes immediately only needs a submit button on the server. */
  fallbackForm?: (field: ReactNode) => ReactNode;
};

/** A GET form must work before scripts load. Carry the browser's current selection across hydration. */
export function GetChoiceField({ items, defaultValue, onValueChange, fallbackForm, ...props }: GetChoiceProps) {
  const hydrated = useHydrated();
  const [initial, setInitial] = useState(hydrated ? defaultValue : undefined);
  const fallback = useRef<HTMLSelectElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const handoff = useRef<{ value: string; focused: boolean } | null>(null);
  useLayoutEffect(() => {
    const field = fallback.current;
    if (field) {
      handoff.current = { value: field.value, focused: field === field.ownerDocument.activeElement };
      setInitial(field.value);
      return;
    }
    // Consume the edit once, after replacement. Replayed effects must not navigate twice.
    const edit = handoff.current;
    if (!edit) return;
    handoff.current = null;
    if (edit.focused) trigger.current?.focus({ preventScroll: true });
    if (edit.value !== defaultValue) onValueChange?.(edit.value);
  }, [initial, defaultValue, onValueChange]);

  if (initial !== undefined) {
    return (
      <ChoiceField
        {...props}
        ref={trigger}
        items={items}
        {...(fallbackForm ? { value: defaultValue } : { defaultValue: initial })}
        onValueChange={onValueChange}
      />
    );
  }
  const field = (
    <select
      {...props}
      ref={fallback}
      defaultValue={defaultValue}
      className={cn(
        'ui-control w-full min-w-0 rounded-full border border-input bg-background px-3 text-sm',
        props.className,
      )}
    >
      {items.map(({ value, label }) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
  return fallbackForm ? fallbackForm(field) : field;
}
