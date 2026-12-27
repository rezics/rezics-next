import type { ReactNode } from 'react';
import { MapPinIcon } from 'lucide-react';
import type { MenuEntry } from './menu.tsx';

/** Reserve one leading mark for each exclusive choice, including a choice backed by a URL. */
export function MenuChoiceMark({ selected }: { selected: boolean }) {
  return <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${selected ? 'bg-current' : ''}`} />;
}

export const menuRadioClass =
  'size-2 border-transparent data-checked:border-current data-checked:bg-current data-checked:text-foreground dark:bg-transparent dark:data-checked:bg-current [&>span]:hidden';

export function entryLinkProps(entry: Extract<MenuEntry, { type: 'link' }>) {
  return {
    // Removing the destination also prevents native open-in-new-tab actions.
    href: entry.disabled ? undefined : entry.href,
    'aria-current': entry.current ? ('page' as const) : undefined,
    ...(entry.disabled ? { 'aria-disabled': true, tabIndex: -1 } : {}),
  };
}

export function EntryLabel({ label, current, icon }: { label: string; current?: boolean; icon?: ReactNode }) {
  return (
    <>
      {icon && (
        <span data-slot="menu-entry-icon" aria-hidden="true" className="shrink-0 [&_svg]:size-4">
          {icon}
        </span>
      )}
      <span data-slot="menu-entry-label" className="min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere]">
        {label}
      </span>
      {current && <MapPinIcon data-slot="menu-current-indicator" aria-hidden="true" className="ms-auto shrink-0" />}
    </>
  );
}
