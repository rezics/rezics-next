import { Button } from '@rezics/ui/shadcn/button';
import { ArrowUp, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';

export function PlanOrder<T>({
  items,
  render,
  name,
  change,
}: {
  items: readonly T[];
  render: (item: T, index: number) => ReactNode;
  name: (item: T) => string;
  change: (next: T[]) => void;
}) {
  return (
    <ol className="min-w-0 divide-y text-sm">
      {items.map((item, index) => (
        <li key={index} className="flex min-w-0 items-center gap-2 py-1">
          <span className="tabular-nums text-muted-foreground">{index + 1}.</span>
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{render(item, index)}</div>
          {index > 0 && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="ui-touch-target"
              aria-label={m.library_member_move_up() + ' · ' + name(item)}
              onClick={(event) => {
                const row = event.currentTarget.closest('li')?.previousElementSibling;
                const next = [...items];
                next.splice(index, 1);
                next.splice(index - 1, 0, item);
                change(next);
                row?.querySelector('button')?.focus();
              }}
            >
              <ArrowUp aria-hidden />
            </Button>
          )}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="ui-touch-target"
            aria-label={m.library_remove() + ' · ' + name(item)}
            onClick={(event) => {
              const row = event.currentTarget.closest('li');
              const target = index === items.length - 1 ? row?.previousElementSibling : row;
              change(items.filter((_, i) => i !== index));
              target?.querySelector('button:last-of-type')?.focus();
            }}
          >
            <X aria-hidden />
          </Button>
        </li>
      ))}
    </ol>
  );
}
