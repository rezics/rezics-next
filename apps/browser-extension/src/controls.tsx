import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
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
export function Warnings({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="notice" role="status">
      {items.slice(0, 6).map((text, i) => (
        <p key={i}>{text}</p>
      ))}
      {items.length > 6 && (
        <NativeDisclosure label={<>{items.length - 6} more warnings</>}>
          {items.slice(6).map((text, i) => (
            <p key={i}>{text}</p>
          ))}
        </NativeDisclosure>
      )}
    </div>
  );
}
export function toggle(ids: Set<string>, id: string) {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}
