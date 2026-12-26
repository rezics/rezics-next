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
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    const field = fallback.current;
    if (field) {
      restoreFocus.current = field === field.ownerDocument.activeElement;
      setInitial(field.value);
      if (field.value !== defaultValue) onValueChange?.(field.value);
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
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
