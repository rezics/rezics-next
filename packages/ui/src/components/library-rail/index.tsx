import { ChevronRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { cn } from '../../utils.ts';
import { LocalPopoverContent } from '../local-popover-content.tsx';
import { Popover, PopoverTrigger } from '../menu-triggers.tsx';

type RailRow = {
  label: ReactNode;
  icon?: ReactNode;
  count?: ReactNode;
  current?: boolean | undefined;
  actions?: ReactNode;
  className?: string;
  /** Keep navigation, modified clicks, permissions and focus with the caller's link or button. */
  render?: ((content: ReactNode) => ReactNode) | undefined;
};

type RailItem = RailRow & {
  thumbnail?: ReactNode;
  detail?: ReactNode;
  trailing?: ReactNode;
};

const focus =
  'rounded-md hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring';
const disclosureButton = cn(
  'flex min-h-8 w-6 shrink-0 items-center justify-center max-sm:size-11 pointer-coarse:size-11',
  focus,
);

function rowContent({ icon, label, count, thumbnail, detail, trailing }: RailItem) {
  return (
    <span className="flex min-h-8 min-w-0 flex-1 items-center gap-2 px-2 py-1 text-start max-sm:min-h-11 pointer-coarse:min-h-11">
      {icon != null && (
        <span aria-hidden="true" className="shrink-0 [&_svg]:size-4">
          {icon}
        </span>
      )}
      {thumbnail != null && (
        <span
          data-slot="library-rail-thumbnail"
          className="relative block h-6 w-5 shrink-0 overflow-hidden rounded-xs bg-muted [&_[data-slot=cover]>*]:rounded-xs"
        >
          {thumbnail}
        </span>
      )}
      <span className="min-w-0 flex-1 wrap-anywhere">
        {label}
        {detail != null && <span className="block text-xs font-normal text-muted-foreground">{detail}</span>}
      </span>
      {count != null && <span className="shrink-0 text-xs font-normal tabular-nums">{count}</span>}
      {trailing}
    </span>
  );
}

function Row({
  current,
  actions,
  children,
  disclosure,
}: Pick<RailRow, 'current' | 'actions'> & {
  children: ReactNode;
  disclosure?: ReactNode;
}) {
  return (
    <div
      data-slot="library-rail-row"
      data-current={current || undefined}
      className="flex min-w-0 items-center rounded-md text-[13px] leading-snug data-[current]:bg-destination/10 data-[current]:font-medium data-[current]:text-destination"
    >
      {disclosure}
      <div
        data-slot="library-rail-primary"
        className={cn(
          'flex min-w-0 flex-1 items-center [&>:first-child]:min-w-0 [&>:first-child]:flex-1 [&>:first-child]:whitespace-normal',
          '[&>:is(a,button):first-child]:rounded-md [&>:is(a,button):first-child]:hover:bg-accent',
          '[&>:first-child]:focus-visible:outline-2 [&>:first-child]:focus-visible:-outline-offset-2 [&>:first-child]:focus-visible:outline-ring',
          disclosure && '[&>:first-child>span:first-child]:ps-1',
        )}
      >
        {children}
      </div>
      {actions}
    </div>
  );
}

/** A disclosure and a Collection destination can be activated independently. */
export function LibraryRailGroup(
  props: RailRow & {
    expanded?: boolean;
    onExpandedChange?: (expanded: boolean) => void;
    disclosureLabel?: string;
    /** Keep a compact preview over the list. A group with extra row actions always uses a popover. */
    membersInPopover?: boolean;
    children?: ReactNode;
  },
) {
  const id = useId();
  const { expanded = false, onExpandedChange, disclosureLabel, render, children } = props;
  const host = useRef<HTMLElement>(null);
  const focusMembers = useRef(false);
  const returnToGroup = useRef(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  // Closing a group above the new one can otherwise scroll its own disclosure out of sight.
  useLayoutEffect(() => {
    if (expanded) {
      returnToGroup.current = false;
      opener.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    opener.current = null;
  }, [expanded]);
  const toggle = onExpandedChange && {
    type: 'button' as const,
    'aria-label': disclosureLabel ?? (typeof props.label === 'string' ? props.label : undefined),
    'aria-controls': expanded && children != null ? id : undefined,
    'aria-expanded': expanded,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      opener.current = event.currentTarget;
      onExpandedChange(!expanded);
    },
  };
  const arrow = (
    <ChevronRight
      aria-hidden="true"
      className={cn('size-3.5 shrink-0 rtl:rotate-180', expanded && 'rotate-90 rtl:rotate-90')}
    />
  );
  const body = rowContent(props);
  if (onExpandedChange && (props.actions || props.membersInPopover)) {
    const trigger = (
      <PopoverTrigger
        id={id}
        aria-label={toggle?.['aria-label']}
        className={render ? disclosureButton : cn('flex items-center ps-1', focus)}
      >
        {arrow}
        {!render && body}
      </PopoverTrigger>
    );
    return (
      <section ref={host} data-slot="library-rail-group" className={cn('min-w-0 font-medium', props.className)}>
        <Popover
          open={expanded}
          onOpenChange={(open, details) => {
            focusMembers.current = open;
            returnToGroup.current = !open && (details.reason === 'escape-key' || details.reason === 'close-press');
            onExpandedChange(open);
          }}
          triggerId={id}
        >
          <Row current={props.current} actions={props.actions} disclosure={render && trigger}>
            {render ? render(body) : trigger}
          </Row>
          <LocalPopoverContent
            container={host}
            anchor={host}
            // A member selection can retire the entire rail sheet. Its destination owns focus.
            finalFocus={() => returnToGroup.current}
            initialFocus={() => {
              // On return from inspection the caller restores the exact occurrence.
              const requested = focusMembers.current;
              focusMembers.current = false;
              return requested;
            }}
            data-slot="library-rail-members"
            aria-label={typeof props.label === 'string' ? props.label : disclosureLabel}
            className="w-72 font-normal"
          >
            {children}
          </LocalPopoverContent>
        </Popover>
      </section>
    );
  }
  return (
    <section data-slot="library-rail-group" className={cn('min-w-0 font-medium', props.className)}>
      <Row
        current={props.current}
        actions={props.actions}
        disclosure={
          render && toggle && (
            <button {...toggle} className={disclosureButton}>
              {arrow}
            </button>
          )
        }
      >
        {render ? (
          render(body)
        ) : toggle ? (
          <button {...toggle} className="flex items-center ps-1">
            {arrow}
            {body}
          </button>
        ) : (
          body
        )}
      </Row>
      {(!toggle || expanded) && children != null && (
        <div id={id} data-slot="library-rail-members" className="ms-3 min-w-0 border-s ps-1 font-normal">
          {children}
        </div>
      )}
    </section>
  );
}

/** A caller owns the list, the occurrence key and any adjacent controls. */
export function LibraryRailItem(props: RailItem) {
  const body = rowContent(props);
  return (
    <div data-slot="library-rail-item" className={cn('min-w-0', props.className)}>
      <Row current={props.current} actions={props.actions}>
        {props.render ? props.render(body) : body}
      </Row>
    </div>
  );
}
