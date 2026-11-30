import { MapPinIcon } from 'lucide-react';
import type { MenuEntry } from './menu.tsx';

export function entryLinkProps(entry: Extract<MenuEntry, { type: 'link' }>) {
  return {
    // Removing the destination also prevents native open-in-new-tab actions.
    href: entry.disabled ? undefined : entry.href,
    'aria-current': entry.current ? ('page' as const) : undefined,
    ...(entry.disabled ? { 'aria-disabled': true, tabIndex: -1 } : {}),
  };
}

export function EntryLabel({ label, current }: { label: string; current?: boolean }) {
  return (
    <>
      <span data-slot="menu-entry-label" className="min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere]">
        {label}
      </span>
      {current && <MapPinIcon data-slot="menu-current-indicator" aria-hidden="true" className="ms-auto shrink-0" />}
    </>
  );
}
