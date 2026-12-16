import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../shadcn/dropdown-menu.tsx';

export function SortSelector({ label, current, children }: { label: string; current: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-slot="sort-selector"
        aria-label={`${label} ${current}`}
        className="ui-touch-target inline-flex min-h-9 min-w-0 items-center gap-1 rounded-full px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        {current}
        <ChevronDownIcon aria-hidden className="size-3.5 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent aria-label={label} className="w-max min-w-36">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Route orders keep their real link, including modified clicks and browser navigation. */
export function SortOption({
  selected,
  children,
  link,
  onSelect,
}: {
  selected: boolean;
  children: ReactNode;
} & ({ link: ReactElement; onSelect?: never } | { link?: never; onSelect: () => void })) {
  return (
    <DropdownMenuItem
      {...(link
        ? { render: link, 'aria-current': selected ? ('page' as const) : undefined }
        : { onClick: onSelect, 'aria-current': selected })}
      className="ui-touch-target justify-between"
    >
      {children}
      {selected && <CheckIcon aria-hidden className="size-4" />}
    </DropdownMenuItem>
  );
}
