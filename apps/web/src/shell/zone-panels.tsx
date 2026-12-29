import type { ReactElement, ReactNode } from 'react';
import { useRef, useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@rezics/ui/shadcn/sheet';

/** Keep the primary preview and its decision together even inside a narrow Zone or editor. */
export function ZoneColumns({
  label,
  inspector,
  children,
  navigation = false,
  below,
  drawerOnSmall = false,
}: {
  label: string;
  inspector: ReactNode;
  children: ReactNode;
  navigation?: boolean;
  below?: ReactNode;
  drawerOnSmall?: boolean;
}) {
  if (!inspector) return children;
  return (
    <div className="@container/columns min-w-0" data-zone-columns>
      <div
        data-below={!!below || undefined}
        className="grid min-w-0 items-start gap-5 @3xl/columns:grid-cols-[minmax(0,1fr)_clamp(18rem,30%,23rem)] @3xl/columns:data-[below]:grid-rows-[max-content_1fr] @3xl/columns:gap-7"
      >
        <div className="min-w-0">{children}</div>
        <aside
          aria-label={label}
          data-zone-inspector
          data-navigation={navigation || undefined}
          data-drawer={drawerOnSmall || undefined}
          data-below={!!below || undefined}
          className="data-[drawer]:hidden @3xl/columns:data-[drawer]:block @3xl/columns:data-[below]:row-span-2 min-w-0 border-t pt-4 data-[navigation]:order-first data-[navigation]:border-t-0 data-[navigation]:pt-0 @3xl/columns:data-[navigation]:order-last @3xl/columns:sticky @3xl/columns:top-[calc(var(--shell-header-height)+1rem)] @3xl/columns:max-h-[calc(100svh-var(--shell-header-height)-2rem)] @3xl/columns:overflow-y-auto @3xl/columns:overscroll-contain @3xl/columns:border-s @3xl/columns:border-t-0 @3xl/columns:ps-5 @3xl/columns:pt-0"
        >
          {inspector}
        </aside>
        {below ? <div className="min-w-0 @3xl/columns:col-start-1">{below}</div> : null}
      </div>
    </div>
  );
}

/** A navigation choice can retire the drawer. A filter draft stays inside it until applied. */
export function ZoneDrawer({
  label,
  side,
  trigger,
  children,
}: {
  label: string;
  side: 'left' | 'right';
  trigger: ReactElement;
  children: (close: (afterClose?: () => void) => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pending = useRef<(() => void) | undefined>(undefined);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(visible) => {
        if (!visible) {
          const afterClose = pending.current;
          pending.current = undefined;
          afterClose?.();
        }
      }}
    >
      <SheetTrigger render={trigger} />
      <SheetContent
        side={side}
        data-zone-drawer={side}
        className="gap-0 data-[side=left]:w-[min(22rem,90vw)] data-[side=right]:w-[min(24rem,94vw)]"
      >
        <SheetHeader className="shrink-0 border-b pe-14">
          <SheetTitle>{label}</SheetTitle>
        </SheetHeader>
        <div
          data-zone-drawer-body
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          {children((afterClose) => {
            pending.current = afterClose;
            setOpen(false);
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
