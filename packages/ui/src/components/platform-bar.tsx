import type { ReactNode } from 'react';
import { cn } from '../utils';

export const platformSearchClass = 'col-span-2 col-start-1 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1';

/** Shared Web and Browser header geometry. The middle slot keeps search mounted when it moves below the actions. */
export function PlatformBar({
  leading,
  children,
  actions,
  compact = false,
  actionsClassName,
}: {
  leading: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  compact?: boolean;
  actionsClassName?: string;
}) {
  return (
    <div
      data-platform-bar
      className={cn(
        'min-h-[calc(4rem-1px)] w-full items-center py-2',
        compact
          ? 'flex gap-x-[clamp(.25rem,1vw,1rem)] px-[clamp(.375rem,1vw,1rem)]'
          : 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 px-3 md:grid-cols-[auto_minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_clamp(18rem,calc(100%_-_42rem),40rem)_minmax(0,1fr)] lg:gap-x-4',
      )}
    >
      <div
        data-shell-header-leading
        className="col-start-1 row-start-1 flex min-h-11 min-w-0 items-center gap-1 sm:gap-2 lg:min-h-10"
      >
        {leading}
      </div>
      <div
        data-shell-header-middle
        className={
          compact
            ? 'flex min-w-0 flex-[1_0_5.25rem] items-center gap-1 max-md:basis-[5.75rem] pointer-coarse:basis-[5.75rem]'
            : 'contents'
        }
      >
        {children}
      </div>
      <div
        data-shell-header-actions
        className={cn(
          'row-start-1 flex min-w-0 items-center justify-end justify-self-end gap-1',
          compact ? 'shrink-0' : 'col-start-2 flex-wrap md:max-w-80 md:col-start-3',
          actionsClassName,
        )}
      >
        {actions}
      </div>
    </div>
  );
}

export const shellNavigationLinkClass =
  'ui-touch-target flex min-h-10 min-w-0 items-center gap-3 rounded-full px-3 py-2 text-sm wrap-anywhere whitespace-normal outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-ring aria-disabled:pointer-events-none aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold aria-[current=page]:text-sidebar-accent-foreground aria-[current=location]:bg-sidebar-accent aria-[current=location]:font-semibold aria-[current=location]:text-sidebar-accent-foreground';

export const phoneTabClass =
  'ui-touch-target relative flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 py-1 text-center text-xs leading-tight wrap-anywhere font-medium text-muted-foreground outline-none transition-colors duration-150 motion-reduce:transition-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30 aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-foreground';
