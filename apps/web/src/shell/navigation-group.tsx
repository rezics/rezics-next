import type { ReactNode } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { shellNavigationLinkClass } from './navigation-view';

/** Native disclosure keeps the same sections usable in the rail, phone drawer, and script-free shell. */
export function ShellNavigationGroup({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <details open aria-label={label} className="group/nav-section mt-2 min-w-0 border-t border-border/60 pt-2">
      <summary
        className={`${shellNavigationLinkClass} list-none cursor-pointer font-semibold [&::-webkit-details-marker]:hidden`}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 group-data-[collapsible=icon]:sr-only">{label}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground group-open/nav-section:rotate-180 group-data-[collapsible=icon]:hidden"
        />
      </summary>
      <div className="hidden min-w-0 pt-1 group-open/nav-section:block">{children}</div>
    </details>
  );
}
