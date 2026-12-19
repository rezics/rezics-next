import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

export function Check({
  children,
  checked,
  set,
  disabled = false,
}: {
  children: ReactNode;
  checked: boolean;
  set: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="check">
      <NativeCheckbox disabled={disabled} checked={checked} onChange={(e) => set(e.target.checked)} />
      {children}
    </label>
  );
}
export function Choice<T extends string>({
  label,
  options,
  value,
  set,
}: {
  label: string;
  options: Record<T, string>;
  value: T;
  set: (v: T) => void;
}) {
  return (
    <label className="field">
      {label}
      <NativeSelect className="w-full" value={value} onChange={(e) => set(e.target.value as T)}>
        {Object.keys(options).map((id) => (
          <NativeSelectOption key={id} value={id}>
            {options[id as T]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}
export function Pager({
  start,
  set,
  count,
  step = 25,
}: {
  start: number;
  set: (n: number) => void;
  count: number;
  step?: number;
}) {
  if (count <= step) return null;
  return (
    <div className="row justify-center">
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Previous"
        disabled={!start}
        onClick={() => set(Math.max(0, start - step))}
      >
        <ChevronLeft />
      </Button>
      <span>
        {start + 1}–{Math.min(start + step, count)} of {count}
      </span>
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Next"
        disabled={start + step >= count}
        onClick={() => set(start + step)}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
export function Warnings({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="notice" role="status">
      {items.slice(0, 6).map((text, i) => (
        <p key={i}>{text}</p>
      ))}
      {items.length > 6 && (
        <details>
          <summary>{items.length - 6} more warnings</summary>
          {items.slice(6).map((text, i) => (
            <p key={i}>{text}</p>
          ))}
        </details>
      )}
    </div>
  );
}
export function toggle(ids: Set<string>, id: string) {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}
