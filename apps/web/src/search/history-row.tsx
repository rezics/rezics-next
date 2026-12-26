import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';

/** Keep the same disclosed identity on the action and its completion, even for an unavailable search. */
export function HistoryRow({
  id,
  name,
  context,
  headerLocale,
  unavailable,
  onRemove,
  children,
}: {
  id: string;
  name: string;
  context: string;
  headerLocale?: string;
  unavailable?: boolean;
  onRemove(source: HTMLButtonElement, message: string): void;
  children: ReactNode;
}) {
  const identity = { name: context ? `${name} · ${context}` : name };
  const options = headerLocale ? { locale: headerLocale as never } : undefined;
  return (
    <li
      className={cn(
        'flex min-w-0 max-w-full items-center gap-1 rounded-xl focus-within:bg-accent hover:bg-accent sm:w-fit',
        unavailable && 'text-muted-foreground',
      )}
    >
      {children}
      <Button
        type="button"
        size="icon"
        className="ui-touch-target"
        variant="ghost"
        aria-label={headerLocale ? m.header_search_remove_recent(identity, options) : m.search_history_remove(identity)}
        data-history-action=""
        data-history-id={id}
        onClick={(event) => onRemove(event.currentTarget, m.search_history_management_removed(identity, options))}
      >
        <X aria-hidden="true" />
      </Button>
    </li>
  );
}
