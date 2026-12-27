import { useId } from 'react';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import type { MemoDestination } from './memo-text-file';

/** Review the literal addresses without navigating or fetching anything from a file. */
export function MemoFileLinks({
  destinations,
  checked,
  change,
  disabled = false,
}: {
  destinations: MemoDestination[];
  checked: boolean;
  change: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0 text-sm">
      <Field orientation="horizontal" className="items-center gap-2 pl-1">
        <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={change} />
        <FieldLabel htmlFor={id} className="min-h-11 cursor-pointer">
          {m.notes_visitor_links({ count: destinations.length })}
        </FieldLabel>
      </Field>
      <ul
        tabIndex={0}
        className="max-h-28 space-y-1 overflow-auto rounded-lg bg-muted px-3 py-2 text-xs leading-relaxed [overflow-wrap:anywhere]"
      >
        {destinations.map(({ label, href }, index) => (
          <li key={index}>
            <bdi className="font-medium">{label}</bdi> · <bdi dir="ltr">{href}</bdi>
          </li>
        ))}
      </ul>
    </div>
  );
}
