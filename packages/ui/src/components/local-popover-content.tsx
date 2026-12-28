import { Popover } from '@base-ui/react/popover';
import { cn } from '../utils';

/** Keep a popup inside its navigation or editor host when shadcn's body portal would separate their controls. */
export function LocalPopoverContent({
  container,
  keepMounted,
  align = 'start',
  anchor,
  side,
  className,
  ...props
}: Omit<Popover.Popup.Props, 'className'> & { className?: string } & Pick<
    Popover.Portal.Props,
    'container' | 'keepMounted'
  > &
  Pick<Popover.Positioner.Props, 'align' | 'side' | 'anchor'>) {
  return (
    <Popover.Portal container={container} keepMounted={keepMounted} className="contents">
      <Popover.Positioner
        positionMethod="fixed"
        anchor={anchor}
        side={side}
        align={align}
        sideOffset={4}
        className="isolate z-50"
      >
        <Popover.Popup
          {...props}
          className={cn(
            'max-h-[min(60dvh,var(--available-height))] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-xl bg-popover p-2 text-sm text-popover-foreground shadow-xl ring-1 ring-border outline-none',
            className,
          )}
        />
      </Popover.Positioner>
    </Popover.Portal>
  );
}
